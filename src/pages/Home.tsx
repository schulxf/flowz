import { useEffect, useMemo, useRef, useState } from "react";
import { ArrowRight, Sparkles } from "lucide-react";
import { locale, useLang, useT, type TFunction } from "../lib/i18n";
import { useStore } from "../lib/store";
import { useHistory, useStats } from "../lib/hooks";
import { fmtCompact, fmtMinutes, fmtNumber, fmtRelative, fmtTime, greetingKey } from "../lib/format";
import type { HistoryEntry, Stats, UiLanguage } from "../lib/types";
import type { Page } from "../App";
import type { SettingsSection } from "./Settings";
import { Caps, CopyBtn, appDisplayName } from "../components/ui";
import { fit, flicker, paint, parts, reducedMotion, smooth, type Pt } from "../components/tube";

export function HomePage({ go }: { go: (p: Page, s?: SettingsSection) => void }) {
  const t = useT();
  const lang = useLang();
  const { settings } = useStore();
  const stats = useStats();
  const { items, hasMore } = useHistory("");
  const recent = items?.slice(0, 3) ?? [];

  const today = new Date();
  const dateLine = new Intl.DateTimeFormat(locale(lang), { weekday: "long", day: "numeric", month: "long" }).format(today);
  const words = stats?.wordsToday ?? 0;
  const sub = useMemo(() => heroSub(items, hasMore, words, lang, t), [items, hasMore, words, lang, t]);
  const saved = fmtMinutes(stats?.minutesSaved ?? 0);
  const total14 = stats ? stats.daily.reduce((s, d) => s + d.words, 0) : 0;

  return (
    <div className="page hoje is-entering">
      <header className="hoje-head">
        <p className="micro">
          {dateLine} · {t(greetingKey())}
        </p>
        <h1 className="sr-only">{t("nav.home")}</h1>
        <p className="hero">
          <span className="hero-num num">{stats ? fmtNumber(words, lang) : "–"}</span>
          <span className="hero-unit">{words === 1 ? t("home.unit.one") : t("home.unit")}</span>
        </p>
        <p className="hero-sub">{sub}</p>
      </header>

      {stats && <WordsChart daily={stats.daily} />}

      <section className="facts" aria-label={t("home.facts")}>
        <div className="fact">
          <span className="fact-num num">
            {stats ? saved.value : "–"}
            {stats && <small>{saved.unit}</small>}
          </span>
          <span className="fact-label">{t("home.saved")}</span>
          <span className="fact-meta">{t("home.saved.meta")}</span>
        </div>
        <div className="fact">
          <span className="fact-num num">
            {stats && stats.averageLatencyMs ? fmtNumber(stats.averageLatencyMs, lang) : "–"}
            {stats && stats.averageLatencyMs > 0 && <small>ms</small>}
          </span>
          <span className="fact-label">{t("home.latency")}</span>
          <span className="fact-meta">{t("home.latency.meta")}</span>
        </div>
        <div className="fact">
          <span className="fact-num num">{stats ? fmtCompact(total14, lang) : "–"}</span>
          <span className="fact-label">{t("home.days14")}</span>
          <span className="fact-meta">{stats ? rangeLabel(stats.daily, lang) : ""}</span>
        </div>
      </section>

      <div className="duo">
        <section aria-labelledby="apps-title">
          <h2 className="micro block-title" id="apps-title">
            {t("home.apps")}
          </h2>
          {stats && stats.topApps.length > 0 ? <TopApps apps={stats.topApps} /> : <p className="empty-line">{t("home.apps.empty")}</p>}
        </section>
        <section aria-labelledby="recent-title">
          <h2 className="micro block-title" id="recent-title">
            {t("home.recent")}
            {recent.length > 0 && (
              <button className="linkbtn" onClick={() => go("history")}>
                {t("home.recent.all")} <ArrowRight className="ic" />
              </button>
            )}
          </h2>
          {items && recent.length === 0 && <p className="empty-line">{t("home.recent.empty")}</p>}
          <ul className="recent">
            {recent.map((h) => (
              <li key={h.id} className="recent-item">
                <p className="recent-text">{h.text}</p>
                <div className="meta">
                  <span>{appDisplayName(h.app, t("common.unknownApp"))}</span>
                  <span>{fmtRelative(h.timestamp, lang)}</span>
                  {h.enhanced && (
                    <span className="enh">
                      <Sparkles className="ic" />
                      {t("common.enhanced")}
                    </span>
                  )}
                  <span className="push">
                    <CopyBtn text={h.text} />
                  </span>
                </div>
              </li>
            ))}
          </ul>
        </section>
      </div>

      <TryBox />

      <p className="hotline">
        {t("home.hint.hold")} <Caps keys={settings.hotkey} /> {t("home.hint.speak")}
        {settings.handsFreeOnTap && ` ${t("home.hint.tap")}`}
      </p>
    </div>
  );
}

