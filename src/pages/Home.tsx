import { useState } from "react";
import { ArrowRight, Clock, Gauge, Sparkles, Type } from "lucide-react";
import { useLang, useT, locale } from "../lib/i18n";
import { useStore } from "../lib/store";
import { useHistory, useStats } from "../lib/hooks";
import { fmtCompact, fmtMinutes, fmtNumber, fmtRelative, greetingKey } from "../lib/format";
import type { Stats } from "../lib/types";
import type { Page } from "../App";
import type { SettingsSection } from "./Settings";
import { AppDot, Badge, Card, Combo, CopyButton, appDisplayName } from "../components/ui";

export function HomePage({ go }: { go: (p: Page, s?: SettingsSection) => void }) {
  const t = useT();
  const lang = useLang();
  const { settings } = useStore();
  const stats = useStats();
  const { items } = useHistory("");
  const recent = items?.slice(0, 5) ?? [];
  const saved = fmtMinutes(stats?.minutesSaved ?? 0);

  return (
    <div className="page page-home">
      <section className="hero">
        <div className="hero-text">
          <h1>{t(greetingKey())}</h1>
          <p className="hero-hint">
            {t("home.hint.hold")} <Combo keys={settings.hotkey} /> {t("home.hint.speak")}
            {settings.handsFreeOnTap && <span className="hero-sub"> {t("home.hint.tap")}</span>}
          </p>
        </div>
      </section>

      <div className="stat-grid">
        <StatCard icon={<Type size={15} />} label={t("home.stat.today")} value={stats ? fmtNumber(stats.wordsToday, lang) : "–"} />
        <StatCard icon={<Sparkles size={15} />} label={t("home.stat.week")} value={stats ? fmtNumber(stats.wordsThisWeek, lang) : "–"} />
        <StatCard
          icon={<Clock size={15} />}
          label={t("home.stat.saved")}
          value={stats ? saved.value : "–"}
          unit={stats ? saved.unit : undefined}
          hint={t("home.stat.savedHint")}
        />
        <StatCard
          icon={<Gauge size={15} />}
          label={t("home.stat.latency")}
          value={stats && stats.averageLatencyMs ? fmtNumber(stats.averageLatencyMs, lang) : "–"}
          unit={stats && stats.averageLatencyMs ? "ms" : undefined}
          hint={t("home.stat.latencyHint")}
        />
      </div>

      <div className="home-grid">
        <Card
          className="chart-card"
          title={t("home.chart.title")}
          action={stats && <span className="muted-sm tabular">{fmtCompact(stats.daily.reduce((sum, d) => sum + d.words, 0), lang)} {t("home.chart.words")}</span>}
        >
          {stats ? <DailyChart daily={stats.daily} /> : <div className="chart-skeleton" />}
        </Card>

        <Card title={t("home.apps.title")}>
          {stats && stats.topApps.length > 0 ? (
            <TopApps apps={stats.topApps} />
          ) : (
            <p className="muted-sm">{t("home.apps.empty")}</p>
          )}
        </Card>
      </div>

      <Card
        className="recent-card"
        title={t("home.recent.title")}
        action={
          recent.length > 0 && (
            <button className="link-btn" onClick={() => go("history")}>
              {t("home.recent.all")} <ArrowRight size={14} />
            </button>
          )
        }
      >
        {items && recent.length === 0 && <p className="muted-sm">{t("home.recent.empty")}</p>}
        <ul className="recent-list">
          {recent.map((h) => (
            <li key={h.id} className="recent-item">
              <div className="recent-meta">
                <AppDot app={h.app} />
                <span className="recent-app">{appDisplayName(h.app, t("history.unknownApp"))}</span>
                <span className="recent-time">{fmtRelative(h.timestamp, lang)}</span>
                {h.enhanced && <Badge tone="accent">{t("history.enhanced")}</Badge>}
              </div>
              <p className="recent-text">{h.text}</p>
              <div className="recent-actions">
                <CopyButton text={h.text} compact />
              </div>
            </li>
          ))}
        </ul>
      </Card>

      <TryHere />
    </div>
  );
}

