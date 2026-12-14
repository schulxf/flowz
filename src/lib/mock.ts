// In-memory backend used when the UI runs in a plain browser (no Tauri).
// URL flags: ?onboarding (first-run flow), ?theme=light|dark, ?lang=en,
// ?empty (no history), ?demo (overlay cycles through every state).
import type {
  EngineState,
  Events,
  HistoryEntry,
  InputDevice,
  SecretStatus,
  Settings,
  Stats,
} from "./types";

const params = new URLSearchParams(window.location.search);
const DAY = 86_400_000;

const listeners = new Map<string, Set<(p: unknown) => void>>();

function emit<K extends keyof Events>(event: K, payload: Events[K]) {
  listeners.get(event)?.forEach((h) => h(payload));
}

export function mockListen(event: string, handler: (p: unknown) => void): () => void {
  if (!listeners.has(event)) listeners.set(event, new Set());
  listeners.get(event)!.add(handler);
  return () => listeners.get(event)?.delete(handler);
}

const settings: Settings = {
  version: 2,
  uiLanguage: params.get("lang") === "en" ? "en" : "pt-BR",
  theme: (params.get("theme") as Settings["theme"]) ?? "dark",
  onboardingCompleted: !params.has("onboarding"),
  hotkey: [0x11, 0x5b],
  handsFreeOnTap: true,
  transcription: { provider: "groq", model: "whisper-large-v3-turbo", language: "pt", customBaseUrl: "" },
  enhancement: {
    enabled: true,
    style: "clean",
    customPrompt: "",
    provider: "groq",
    model: "openai/gpt-oss-20b",
    useAppContext: true,
  },
  dictionary: {
    words: ["Flowz", "Tauri", "Groq", "Supabase", "Mercurius", "Kubernetes"],
    replacements: [
      { from: "flows", to: "Flowz" },
      { from: "meu email", to: "contato@exemplo.com" },
    ],
    voiceCommands: true,
  },
  audio: { device: null, keepMicWarmSeconds: 30, trimSilence: true, sounds: true, soundVolume: 0.6 },
  output: { method: "paste", restoreClipboard: true, trailingSpace: true },
  overlay: { enabled: true, position: "bottom" },
  history: { enabled: true, maxEntries: 500 },
};

const secrets: SecretStatus = {
  groq: params.has("onboarding") ? null : "gsk_…f3Q9",
  openai: null,
  deepgram: null,
  custom: null,
};

const devices: InputDevice[] = [
  { name: "Microfone (Realtek(R) Audio)", isDefault: true },
  { name: "Headset (WH-1000XM5 Hands-Free)", isDefault: false },
  { name: "Microfone (Shure MV7)", isDefault: false },
];

const samples: [string | null, string, string, string][] = [
  ["slack.exe", "Slack | #produto", "Pessoal, subi a nova versão do onboarding em staging. Podem testar até o fim do dia e me mandar feedback aqui na thread?", "pessoal subi a nova versão do onboarding em staging podem testar até o fim do dia e me mandar feedback aqui na thread"],
  ["outlook.exe", "Re: Proposta comercial — Outlook", "Olá, Mariana. Obrigado pelo retorno. Segue em anexo a proposta revisada com os prazos que combinamos na reunião de ontem.", "olá mariana obrigado pelo retorno é segue em anexo a proposta revisada com os prazos que combinamos na reunião de ontem"],
  ["code.exe", "engine.rs — flowz — Visual Studio Code", "// Mantém o microfone aquecido por alguns segundos para capturar a primeira palavra sem atraso.", "mantém o microfone aquecido por alguns segundos pra capturar a primeira palavra sem atraso"],
  ["chrome.exe", "Gmail — Google Chrome", "Oi, tudo bem? Consegue confirmar o horário da entrega amanhã? Preciso organizar a equipe.", "oi tudo bem consegue confirmar o horário da entrega amanhã preciso organizar a equipe"],
  ["notion.exe", "Roadmap Q1 — Notion", "Prioridade do trimestre: reduzir a latência média de transcrição para menos de 400 milissegundos.", "prioridade do trimestre reduzir a latência média de transcrição para menos de 400 milissegundos"],
  ["whatsapp.exe", "WhatsApp", "Chego em 15 minutos, pode ir pedindo o café.", "chego em 15 minutos pode ir pedindo o café"],
  ["slack.exe", "Slack | Carlos", "Fechado! Vou revisar o PR agora e te aviso se tiver alguma coisa.", "fechado vou revisar o PR agora e te aviso se tiver alguma coisa"],
  ["code.exe", "README.md — flowz", "Segure Ctrl + Windows, fale e solte. O texto aparece onde o cursor estiver.", "segure control windows fale e solte o texto aparece onde o cursor estiver"],
  ["chrome.exe", "ChatGPT — Google Chrome", "Me explique a diferença entre WASAPI em modo compartilhado e exclusivo, com exemplos de latência.", "me explique a diferença entre wasapi em modo compartilhado e exclusivo com exemplos de latência"],
  ["outlook.exe", "Nova mensagem", "Bom dia a todos. A reunião de planejamento foi movida para quinta-feira às 14h.", "bom dia a todos a reunião de planejamento foi movida para quinta-feira às 14h"],
  ["teams.exe", "Microsoft Teams", "Pode compartilhar a tela? Acho que o problema está na configuração do proxy.", "pode compartilhar a tela acho que o problema tá na configuração do proxy"],
  [null, "", "Lembrar de comprar pilhas para o mouse.", "lembrar de comprar pilhas pro mouse"],
];

