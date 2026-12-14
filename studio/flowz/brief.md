# Flowz — design brief

## Ask
Complete UI rework of Flowz 2, a Windows tray app for voice dictation: hold a hotkey, speak,
release, and the text lands in whatever app has focus. The current UI reads as a generic SaaS
dashboard (sidebar + card grid), with system fonts, a default blue and no life. The new UI must
have its own identity built from scratch. The **recording overlay** is the money screen, because
it is seen dozens of times a day. Deliverable: an HTML prototype of every screen, approved and
then ported to the real React app (`src/`).

## Decisions
- Scope: every screen of the main window (Hoje, Histórico, Dicionário, Ajustes), the onboarding
  and the overlay with all of its states. Multi-screen, using the `data-screen` router.
- Fidelity: **Alive**. Working nav, tabs, toggles, sliders and inputs; a simulated voice drives
  the overlay; believable sample data.
- Audience: Brazilian professionals who dictate all day into Slack, Outlook, VS Code and
  browsers. Interface copy in **pt-BR**, with correct accents.
- Effort: polish concentrates on the overlay, then on Hoje.
- Directions: **two contrasting options** with the same content and copy:
  option-a = Neon Crepúsculo (front-runner), option-b = Taquigrafia.
- Theme: only the direction's own theme. No light/dark switch.
- Energy: **quiet confidence**. The thread (the voice) makes all the noise; everything else is
  calm.
- Never: childish, too retro (analog references only as seasoning; it has to feel like 2026),
  heavy/oppressive dark, corporate/admin panel, SaaS card grid, system font.
- Identity from scratch: the old ribbon logo and #1E9BEF blues are dropped. The new mark is
  **the thread itself at rest**. (user decision)
- Real-app constraints (assumed): the main window is 1080×720 (min 860×580), frameless with a
  custom title bar (drag area, then minimize / maximize / close; close hides to tray). The
  overlay window is 420×96, transparent and click-through; the pill sits centered and anchored
  to the bottom edge (or the top, in the setting).

## Shared signature — "o fio" (the thread)
One continuous line is the product's voice:
- **At rest** it is the logo mark: a short, calm wave.
- **While recording** it vibrates with the input level: the amplitude follows the voice and the
  wave travels along it.
- **While transcribing** it settles into a slow, even oscillation (thinking).
- **When done** it straightens into a clean line and fades. Silence/empty = flat line;
  error = the line breaks.
- **On Hoje**, the same line carries the data: its shape is the words per day over the last
  14 days.
Each direction renders the thread in its own material: Neon = glowing gas tube;
Taquigrafia = ink pen stroke.

## Direction A: Neon Crepúsculo (option-a)
Thesis: dusk in the city, not midnight. Your voice lights up a neon tube.
- Faces: **Syne** 800/600 (display, numbers) · **Schibsted Grotesk** 400/500/600 (body/UI) ·
  **Martian Mono** 400 (data, times, keys). Fallbacks: 'Segoe UI', sans-serif / Consolas.
- Palette: DUSK `#1E1B34` (field) · DUSK-2 `#27233F` (raised) · LINE `#3A3456` (borders) ·
  MIST `#B4AECB` (secondary text) · INK `#F1EEF8` (text) · ARGON `#8EDCFF` (the thread, focus,
  active) · NEON `#FF7A57` (recording, warnings; rare). Never pure black; it must not feel heavy:
  keep the violet-grey lift, use the radial dusk glow only behind the window.
- Layout stance: big Syne numerals and generous negative space; uppercase, wide-tracked micro
  labels; thin 1px lines that light up (glow) only when active.
- Motion: tube flicker-on when recording starts (2–3 fast opacity steps), glow that breathes
  with the voice, active elements light up instead of changing color.

## Direction B: Taquigrafia (option-b)
Thesis: a stenographer's pad. Speech becomes a pen stroke.
- Faces: **Instrument Serif** regular + italic (display, numbers) · **Hanken Grotesk**
  400/500/600 (UI) · **JetBrains Mono** 400/500 (data, keys). Fallbacks: Georgia /
  'Segoe UI' / Consolas.
- Palette: PAPER `#EDF0E3` (field) · PAPER-2 `#E4E8D8` (raised) · RULE `#C9D3BC` (ruled lines) ·
  INK `#1C2140` (text, thread) · INK-DIM `#5D6178` · GRAPHITE `#8B8E84` · MARGIN `#D2453A`
  (the red margin line, recording, active underlines; rare).
