import type { ChatProvider, TranscriptionProvider } from "./types";
import type { I18nKey } from "./i18n";

export interface ProviderInfo {
  id: TranscriptionProvider;
  name: string;
  desc: I18nKey;
  models: string[];
  consoleUrl: string | null;
  keyPrefix: string;
  recommended?: boolean;
}

export const TRANSCRIPTION_PROVIDERS: ProviderInfo[] = [
  {
    id: "groq",
    name: "Groq",
    desc: "tx.groq.desc",
    models: ["whisper-large-v3-turbo", "whisper-large-v3"],
    consoleUrl: "https://console.groq.com/keys",
    keyPrefix: "gsk_",
    recommended: true,
  },
  {
    id: "openai",
    name: "OpenAI",
    desc: "tx.openai.desc",
    models: ["gpt-4o-mini-transcribe", "gpt-4o-transcribe", "whisper-1"],
    consoleUrl: "https://platform.openai.com/api-keys",
    keyPrefix: "sk-",
  },
  {
    id: "deepgram",
    name: "Deepgram",
    desc: "tx.deepgram.desc",
    models: ["nova-3", "nova-2"],
    consoleUrl: "https://console.deepgram.com/",
    keyPrefix: "",
  },
  {
    id: "custom",
    name: "Custom",
    desc: "tx.custom.desc",
    models: ["whisper-1", "Systran/faster-whisper-large-v3"],
    consoleUrl: null,
    keyPrefix: "",
  },
];

export const CHAT_MODELS: Record<ChatProvider, string[]> = {
  groq: ["openai/gpt-oss-20b", "openai/gpt-oss-120b", "qwen/qwen3.8-27b"],
  openai: ["gpt-4.1-mini", "gpt-4.1-nano", "gpt-4o-mini"],
  custom: [],
};

export function providerInfo(id: TranscriptionProvider): ProviderInfo {
  return TRANSCRIPTION_PROVIDERS.find((p) => p.id === id) ?? TRANSCRIPTION_PROVIDERS[0];
}

/** Spoken languages offered in the picker (ISO-639-1), labeled in their own language. */
export const SPEECH_LANGUAGES: { code: string; label: string }[] = [
  { code: "pt", label: "Português" },
  { code: "en", label: "English" },
  { code: "es", label: "Español" },
  { code: "fr", label: "Français" },
  { code: "de", label: "Deutsch" },
  { code: "it", label: "Italiano" },
  { code: "nl", label: "Nederlands" },
  { code: "pl", label: "Polski" },
  { code: "ru", label: "Русский" },
  { code: "uk", label: "Українська" },
  { code: "tr", label: "Türkçe" },
  { code: "ja", label: "日本語" },
  { code: "ko", label: "한국어" },
  { code: "zh", label: "中文" },
  { code: "hi", label: "हिन्दी" },
  { code: "ar", label: "العربية" },
];
