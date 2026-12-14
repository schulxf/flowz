import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { errorMessage, invoke, listen } from "./ipc";
import type { EngineState, SecretStatus, Settings } from "./types";

export type SaveStatus = "idle" | "saving" | "saved" | "error";

interface Store {
  settings: Settings;
  /** Apply a change locally and persist it after a short debounce. */
  update: (mutate: (draft: Settings) => void) => void;
  saveStatus: SaveStatus;
  saveError: string | null;
  engine: EngineState;
  secrets: SecretStatus;
  setSecrets: (s: SecretStatus) => void;
  refreshSecrets: () => Promise<void>;
}

const StoreContext = createContext<Store | null>(null);

const SAVE_DELAY_MS = 450;

export function StoreProvider({
  initial,
  initialSecrets,
  initialEngine,
  children,
}: {
  initial: Settings;
  initialSecrets: SecretStatus;
  initialEngine: EngineState;
  children: ReactNode;
}) {
  const [settings, setSettings] = useState(initial);
  const [saveStatus, setSaveStatus] = useState<SaveStatus>("idle");
  const [saveError, setSaveError] = useState<string | null>(null);
  const [engine, setEngine] = useState(initialEngine);
  const [secrets, setSecrets] = useState(initialSecrets);
  const pending = useRef<Settings | null>(null);
  const timer = useRef<number | undefined>(undefined);
  const savedFade = useRef<number | undefined>(undefined);

  const flush = useCallback(async () => {
    const next = pending.current;
    if (!next) return;
    pending.current = null;
    setSaveStatus("saving");
    try {
      await invoke("save_settings", { settings: next });
      setSaveError(null);
      setSaveStatus("saved");
      window.clearTimeout(savedFade.current);
      savedFade.current = window.setTimeout(() => setSaveStatus("idle"), 1800);
    } catch (err) {
      setSaveError(errorMessage(err));
      setSaveStatus("error");
    }
  }, []);

  const update = useCallback(
    (mutate: (draft: Settings) => void) => {
      setSettings((prev) => {
        const draft = structuredClone(prev);
        mutate(draft);
        pending.current = draft;
        return draft;
      });
      window.clearTimeout(timer.current);
      timer.current = window.setTimeout(flush, SAVE_DELAY_MS);
    },
    [flush],
  );

  // Persist pending edits if the window is hidden/closed mid-debounce.
  useEffect(() => {
    const onHide = () => {
      if (document.visibilityState === "hidden") {
        window.clearTimeout(timer.current);
        void flush();
      }
    };
    document.addEventListener("visibilitychange", onHide);
    return () => document.removeEventListener("visibilitychange", onHide);
  }, [flush]);

  useEffect(() => {
    const subs = [
      listen("engine-state", setEngine),
      // Settings changed elsewhere (tray, migration); ignore while we have local edits pending.
      listen("settings-updated", (s) => {
        if (!pending.current) setSettings(s);
      }),
    ];
    return () => {
      subs.forEach((p) => p.then((un) => un()));
    };
  }, []);

  const refreshSecrets = useCallback(async () => {
    setSecrets(await invoke("get_secret_status"));
  }, []);

  const value = useMemo<Store>(
    () => ({ settings, update, saveStatus, saveError, engine, secrets, setSecrets, refreshSecrets }),
    [settings, update, saveStatus, saveError, engine, secrets, refreshSecrets],
  );

  return <StoreContext.Provider value={value}>{children}</StoreContext.Provider>;
}

export function useStore(): Store {
  const ctx = useContext(StoreContext);
  if (!ctx) throw new Error("useStore outside StoreProvider");
  return ctx;
}

/** Resolve "system" to the OS preference and keep it live. */
export function useResolvedTheme(theme: Settings["theme"]): "dark" | "light" {
  const query = "(prefers-color-scheme: light)";
  const [systemLight, setSystemLight] = useState(() => window.matchMedia(query).matches);
  useEffect(() => {
    const mq = window.matchMedia(query);
    const on = () => setSystemLight(mq.matches);
    mq.addEventListener("change", on);
    return () => mq.removeEventListener("change", on);
  }, []);
  if (theme === "system") return systemLight ? "light" : "dark";
  return theme;
}
