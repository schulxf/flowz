import { StrictMode, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import { Check, CircleSlash, MicOff, Pause, TriangleAlert, X } from "lucide-react";
import "../styles/tokens.css";
import "./overlay.css";
import { invoke, isTauri, listen } from "../lib/ipc";
import { makeT } from "../lib/i18n";
import type { EnginePhase, EngineState, OverlayPosition, UiLanguage } from "../lib/types";

const BARS = 22;

function Overlay() {
  const [state, setState] = useState<EngineState>({ phase: "idle", handsFree: false, message: null, text: null, app: null });
  const [lang, setLang] = useState<UiLanguage>("pt-BR");
  const [position, setPosition] = useState<OverlayPosition>("bottom");
  const t = useMemo(() => makeT(lang), [lang]);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    void invoke("get_settings").then((s) => {
      setLang(s.uiLanguage);
      setPosition((params.get("pos") as OverlayPosition) ?? s.overlay.position);
    });
    void invoke("get_engine_state").then(setState);
    const subs = [
      listen("engine-state", setState),
      listen("settings-updated", (s) => {
        setLang(s.uiLanguage);
        setPosition(s.overlay.position);
      }),
    ];
    if (!isTauri) {
      void import("../lib/mock").then((m) => {
        const st = params.get("state") as EnginePhase | null;
        if (params.has("demo")) m.startOverlayDemo();
        else if (st) m.setOverlayMockState(st, params.has("handsfree"));
      });
    }
    return () => {
      subs.forEach((p) => p.then((f) => f()));
    };
  }, []);

  // Keep the last visible state around while fading out, so content doesn't blank mid-transition.
  const [shown, setShown] = useState(state);
  useEffect(() => {
    if (state.phase !== "idle") setShown(state);
  }, [state]);
  const visible = state.phase !== "idle";

  return (
    <div className={`ov-stage pos-${position}`}>
      <Pill state={shown} visible={visible} t={t} />
      <div className={`ov-hint ${visible && shown.phase === "recording" && shown.handsFree ? "is-visible" : ""}`} aria-hidden={!shown.handsFree}>
        {t("overlay.handsFreeHint")}
      </div>
    </div>
  );
}

function Pill({ state, visible, t }: { state: EngineState; visible: boolean; t: ReturnType<typeof makeT> }) {
  const contentRef = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState<number | undefined>(undefined);

  useLayoutEffect(() => {
    const el = contentRef.current;
    if (!el) return;
    const measure = () => setWidth(Math.ceil(el.scrollWidth));
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [state.phase, state.handsFree, state.message]);

  const tone = toneOf(state.phase);

  return (
    <div
      className={`pill tone-${tone} ${visible ? "is-visible" : ""} phase-${state.phase}`}
      style={{ width: width ? width + 2 : undefined }}
      role="status"
      aria-live="polite"
    >
      <div className="pill-content" ref={contentRef} key={`${state.phase}-${state.handsFree}`}>
        {state.phase === "recording" && <Recording handsFree={state.handsFree} t={t} />}
        {state.phase === "processing" && (
          <>
            <span className="ov-spinner" aria-hidden="true" />
            <span className="pill-label shimmer">{t("overlay.processing")}</span>
          </>
        )}
        {state.phase === "done" && (
          <>
            <span className="ov-icon ov-ok">
              <Check size={13} strokeWidth={3} />
            </span>
            <span className="pill-label">{t("overlay.done")}</span>
          </>
        )}
        {state.phase === "empty" && (
          <>
            <span className="ov-icon ov-warn">
              <MicOff size={12} strokeWidth={2.4} />
            </span>
            <span className="pill-label">{t("overlay.empty")}</span>
          </>
        )}
        {state.phase === "cancelled" && (
          <>
            <span className="ov-icon ov-muted">
              <X size={12} strokeWidth={2.8} />
            </span>
            <span className="pill-label">{t("overlay.cancelled")}</span>
          </>
        )}
        {state.phase === "error" && (
          <>
            <span className="ov-icon ov-bad">
              <TriangleAlert size={12} strokeWidth={2.4} />
            </span>
            <span className="pill-label pill-error">{state.message || t("overlay.error")}</span>
          </>
        )}
        {state.phase === "paused" && (
          <>
            <span className="ov-icon ov-warn">
              <Pause size={11} strokeWidth={3} fill="currentColor" />
            </span>
            <span className="pill-label">{t("overlay.paused")}</span>
          </>
        )}
        {state.phase === "idle" && (
          <span className="ov-icon ov-muted">
            <CircleSlash size={12} />
          </span>
        )}
      </div>
    </div>
  );
}

function toneOf(p: EnginePhase): string {
  switch (p) {
    case "recording":
      return "rec";
    case "processing":
      return "busy";
    case "done":
      return "ok";
    case "error":
      return "bad";
    case "empty":
    case "paused":
      return "warn";
    default:
      return "muted";
  }
}

function Recording({ handsFree, t }: { handsFree: boolean; t: ReturnType<typeof makeT> }) {
  const barsRef = useRef<HTMLDivElement>(null);
  const timerRef = useRef<HTMLSpanElement>(null);
  const dotRef = useRef<HTMLSpanElement>(null);

  // Drive the waveform imperatively at display rate: no React re-render per frame.
  useEffect(() => {
    const history = new Float32Array(BARS);
    const shown = new Float32Array(BARS);
    let target = 0;
    let level = 0;
    let lastPush = 0;
    const started = performance.now();
    const un = listen("audio-level", (v) => {
      target = Math.max(0, Math.min(1, v));
    });

    let frame = 0;
    const tick = (now: number) => {
      level += (target - level) * (target > level ? 0.5 : 0.15);
      if (now - lastPush > 45) {
        history.copyWithin(0, 1);
        history[BARS - 1] = level;
        lastPush = now;
      }
      const bars = barsRef.current?.children;
      if (bars) {
        for (let i = 0; i < BARS; i++) {
          // Gentle center emphasis so the shape reads as a voice, not a meter.
          const center = 1 - Math.abs(i - (BARS - 1) / 2) / BARS;
          const want = 0.12 + Math.min(1, history[i] * (0.75 + center * 0.6)) * 0.88;
          shown[i] += (want - shown[i]) * 0.35;
          (bars[i] as HTMLElement).style.transform = `scaleY(${shown[i].toFixed(3)})`;
        }
      }
      if (dotRef.current) dotRef.current.style.transform = `scale(${(1 + level * 0.5).toFixed(3)})`;
      if (timerRef.current) {
        const s = Math.floor((now - started) / 1000);
        timerRef.current.textContent = `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
      }
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(frame);
      un.then((f) => f());
    };
  }, []);

  return (
    <>
      <span className="rec-dot-wrap" aria-hidden="true">
        <span className="rec-dot" ref={dotRef} />
      </span>
      <div className="wave" ref={barsRef} aria-hidden="true">
        {Array.from({ length: BARS }, (_, i) => (
          <span key={i} />
        ))}
      </div>
      <span className="rec-timer" ref={timerRef}>
        0:00
      </span>
      <span className="sr-only">{t("overlay.listening")}</span>
      {handsFree && <span className="pill-tag">{t("overlay.handsFree")}</span>}
    </>
  );
}

createRoot(document.getElementById("overlay-root")!).render(
  <StrictMode>
    <Overlay />
  </StrictMode>,
);
