//! The dictation state machine: hotkey → microphone → transcription → enhancement
//! → insertion → history. Owns every subsystem and is shared as `Arc<Engine>`.

use std::path::PathBuf;
use std::sync::atomic::{AtomicBool, AtomicU64, Ordering};
use std::sync::Arc;
use std::time::{Duration, Instant, SystemTime, UNIX_EPOCH};

use crossbeam_channel::Receiver;
use parking_lot::{Mutex, RwLock};
use serde::Serialize;
use tauri::{AppHandle, Emitter, Manager};

use crate::audio::AudioCapture;
use crate::dsp;
use crate::history::{History, HistoryEntry};
use crate::hotkey::{self, HotkeyEvent};
use crate::output::{self, Target};
use crate::overlay;
use crate::providers::{
    Endpoint, EnhanceRequest, ErrorKind, ProviderError, Providers, TranscribeRequest,
};
use crate::secrets::Secrets;
use crate::settings::{OutputMethod, Settings, TranscriptionProvider, UiLanguage};
use crate::sounds::{self, Cue};
use crate::text;

/// A press shorter than this is a "tap": it latches hands-free recording.
const TAP_MS: u128 = 280;
/// Shortcuts like Ctrl+Win+D within this window cancel the dictation silently.
const INTERRUPT_GRACE_MS: u128 = 700;
const MIN_AUDIO_MS: u64 = 250;

#[derive(Debug, Clone, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct EngineState {
    pub phase: &'static str,
    pub hands_free: bool,
    pub message: Option<String>,
    pub text: Option<String>,
    pub app: Option<String>,
}

impl EngineState {
    fn phase(phase: &'static str) -> Self {
        Self {
            phase,
            hands_free: false,
            message: None,
            text: None,
            app: None,
        }
    }
}

struct Session {
    id: u64,
    pressed_at: Instant,
    hands_free: bool,
    target: Target,
}

enum Phase {
    Idle,
    Recording(Session),
    Processing { cancelled: Arc<AtomicBool> },
}

pub struct Engine {
    pub app: AppHandle,
    pub settings: RwLock<Settings>,
    pub settings_path: PathBuf,
    pub secrets: Secrets,
    pub audio: AudioCapture,
    pub providers: Providers,
    pub history: History,
    phase: Mutex<Phase>,
    state: Mutex<EngineState>,
    paused: AtomicBool,
    session_counter: AtomicU64,
    pub mic_test: AtomicBool,
    pub migrated_from_v1: AtomicBool,
}

fn now_ms() -> i64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_millis() as i64)
        .unwrap_or(0)
}

impl Engine {
    pub fn new(
        app: AppHandle,
        settings: Settings,
        settings_path: PathBuf,
        history_path: PathBuf,
    ) -> Arc<Self> {
        Arc::new(Self {
            app,
            settings: RwLock::new(settings),
            settings_path,
            secrets: Secrets::default(),
            audio: AudioCapture::new(),
            providers: Providers::new(),
            history: History::load(history_path),
            phase: Mutex::new(Phase::Idle),
            state: Mutex::new(EngineState::phase("idle")),
            paused: AtomicBool::new(false),
            session_counter: AtomicU64::new(0),
            mic_test: AtomicBool::new(false),
            migrated_from_v1: AtomicBool::new(false),
        })
    }

    pub fn state(&self) -> EngineState {
        self.state.lock().clone()
    }

    pub fn is_paused(&self) -> bool {
        self.paused.load(Ordering::Relaxed)
    }

    fn lang(&self) -> UiLanguage {
        self.settings.read().ui_language
    }

    fn sound(&self, cue: Cue) {
        let s = self.settings.read();
        if s.audio.sounds {
            sounds::play(cue, s.audio.sound_volume);
        }
    }

    fn publish(&self, state: EngineState) {
        *self.state.lock() = state.clone();
        let _ = self.app.emit("engine-state", &state);
    }

    /// Terminal states linger briefly on the overlay, then it hides.
    fn publish_terminal(self: &Arc<Self>, state: EngineState, linger: Duration) {
        let session = self.session_counter.load(Ordering::Relaxed);
        self.publish(state);
        let engine = self.clone();
        std::thread::spawn(move || {
            std::thread::sleep(linger);
            if engine.session_counter.load(Ordering::Relaxed) == session
                && matches!(*engine.phase.lock(), Phase::Idle)
            {
                let idle = if engine.is_paused() { "paused" } else { "idle" };
                engine.publish(EngineState::phase(idle));
                overlay::hide(&engine.app);
            }
        });
    }

