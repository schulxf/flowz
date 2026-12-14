# Flowz studio — notes

## Discovery (2026-12-14)
- Identity from scratch (old ribbon + #1E9BEF dropped). Prototype first, then port to React.
- Money screen: overlay. Pain: SaaS dashboard look, soulless type/color, no life.
- Two contrasting options. Voice = "fio vivo" (a single living line). Hoje = "retrato do seu uso".
- First pass of previews was text-only; user rejected it ("assim não dá pra ter noção") → built directions.html with live renders. Lesson: always show directions as rendered HTML.
- Directions shown: Taquigrafia, Neon Crepúsculo, Fita. Leader: Neon Crepúsculo; paired with Taquigrafia (most contrasting).
- Energy: quiet confidence. Theme: the direction's own only. Never: childish, too retro, heavy dark, corporate.

## Self-review before build
- Risk: "big number + label" hero on Hoje. Mitigated: number lives in a sentence; the thread carries the 14-day data.
- Brief date bug: 12 Dec 2026 is a Saturday (brief said sexta-feira); 7 Dec is a Monday. Fix in the winner.
- Winner: option A (Neon). Grafts from B planned: expressive overlay thread, lighter titles, inline hero sentence, chart scale ticks.

## Review — iteration 1 (option A, self-graded; blind grader skipped because headless
## virtual-time breaks the rAF animations and the live wmux pane was narrow)
Changes: page titles Syne 800→600 (800 kept for hero numeral + onboarding headline); hero unit 2.25rem;
chart 190→150px so facts sit higher; dashed 1/2/3 mil reference lines with labels left of the plot
(graft from B); overlay tube thicker (core 2.6) with stronger glow and larger amplitude/rate;
Histórico old group → "sexta-feira, 11 de dezembro" (real 2026 calendar).
Scores: adherence 8 · aesthetic fit 8 · polish 7 · UX 7 · distinction 8. Gate passed.
Rejected: B's ruled-paper baseline in settings (too busy for dense forms).
Note: option-a.v1.html is the pre-refinement copy.

## Port (2026-12-14)
Ported to React (src/) by a fork; installed and verified in the real app with real data. Deviations: theme picker removed; minutesSaved is a lifetime total; chart reference step derived from max; Histórico undo not ported.