function words(text: string) {
  return text.trim().split(/\s+/).filter(Boolean).length;
}

let history: HistoryEntry[] = params.has("empty")
  ? []
  : samples.map(([app, title, text, raw], i) => {
      const ts = Date.now() - i * (i < 4 ? 1_900_000 : 9_500_000) - 600_000;
      return {
        id: `h${i}`,
        timestamp: ts,
        text,
        rawText: raw,
        durationMs: 2200 + ((i * 1733) % 9000),
        latencyMs: 280 + ((i * 97) % 260),
        app,
        appTitle: title || null,
        provider: "groq",
        model: "whisper-large-v3-turbo",
        enhanced: i % 3 !== 2,
        words: words(text),
      };
    });

let engine: EngineState = { phase: "idle", handsFree: false, message: null, text: null, app: null };

function setEngine(next: Partial<EngineState>) {
  engine = { ...engine, ...next };
  emit("engine-state", engine);
}

function stats(): Stats {
  const empty = history.length === 0;
  const daily = Array.from({ length: 14 }, (_, i) => {
    const d = new Date(Date.now() - (13 - i) * DAY);
    const seed = [320, 410, 120, 0, 0, 560, 610, 480, 702, 390, 90, 0, 820, 455][i];
    return { day: d.toISOString().slice(0, 10), words: empty ? 0 : seed };
  });
  const apps = new Map<string, number>();
  history.forEach((h) => h.app && apps.set(h.app, (apps.get(h.app) ?? 0) + h.words * 37));
  return {
    totalWords: empty ? 0 : 48_213,
    totalSessions: empty ? 0 : 1_284,
    wordsToday: daily[13].words,
    wordsThisWeek: daily.slice(7).reduce((a, b) => a + b.words, 0),
    minutesSaved: empty ? 0 : 912,
    averageLatencyMs: empty ? 0 : 384,
    daily,
    topApps: [...apps.entries()]
      .map(([app, w]) => ({ app, words: w }))
      .sort((a, b) => b.words - a.words)
      .slice(0, 5),
  };
}

let micTimer: number | undefined;
let captureTimer: number | undefined;

const delay = (ms: number) => new Promise((r) => setTimeout(r, ms));

