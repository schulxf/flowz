// "O fio": the neon tube geometry shared by the overlay, the 14-day chart, the mic meter
// and the onboarding. Pure functions + a few imperative SVG helpers (no React re-render per frame).

export type Pt = [number, number];

export const reducedMotion = (): boolean =>
  typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));

/** Catmull-Rom style smoothing into cubic Béziers; `lo`/`hi` clamp control points (no overshoot). */
export function smooth(pts: Pt[], k = 1 / 6, lo = -Infinity, hi = Infinity): string {
  if (!pts.length) return "";
  const f = (n: number) => n.toFixed(1);
  let d = `M${f(pts[0][0])},${f(pts[0][1])}`;
  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = pts[i - 1] ?? pts[i];
    const p1 = pts[i];
    const p2 = pts[i + 1];
    const p3 = pts[i + 2] ?? p2;
    const c1y = clamp(p1[1] + (p2[1] - p0[1]) * k, lo, hi);
    const c2y = clamp(p2[1] - (p3[1] - p1[1]) * k, lo, hi);
    d += ` C${f(p1[0] + (p2[0] - p0[0]) * k)},${f(c1y)} ${f(p2[0] - (p3[0] - p1[0]) * k)},${f(c2y)} ${f(p2[0])},${f(p2[1])}`;
  }
  return d;
}

/** A standing/travelling wave pinned at both ends like electrodes.
 *  mix 0 = calm pure sine (rest / thinking), 1 = voice harmonics. */
export function wavePts(w: number, h: number, amp: number, phase: number, mix: number, cycles: number, from = 0, to = 1): Pt[] {
  const pad = 6;
  const n = Math.max(14, Math.round((w * (to - from)) / 7));
  const pts: Pt[] = [];
  for (let i = 0; i <= n; i++) {
    const u = from + ((to - from) * i) / n;
    const env = Math.pow(Math.sin(Math.PI * u), 0.85);
    const a = u * cycles * Math.PI * 2;
    const pure = Math.sin(a - phase);
    const rich =
      0.58 * Math.sin(a - phase) + 0.27 * Math.sin(a * 2.13 - phase * 1.6 + 1.3) + 0.15 * Math.sin(a * 3.71 - phase * 2.4 + 0.4);
    pts.push([pad + u * (w - 2 * pad), h / 2 + amp * env * (pure * (1 - mix) + rich * mix)]);
  }
  return pts;
}

/** The line broken in the middle (error state), with a small spark jitter. */
export function brokenD(w: number, h: number, jitter: [number, number] = [0, 0]): string {
  const a = wavePts(w, h, -3, 0, 0, 1.5, 0, 0.41);
  const b = wavePts(w, h, -3, 0, 0, 1.5, 0.59, 1);
  a[a.length - 1][1] += jitter[0];
  b[0][1] += jitter[1];
  return `${smooth(a)} ${smooth(b)}`;
}

/** The mark at rest: a calm single wave. */
export function restD(w: number, h: number): string {
  return smooth(wavePts(w, h, -h * 0.3, 0, 0, 1.25));
}

export const MARK_D = "M3 10 C8 2.5, 12 2.5, 16 10 S24 17.5, 29 10";

export interface TubeParts {
  glow: SVGPathElement | null;
  core: SVGPathElement | null;
  hot: SVGPathElement | null;
}

export function parts(svg: SVGSVGElement): TubeParts {
  return {
    glow: svg.querySelector<SVGPathElement>(".tube-glow"),
    core: svg.querySelector<SVGPathElement>(".tube-core"),
    hot: svg.querySelector<SVGPathElement>(".tube-hot"),
  };
}

export function paint(p: TubeParts, d: string): void {
  p.glow?.setAttribute("d", d);
  p.core?.setAttribute("d", d);
  p.hot?.setAttribute("d", d);
}

/** Size the viewBox to the element's pixels so strokes stay crisp; returns [w, h]. */
export function fit(svg: SVGSVGElement & { _w?: number; _h?: number }): [number, number] {
  const r = svg.getBoundingClientRect();
  const w = Math.round(r.width);
  const h = Math.round(r.height);
  if (svg._w !== w || svg._h !== h) {
    svg.setAttribute("viewBox", `0 0 ${w || 1} ${h || 1}`);
    svg._w = w;
    svg._h = h;
  }
  return [w, h];
}

/** Restart the neon flicker-on animation on an element. */
export function flicker(el: Element | null | undefined): void {
  if (!el) return;
  el.classList.remove("is-flicker");
  void (el as HTMLElement).getBoundingClientRect();
  el.classList.add("is-flicker");
}

/** A tube that follows an input level (mic meter, onboarding). Call frame() each animation frame. */
export function liveTube(svg: SVGSVGElement, gain = 0.42) {
  const p = parts(svg);
  let amp = 0;
  let ph = 0;
  let last = 0;
  const rm = reducedMotion();
  return {
    frame(now: number, level: number, on: boolean) {
      const dt = last ? Math.min(0.05, (now - last) / 1000) : 0;
      last = now;
      const [w, h] = fit(svg);
      if (!w) return;
      const lvl = on ? level : 0;
      amp += ((on ? 1.5 + lvl * h * gain : 0) - amp) * 0.2;
      if (!rm) ph += dt * (on ? 4 + lvl * 6 : 1.5);
      paint(p, smooth(wavePts(w, h, amp, ph, 1, Math.max(1.6, w / 150))));
      if (p.glow) {
        p.glow.style.opacity = (0.18 + lvl * 0.78).toFixed(3);
        p.glow.style.strokeWidth = (6 + lvl * 8).toFixed(2);
      }
    },
  };
}
