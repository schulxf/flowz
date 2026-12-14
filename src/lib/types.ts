// IPC contract between the React UI and the Rust core.
// Keep in sync with src-tauri/src/settings.rs, history.rs and engine.rs.

export type UiLanguage = "pt-BR" | "en";
export type Theme = "system" | "dark" | "light";
export type TranscriptionProvider = "groq" | "openai" | "deepgram" | "custom";
export type ChatProvider = "groq" | "openai" | "custom";
export type EnhanceStyle = "clean" | "formal" | "casual" | "custom";
export type OutputMethod = "paste" | "type";
export type OverlayPosition = "bottom" | "top";

export interface Replacement {
  from: string;
  to: string;
}

export interface Settings {
  version: number;
  uiLanguage: UiLanguage;
  theme: Theme;
  onboardingCompleted: boolean;
  /** Windows virtual-key codes. Generic modifiers: 0x11 Ctrl, 0x12 Alt, 0x10 Shift, 0x5B Win. */
  hotkey: number[];
  /** A quick tap on the hotkey latches recording (hands-free) until the next tap. */
  handsFreeOnTap: boolean;
  transcription: {
    provider: TranscriptionProvider;
    model: string;
    /** ISO-639-1 code, or "" for automatic detection. */
    language: string;
    customBaseUrl: string;
  };
  enhancement: {
    enabled: boolean;
    style: EnhanceStyle;
    customPrompt: string;
    provider: ChatProvider;
    model: string;
    /** Send the focused app's name so the tone can adapt (e.g. Slack vs. Outlook). */
    useAppContext: boolean;
  };
  dictionary: {
    /** Names, jargon and brands the transcriber should spell correctly. */
    words: string[];
    replacements: Replacement[];
    /** "nova linha", "novo parágrafo", "new line"... become real line breaks. */
    voiceCommands: boolean;
  };
  audio: {
    /** Input device name; null follows the Windows default device. */
    device: string | null;
    /** Keep the microphone open this many seconds after a dictation (0 = close immediately). */
    keepMicWarmSeconds: number;
    trimSilence: boolean;
    sounds: boolean;
    /** 0..1 */
    soundVolume: number;
  };
  output: {
    method: OutputMethod;
    restoreClipboard: boolean;
    trailingSpace: boolean;
  };
  overlay: {
    enabled: boolean;
    position: OverlayPosition;
  };
  history: {
    enabled: boolean;
    maxEntries: number;
  };
}

export interface HistoryEntry {
  id: string;
  /** Unix epoch milliseconds. */
  timestamp: number;
  text: string;
  rawText: string;
  /** Spoken audio length in ms. */
  durationMs: number;
  /** Time from key release to text inserted, in ms. */
  latencyMs: number;
  /** Executable name of the focused app, e.g. "slack.exe". */
  app: string | null;
  /** Window title of the focused app. */
  appTitle: string | null;
  provider: string;
  model: string;
  enhanced: boolean;
  words: number;
}

export interface Stats {
  totalWords: number;
  totalSessions: number;
  wordsToday: number;
  wordsThisWeek: number;
  /** Estimated minutes saved vs. typing at 40 wpm. */
  minutesSaved: number;
  averageLatencyMs: number;
  /** Words per day for the last 14 days, oldest first. */
  daily: { day: string; words: number }[];
  topApps: { app: string; words: number }[];
}

export interface SecretStatus {
  /** Masked hint like "gsk_…f3Q9", or null when no key is stored. */
  groq: string | null;
  openai: string | null;
  deepgram: string | null;
  custom: string | null;
}

export interface InputDevice {
  name: string;
  isDefault: boolean;
}

export type EnginePhase =
  | "idle"
  | "recording"
  | "processing"
  | "done"
  | "empty"
  | "cancelled"
  | "error"
  | "paused";

export interface EngineState {
  phase: EnginePhase;
  /** True when recording was latched by a quick tap (hands-free). */
  handsFree: boolean;
  /** Human-readable detail for errors (already localized when possible). */
  message: string | null;
  /** Final text for "done". */
  text: string | null;
  /** Executable name of the target app. */
  app: string | null;
}

export interface ProviderTestResult {
  latencyMs: number;
}

export interface AppInfo {
  version: string;
  dataDir: string;
  logDir: string;
  migratedFromV1: boolean;
}

export interface HotkeyCapture {
  /** Keys currently held during capture. */
  keys: number[];
  /** True when the user released everything: `keys` is the final combo. */
  done: boolean;
}

/** Commands exposed by the Rust core (invoke names). */
export interface Commands {
  get_settings: { args: Record<string, never>; result: Settings };
  save_settings: { args: { settings: Settings }; result: Settings };
  get_secret_status: { args: Record<string, never>; result: SecretStatus };
  set_api_key: { args: { provider: TranscriptionProvider; key: string }; result: SecretStatus };
  delete_api_key: { args: { provider: TranscriptionProvider }; result: SecretStatus };
  /** Validates the key/endpoint for the given provider with a cheap authenticated request. */
  test_provider: { args: { provider: TranscriptionProvider }; result: ProviderTestResult };
  list_input_devices: { args: Record<string, never>; result: InputDevice[] };
  /** Opens the selected mic and streams "mic-level" events until stop_mic_test. */
  start_mic_test: { args: { device: string | null }; result: null };
  stop_mic_test: { args: Record<string, never>; result: null };
  play_test_sound: { args: Record<string, never>; result: null };
  get_history: { args: { query: string; limit: number; offset: number }; result: HistoryEntry[] };
  delete_history_entry: { args: { id: string }; result: null };
  clear_history: { args: Record<string, never>; result: null };
  get_stats: { args: Record<string, never>; result: Stats };
  get_engine_state: { args: Record<string, never>; result: EngineState };
  set_paused: { args: { paused: boolean }; result: EngineState };
  /** The keyboard hook reports held keys through "hotkey-capture" events and swallows them. */
  start_hotkey_capture: { args: Record<string, never>; result: null };
  cancel_hotkey_capture: { args: Record<string, never>; result: null };
  copy_text: { args: { text: string }; result: null };
  open_log_folder: { args: Record<string, never>; result: null };
  get_app_info: { args: Record<string, never>; result: AppInfo };
}

/** Events emitted by the Rust core. */
export interface Events {
  "engine-state": EngineState;
  /** 0..1 smoothed input level, ~30 Hz while recording (overlay). */
  "audio-level": number;
  /** 0..1 input level during the mic test in settings. */
  "mic-level": number;
  "history-updated": null;
  "settings-updated": Settings;
  "hotkey-capture": HotkeyCapture;
  /** Asks the main window to navigate, e.g. "settings" from the tray menu. */
  navigate: string;
}