function StatCard({ icon, label, value, unit, hint }: { icon: React.ReactNode; label: string; value: string; unit?: string; hint?: string }) {
  return (
    <div className="stat-card">
      <div className="stat-label">
        <span className="stat-icon">{icon}</span>
        {label}
      </div>
      <div className="stat-value tabular">
        {value}
        {unit && <span className="stat-unit">{unit}</span>}
      </div>
      {hint && <div className="stat-hint">{hint}</div>}
    </div>
  );
}

function DailyChart({ daily }: { daily: Stats["daily"] }) {
  const lang = useLang();
  const t = useT();
  const [hover, setHover] = useState<number | null>(null);
  const max = Math.max(1, ...daily.map((d) => d.words));
  const W = 560;
  const H = 132;
  const gap = 8;
  const bw = (W - gap * (daily.length - 1)) / daily.length;
  const fmtDay = (iso: string, opts: Intl.DateTimeFormatOptions) =>
    new Intl.DateTimeFormat(locale(lang), opts).format(new Date(`${iso}T12:00:00`));
  const shown = hover ?? daily.length - 1;

  return (
    <div className="chart">
      <div className="chart-readout" aria-live="polite">
        <span className="chart-readout-value tabular">{fmtNumber(daily[shown]?.words ?? 0, lang)}</span>
        <span className="chart-readout-label">
          {t("home.chart.words")} · {daily[shown] && fmtDay(daily[shown].day, { weekday: "short", day: "numeric", month: "short" })}
        </span>
      </div>
      <svg viewBox={`0 0 ${W} ${H + 22}`} className="chart-svg" role="img" aria-label={t("home.chart.title")} onMouseLeave={() => setHover(null)}>
        {[0.5, 1].map((g) => (
          <line key={g} x1={0} x2={W} y1={H - H * g + 0.5} y2={H - H * g + 0.5} className="chart-grid" />
        ))}
        {daily.map((d, i) => {
          const h = d.words === 0 ? 3 : Math.max(6, (d.words / max) * (H - 8));
          const x = i * (bw + gap);
          const active = i === shown;
          return (
            <g key={d.day} onMouseEnter={() => setHover(i)}>
              <rect x={x - gap / 2} y={0} width={bw + gap} height={H + 22} fill="transparent" />
              <rect
                x={x}
                y={H - h}
                width={bw}
                height={h}
                rx={4}
                className={`chart-bar ${active ? "is-active" : ""} ${d.words === 0 ? "is-zero" : ""}`}
                style={{ animationDelay: `${i * 22}ms` }}
              />
              {(i % 2 === 1 || i === daily.length - 1) && (
                <text x={x + bw / 2} y={H + 16} className={`chart-label ${active ? "is-active" : ""}`} textAnchor="middle">
                  {fmtDay(d.day, { day: "numeric" })}
                </text>
              )}
            </g>
          );
        })}
      </svg>
    </div>
  );
}

function TopApps({ apps }: { apps: Stats["topApps"] }) {
  const lang = useLang();
  const t = useT();
  const max = Math.max(1, ...apps.map((a) => a.words));
  return (
    <ul className="top-apps">
      {apps.map((a) => (
        <li key={a.app}>
          <div className="top-app-row">
            <AppDot app={a.app} />
            <span className="top-app-name">{appDisplayName(a.app, t("history.unknownApp"))}</span>
            <span className="top-app-words tabular">{fmtCompact(a.words, lang)}</span>
          </div>
          <div className="top-app-track">
            <span style={{ width: `${(a.words / max) * 100}%` }} />
          </div>
        </li>
      ))}
    </ul>
  );
}

function TryHere() {
  const t = useT();
  const [text, setText] = useState("");
  return (
    <Card
      title={t("home.try.title")}
      action={
        text && (
          <button className="link-btn" onClick={() => setText("")}>
            {t("home.try.clear")}
          </button>
        )
      }
    >
      <textarea
        className="textarea try-area"
        placeholder={t("home.try.placeholder")}
        value={text}
        onChange={(e) => setText(e.target.value)}
        rows={3}
      />
    </Card>
  );
}