    pub fn set_paused(self: &Arc<Self>, paused: bool) -> EngineState {
        self.paused.store(paused, Ordering::Relaxed);
        if paused {
            self.cancel(false);
            // A paused Flowz should not keep the microphone (and its privacy indicator) on.
            self.audio.release(0);
            self.publish(EngineState::phase("paused"));
        } else {
            self.publish(EngineState::phase("idle"));
        }
        crate::tray::refresh(&self.app, paused);
        self.state()
    }

    /// Consume hotkey events forever (runs on its own thread).
    pub fn run(self: Arc<Self>, rx: Receiver<HotkeyEvent>) {
        for event in rx {
            match event {
                HotkeyEvent::Down => self.on_down(),
                HotkeyEvent::Up => self.on_up(),
                HotkeyEvent::Interrupted => self.on_interrupted(),
                HotkeyEvent::Cancel => self.cancel(true),
                HotkeyEvent::Capture { keys, done } => {
                    let _ = self.app.emit(
                        "hotkey-capture",
                        serde_json::json!({ "keys": keys, "done": done }),
                    );
                }
            }
        }
    }

    fn on_down(self: &Arc<Self>) {
        if self.is_paused() {
            return;
        }
        let mut phase = self.phase.lock();
        match &mut *phase {
            Phase::Idle => {}
            Phase::Recording(session) if session.hands_free => {
                drop(phase);
                self.finish_recording();
                return;
            }
            // Second press while still transcribing: ignore rather than overlap.
            _ => return,
        }

        // Capture the target app before anything (our overlay never takes focus, but be safe).
        let target = output::foreground_target();
        let id = self.session_counter.fetch_add(1, Ordering::Relaxed) + 1;
        let (device, keep_warm) = {
            let s = self.settings.read();
            (s.audio.device.clone(), s.audio.keep_mic_warm_seconds)
        };
        let started = Instant::now();
        if let Err(err) = self.audio.begin_recording(device) {
            drop(phase);
            log::error!("could not start recording: {err:#}");
            self.sound(Cue::Error);
            if self.settings.read().overlay.enabled {
                overlay::show(&self.app, self.settings.read().overlay.position);
            }
            let msg = match self.lang() {
                UiLanguage::PtBr => "Não foi possível abrir o microfone",
                UiLanguage::En => "Could not open the microphone",
            };
            self.publish_terminal(
                EngineState {
                    message: Some(msg.into()),
                    ..EngineState::phase("error")
                },
                Duration::from_millis(3500),
            );
            self.audio.release(keep_warm);
            return;
        }
        log::info!(
            "recording started in {} ms (target: {:?})",
            started.elapsed().as_millis(),
            target.exe
        );
        let app_name = target.exe.clone();
        *phase = Phase::Recording(Session {
            id,
            pressed_at: started,
            hands_free: false,
            target,
        });
        drop(phase);

        hotkey::set_dictating(true);
        self.sound(Cue::Start);
        if self.settings.read().overlay.enabled {
            overlay::show(&self.app, self.settings.read().overlay.position);
        }
        self.publish(EngineState {
            app: app_name,
            ..EngineState::phase("recording")
        });
        self.spawn_prewarm();
        self.spawn_level_ticker(id);
    }

    fn on_up(self: &Arc<Self>) {
        let mut phase = self.phase.lock();
        let Phase::Recording(session) = &mut *phase else {
            return;
        };
        if session.hands_free {
            return;
        }
        let held = session.pressed_at.elapsed().as_millis();
        if held < TAP_MS && self.settings.read().hands_free_on_tap {
            session.hands_free = true;
            let app = session.target.exe.clone();
            drop(phase);
            self.publish(EngineState {
                hands_free: true,
                app,
                ..EngineState::phase("recording")
            });
            return;
        }
        drop(phase);
        self.finish_recording();
    }

    fn on_interrupted(self: &Arc<Self>) {
        let phase = self.phase.lock();
        if let Phase::Recording(session) = &*phase {
            if !session.hands_free && session.pressed_at.elapsed().as_millis() < INTERRUPT_GRACE_MS
            {
                drop(phase);
                log::info!("hotkey used as part of another shortcut; dictation dropped");
                self.cancel(false);
            }
        }
    }

