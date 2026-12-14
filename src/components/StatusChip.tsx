import { Pause, Play } from "lucide-react";
import { invoke } from "../lib/ipc";
import { useT, type I18nKey } from "../lib/i18n";
import { useStore } from "../lib/store";
import type { EnginePhase } from "../lib/types";

const LABEL: Record<EnginePhase, I18nKey> = {
  idle: "status.ready",
  done: "status.ready",
  empty: "status.ready",
  cancelled: "status.ready",
  recording: "status.recording",
  processing: "status.processing",
  paused: "status.paused",
  error: "status.error",
};

export function StatusChip() {
  const t = useT();
  const { engine } = useStore();
  const paused = engine.phase === "paused";
  const tone =
    engine.phase === "recording"
      ? "rec"
      : engine.phase === "processing"
        ? "busy"
        : paused
          ? "paused"
          : engine.phase === "error"
            ? "bad"
            : "ok";

  return (
    <div className={`status-chip tone-${tone}`}>
      <span className="status-dot" aria-hidden="true" />
      <span className="status-label" aria-live="polite">
        {t(LABEL[engine.phase])}
      </span>
      <button
        className="status-toggle"
        aria-label={paused ? t("status.resume") : t("status.pause")}
        title={paused ? t("status.resume") : t("status.pause")}
        onClick={() => void invoke("set_paused", { paused: !paused })}
        disabled={engine.phase === "recording" || engine.phase === "processing"}
      >
        {paused ? <Play size={13} fill="currentColor" /> : <Pause size={13} fill="currentColor" />}
      </button>
    </div>
  );
}
