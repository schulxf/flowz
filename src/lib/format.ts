import type { UiLanguage } from "./types";
import { locale } from "./i18n";

export function fmtNumber(n: number, lang: UiLanguage): string {
  return new Intl.NumberFormat(locale(lang)).format(Math.round(n));
}

export function fmtCompact(n: number, lang: UiLanguage): string {
  return new Intl.NumberFormat(locale(lang), { notation: "compact", maximumFractionDigits: 1 }).format(n);
}

/** 912 → "15 h 12 min"; 42 → "42 min". */
export function fmtMinutes(min: number): { value: string; unit: string } {
  const m = Math.round(min);
  if (m < 60) return { value: String(m), unit: "min" };
  const h = Math.floor(m / 60);
  const r = m % 60;
  return { value: r ? `${h} h ${r}` : String(h), unit: r ? "min" : "h" };
}

export function fmtTime(ts: number, lang: UiLanguage): string {
  return new Intl.DateTimeFormat(locale(lang), { hour: "2-digit", minute: "2-digit" }).format(ts);
}

export function fmtRelative(ts: number, lang: UiLanguage): string {
  const diff = Date.now() - ts;
  const rtf = new Intl.RelativeTimeFormat(locale(lang), { numeric: "auto", style: "short" });
  const min = Math.round(diff / 60_000);
  if (min < 1) return rtf.format(0, "minute");
  if (min < 60) return rtf.format(-min, "minute");
  const h = Math.round(min / 60);
  if (h < 24) return rtf.format(-h, "hour");
  return new Intl.DateTimeFormat(locale(lang), { day: "2-digit", month: "short" }).format(ts);
}

export function dayKey(ts: number): string {
  const d = new Date(ts);
  return `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
}

export function fmtDayHeading(ts: number, lang: UiLanguage, today: string, yesterday: string): string {
  const now = new Date();
  const d = new Date(ts);
  const startOf = (x: Date) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
  const days = Math.round((startOf(now) - startOf(d)) / 86_400_000);
  if (days === 0) return today;
  if (days === 1) return yesterday;
  const opts: Intl.DateTimeFormatOptions =
    days < 7 ? { weekday: "long", day: "numeric", month: "long" } : { day: "numeric", month: "long", year: "numeric" };
  const s = new Intl.DateTimeFormat(locale(lang), opts).format(ts);
  return s.charAt(0).toUpperCase() + s.slice(1);
}

export function greetingKey(): "home.morning" | "home.afternoon" | "home.evening" {
  const h = new Date().getHours();
  if (h < 12) return "home.morning";
  if (h < 18) return "home.afternoon";
  return "home.evening";
}