    /// Esc (or pause) during recording or processing.
    pub fn cancel(self: &Arc<Self>, audible: bool) {
        let mut phase = self.phase.lock();
        match std::mem::replace(&mut *phase, Phase::Idle) {
            Phase::Recording(_) => {
                drop(phase);
                let keep = self.settings.read().audio.keep_mic_warm_seconds;
                let _ = self.audio.end_recording(keep);
            }
            Phase::Processing { cancelled } => {
                cancelled.store(true, Ordering::Relaxed);
                *phase = Phase::Processing { cancelled };
                drop(phase);
            }
            Phase::Idle => return,
        }
        hotkey::set_dictating(false);
        if audible {
            self.sound(Cue::Cancel);
        }
        self.publish_terminal(EngineState::phase("cancelled"), Duration::from_millis(900));
    }

    fn finish_recording(self: &Arc<Self>) {
        let mut phase = self.phase.lock();
        let cancelled = Arc::new(AtomicBool::new(false));
        let Phase::Recording(session) = std::mem::replace(
            &mut *phase,
            Phase::Processing {
                cancelled: cancelled.clone(),
            },
        ) else {
            return;
        };
        drop(phase);
        let released_at = Instant::now();
        let keep = self.settings.read().audio.keep_mic_warm_seconds;
        let recording = self.audio.end_recording(keep);
        self.sound(Cue::Stop);
        self.publish(EngineState {
            app: session.target.exe.clone(),
            ..EngineState::phase("processing")
        });

        let engine = self.clone();
        tauri::async_runtime::spawn(async move {
            let outcome = engine
                .process(recording, &session, released_at, &cancelled)
                .await;
            hotkey::set_dictating(false);
            {
                let mut phase = engine.phase.lock();
                if matches!(*phase, Phase::Processing { .. }) {
                    *phase = Phase::Idle;
                }
            }
            if cancelled.load(Ordering::Relaxed) {
                return; // cancel() already published.
            }
            match outcome {
                Ok(Some(state)) => engine.publish_terminal(state, Duration::from_millis(1300)),
                Ok(None) => engine
                    .publish_terminal(EngineState::phase("empty"), Duration::from_millis(1300)),
                Err(state) => {
                    engine.sound(Cue::Error);
                    engine.publish_terminal(state, Duration::from_millis(4000));
                }
            }
        });
    }

