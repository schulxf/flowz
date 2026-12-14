//! IPC commands for the UI. See src/lib/types.ts for the TypeScript side.

use std::sync::atomic::Ordering;
use std::sync::Arc;
use std::time::Duration;

use serde::Serialize;
use tauri::{AppHandle, Emitter, Manager, State};

use crate::audio::{self, InputDevice};
use crate::engine::{error_message, Engine, EngineState};
use crate::history::{HistoryEntry, Stats};
use crate::hotkey;
use crate::output;
use crate::secrets::SecretStatus;
use crate::settings::{Settings, TranscriptionProvider};
use crate::sounds::{self, Cue};
use crate::tray;

type Engine_<'a> = State<'a, Arc<Engine>>;
type CmdResult<T> = Result<T, String>;

fn to_string(e: impl std::fmt::Display) -> String {
    e.to_string()
}

#[tauri::command]
pub fn get_settings(engine: Engine_) -> Settings {
    engine.settings.read().clone()
}

#[tauri::command]
pub fn save_settings(app: AppHandle, engine: Engine_, settings: Settings) -> CmdResult<Settings> {
    let settings = settings.sanitized();
    let previous = engine.settings.read().clone();
    settings.save(&engine.settings_path).map_err(to_string)?;
    *engine.settings.write() = settings.clone();

    if previous.hotkey != settings.hotkey {
        hotkey::set_combo(settings.hotkey.clone());
    }
    if previous.audio.device != settings.audio.device && !engine.audio.is_recording() {
        // Reopen on the new device next time.
        engine.audio.close();
    }
    if previous.ui_language != settings.ui_language {
        tray::set_language(&app, settings.ui_language, engine.is_paused());
    }
    let _ = app.emit("settings-updated", &settings);
    Ok(settings)
}

#[tauri::command]
pub fn get_secret_status(engine: Engine_) -> SecretStatus {
    engine.secrets.status()
}

#[tauri::command]
pub fn set_api_key(
    engine: Engine_,
    provider: TranscriptionProvider,
    key: String,
) -> CmdResult<SecretStatus> {
    engine.secrets.set(provider, &key).map_err(to_string)?;
    Ok(engine.secrets.status())
}

#[tauri::command]
pub fn delete_api_key(engine: Engine_, provider: TranscriptionProvider) -> CmdResult<SecretStatus> {
    engine.secrets.delete(provider).map_err(to_string)?;
    Ok(engine.secrets.status())
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ProviderTestResult {
    latency_ms: u64,
}

#[tauri::command]
pub async fn test_provider(
    engine: Engine_<'_>,
    provider: TranscriptionProvider,
) -> CmdResult<ProviderTestResult> {
    let lang = engine.settings.read().ui_language;
    let endpoint = engine
        .endpoint_for_test(provider)
        .map_err(|e| error_message(e.kind, lang).to_string())?;
    match engine.providers.test(&endpoint).await {
        Ok(latency_ms) => Ok(ProviderTestResult { latency_ms }),
        Err(e) => {
            log::warn!("provider test failed: {e}");
            Err(format!("{} ({})", error_message(e.kind, lang), e.detail))
        }
    }
}

#[tauri::command]
pub fn list_input_devices() -> Vec<InputDevice> {
    audio::list_input_devices()
}

#[tauri::command]
pub fn start_mic_test(app: AppHandle, engine: Engine_, device: Option<String>) -> CmdResult<()> {
    engine.audio.open(device).map_err(to_string)?;
    engine.audio.hold();
    if engine.mic_test.swap(true, Ordering::SeqCst) {
        return Ok(()); // ticker already running
    }
    let engine = engine.inner().clone();
    std::thread::spawn(move || {
        while engine.mic_test.load(Ordering::SeqCst) {
            let _ = app.emit_to("main", "mic-level", engine.audio.level());
            std::thread::sleep(Duration::from_millis(40));
        }
    });
    Ok(())
}

#[tauri::command]
pub fn stop_mic_test(engine: Engine_) {
    engine.mic_test.store(false, Ordering::SeqCst);
    let keep = engine.settings.read().audio.keep_mic_warm_seconds;
    engine.audio.release(keep.min(5));
}

#[tauri::command]
pub fn play_test_sound(engine: Engine_) {
    let volume = engine.settings.read().audio.sound_volume.max(0.05);
    sounds::play(Cue::Start, volume);
}

#[tauri::command]
pub fn get_history(
    engine: Engine_,
    query: String,
    limit: usize,
    offset: usize,
) -> Vec<HistoryEntry> {
    engine.history.list(&query, limit, offset)
}

#[tauri::command]
pub fn delete_history_entry(app: AppHandle, engine: Engine_, id: String) {
    engine.history.delete(&id);
    let _ = app.emit("history-updated", ());
}

#[tauri::command]
pub fn clear_history(app: AppHandle, engine: Engine_) {
    engine.history.clear();
    let _ = app.emit("history-updated", ());
}

#[tauri::command]
pub fn get_stats(engine: Engine_) -> Stats {
    engine.history.stats()
}

#[tauri::command]
pub fn get_engine_state(engine: Engine_) -> EngineState {
    engine.state()
}

#[tauri::command]
pub fn set_paused(engine: Engine_, paused: bool) -> EngineState {
    engine.inner().set_paused(paused)
}

#[tauri::command]
pub fn start_hotkey_capture() {
    hotkey::start_capture();
}

#[tauri::command]
pub fn cancel_hotkey_capture() {
    hotkey::cancel_capture();
}

#[tauri::command]
pub fn copy_text(text: String) -> CmdResult<()> {
    output::clipboard::set_plain_text(&text).map_err(to_string)
}

#[tauri::command]
pub fn open_log_folder(app: AppHandle) -> CmdResult<()> {
    let dir = app.path().app_log_dir().map_err(to_string)?;
    std::fs::create_dir_all(&dir).map_err(to_string)?;
    std::process::Command::new("explorer.exe")
        .arg(dir)
        .spawn()
        .map_err(to_string)?;
    Ok(())
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AppInfo {
    version: String,
    data_dir: String,
    log_dir: String,
    migrated_from_v1: bool,
}

#[tauri::command]
pub fn get_app_info(app: AppHandle, engine: Engine_) -> AppInfo {
    AppInfo {
        version: app.package_info().version.to_string(),
        data_dir: engine
            .settings_path
            .parent()
            .map(|p| p.display().to_string())
            .unwrap_or_default(),
        log_dir: app
            .path()
            .app_log_dir()
            .map(|p| p.display().to_string())
            .unwrap_or_default(),
        migrated_from_v1: engine.migrated_from_v1.load(Ordering::Relaxed),
    }
}
