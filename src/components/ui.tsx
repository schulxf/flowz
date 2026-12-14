// Flowz UI primitives — Neon Crepúsculo.
import {
  forwardRef,
  useEffect,
  useRef,
  useState,
  type ButtonHTMLAttributes,
  type CSSProperties,
  type KeyboardEvent,
  type ReactNode,
  type RefObject,
  type SelectHTMLAttributes,
} from "react";
import { Check, ChevronDown, Copy, LoaderCircle } from "lucide-react";
import { comboKeys, useT } from "../lib/i18n";
import { invoke, listen } from "../lib/ipc";
import { MARK_D, fit, liveTube, paint, parts, restD } from "./tube";

// ---------------------------------------------------------------------------
// The tube
// ---------------------------------------------------------------------------

/** Glow filters used by every tube; render once per document. */
export function GlowDefs() {
  return (
    <svg className="svg-defs" aria-hidden="true" focusable="false">
      <defs>
        <filter id="f-glow-s" filterUnits="userSpaceOnUse" x="-200" y="-200" width="800" height="600">
          <feGaussianBlur stdDeviation="1.6" />
        </filter>
        <filter id="f-glow" filterUnits="userSpaceOnUse" x="-200" y="-200" width="3200" height="1000">
          <feGaussianBlur stdDeviation="3.2" />
        </filter>
        <filter id="f-glow-l" filterUnits="userSpaceOnUse" x="-200" y="-200" width="3200" height="1000">
          <feGaussianBlur stdDeviation="6" />
        </filter>
      </defs>
    </svg>
  );
}

/** The Flowz mark: the tube at rest. */
export function Mark({ className = "" }: { className?: string }) {
  return (
    <svg className={`tube mark ${className}`} viewBox="0 0 32 20" aria-hidden="true">
      <path className="tube-glow" d={MARK_D} />
      <path className="tube-core" d={MARK_D} />
      <path className="tube-hot" d={MARK_D} />
    </svg>
  );
}

export const TubeSvg = forwardRef<SVGSVGElement, { className?: string; hot?: boolean }>(function TubeSvg(
  { className = "", hot = true },
  ref,
) {
  return (
    <svg ref={ref} className={`tube ${className}`} aria-hidden="true">
      <path className="tube-glow" />
      <path className="tube-core" />
      {hot && <path className="tube-hot" />}
    </svg>
  );
});

/** A tube resting in its calm wave, redrawn on resize. */
export function RestTube({ className = "" }: { className?: string }) {
  const ref = useRef<SVGSVGElement>(null);
  useEffect(() => {
    const svg = ref.current;
    if (!svg) return;
    const draw = () => {
      const [w, h] = fit(svg);
      if (w) paint(parts(svg), restD(w, h));
    };
    draw();
    const ro = new ResizeObserver(draw);
    ro.observe(svg);
    return () => ro.disconnect();
  }, []);
  return <TubeSvg ref={ref} className={className} />;
}

/** Keep the latest value of a 0..1 level event in a ref (no re-render per sample). */
export function useLevelRef(event: "mic-level" | "audio-level", active: boolean): RefObject<number> {
  const level = useRef(0);
  useEffect(() => {
    level.current = 0;
    if (!active) return;
    const un = listen(event, (v) => {
      level.current = Math.max(0, Math.min(1, v));
    });
    return () => {
      un.then((f) => f());
    };
  }, [event, active]);
  return level;
}

/** Drive a tube from a level ref at display rate while mounted. */
export function useLiveTube(svgRef: RefObject<SVGSVGElement | null>, level: RefObject<number>, on: boolean, gain = 0.42) {
  useEffect(() => {
    const svg = svgRef.current;
    if (!svg) return;
    const tube = liveTube(svg, gain);
    let smooth = 0;
    let frame = 0;
    const tick = (now: number) => {
      const target = level.current ?? 0;
      smooth += (target - smooth) * (target > smooth ? 0.4 : 0.12);
      tube.frame(now, smooth, on);
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [svgRef, level, on, gain]);
}

// ---------------------------------------------------------------------------
// Buttons
// ---------------------------------------------------------------------------

type ButtonVariant = "default" | "lit" | "warn" | "ghost" | "danger";

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: "sm" | "md" | "lg";
  icon?: ReactNode;
  iconRight?: ReactNode;
  loading?: boolean;
}

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  { variant = "default", size = "md", icon, iconRight, loading, children, className = "", disabled, type = "button", ...rest },
  ref,
) {
  const v = variant === "default" ? "" : `btn-${variant === "danger" ? "ghost btn-danger" : variant}`;
  const s = size === "md" ? "" : `btn-${size}`;
  return (
    <button ref={ref} type={type} className={`btn ${v} ${s} ${className}`} disabled={disabled || loading} {...rest}>
      {loading ? <LoaderCircle className="ic spin" /> : icon}
      {children !== undefined && children !== null && <span>{children}</span>}
      {iconRight}
    </button>
  );
});