    async fn process(
        self: &Arc<Self>,
        recording: crate::audio::Recording,
        session: &Session,
        released_at: Instant,
        cancelled: &AtomicBool,
    ) -> Result<Option<EngineState>, EngineState> {
        let settings = self.settings.read().clone();
        let lang = settings.ui_language;

        let mut samples = dsp::resample(&recording.samples, recording.rate, dsp::TARGET_RATE);
        let duration_ms = samples.len() as u64 * 1000 / dsp::TARGET_RATE as u64;
        if duration_ms < MIN_AUDIO_MS {
            return Ok(None);
        }
        let speech = dsp::detect_speech(&samples, dsp::TARGET_RATE, 250);
        if !speech.has_speech {
            log::info!("no speech detected in {duration_ms} ms of audio; skipped the API call");
            return Ok(None);
        }
        if settings.audio.trim_silence {
            samples = samples[speech.start..speech.end].to_vec();
        }
        dsp::normalize(&mut samples);
        let wav = dsp::encode_wav(&samples, dsp::TARGET_RATE);
        let prep_ms = released_at.elapsed().as_millis();

        let provider = settings.transcription.provider;
        let endpoint = Endpoint::new(
            provider,
            &settings.transcription.custom_base_url,
            self.secrets.get(provider),
        )
        .map_err(|e| self.error_state(&e, lang))?;
        let model = settings.transcription.model.clone();

        let t0 = Instant::now();
        let mut attempt = 0;
        let raw = loop {
            let req = TranscribeRequest {
                wav: wav.clone(),
                model: &model,
                language: &settings.transcription.language,
                vocabulary: &settings.dictionary.words,
            };
            match self.providers.transcribe(&endpoint, req).await {
                Ok(text) => break text,
                Err(e)
                    if attempt == 0
                        && matches!(
                            e.kind,
                            ErrorKind::Network | ErrorKind::Timeout | ErrorKind::ProviderDown
                        ) =>
                {
                    log::warn!("transcription failed ({e}); retrying once");
                    attempt += 1;
                }
                Err(e) => {
                    log::error!("transcription failed: {e}");
                    return Err(self.error_state(&e, lang));
                }
            }
        };
        let stt_ms = t0.elapsed().as_millis();
        if cancelled.load(Ordering::Relaxed) {
            return Ok(None);
        }
        if text::is_hallucination(&raw, speech.voiced_ms) {
            log::info!("discarded probable hallucination: {raw:?}");
            return Ok(None);
        }

        // Voice commands first, so the LLM sees real line breaks instead of the words.
        let mut final_text = if settings.dictionary.voice_commands {
            text::apply_voice_commands(&raw)
        } else {
            raw.clone()
        };
        let base_text = final_text.clone();
        let mut enhanced = false;
        let t1 = Instant::now();
        if settings.enhancement.enabled && !settings.enhancement.model.is_empty() {
            let chat_provider = settings.enhancement.provider.as_transcription();
            match Endpoint::new(
                chat_provider,
                &settings.transcription.custom_base_url,
                self.secrets.get(chat_provider),
            ) {
                Ok(chat) => {
                    let use_ctx = settings.enhancement.use_app_context;
                    let req = EnhanceRequest {
                        text: &base_text,
                        style: settings.enhancement.style,
                        custom_prompt: &settings.enhancement.custom_prompt,
                        model: &settings.enhancement.model,
                        app: if use_ctx {
                            session.target.exe.as_deref()
                        } else {
                            None
                        },
                        app_title: if use_ctx {
                            session.target.title.as_deref()
                        } else {
                            None
                        },
                        vocabulary: &settings.dictionary.words,
                    };
                    match self.providers.enhance(&chat, req).await {
                        Ok(t) => {
                            final_text = t;
                            enhanced = true;
                        }
                        Err(e) => {
                            log::warn!("enhancement failed, inserting the raw transcript: {e}")
                        }
                    }
                }
                Err(e) => log::warn!("enhancement skipped: {e}"),
            }
        }
        let enhance_ms = t1.elapsed().as_millis();

        final_text = text::tidy_line_breaks(&final_text);
        final_text = text::apply_replacements(&final_text, &settings.dictionary.replacements);
        if final_text.trim().is_empty() {
            return Ok(None);
        }
        let to_insert = if settings.output.trailing_space {
            text::with_trailing_space(&final_text)
        } else {
            final_text.clone()
        };
        if cancelled.load(Ordering::Relaxed) {
            return Ok(None);
        }

        let target = session.target.clone();
        let method = settings.output.method;
        let restore = settings.output.restore_clipboard;
        let insert = tauri::async_runtime::spawn_blocking(move || match method {
            OutputMethod::Paste => output::paste(&to_insert, &target, restore),
            OutputMethod::Type => output::type_text(&to_insert, &target),
        })
        .await;
        let latency_ms = released_at.elapsed().as_millis() as u64;
        log::info!(
            "dictation done: {duration_ms} ms audio, prep {prep_ms} ms, stt {stt_ms} ms, enhance {enhance_ms} ms, total {latency_ms} ms"
        );

        let insert_error = match insert {
            Ok(Ok(())) => None,
            Ok(Err(e)) => Some(e.to_string()),
            Err(e) => Some(e.to_string()),
        };

        if settings.history.enabled {
            self.history.add(
                HistoryEntry {
                    id: format!("{}-{}", now_ms(), session.id),
                    timestamp: now_ms(),
                    words: text::word_count(&final_text),
                    text: final_text.clone(),
                    raw_text: raw,
                    duration_ms,
                    latency_ms,
                    app: session.target.exe.clone(),
                    app_title: session.target.title.clone(),
                    provider: provider.id().into(),
                    model,
                    enhanced,
                },
                settings.history.max_entries as usize,
            );
            let _ = self.app.emit("history-updated", ());
        }

        if let Some(err) = insert_error {
            log::error!("could not insert text: {err}");
            let _ = output::clipboard::set_plain_text(&final_text);
            let msg = match lang {
                UiLanguage::PtBr => "Não consegui colar — o texto está na área de transferência",
                UiLanguage::En => "Couldn't paste — the text is on your clipboard",
            };
            return Err(EngineState {
                message: Some(msg.into()),
                text: Some(final_text),
                ..EngineState::phase("error")
            });
        }

        Ok(Some(EngineState {
            text: Some(final_text),
            app: session.target.exe.clone(),
            ..EngineState::phase("done")
        }))
    }

