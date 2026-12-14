import { useEffect, useRef, useState } from "react";
import { Check, Copy as Restore, Minus, Pause, Play, Square, X } from "lucide-react";
import { invoke, isTauri, windowControls } from "../lib/ipc";
import { useT, type I18nKey } from "../lib/i18n";
import { useStore } from "../lib/store";
import type { EnginePhase } from "../lib/types";
import { Mark } from "./ui";

const STATUS: Record<EnginePhase, I18nKey> = {
  idle: "status.ready",
  done: "status.ready",
  empty: "status.ready",
  cancelled: "status.ready",
  recording: "status.recording",
  processing: "status.processing",
  paused: "status.paused",
  error: "status.error",
};

export function Titlebar({ showStatus = true }: { showStatus?: boolean }) {
  const t = useT();
  const { engine, saveStatus } = useStore();
  const [maximized, setMaximized] = useState(false);
  const paused = engine.phase === "paused";
  const busy = engine.phase === "recording" || engine.phase === "processing";

  useEffect(() => {
    void windowControls.isMaximized().then(setMaximized);
    const un = windowControls.onResized(() => void windowControls.isMaximized().then(setMaximized));
    return () => {
      un.then((f) => f());
    };
  }, []);

  // "Salvo" lights up briefly after every autosave, then fades.
  const [savedOn, setSavedOn] = useState(false);
  const fade = useRef<number | undefined>(undefined);
  useEffect(() => {
    if (saveStatus === "saved") {
      setSavedOn(true);
      window.clearTimeout(fade.current);
      fade.current = window.setTimeout(() => setSavedOn(false), 1400);
    }
    return () => window.clearTimeout(fade.current);
  }, [saveStatus]);

  const dot = engine.phase === "recording" ? "is-rec" : paused ? "is-off" : "";

  return (
    <header className="tb" data-tauri-drag-region>
      <div className="tb-brand" data-tauri-drag-region>
        <Mark />
        <span data-tauri-drag-region>Flowz</span>
        {!isTauri && !new URLSearchParams(location.search).has("shot") && <span className="tb-mock">preview</span>}
      </div>
      <div className="tb-drag" data-tauri-drag-region />

      <span
        className={`tb-saved ${savedOn ? "is-on is-saved" : ""} ${saveStatus === "error" ? "is-error" : ""}`}
        role="status"
        aria-live="polite"
      >
        {saveStatus === "error" ? (
          t("settings.saveError")
        ) : (
          <>
            <Check className="ic" /> {t("settings.saved")}
          </>
        )}
      </span>

      {showStatus && (
        <div className="tb-status micro">
          <span className={`dot ${dot}`} aria-hidden="true" />
          <span aria-live="polite">{t(STATUS[engine.phase])}</span>
          <button
            className="tb-pause"
            aria-label={paused ? t("status.resume") : t("status.pause")}
            title={paused ? t("status.resume") : t("status.pause")}
            disabled={busy}
            onClick={() => void invoke("set_paused", { paused: !paused })}
          >
            {paused ? <Play className="ic" /> : <Pause className="ic" />}
          </button>
        </div>
      )}

      <button className="tb-ctl" aria-label={t("window.minimize")} title={t("window.minimize")} onClick={() => windowControls.minimize()}>
        <Minus className="ic" strokeWidth={1.25} />
      </button>
      <button className="tb-ctl" aria-label={t("window.maximize")} title={t("window.maximize")} onClick={() => windowControls.toggleMaximize()}>
        {maximized ? <Restore className="ic" strokeWidth={1.25} /> : <Square className="ic" strokeWidth={1.25} />}
      </button>
      <button className="tb-ctl is-close" aria-label={t("window.close")} title={t("window.close")} onClick={() => windowControls.hide()}>
        <X className="ic" strokeWidth={1.25} />
      </button>
    </header>
  );
}