- Layout stance: ruled-paper rhythm (32px baseline) and the vertical red margin as the main
  structural line. Nav lives in the margin; content writes to the right of it. Hand-drawn
  underlines for active states, built from SVG strokes, not freehand blobs.
- Motion: the pen stroke writes itself (stroke-dashoffset) into existence; the page turns softly
  between screens.

## Layout concept (main window, both options)
```
┌ titlebar: mark + "Flowz" ··· drag ··· status · ─ ☐ ✕ ┐
│ nav (4 items) │  screen                               │
│               │                                       │
│ hotkey        │                                       │
│ ● status      │                                       │
└───────────────┴───────────────────────────────────────┘
```
The nav position (side margin vs top row) belongs to each direction: Neon may run the nav
across the top, Taquigrafia keeps it in the margin. No generic boxed sidebar either way.

## Content plan: real copy, pt-BR (both options identical)

### Hoje (portrait of your usage, a magazine cover, not a card grid)
- Date: "segunda-feira, 14 de dezembro". Greeting optional: "Boa tarde".
- Hero statement: **2.937** palavras hoje. Supporting line:
  "quase metade no Slack · primeira às 08:12".
- The thread as a 14-day chart: words per day, values
  [820, 1140, 310, 0, 0, 1630, 1910, 1420, 2280, 1260, 190, 0, 3120, 2937]
  (Dec 1–14; today last). Hovering a day shows "1.910 palavras · sáb., 7 de dez.".
- Facts row: "1 h 12 min" ganhos esta semana (vs. digitar a 40 ppm) · "384 ms" do soltar ao
  texto (média) · "48,2 mil" palavras em 14 dias.
- "Onde sua voz foi parar": Slack 1.318 · Outlook 1.274 · VS Code 1.102 · Chrome 1.089 ·
  Notion 518.
- "Agora há pouco": last 3 dictations. Each shows the text, app, relative time, a copy action
  and an "Aprimorado" mark when the AI cleaned it:
  1. "Pessoal, subi a nova versão do onboarding em staging. Podem testar até o fim do dia e me
     mandar feedback aqui na thread?" Slack · há 10 min · Aprimorado
  2. "Oi Marina, segue em anexo a proposta revisada com os ajustes que conversamos ontem.
     Qualquer dúvida, me chama." Outlook · há 42 min
  3. "Refatorar o hook de teclado para ignorar eventos injetados e evitar Ctrl preso."
     VS Code · há 1 h · Aprimorado
- Hotkey reminder: "Segure Ctrl + Win e fale. Toque rápido = mãos livres."

### Histórico
- Title "Histórico", sub "Tudo o que você ditou fica salvo só neste computador."
- Search: "Buscar no que você disse…"
- Groups: Hoje / Ontem / sexta-feira, 12 de dezembro. 8–10 entries total across apps (Slack,
  Outlook, VS Code, Chrome, Notion, Windows Terminal), mixing short and long texts. Each shows
  time "14:02", duration "6,2 s", latency "412 ms" and the app.
