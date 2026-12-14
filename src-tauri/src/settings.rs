//! Persistent user settings (`%APPDATA%\Flowz\settings.json`) and the v1 migration.

use std::path::{Path, PathBuf};

use serde::{Deserialize, Serialize};

pub const SETTINGS_VERSION: u32 = 2;

pub const VK_CONTROL: u32 = 0x11;
pub const VK_LWIN: u32 = 0x5B;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
pub enum UiLanguage {
    #[serde(rename = "pt-BR")]
    PtBr,
    #[serde(rename = "en")]
    En,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Theme {
    System,
    Dark,
    Light,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum TranscriptionProvider {
    Groq,
    Openai,
    Deepgram,
    Custom,
}

impl TranscriptionProvider {
    pub fn id(self) -> &'static str {
        match self {
            Self::Groq => "groq",
            Self::Openai => "openai",
            Self::Deepgram => "deepgram",
            Self::Custom => "custom",
        }
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum ChatProvider {
    Groq,
    Openai,
    Custom,
}

impl ChatProvider {
    pub fn as_transcription(self) -> TranscriptionProvider {
        match self {
            Self::Groq => TranscriptionProvider::Groq,
            Self::Openai => TranscriptionProvider::Openai,
            Self::Custom => TranscriptionProvider::Custom,
        }
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum EnhanceStyle {
    Clean,
    Formal,
    Casual,
    Custom,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum OutputMethod {
    Paste,
    Type,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum OverlayPosition {
    Bottom,
    Top,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct Replacement {
    pub from: String,
    pub to: String,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct TranscriptionSettings {
    pub provider: TranscriptionProvider,
    pub model: String,
    pub language: String,
    pub custom_base_url: String,
}

impl Default for TranscriptionSettings {
    fn default() -> Self {
        Self {
            provider: TranscriptionProvider::Groq,
            model: "whisper-large-v3-turbo".into(),
            language: String::new(),
            custom_base_url: String::new(),
        }
    }
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct EnhancementSettings {
    pub enabled: bool,
    pub style: EnhanceStyle,
    pub custom_prompt: String,
    pub provider: ChatProvider,
    pub model: String,
    pub use_app_context: bool,
}

impl Default for EnhancementSettings {
    fn default() -> Self {
        Self {
            enabled: false,
            style: EnhanceStyle::Clean,
            custom_prompt: String::new(),
            provider: ChatProvider::Groq,
            model: "openai/gpt-oss-20b".into(),
            use_app_context: true,
        }
    }
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct DictionarySettings {
    pub words: Vec<String>,
    pub replacements: Vec<Replacement>,
    pub voice_commands: bool,
}

impl Default for DictionarySettings {
    fn default() -> Self {
        Self {
            words: Vec::new(),
            replacements: Vec::new(),
            voice_commands: true,
        }
    }
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct AudioSettings {
    pub device: Option<String>,
    pub keep_mic_warm_seconds: u32,
    pub trim_silence: bool,
    pub sounds: bool,
    pub sound_volume: f32,
}

impl Default for AudioSettings {
    fn default() -> Self {
        Self {
            device: None,
            keep_mic_warm_seconds: 30,
            trim_silence: true,
            sounds: true,
            sound_volume: 0.5,
        }
    }
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct OutputSettings {
    pub method: OutputMethod,
    pub restore_clipboard: bool,
    pub trailing_space: bool,
}

impl Default for OutputSettings {
    fn default() -> Self {
        Self {
            method: OutputMethod::Paste,
            restore_clipboard: true,
            trailing_space: true,
        }
    }
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct OverlaySettings {
    pub enabled: bool,
    pub position: OverlayPosition,
}

impl Default for OverlaySettings {
    fn default() -> Self {
        Self {
            enabled: true,
            position: OverlayPosition::Bottom,
        }
    }
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct HistorySettings {
    pub enabled: bool,
    pub max_entries: u32,
}

impl Default for HistorySettings {
    fn default() -> Self {
        Self {
            enabled: true,
            max_entries: 1000,
        }
    }
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct Settings {
    pub version: u32,
    pub ui_language: UiLanguage,
    pub theme: Theme,
    pub onboarding_completed: bool,
    pub hotkey: Vec<u32>,
    pub hands_free_on_tap: bool,
    pub transcription: TranscriptionSettings,
    pub enhancement: EnhancementSettings,
    pub dictionary: DictionarySettings,
    pub audio: AudioSettings,
    pub output: OutputSettings,
    pub overlay: OverlaySettings,
    pub history: HistorySettings,
}

impl Default for Settings {
    fn default() -> Self {
        Self {
            version: SETTINGS_VERSION,
            ui_language: UiLanguage::PtBr,
            theme: Theme::System,
            onboarding_completed: false,
            hotkey: vec![VK_CONTROL, VK_LWIN],
            hands_free_on_tap: true,
            transcription: TranscriptionSettings::default(),
            enhancement: EnhancementSettings::default(),
            dictionary: DictionarySettings::default(),
            audio: AudioSettings::default(),
            output: OutputSettings::default(),
            overlay: OverlaySettings::default(),
            history: HistorySettings::default(),
        }
    }
}

impl Settings {
    /// Clamp values coming from the UI or a hand-edited file into safe ranges.
    pub fn sanitized(mut self) -> Self {
        self.version = SETTINGS_VERSION;
        self.hotkey.dedup();
        self.hotkey.retain(|vk| *vk > 0 && *vk < 0xFF);
        if self.hotkey.is_empty() || self.hotkey.len() > 4 {
            self.hotkey = vec![VK_CONTROL, VK_LWIN];
        }
        self.audio.keep_mic_warm_seconds = self.audio.keep_mic_warm_seconds.min(600);
        self.audio.sound_volume = self.audio.sound_volume.clamp(0.0, 1.0);
        self.history.max_entries = self.history.max_entries.clamp(10, 100_000);
        self.transcription.language = self.transcription.language.trim().to_lowercase();
        self.transcription.model = self.transcription.model.trim().to_string();
        self.transcription.custom_base_url = self
            .transcription
            .custom_base_url
            .trim()
            .trim_end_matches('/')
            .to_string();
        self.enhancement.model = self.enhancement.model.trim().to_string();
        self.dictionary.words = self
            .dictionary
            .words
            .iter()
            .map(|w| w.trim().to_string())
            .filter(|w| !w.is_empty())
            .collect();
        self.dictionary
            .replacements
            .retain(|r| !r.from.trim().is_empty());
        self
    }

    pub fn load(path: &Path) -> Self {
        match std::fs::read_to_string(path) {
            Ok(text) => match serde_json::from_str::<Settings>(text.trim_start_matches('\u{feff}'))
            {
                Ok(settings) => settings.sanitized(),
                Err(err) => {
                    log::warn!(
                        "settings.json is invalid ({err}); keeping a backup and using defaults"
                    );
                    let _ = std::fs::copy(path, path.with_extension("json.bak"));
                    Settings::default()
                }
            },
            Err(_) => Settings::default(),
        }
    }

    pub fn save(&self, path: &Path) -> anyhow::Result<()> {
        if let Some(parent) = path.parent() {
            std::fs::create_dir_all(parent)?;
        }
        // Write-then-rename so a crash never leaves a truncated file behind.
        let tmp = path.with_extension("json.tmp");
        std::fs::write(&tmp, serde_json::to_vec_pretty(self)?)?;
        std::fs::rename(&tmp, path)?;
        Ok(())
    }
}

/// What we could salvage from a Flowz v1 (Python) `config.json`.
#[derive(Debug, Default)]
pub struct V1Migration {
    pub settings: Settings,
    pub api_key: Option<(TranscriptionProvider, String)>,
}

/// Map the Python-era config onto v2 settings. Secrets are returned separately so
/// they can go to the Windows Credential Manager instead of a JSON file.
pub fn migrate_v1(v1: &serde_json::Value) -> V1Migration {
    let mut s = Settings::default();
    let str_of = |key: &str| {
        v1.get(key)
            .and_then(|v| v.as_str())
            .unwrap_or("")
            .trim()
            .to_string()
    };
    let bool_of = |key: &str, default: bool| match v1.get(key) {
        Some(serde_json::Value::Bool(b)) => *b,
        Some(serde_json::Value::String(t)) => !matches!(
            t.trim().to_lowercase().as_str(),
            "" | "0" | "false" | "no" | "off"
        ),
        Some(serde_json::Value::Number(n)) => n.as_f64().unwrap_or(0.0) != 0.0,
        _ => default,
    };

    let base_url = str_of("base_url");
    let provider = if base_url.is_empty() || base_url.contains("api.groq.com") {
        TranscriptionProvider::Groq
    } else if base_url.contains("api.openai.com") {
        TranscriptionProvider::Openai
    } else {
        s.transcription.custom_base_url = base_url.trim_end_matches('/').to_string();
        TranscriptionProvider::Custom
    };
    s.transcription.provider = provider;
    let model = str_of("transcription_model");
    if !model.is_empty() {
        s.transcription.model = model;
    }
    s.transcription.language = str_of("language").to_lowercase();

    let device = str_of("ffmpeg_device");
    if !device.is_empty() {
        s.audio.device = Some(device);
    }
    s.audio.trim_silence = bool_of("trim_silence", true);
    s.audio.sounds = bool_of("audio_ready_sound", true);
    if !bool_of("low_latency_capture", true) {
        s.audio.keep_mic_warm_seconds = 0;
    }

    s.enhancement.enabled = bool_of("post_process", false);
    let pp_model = str_of("post_process_model");
    if !pp_model.is_empty() {
        s.enhancement.model = pp_model;
    }
    s.enhancement.provider = match provider {
        TranscriptionProvider::Openai => ChatProvider::Openai,
        TranscriptionProvider::Custom => ChatProvider::Custom,
        _ => ChatProvider::Groq,
    };

    s.output.restore_clipboard = bool_of("preserve_text_clipboard", true);
    s.output.trailing_space = bool_of("append_space_after_sentence", true);
    s.overlay.enabled = bool_of("visual_indicator", true);
    if str_of("ui_theme") == "light" {
        s.theme = Theme::Light;
    }

    let key = str_of("api_key");
    let api_key = (!key.is_empty()).then_some((provider, key));
    // Someone who already had v1 configured does not need the welcome tour again.
    s.onboarding_completed = api_key.is_some();

    V1Migration {
        settings: s.sanitized(),
        api_key,
    }
}

pub fn data_dir() -> PathBuf {
    // FLOWZ_DATA_DIR lets development runs use a throwaway profile.
    if let Some(dir) = std::env::var_os("FLOWZ_DATA_DIR") {
        return PathBuf::from(dir);
    }
    std::env::var_os("APPDATA")
        .map(PathBuf::from)
        .unwrap_or_else(std::env::temp_dir)
        .join("Flowz")
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn defaults_round_trip_as_camel_case() {
        let json = serde_json::to_value(Settings::default()).unwrap();
        assert_eq!(json["uiLanguage"], "pt-BR");
        assert_eq!(json["transcription"]["customBaseUrl"], "");
        assert_eq!(json["audio"]["keepMicWarmSeconds"], 30);
        let back: Settings = serde_json::from_value(json).unwrap();
        assert_eq!(back, Settings::default());
    }

    #[test]
    fn partial_files_fill_in_defaults() {
        let s: Settings =
            serde_json::from_str(r#"{"theme":"dark","audio":{"sounds":false}}"#).unwrap();
        assert_eq!(s.theme, Theme::Dark);
        assert!(!s.audio.sounds);
        assert_eq!(s.audio.keep_mic_warm_seconds, 30);
        assert_eq!(s.hotkey, vec![VK_CONTROL, VK_LWIN]);
    }

    #[test]
    fn sanitize_clamps_and_repairs() {
        let mut s = Settings {
            hotkey: vec![],
            ..Default::default()
        };
        s.audio.sound_volume = 4.0;
        s.transcription.custom_base_url = " http://localhost:8000/v1/ ".into();
        let s = s.sanitized();
        assert_eq!(s.hotkey, vec![VK_CONTROL, VK_LWIN]);
        assert_eq!(s.audio.sound_volume, 1.0);
        assert_eq!(s.transcription.custom_base_url, "http://localhost:8000/v1");
    }

    #[test]
    fn migrates_v1_groq_config() {
        let v1 = serde_json::json!({
            "api_key": "gsk_test",
            "base_url": "https://api.groq.com/openai/v1",
            "transcription_model": "whisper-large-v3",
            "language": "PT",
            "ffmpeg_device": "Microfone (Realtek)",
            "low_latency_capture": false,
            "post_process": true,
            "preserve_text_clipboard": "false"
        });
        let m = migrate_v1(&v1);
        assert_eq!(
            m.api_key,
            Some((TranscriptionProvider::Groq, "gsk_test".into()))
        );
        assert_eq!(m.settings.transcription.model, "whisper-large-v3");
        assert_eq!(m.settings.transcription.language, "pt");
        assert_eq!(
            m.settings.audio.device.as_deref(),
            Some("Microfone (Realtek)")
        );
        assert_eq!(m.settings.audio.keep_mic_warm_seconds, 0);
        assert!(m.settings.enhancement.enabled);
        assert!(!m.settings.output.restore_clipboard);
        assert!(m.settings.onboarding_completed);
    }

    #[test]
    fn migrates_v1_custom_endpoint() {
        let v1 = serde_json::json!({ "base_url": "http://localhost:9000/v1/" });
        let m = migrate_v1(&v1);
        assert_eq!(
            m.settings.transcription.provider,
            TranscriptionProvider::Custom
        );
        assert_eq!(
            m.settings.transcription.custom_base_url,
            "http://localhost:9000/v1"
        );
        assert!(m.api_key.is_none());
        assert!(!m.settings.onboarding_completed);
    }
}
