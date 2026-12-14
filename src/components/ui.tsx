import {
  forwardRef,
  useEffect,
  useId,
  useRef,
  useState,
  type ButtonHTMLAttributes,
  type InputHTMLAttributes,
  type ReactNode,
  type SelectHTMLAttributes,
} from "react";
import { Check, Copy } from "lucide-react";
import { comboKeys, useT } from "../lib/i18n";
import { invoke } from "../lib/ipc";

// ---------------------------------------------------------------------------
// Brand
// ---------------------------------------------------------------------------

export function FlowzMark({ size = 20, strokeWidth = 9 }: { size?: number; strokeWidth?: number }) {
  const id = useId();
  return (
    <svg width={size} height={size} viewBox="12 18 76 64" aria-hidden="true" className="flowz-mark">
      <defs>
        <linearGradient id={id} x1="20" y1="26" x2="80" y2="74" gradientUnits="userSpaceOnUse">
          <stop offset="0" stopColor="#B9ECFF" />
          <stop offset="0.45" stopColor="#5CCBFF" />
          <stop offset="1" stopColor="#1E9BEF" />
        </linearGradient>
      </defs>
      <path
        d="M20 52 C 30 26, 42 26, 50 50 S 70 74, 80 48"
        fill="none"
        stroke={`url(#${id})`}
        strokeWidth={strokeWidth}
        strokeLinecap="round"
      />
    </svg>
  );
}

export function AppTile({ size = 30 }: { size?: number }) {
  return (
    <span className="app-tile" style={{ width: size, height: size }}>
      <FlowzMark size={size * 0.62} strokeWidth={10} />
    </span>
  );
}

// ---------------------------------------------------------------------------
// Buttons
// ---------------------------------------------------------------------------

type ButtonVariant = "primary" | "secondary" | "ghost" | "danger" | "danger-ghost";

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: "sm" | "md" | "lg";
  icon?: ReactNode;
  iconRight?: ReactNode;
  loading?: boolean;
}

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  { variant = "secondary", size = "md", icon, iconRight, loading, children, className = "", disabled, ...rest },
  ref,
) {
  return (
    <button
      ref={ref}
      className={`btn btn-${variant} btn-${size} ${className}`}
      disabled={disabled || loading}
      {...rest}
    >
      {loading ? <Spinner size={14} /> : icon}
      {children && <span>{children}</span>}
      {iconRight}
    </button>
  );
});

export function IconButton({
  label,
  children,
  className = "",
  ...rest
}: ButtonHTMLAttributes<HTMLButtonElement> & { label: string }) {
  return (
    <button className={`icon-btn ${className}`} aria-label={label} title={label} {...rest}>
      {children}
    </button>
  );
}

export function CopyButton({ text, compact = false }: { text: string; compact?: boolean }) {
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
  const label = copied ? t("common.copied") : t("common.copy");
  if (compact) {
    return (
      <IconButton label={label} onClick={onCopy} className={copied ? "is-ok" : ""}>
        {copied ? <Check size={15} /> : <Copy size={15} />}
      </IconButton>
    );
  }
  return (
    <Button size="sm" variant="ghost" onClick={onCopy} icon={copied ? <Check size={14} /> : <Copy size={14} />}>
      {label}
    </Button>
  );
}

export function Spinner({ size = 16 }: { size?: number }) {
  return (
    <svg className="spinner" width={size} height={size} viewBox="0 0 24 24" aria-hidden="true">
      <circle cx="12" cy="12" r="9" fill="none" stroke="currentColor" strokeOpacity="0.2" strokeWidth="3" />
      <path d="M21 12a9 9 0 0 0-9-9" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" />
    </svg>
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
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      className={`switch ${checked ? "is-on" : ""}`}
      onClick={() => onChange(!checked)}
    >
      <span className="switch-thumb" />
    </button>
  );
}

export interface SegmentOption<T extends string> {
  value: T;
  label: ReactNode;
  icon?: ReactNode;
}

export function Segmented<T extends string>({
  value,
  options,
  onChange,
  label,
  size = "md",
}: {
  value: T;
  options: SegmentOption<T>[];
  onChange: (v: T) => void;
  label: string;
  size?: "sm" | "md";
}) {
  const refs = useRef<(HTMLButtonElement | null)[]>([]);
  const idx = Math.max(
    0,
    options.findIndex((o) => o.value === value),
  );
  const onKey = (e: React.KeyboardEvent) => {
    if (e.key !== "ArrowRight" && e.key !== "ArrowLeft") return;
    e.preventDefault();
    const next = (idx + (e.key === "ArrowRight" ? 1 : options.length - 1)) % options.length;
    onChange(options[next].value);
    refs.current[next]?.focus();
  };
  return (
    <div
      className={`segmented segmented-${size}`}
      role="radiogroup"
      aria-label={label}
      onKeyDown={onKey}
      style={{ "--seg-count": options.length, "--seg-index": idx } as React.CSSProperties}
    >
      <span className="segmented-indicator" aria-hidden="true" />
      {options.map((o, i) => (
        <button
          key={o.value}
          ref={(el) => {
            refs.current[i] = el;
          }}
          type="button"
          role="radio"
          aria-checked={o.value === value}
          tabIndex={o.value === value ? 0 : -1}
          className={`segmented-item ${o.value === value ? "is-active" : ""}`}
          onClick={() => onChange(o.value)}
        >
          {o.icon}
          {o.label}
        </button>
      ))}
    </div>
  );
}

export const TextInput = forwardRef<
  HTMLInputElement,
  InputHTMLAttributes<HTMLInputElement> & { icon?: ReactNode; mono?: boolean; trailing?: ReactNode }