    fn error_state(&self, e: &ProviderError, lang: UiLanguage) -> EngineState {
        // Key problems need the user: take them straight to the right settings page.
        if matches!(e.kind, ErrorKind::MissingKey | ErrorKind::InvalidKey) {
            show_main(&self.app);
            let _ = self
                .app
                .emit_to("main", "navigate", "settings/transcription");
        }
        EngineState {
            message: Some(error_message(e.kind, lang).into()),
            ..EngineState::phase("error")
        }
    }

    fn spawn_prewarm(self: &Arc<Self>) {
        let (provider, base) = {
            let s = self.settings.read();
            (
                s.transcription.provider,
                s.transcription.custom_base_url.clone(),
            )
        };
        let key = self.secrets.get(provider);
        let engine = self.clone();
        tauri::async_runtime::spawn(async move {
            if let Ok(endpoint) = Endpoint::new(provider, &base, key) {
                engine.providers.prewarm(&endpoint).await;
            }
        });
    }

    /// While recording: stream levels to the overlay, catch missed key-ups and the length cap.
    fn spawn_level_ticker(self: &Arc<Self>, session_id: u64) {
        let engine = self.clone();
        std::thread::spawn(move || {
            let mut released_checks = 0;
            loop {
                std::thread::sleep(Duration::from_millis(33));
                let (hands_free, elapsed) = match &*engine.phase.lock() {
                    Phase::Recording(s) if s.id == session_id => {
                        (s.hands_free, s.pressed_at.elapsed())
                    }
                    _ => return,
                };
                let _ = engine
                    .app
                    .emit_to("overlay", "audio-level", engine.audio.level());

                if engine.audio.overflowed() {
                    log::warn!("maximum recording length reached; finishing");
                    engine.finish_recording();
                    return;
                }
                // The hook can miss a key-up (e.g. released over an elevated window).
                if !hands_free && elapsed.as_millis() > TAP_MS + 150 {
                    if hotkey::combo_physically_held() {
                        released_checks = 0;
                    } else {
                        released_checks += 1;
                        if released_checks >= 4 {
                            log::warn!("missed hotkey release detected; finishing dictation");
                            hotkey::reset_pressed();
                            engine.finish_recording();
                            return;
                        }
                    }
                }
            }
        });
    }

    pub fn endpoint_for_test(
        &self,
        provider: TranscriptionProvider,
    ) -> Result<Endpoint, ProviderError> {
        let base = self.settings.read().transcription.custom_base_url.clone();
        Endpoint::new(provider, &base, self.secrets.get(provider))
    }
}

pub fn error_message(kind: ErrorKind, lang: UiLanguage) -> &'static str {
    use ErrorKind::*;
    match (lang, kind) {
        (UiLanguage::PtBr, MissingKey) => "Configure sua chave de API",
        (UiLanguage::PtBr, InvalidKey) => "Chave de API inválida",
        (UiLanguage::PtBr, RateLimited) => "Limite do provedor atingido — tente em instantes",
        (UiLanguage::PtBr, TooLarge) => "Áudio longo demais para o provedor",
        (UiLanguage::PtBr, BadModel) => "Modelo ou endpoint não encontrado",
        (UiLanguage::PtBr, ProviderDown) => "O provedor está instável agora",
        (UiLanguage::PtBr, Network) => "Sem conexão com o provedor",
        (UiLanguage::PtBr, Timeout) => "O provedor demorou demais",
        (UiLanguage::PtBr, BadResponse) => "Resposta inesperada do provedor",
        (UiLanguage::En, MissingKey) => "Add your API key",
        (UiLanguage::En, InvalidKey) => "Invalid API key",
        (UiLanguage::En, RateLimited) => "Provider rate limit — try again shortly",
        (UiLanguage::En, TooLarge) => "Audio too long for the provider",
        (UiLanguage::En, BadModel) => "Model or endpoint not found",
        (UiLanguage::En, ProviderDown) => "The provider is having trouble",
        (UiLanguage::En, Network) => "Can't reach the provider",
        (UiLanguage::En, Timeout) => "The provider took too long",
        (UiLanguage::En, BadResponse) => "Unexpected provider response",
    }
}

/// Reveal the main window (from the tray, a second launch, or an error).
pub fn show_main(app: &AppHandle) {
    if let Some(w) = app.get_webview_window("main") {
        let _ = w.unminimize();
        let _ = w.show();
        let _ = w.set_focus();
    }
}
