import { StrictMode, useEffect, useMemo, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import { Check, Pause, TriangleAlert } from "lucide-react";
import "../styles/tokens.css";
import "../styles/components.css";
import "./overlay.css";
import { invoke, isTauri, listen } from "../lib/ipc";
import { makeT, type TFunction } from "../lib/i18n";
import type { EnginePhase, EngineState, OverlayPosition, UiLanguage } from "../lib/types";
import { GlowDefs, appDisplayName } from "../components/ui";
import { brokenD, fit, flicker, paint, parts, reducedMotion, smooth, wavePts } from "../components/tube";

const IDLE: EngineState = { phase: "idle", handsFree: false, message: null, text: null, app: null };

function Overlay() {
  const [state, setState] = useState<EngineState>(IDLE);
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

  // Keep the last visible state while fading out, so the pill does not blank mid-transition.
  const [shown, setShown] = useState(state);
  useEffect(() => {
    if (state.phase !== "idle") setShown(state);
  }, [state]);
  const visible = state.phase !== "idle";
  const handsFree = visible && shown.phase === "recording" && shown.handsFree;

  return (
    <div className={`ov-stage pos-${position}`}>
      <GlowDefs />
      <Pill state={shown} visible={visible} t={t} />
      <span className={`pill-hint ${handsFree ? "" : "is-hidden"}`} aria-hidden={!handsFree}>
        {t("overlay.handsFreeHint")}
      </span>
    </div>
  );
}

function label(state: EngineState, t: TFunction): string {
  switch (state.phase) {
    case "processing":
      return t("overlay.processing");
    case "done":
      return state.app ? t("overlay.doneIn", { app: appDisplayName(state.app, "") }) : t("overlay.done");
    case "empty":
      return t("overlay.empty");
    case "cancelled":
      return t("overlay.cancelled");
    case "error":
      return state.message || t("overlay.error");
    case "paused":
      return t("overlay.paused");
    default:
      return "";
  }
}

function Pill({ state, visible, t }: { state: EngineState; visible: boolean; t: TFunction }) {
  const pillRef = useRef<HTMLDivElement>(null);
  const tubeRef = useRef<SVGSVGElement>(null);
  const timerRef = useRef<HTMLSpanElement>(null);
  const textRef = useRef<HTMLSpanElement>(null);
  const level = useRef(0);
  const phaseRef = useRef<EnginePhase>(state.phase);
  const visibleRef = useRef(visible);
  const startedRef = useRef(performance.now());
  phaseRef.current = state.phase;
  visibleRef.current = visible;

  // The timer restarts whenever a new recording begins (even straight after "done").
  useEffect(() => {
    if (visible && state.phase === "recording") startedRef.current = performance.now();
  }, [state.phase, visible]);

  // Live input level (0..1, ~30 Hz) from the core.
  useEffect(() => {
    const un = listen("audio-level", (v) => {
      level.current = Math.max(0, Math.min(1, v));
    });
    return () => {
      un.then((f) => f());
    };
  }, []);

  // State entry effects: flicker the tube on when recording starts; "done" straightens, then labels.
  const [done, setDone] = useState(false);
  useEffect(() => {
    setDone(false);
    if (!visible) return;
    if (state.phase === "recording" || state.phase === "error") {
      level.current = 0;
      flicker(tubeRef.current);
    }
    if (state.phase === "done") {
      const id = window.setTimeout(() => {
        setDone(true);
        flicker(pillRef.current?.querySelector(".lead-check"));
      }, 380);
      return () => window.clearTimeout(id);
    }
  }, [state.phase, visible]);

  // One animation loop while the pill is visible; it stops itself once hidden.
  useEffect(() => {
    if (!visible) return;
    const svg = tubeRef.current;
    const pill = pillRef.current;
    if (!svg || !pill) return;
    const p = parts(svg);
    const rm = reducedMotion();
    let amp = 0;
    let ph = 0;
    let mix = 1;
    let cyc = 2.2;
    let smoothLvl = 0;
    let last = 0;
    let jitter: [number, number] = [0, 0];
    let frame = 0;

    const tick = (now: number) => {
      const dt = last ? Math.min(0.05, (now - last) / 1000) : 0;
      last = now;
      const [w, h] = fit(svg);
      if (w) {
        const phase = phaseRef.current;
        let lvl = 0;
        let target = 0;
        let speed = 0;
        let tmix = 1;
        let tcyc = Math.max(1.6, w / 90);
        switch (phase) {
          case "recording": {
            const raw = level.current;
            smoothLvl += (raw - smoothLvl) * (raw > smoothLvl ? 0.45 : 0.14);
            lvl = smoothLvl;
            target = 2 + lvl * h * 0.6;
            speed = 6 + lvl * 6;
            tcyc = Math.max(2, w / 70);
            break;
          }
          case "processing":
            lvl = 0.16;
            target = h * 0.17;
            speed = 2.4;
            tmix = 0;
            tcyc = Math.max(1.2, w / 120);
            break;
          case "done":
            lvl = 0.12;
            speed = 2;
            break;
          case "paused":
            lvl = 0.04;
            target = -h * 0.16;
            tmix = 0;
            tcyc = 1.25;
            break;
          case "error":
            lvl = 0.35;
            break;
        }
        amp += (target - amp) * 0.2;
        mix += (tmix - mix) * 0.08;
        cyc += (tcyc - cyc) * 0.08;
        if (!rm) ph += dt * speed;
        if (phase === "error") {
          if (!rm && Math.random() < 0.35) jitter = [(Math.random() - 0.5) * 5, (Math.random() - 0.5) * 5];
          paint(p, brokenD(w, h, jitter));
        } else {
          paint(p, smooth(wavePts(w, h, amp, ph, mix, cyc)));
        }
        if (p.glow) {
          p.glow.style.opacity = (0.3 + lvl * 0.7).toFixed(3);
          p.glow.style.strokeWidth = (7 + lvl * 11).toFixed(2);
        }
        pill.style.setProperty("--lvl", lvl.toFixed(3));
        if (phase === "recording" && timerRef.current) {
          const s = Math.max(0, Math.floor((now - startedRef.current) / 1000));
          timerRef.current.textContent = `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
        }
      }
      if (visibleRef.current) frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [visible]);

  const text = label(state, t);

  return (
    <div
      ref={pillRef}
      className={`pill ${visible ? "" : "is-out"} ${state.handsFree ? "is-hands-free" : ""} ${done ? "is-done" : ""}`}
      data-state={state.phase}
      role="status"
      aria-live="polite"
    >
      <span className="pill-lead" aria-hidden="true">
        <span className="rec" />
        <span className="lead-dots" />
        <Check className="ic lead-check" />
        <TriangleAlert className="ic lead-alert" />
        <Pause className="ic lead-pause" />
      </span>
      <svg ref={tubeRef} className="tube pill-tube" aria-hidden="true">
        <path className="tube-glow" />
        <path className="tube-core" />
        <path className="tube-hot" />
      </svg>
      <span className="pill-tag">{t("overlay.handsFree")}</span>
      <span ref={textRef} className={`pill-text ${state.phase === "done" && !done ? "is-wait" : ""}`} title={text}>
        {text}
      </span>
      <span ref={timerRef} className="pill-timer">
        0:00
      </span>
      {state.phase === "recording" && <span className="sr-only">{t("overlay.listening")}</span>}
    </div>
  );
}

createRoot(document.getElementById("overlay-root")!).render(
  <StrictMode>
    <Overlay />
  </StrictMode>,
);