/** "quase metade no Slack · primeira às 08:12" — only what the loaded history can prove. */
function heroSub(items: HistoryEntry[] | null, hasMore: boolean, wordsToday: number, lang: UiLanguage, t: TFunction): string {
  if (wordsToday === 0) return t("home.sub.none");
  if (!items) return "";
  const start = new Date();
  start.setHours(0, 0, 0, 0);
  const todays = items.filter((h) => h.timestamp >= start.getTime());
  const bits: string[] = [];

  const byApp = new Map<string, number>();
  let sum = 0;
  for (const h of todays) {
    sum += h.words;
    if (h.app) byApp.set(h.app, (byApp.get(h.app) ?? 0) + h.words);
  }
  const top = [...byApp.entries()].sort((a, b) => b[1] - a[1])[0];
  if (top && sum > 0) {
    const share = top[1] / sum;
    const name = appDisplayName(top[0], "");
    if (share >= 0.7) bits.push(t("home.sub.most", { app: name }));
    else if (share >= 0.4) bits.push(t("home.sub.half", { app: name }));
    else if (share >= 0.25) bits.push(t("home.sub.more", { app: name }));
  }
  // We know the first dictation of the day only if the loaded page reaches back past today.
  const reachesPastToday = !hasMore || items.some((h) => h.timestamp < start.getTime());
  if (todays.length && reachesPastToday) {
    const first = todays[todays.length - 1];
    bits.push(t("home.sub.first", { time: fmtTime(first.timestamp, lang) }));
  }
  return bits.join(" · ");
}

function rangeLabel(daily: Stats["daily"], lang: UiLanguage): string {
  if (!daily.length) return "";
  const fmt = (iso: string) =>
    new Intl.DateTimeFormat(locale(lang), { day: "numeric", month: "short" }).format(new Date(`${iso}T12:00:00`)).replace(".", "");
  return `${fmt(daily[0].day)} – ${fmt(daily[daily.length - 1].day)}`;
}

function niceStep(max: number): number {
  const raw = max / 3;
  const mag = Math.pow(10, Math.floor(Math.log10(Math.max(1, raw))));
  for (const m of [1, 2, 2.5, 5, 10]) if (m * mag >= raw) return m * mag;
  return 10 * mag;
}

const PAD_X = 48;