- Enhanced entries can toggle "Ver original", which shows the raw transcript (with "é, tipo,
  né" fillers) against the cleaned text.
- Actions: Copiar (feedback "Copiado"), Excluir. "Limpar histórico" with an inline confirm
  ("Apagar 1.284 ditados? Isso não pode ser desfeito." Cancelar / Apagar tudo).
- Empty search state: "Nada encontrado para “orçamento”."

### Dicionário
- Title "Dicionário", sub "Ensine ao Flowz os nomes e termos que você usa."
- Palavras (chips + add input "Adicionar palavra…"): Mercurius, Tauri, Groq, Supabase, Marina
  Oliveira, onboarding, Kubernetes.
- Substituições (de → para): "flows" → "Flowz"; "mercurio cripto" → "Mercurius Crypto";
  "pix" → "Pix". Add row.
- Comandos de voz (toggle, on): "nova linha" → quebra de linha · "novo parágrafo" → linha em
  branco · "new line" / "new paragraph" (inglês).

### Ajustes (sub-nav of 8 sections; only one section visible at a time)
1. **Geral**: Atalho [Ctrl] [Win] with "Gravar novo atalho" (capture state: "Pressione a
   combinação… Esc cancela"); Modo mãos-livres (toggle on): "Um toque rápido no atalho começa
   a gravar; outro toque termina."; Idioma da interface (Português (Brasil) / English);
   Iniciar com o Windows (toggle on): "Abre direto na bandeja, sem janela."
2. **Transcrição**: Provedor, as four choices: Groq "O mais rápido, com plano gratuito"
   (Recomendado) · OpenAI "Modelos GPT-4o de transcrição" · Deepgram "Nova-3, ótimo com ruído"
   · Personalizado "Qualquer endpoint compatível com a OpenAI". Chave de API: saved state
   "gsk_…f3Q9" plus Substituir / Remover; note "Guardada no Gerenciador de Credenciais do
   Windows." Testar conexão → "Conectado · 212 ms". Modelo: whisper-large-v3 /
   whisper-large-v3-turbo. Idioma da fala: Automático / Português / English / Español.
3. **Aprimoramento com IA**: toggle (on), "Remove vícios de fala, corrige pontuação e mantém
   só a correção quando você se corrige." Estilo: Limpo ("Suas palavras, só que
   arrumadas") · Formal ("Para e-mails e documentos") · Casual ("Para chats: direto e
   leve") · Personalizado (a prompt textarea). Modelo: openai/gpt-oss-20b. Usar contexto do app
   (toggle): "Adapta o tom ao app em foco: Slack, Outlook, VS Code…".
4. **Áudio**: Microfone "Microfone (PRO X Wireless Gaming Headset)" with a "Padrão do Windows"
   option, plus "Testar microfone" and a live level meter (rendered as the thread). Manter
   microfone aberto: slider 0–120 s, value 30 s; privacy note: "Enquanto aberto, o Windows
   mostra o ícone de microfone em uso. Nada é gravado sem o atalho." Cortar silêncio (on).
   Sons de início e fim (on) + Volume 50% + "Ouvir".
5. **Saída**: Como inserir: Colar (recomendado) / Digitar ("Para apps que bloqueiam colar");
   Restaurar área de transferência (on): "Devolve o que você tinha copiado, até imagens e
   arquivos."; Espaço no final (on).
6. **Overlay**: Mostrar overlay (on); Posição: Embaixo / Em cima, with a mini preview.
7. **Histórico**: Guardar histórico (on); Máximo de ditados: 1.000.
8. **Sobre**: Flowz 2.0.0 · "Pasta de dados" / "Abrir logs" · "Feito com Rust e Tauri".
Settings save automatically: a quiet "Salvo" indicator, no Save button.

### Onboarding (5 steps, full window)
1. "Escreva na velocidade da fala." Body: "Segure um atalho, fale e solte. O Flowz transcreve e
   insere o texto onde o cursor estiver." CTA "Começar".
2. Chave de API: "Conecte um provedor de transcrição". Groq is recommended ("rápido e com
   plano gratuito"); link "Criar chave na Groq"; paste field + Testar → success state.
3. Microfone: device select + the thread reacting live. "Fale algo: a linha deve dançar."
4. Experimente: shows the hotkey big; a textarea "Clique aqui, segure Ctrl + Win e diga
   qualquer coisa." Celebrates the first success: "Funcionou. 312 ms do soltar ao texto."
5. Pronto: "O Flowz fica na bandeja, perto do relógio." CTA "Abrir o Flowz".
"Pular configuração" is always available.

### Overlay (the money screen)
The pill, ~360×64, inside a 420×96 transparent window, shown on a mock desktop backdrop with a
**state switcher** that lets the reviewer step through every state, plus an auto-demo:
- **Gravando**: the thread vibrating live (simulated voice) + timer "0:07". The tail of the
  thread fades in from the left.
- **Gravando · mãos livres**: same, plus the tag "Mãos livres" and a hint chip below the pill:
  "Toque no atalho para terminar · Esc cancela".
- **Transcrevendo**: the thread settles into slow motion; label "Transcrevendo…".
- **Inserido**: the line straightens, then the label "Inserido no Slack" with a check;
  fades out after 1.3 s.
- **Nenhuma fala**: flat line, "Nenhuma fala detectada".
- **Cancelado**: "Cancelado", quick fade.
- **Erro**: broken line, "Sem conexão com o provedor".
- **Pausado**: "Ditado pausado".
Must stay legible over any wallpaper, so the pill carries its own opaque-enough background.

## Never-list for builders
Card grids of stat tiles, a generic boxed sidebar, emoji, Inter/Roboto/system-ui as display,
purple→blue gradients, glassmorphism, lorem ipsum.