export async function mockInvoke(cmd: string, args: Record<string, unknown>): Promise<unknown> {
  await delay(cmd === "test_provider" ? 650 : 40);
  switch (cmd) {
    case "get_settings":
      return structuredClone(settings);
    case "save_settings": {
      Object.assign(settings, structuredClone(args.settings as Settings));
      emit("settings-updated", structuredClone(settings));
      return structuredClone(settings);
    }
    case "get_secret_status":
      return { ...secrets };
    case "set_api_key": {
      const key = String(args.key);
      const provider = args.provider as keyof SecretStatus;
      secrets[provider] = key.length > 8 ? `${key.slice(0, 4)}…${key.slice(-4)}` : "••••";
      return { ...secrets };
    }
    case "delete_api_key":
      secrets[args.provider as keyof SecretStatus] = null;
      return { ...secrets };
    case "test_provider": {
      const provider = args.provider as keyof SecretStatus;
      if (!secrets[provider]) throw "Nenhuma chave salva para este provedor.";
      return { latencyMs: 180 + Math.round(Math.random() * 120) };
    }
    case "list_input_devices":
      return devices;
    case "start_mic_test": {
      window.clearInterval(micTimer);
      let t = 0;
      micTimer = window.setInterval(() => {
        t += 1;
        const speech = Math.abs(Math.sin(t / 7)) * 0.7 + Math.random() * 0.25;
        emit("mic-level", Math.min(1, speech * (t % 40 < 28 ? 1 : 0.08)));
      }, 33);
      return null;
    }
    case "stop_mic_test":
      window.clearInterval(micTimer);
      emit("mic-level", 0);
      return null;
    case "play_test_sound":
      return null;
    case "get_history": {
      const q = String(args.query ?? "").toLowerCase();
      const limit = Number(args.limit ?? 50);
      const offset = Number(args.offset ?? 0);
      return history
        .filter((h) => !q || h.text.toLowerCase().includes(q) || (h.app ?? "").includes(q))
        .slice(offset, offset + limit);
    }
    case "delete_history_entry":
      history = history.filter((h) => h.id !== args.id);
      emit("history-updated", null);
      return null;
    case "clear_history":
      history = [];
      emit("history-updated", null);
      return null;
    case "get_stats":
      return stats();
    case "get_engine_state":
      return { ...engine };
    case "set_paused":
      setEngine({ phase: args.paused ? "paused" : "idle" });
      return { ...engine };
    case "start_hotkey_capture": {
      window.clearTimeout(captureTimer);
      const steps: number[][] = [[0x11], [0x11, 0x10], [0x11, 0x10, 0x20]];
      steps.forEach((keys, i) => {
        captureTimer = window.setTimeout(() => emit("hotkey-capture", { keys, done: false }), 500 + i * 450);
      });
      captureTimer = window.setTimeout(
        () => emit("hotkey-capture", { keys: [0x11, 0x10, 0x20], done: true }),
        500 + steps.length * 450,
      );
      return null;
    }
    case "cancel_hotkey_capture":
      window.clearTimeout(captureTimer);
      return null;
    case "copy_text":
      await navigator.clipboard?.writeText(String(args.text)).catch(() => {});
      return null;
    case "open_log_folder":
      return null;
    case "get_app_info":
      return {
        version: "2.0.0",
        dataDir: "C:\\Users\\voce\\AppData\\Roaming\\app.flowz.desktop",
        logDir: "C:\\Users\\voce\\AppData\\Local\\app.flowz.desktop\\logs",
        migratedFromV1: true,
      };
    default:
      throw `mock: unknown command ${cmd}`;
  }
}

/** Overlay demo: cycles through every engine state with a fake audio level. */
export function startOverlayDemo() {
  const seq: [Partial<EngineState>, number][] = [
    [{ phase: "recording", handsFree: false, text: null, message: null, app: "slack.exe" }, 3200],
    [{ phase: "processing" }, 1400],
    [{ phase: "done", text: "Pessoal, subi a nova versão em staging." }, 1600],
    [{ phase: "idle" }, 900],
    [{ phase: "recording", handsFree: true }, 3600],
    [{ phase: "processing", handsFree: false }, 1200],
    [{ phase: "empty" }, 1600],
    [{ phase: "idle" }, 700],
    [{ phase: "recording" }, 1500],
    [{ phase: "cancelled" }, 1300],
    [{ phase: "idle" }, 700],
    [{ phase: "error", message: "Chave de API inválida (401)." }, 2400],
    [{ phase: "paused", message: null }, 1800],
    [{ phase: "idle" }, 900],
  ];
  let t = 0;
  window.setInterval(() => {
    t += 1;
    if (engine.phase === "recording") {
      const v = Math.abs(Math.sin(t / 5)) * 0.6 + Math.random() * 0.35;
      emit("audio-level", Math.min(1, t % 30 < 22 ? v : v * 0.1));
    }
  }, 33);
  const step = (i: number) => {
    const [state, ms] = seq[i % seq.length];
    setEngine(state);
    window.setTimeout(() => step(i + 1), ms);
  };
  step(0);
}

/** Static overlay state for screenshots: ?state=recording|processing|done|... */
export function setOverlayMockState(phase: EngineState["phase"], handsFree = false) {
  setEngine({
    phase,
    handsFree,
    text: phase === "done" ? "Pessoal, subi a nova versão em staging." : null,
    message: phase === "error" ? "Chave de API inválida (401)." : null,
  });
  if (phase === "recording") {
    let t = 0;
    window.setInterval(() => {
      t += 1;
      emit("audio-level", Math.min(1, Math.abs(Math.sin(t / 5)) * 0.6 + Math.random() * 0.35));
    }, 33);
  }
}

export function mockSettingsSnapshot(): Settings {
  return structuredClone(settings);
}