/** The 14-day words-per-day chart, drawn as the glowing tube itself. */
function WordsChart({ daily }: { daily: Stats["daily"] }) {
  const t = useT();
  const lang = useLang();
  const svgRef = useRef<SVGSVGElement>(null);
  const [geo, setGeo] = useState<{ pts: Pt[]; w: number; base: number; grid: { y: number; label: string }[] } | null>(null);
  const [idx, setIdx] = useState<number | null>(null);
  const drawn = useRef(false);
  const values = daily.map((d) => d.words);
  const key = values.join(",");

  useEffect(() => {
    const svg = svgRef.current;
    if (!svg) return;
    const draw = (animate: boolean) => {
      const [w, h] = fit(svg);
      if (!w) return;
      const top = 16;
      const base = h - 12;
      const max = Math.max(1, ...values);
      const span = values.length - 1 || 1;
      const pts: Pt[] = values.map((v, i) => [PAD_X + (i * (w - PAD_X - 12)) / span, base - (v / max) * (base - top)]);
      const step = niceStep(max);
      const grid: { y: number; label: string }[] = [];
      for (let v = step; v < max; v += step) grid.push({ y: base - (v / max) * (base - top), label: fmtCompact(v, lang) });
      setGeo({ pts, w, base, grid });
      const p = parts(svg);
      paint(p, smooth(pts, 0.17, top - 8, base));
      if (!animate || reducedMotion()) {
        svg.classList.add("is-lit");
        return;
      }
      const strokes = [p.core, p.hot].filter(Boolean) as SVGPathElement[];
      const glow = svg.querySelector(".chart-glow");
      svg.classList.remove("is-lit");
      if (glow) (glow as SVGElement).style.opacity = "0";
      for (const el of strokes) {
        const L = el.getTotalLength();
        el.style.transition = "none";
        el.style.strokeDasharray = `${L}`;
        el.style.strokeDashoffset = `${L}`;
      }
      svg.getBoundingClientRect();
      requestAnimationFrame(() => {
        for (const el of strokes) {
          el.style.transition = "stroke-dashoffset 1300ms cubic-bezier(.2,.7,.2,1)";
          el.style.strokeDashoffset = "0";
        }
      });
      window.setTimeout(() => {
        for (const el of strokes) {
          el.style.transition = "";
          el.style.strokeDasharray = "";
          el.style.strokeDashoffset = "";
        }
        if (glow) {
          (glow as SVGElement).style.opacity = "";
          flicker(glow);
        }
        flicker(svg.querySelector(".chart-end"));
        svg.classList.add("is-lit");
      }, 1320);
    };
    draw(!drawn.current);
    drawn.current = true;
    const ro = new ResizeObserver(() => draw(false));
    ro.observe(svg);
    return () => ro.disconnect();
  }, [key, lang]); // eslint-disable-line react-hooks/exhaustive-deps

  const today = daily.length - 1;
  const shown = idx ?? today;
  const fmtDay = (iso: string, opts: Intl.DateTimeFormatOptions) =>
    new Intl.DateTimeFormat(locale(lang), opts).format(new Date(`${iso}T12:00:00`));
  const tipDay = daily[shown] ? fmtDay(daily[shown].day, { weekday: "short", day: "numeric", month: "short" }).replace(/\./g, "") : "";
  const pt = geo?.pts[shown];
  const end = geo?.pts[today];

  const pick = (clientX: number) => {
    const svg = svgRef.current;
    if (!svg || !geo) return;
    const r = svg.getBoundingClientRect();
    const step = (geo.w - PAD_X - 12) / (daily.length - 1 || 1);
    setIdx(Math.max(0, Math.min(today, Math.round((clientX - r.left - PAD_X) / step))));
  };

  return (
    <figure
      className={`chart ${idx !== null ? "is-hover" : ""}`}
      tabIndex={0}
      aria-label={t("home.chart.aria")}
      onMouseMove={(e) => pick(e.clientX)}
      onMouseLeave={() => setIdx(null)}
      onBlur={() => setIdx(null)}
      onKeyDown={(e) => {
        if (e.key === "ArrowLeft" || e.key === "ArrowRight") {
          e.preventDefault();
          const d = e.key === "ArrowLeft" ? -1 : 1;
          setIdx(Math.max(0, Math.min(today, (idx ?? today) + d)));
        } else if (e.key === "Escape") setIdx(null);
      }}
    >
      <div className="chart-head">
        <span>
          <span className="micro">{t("home.chart.title")}</span>
          <span className="fact-meta">{t("home.chart.sub")}</span>
        </span>
      </div>
      <svg ref={svgRef} className="tube chart-svg" aria-hidden="true">
        {geo?.grid.map((g) => (
          <g key={g.label}>
            <line className="chart-ref" x1={44} y1={g.y} x2={geo.w} y2={g.y} />
            <text className="chart-ref-t" x={0} y={g.y + 3.5}>
              {g.label}
            </text>
          </g>
        ))}
        {geo && <line className="chart-base" x1={0} y1={geo.base + 0.5} x2={geo.w} y2={geo.base + 0.5} />}
        {pt && geo && <line className="chart-cursor" x1={pt[0]} y1={0} x2={pt[0]} y2={geo.base} />}
        <g className="chart-glow">
          <path className="tube-glow" />
        </g>
        <path className="tube-core" />
        <path className="tube-hot" />
        {end && (
          <g className="chart-end">
            <circle className="chart-node-glow" cx={end[0]} cy={end[1]} r={9} />
            <circle className="chart-node" cx={end[0]} cy={end[1]} r={4.5} />
          </g>
        )}
        {pt && <circle className="chart-dot" cx={pt[0]} cy={pt[1]} r={4} />}
      </svg>
      <div className="chart-days" aria-hidden="true">
        {geo?.pts.map(([x], i) => (
          <span
            key={daily[i].day}
            className={`chart-day ${i === today ? "is-today" : ""} ${idx === i ? "is-hot" : ""}`}
            style={{ left: `${((x / geo.w) * 100).toFixed(2)}%` }}
          >
            {i === today ? t("home.chart.today") : fmtDay(daily[i].day, { day: "numeric" })}
          </span>
        ))}
      </div>
      {pt && geo && (
        <div
          className="chart-tip"
          role="status"
          style={{ left: Math.max(70, Math.min(geo.w - 70, pt[0])), top: pt[1] + 22 }}
        >
          <b>{fmtNumber(daily[shown].words, lang)}</b> {t("home.chart.words")} · {tipDay}
        </div>
      )}
    </figure>
  );
}

function TopApps({ apps }: { apps: Stats["topApps"] }) {
  const t = useT();
  const lang = useLang();
  const ref = useRef<HTMLUListElement>(null);
  const max = Math.max(1, ...apps.map((a) => a.words));
  useEffect(() => {
    const id = requestAnimationFrame(() => ref.current?.classList.add("is-in"));
    return () => cancelAnimationFrame(id);
  }, []);
  return (
    <ul className="apps" ref={ref}>
      {apps.map((a, i) => (
        <li key={a.app} className="app-row" style={{ "--i": i } as React.CSSProperties}>
          <span className="app-name">{appDisplayName(a.app, t("common.unknownApp"))}</span>
          <span className="app-val num">{fmtNumber(a.words, lang)}</span>
          <span className="app-bar" aria-hidden="true">
            <i style={{ "--w": `${((a.words / max) * 100).toFixed(1)}%` } as React.CSSProperties} />
          </span>
        </li>
      ))}
    </ul>
  );
}

function TryBox() {
  const t = useT();
  const [text, setText] = useState("");
  return (
    <section className="try-box" aria-labelledby="try-title">
      <h2 className="micro block-title" id="try-title">
        {t("home.try")}
        {text && (
          <button className="linkbtn" onClick={() => setText("")}>
            {t("home.try.clear")}
          </button>
        )}
      </h2>
      <textarea className="field" placeholder={t("home.try.placeholder")} value={text} onChange={(e) => setText(e.target.value)} rows={2} />
    </section>
  );
}