export function CopyBtn({ text, size = "sm" }: { text: string; size?: "sm" | "md" }) {
  const t = useT();
  const [copied, setCopied] = useState(false);
  const timer = useRef<number | undefined>(undefined);
  useEffect(() => () => window.clearTimeout(timer.current), []);
  const onCopy = async () => {
    await invoke("copy_text", { text });
    setCopied(true);
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setCopied(false), 1400);
  };
  return (
    <Button
      variant="ghost"
      size={size}
      className={copied ? "is-ok" : ""}
      icon={copied ? <Check className="ic" /> : <Copy className="ic" />}
      onClick={onCopy}
    >
      {copied ? t("common.copied") : t("common.copy")}
    </Button>
  );
}

// ---------------------------------------------------------------------------
// Form controls
// ---------------------------------------------------------------------------

export function Switch({
  checked,
  onChange,
  label,
  disabled,
}: {
  checked: boolean;
  onChange: (v: boolean) => void;
  label: string;
  disabled?: boolean;
}) {
  const ref = useRef<HTMLButtonElement>(null);
  return (
    <button
      ref={ref}
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      className="switch"
      onClick={() => {
        const el = ref.current;
        if (el && !checked) {
          el.classList.remove("just-lit");
          void el.offsetWidth;
          el.classList.add("just-lit");
        }
        onChange(!checked);
      }}
    />
  );
}

function arrowNav<T>(e: KeyboardEvent, values: T[], current: T, onChange: (v: T) => void, root: HTMLElement | null) {
  const keys = ["ArrowRight", "ArrowDown", "ArrowLeft", "ArrowUp"];
  if (!keys.includes(e.key)) return;
  e.preventDefault();
  const idx = Math.max(0, values.indexOf(current));
  const fwd = e.key === "ArrowRight" || e.key === "ArrowDown";
  const next = (idx + (fwd ? 1 : values.length - 1)) % values.length;
  onChange(values[next]);
  const btns = root?.querySelectorAll<HTMLButtonElement>("[role=radio]");
  btns?.[next]?.focus();
}

export interface SegOption<T extends string> {
  value: T;
  label: ReactNode;
}

export function Seg<T extends string>({
  value,
  options,
  onChange,
  label,
  mono = false,
}: {
  value: T;
  options: SegOption<T>[];
  onChange: (v: T) => void;
  label: string;
  mono?: boolean;
}) {
  const ref = useRef<HTMLDivElement>(null);
  return (
    <div
      ref={ref}
      className="seg"
      role="radiogroup"
      aria-label={label}
      onKeyDown={(e) =>
        arrowNav(
          e,
          options.map((o) => o.value),
          value,
          onChange,
          ref.current,
        )
      }
    >
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          role="radio"
          aria-checked={o.value === value}
          tabIndex={o.value === value ? 0 : -1}
          className={`seg-btn ${mono ? "mono" : ""}`}
          onClick={() => onChange(o.value)}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

export interface ChoiceOption<T extends string> {
  value: T;
  name: ReactNode;
  desc?: ReactNode;
  tag?: ReactNode;
}

export function Choices<T extends string>({
  value,
  options,
  onChange,
  label,
  disabled,
}: {
  value: T;
  options: ChoiceOption<T>[];
  onChange: (v: T) => void;
  label: string;
  disabled?: boolean;
}) {
  const ref = useRef<HTMLDivElement>(null);
  return (
    <div
      ref={ref}
      className="choices"
      role="radiogroup"
      aria-label={label}
      onKeyDown={(e) =>
        arrowNav(
          e,
          options.map((o) => o.value),
          value,
          onChange,
          ref.current,
        )
      }
    >
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          role="radio"
          aria-checked={o.value === value}
          tabIndex={o.value === value ? 0 : -1}
          className="choice"
          disabled={disabled}
          onClick={() => onChange(o.value)}
        >
          <span className="choice-dot" />
          <span>
            <span className="choice-name">{o.name}</span>
            {o.desc && <span className="choice-desc">{o.desc}</span>}
          </span>
          {o.tag ? <span className="tag">{o.tag}</span> : <span />}
        </button>
      ))}
    </div>
  );
}