>(function TextInput({ icon, mono, trailing, className = "", ...rest }, ref) {
  return (
    <div className={`input ${icon ? "has-icon" : ""} ${className}`}>
      {icon && <span className="input-icon">{icon}</span>}
      <input ref={ref} className={mono ? "mono" : ""} spellCheck={false} {...rest} />
      {trailing && <span className="input-trailing">{trailing}</span>}
    </div>
  );
});

export function Select({ children, className = "", ...rest }: SelectHTMLAttributes<HTMLSelectElement>) {
  return (
    <div className={`select ${className}`}>
      <select {...rest}>{children}</select>
      <svg className="select-chevron" width="12" height="12" viewBox="0 0 12 12" aria-hidden="true">
        <path d="M3 4.5 6 7.5 9 4.5" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
      </svg>
    </div>
  );
}

export function Slider({
  value,
  min,
  max,
  step = 1,
  onChange,
  label,
  format,
}: {
  value: number;
  min: number;
  max: number;
  step?: number;
  onChange: (v: number) => void;
  label: string;
  format?: (v: number) => string;
}) {
  const pct = ((value - min) / (max - min)) * 100;
  return (
    <div className="slider">
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        aria-label={label}
        aria-valuetext={format?.(value)}
        onChange={(e) => onChange(Number(e.target.value))}
        style={{ "--pct": `${pct}%` } as React.CSSProperties}
      />
      {format && <span className="slider-value tabular">{format(value)}</span>}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Keycaps
// ---------------------------------------------------------------------------

export function Keycap({ children, size = "md" }: { children: ReactNode; size?: "sm" | "md" | "lg" }) {
  return <kbd className={`keycap keycap-${size}`}>{children}</kbd>;
}

export function Combo({ keys, size = "md", live = false }: { keys: number[]; size?: "sm" | "md" | "lg"; live?: boolean }) {
  const names = comboKeys(keys);
  return (
    <span className={`combo ${live ? "is-live" : ""}`} aria-label={names.join(" + ")}>
      {names.map((k, i) => (
        <span key={`${k}-${i}`} className="combo-part">
          {i > 0 && <span className="combo-plus">+</span>}
          <Keycap size={size}>{k}</Keycap>
        </span>
      ))}
    </span>
  );
}

// ---------------------------------------------------------------------------
// Layout helpers
// ---------------------------------------------------------------------------

export function PageHeader({ title, subtitle, actions }: { title: string; subtitle?: string; actions?: ReactNode }) {
  return (
    <header className="page-header">
      <div>
        <h1>{title}</h1>
        {subtitle && <p className="page-subtitle">{subtitle}</p>}
      </div>
      {actions && <div className="page-actions">{actions}</div>}
    </header>
  );
}

export function Card({ children, className = "", title, action }: { children: ReactNode; className?: string; title?: ReactNode; action?: ReactNode }) {
  return (
    <section className={`card ${className}`}>
      {(title || action) && (
        <div className="card-head">
          {title && <h3 className="card-title">{title}</h3>}
          {action}
        </div>
      )}
      {children}
    </section>
  );
}

/** A settings row: label + description on the left, control on the right (or below when `stacked`). */
export function Row({
  label,
  description,
  children,
  stacked = false,
  htmlFor,
}: {
  label: ReactNode;
  description?: ReactNode;
  children?: ReactNode;
  stacked?: boolean;
  htmlFor?: string;
}) {
  return (
    <div className={`row ${stacked ? "is-stacked" : ""}`}>
      <div className="row-text">
        {htmlFor ? (
          <label className="row-label" htmlFor={htmlFor}>
            {label}
          </label>
        ) : (
          <div className="row-label">{label}</div>
        )}
        {description && <div className="row-desc">{description}</div>}
      </div>
      {children && <div className="row-control">{children}</div>}
    </div>
  );
}

export function Badge({ children, tone = "neutral" }: { children: ReactNode; tone?: "neutral" | "accent" | "ok" | "warn" | "bad" }) {
  return <span className={`badge badge-${tone}`}>{children}</span>;
}

/** Segmented LED-style level meter. `level` is 0..1. */
export function LevelMeter({ level, bars = 28 }: { level: number; bars?: number }) {
  const lit = Math.round(Math.min(1, Math.max(0, level)) * bars);
  return (
    <div className="level-meter" role="meter" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(level * 100)}>
      {Array.from({ length: bars }, (_, i) => (
        <span
          key={i}
          className={`level-bar ${i < lit ? "is-lit" : ""} ${i >= bars * 0.85 ? "is-hot" : i >= bars * 0.65 ? "is-warm" : ""}`}
        />
      ))}
    </div>
  );
}

/** Smooth an incoming 0..1 signal with fast attack / slow release. */
export function useSmoothedLevel(raw: number, attack = 0.55, release = 0.12): number {
  const [v, setV] = useState(0);
  const target = useRef(raw);
  target.current = raw;
  useEffect(() => {
    let frame = 0;
    let cur = 0;
    const tick = () => {
      const tgt = target.current;
      cur += (tgt - cur) * (tgt > cur ? attack : release);
      if (Math.abs(cur - tgt) < 0.001) cur = tgt;
      setV(cur);
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [attack, release]);
  return v;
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

/** Deterministic hue per app so its dot keeps the same color everywhere. */
export function AppDot({ app }: { app: string | null }) {
  let h = 210;
  if (app) for (const c of app) h = (h * 31 + c.charCodeAt(0)) % 360;
  return <span className="app-dot" style={{ "--h": h } as React.CSSProperties} aria-hidden="true" />;
}