export function Select({ children, className = "", mono = false, ...rest }: SelectHTMLAttributes<HTMLSelectElement> & { mono?: boolean }) {
  return (
    <span className={`select ${mono ? "mono" : ""} ${className}`}>
      <select {...rest}>{children}</select>
      <ChevronDown className="ic" aria-hidden="true" />
    </span>
  );
}

export function Range({
  value,
  min,
  max,
  step = 1,
  onChange,
  label,
  format,
  disabled,
}: {
  value: number;
  min: number;
  max: number;
  step?: number;
  onChange: (v: number) => void;
  label: string;
  format: (v: number) => string;
  disabled?: boolean;
}) {
  const pct = ((value - min) / (max - min)) * 100;
  return (
    <>
      <input
        className="range"
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        disabled={disabled}
        aria-label={label}
        aria-valuetext={format(value)}
        onChange={(e) => onChange(Number(e.target.value))}
        style={{ "--p": `${pct}%` } as CSSProperties}
      />
      <output className="out">{format(value)}</output>
    </>
  );
}

// ---------------------------------------------------------------------------
// Keycaps
// ---------------------------------------------------------------------------

export function Caps({ keys, size = "md", live = false }: { keys: number[]; size?: "md" | "lg"; live?: boolean }) {
  const names = comboKeys(keys);
  return (
    <span className={`caps ${size === "lg" ? "caps-lg" : ""} ${live ? "is-live" : ""}`} aria-label={names.join(" + ")}>
      {names.map((k, i) => (
        <span key={`${k}-${i}`} className="caps">
          {i > 0 && <span className="kbd-plus">+</span>}
          <kbd className="kbd">{k}</kbd>
        </span>
      ))}
    </span>
  );
}

// ---------------------------------------------------------------------------
// Layout
// ---------------------------------------------------------------------------

/** A settings row: label + description on the left, control on the right (or below when `stack`). */
export function SetRow({
  label,
  desc,
  children,
  stack = false,
  htmlFor,
  dim = false,
}: {
  label: ReactNode;
  desc?: ReactNode;
  children?: ReactNode;
  stack?: boolean;
  htmlFor?: string;
  dim?: boolean;
}) {
  return (
    <div className={`set ${stack ? "set-stack" : ""} ${dim ? "is-dim" : ""}`}>
      <div>
        {htmlFor ? (
          <label className="set-label" htmlFor={htmlFor}>
            {label}
          </label>
        ) : (
          <div className="set-label">{label}</div>
        )}
        {desc && <div className="set-desc">{desc}</div>}
      </div>
      {children}
    </div>
  );
}

export function appDisplayName(exe: string | null, fallback: string): string {
  if (!exe) return fallback;
  const base = exe.replace(/\.exe$/i, "");
  const known: Record<string, string> = {
    slack: "Slack",
    chrome: "Chrome",
    msedge: "Edge",
    firefox: "Firefox",
    code: "VS Code",
    outlook: "Outlook",
    olk: "Outlook",
    teams: "Teams",
    "ms-teams": "Teams",
    notion: "Notion",
    whatsapp: "WhatsApp",
    discord: "Discord",
    winword: "Word",
    excel: "Excel",
    powerpnt: "PowerPoint",
    windowsterminal: "Terminal",
    notepad: "Bloco de Notas",
    obsidian: "Obsidian",
    figma: "Figma",
    cursor: "Cursor",
    telegram: "Telegram",
    flowz: "Flowz",
  };
  return known[base.toLowerCase()] ?? base.charAt(0).toUpperCase() + base.slice(1);
}
