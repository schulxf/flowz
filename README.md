<p align="center">
  <img src="docs/images/banner.svg" alt="Flowz" width="640">
</p>

<p align="center">
  <strong>Voice typing for Windows that keeps up with you.</strong><br>
  Hold <kbd>Ctrl</kbd> + <kbd>Win</kbd>, speak, release. Your words appear wherever the cursor is.
</p>

<p align="center">
  <img src="docs/images/home.png" alt="Flowz home screen" width="860">
</p>

---

## What it does

Flowz is a small tray app. Hold the hotkey in any app (Slack, Outlook, VS Code, a browser,
a terminal), talk, and let go: Flowz transcribes what you said, optionally cleans it up with
an LLM, and inserts it at the cursor. The interface is in Portuguese (Brazil) and English.

- **Push-to-talk or hands-free.** Hold the hotkey to dictate, or tap it once to keep recording
  until the next tap. <kbd>Esc</kbd> cancels.
- **Any hotkey.** Ctrl + Win by default; record any 1–4 key combination in Settings.
- **Providers.** Groq (recommended, fast and with a free tier), OpenAI, Deepgram, or any
  OpenAI-compatible endpoint, including a self-hosted Whisper server.
- **AI cleanup (optional).** Removes filler words ("é", "tipo", "né", "um"), fixes punctuation,
  keeps only the correction when you rephrase mid-sentence, and can adapt tone to the target app.
  Clean, formal, casual, or your own prompt.
- **Dictionary.** Teach it names and jargon so they are spelled right, add replacements
  ("flows" → "Flowz"), and use voice commands like *"nova linha"* / *"new paragraph"*.
- **History and stats.** Search everything you dictated, copy it again, see words per day,
  where you dictate most and the time saved versus typing.
- **Respects your clipboard.** Flowz restores whatever you had copied, including images and
  files, and keeps dictated text out of the Win + V history.
- **Paste or type.** For apps that block paste, Flowz can type the text as keystrokes instead.

<p align="center">
  <img src="docs/images/overlay.png" alt="The recording overlay: a neon tube that vibrates with your voice" width="420">
</p>

<p align="center">
  <img src="docs/images/history.png" alt="History" width="420">
  <img src="docs/images/settings.png" alt="Settings" width="420">
</p>
<p align="center">
  <img src="docs/images/dictionary.png" alt="Dictionary" width="420">
  <img src="docs/images/onboarding.png" alt="Onboarding" width="420">
</p>

## Design

The interface uses an identity called **Neon Crepúsculo** ("dusk neon"): a violet dusk palette
instead of a black dark mode, with Syne for numerals, Schibsted Grotesk for text and Martian Mono
for data. All three fonts ship inside the app, so it works offline.

One element carries the whole product: **o fio**, "the thread", a single glowing neon tube.
- **Logo:** the tube at rest.
- **Home:** it draws your words per day over the last 14 days.
- **Settings:** it is the microphone meter.
- **Overlay:** it lights up with a flicker when recording starts and vibrates with your actual
  input level while you speak.

The direction was chosen from two fully prototyped options (*Neon Crepúsculo* and
*Taquigrafia*, a stenographer's-pad concept). The brief, both prototypes, the review notes and
the screenshots are in [`studio/flowz/`](studio/flowz/).

## Install

Download the latest installer from [Releases](https://github.com/schulxf/flowz/releases),
run it, and follow the short setup: paste an API key, pick a microphone and try your first
dictation. No administrator rights are needed; Flowz installs per user.

Coming from Flowz 1.x? The installer removes the old version, and your settings, API key,
microphone, history and *Start with Windows* choice carry over on first launch. The old
`%APPDATA%\Flowz\config.json` is left untouched; delete it once you no longer need to roll
back, because it stores the API key in plain text.

## Flowz 2 vs. 1.x

Version 2 is a ground-up rewrite in Rust (Tauri) with a React UI. It replaces the Python app,
the FFmpeg and curl subprocesses, and the Tkinter windows.

| | 1.x (Python) | 2.0 (Rust) |
|---|---|---|
| Hotkey → recording | **2.4 s** median, from 405 real sessions | **0 ms** with a warm mic, **~180 ms** cold; the 300 ms before the press are kept too |
| Audio preparation | 10–126 ms (pure-Python loops) | **~10 ms** for 16 s of audio |
| Transcription request | new `curl.exe` process and TLS handshake every time | pooled keep-alive connection, pre-warmed while you speak |
| Release → text (with AI cleanup) | **1.36 s** median, from 387 real sessions | **~1.05 s** median (0.79–1.45 s) in a pipeline benchmark; ~0.45–0.8 s without cleanup |
| Microphone | FFmpeg/DirectShow subprocess | native WASAPI; survives USB re-numbering and unplugging |
| API key | plain text in `config.json` (and in curl temp files) | Windows Credential Manager |
| Silence and noise | sent to the API, then sometimes "transcribed" as invented text | detected locally (no API call); known Whisper hallucinations dropped |
| Size | 48.7 MB executable (PyInstaller one-file with FFmpeg, unpacked to %TEMP% at every start) | **6.8 MB** executable, **2.4 MB** installer |

The 1.x numbers come from the timing log of an actual 1.x install. The 2.0 release-to-text
range comes from `bench_pipeline` (see *Development*). It measures the network-bound part
that dominates that latency, not a long period of real use.

## Privacy

- Audio is recorded only while the hotkey is active. With *Keep microphone open* above zero, the
  input stream stays open for that many seconds after a dictation so the next one starts
  instantly; Windows shows its microphone indicator meanwhile. Set it to 0 to close immediately.
- Audio goes only to the transcription provider you configured. If AI cleanup is on, the
  transcript (and, optionally, the focused app's name and window title) goes to the chat model
  you configured.
- History, stats and settings live in `%APPDATA%\Flowz`. API keys live in the Windows Credential
  Manager. Logs are in `%LOCALAPPDATA%\app.flowz.desktop\logs`.

## Development

Requirements: Windows 10/11, [Rust](https://rustup.rs) (stable, MSVC), Node 22+ and pnpm.

```powershell
pnpm install
pnpm app:dev            # run the app with hot reload
pnpm app:build          # NSIS + MSI installers in src-tauri/target/release/bundle
```

The UI also runs in a plain browser with an in-memory mock backend, which is handy for design
work: `pnpm dev`, then open `http://localhost:1420/?page=home` (also `?onboarding`,
`?lang=en`, `?empty`, `overlay.html?demo`).

Checks (the same ones CI runs):

```powershell
pnpm typecheck; pnpm test; pnpm build
cd src-tauri; cargo fmt --check; cargo clippy --tests -- -D warnings; cargo test
```

Useful environment variables:

- `FLOWZ_DATA_DIR`: use a throwaway profile instead of `%APPDATA%\Flowz`.
- `FLOWZ_BENCH_WAV` + `GROQ_API_KEY`: run the opt-in latency benchmark against Groq:
  `cargo test --release bench_pipeline -- --ignored --nocapture`.

### Layout

```
src/                      React UI (main window + overlay), i18n, typed IPC (src/lib/types.ts)
studio/flowz/             design brief, prototypes and review notes for the current UI
src-tauri/src/
  engine.rs               dictation state machine: hotkey → mic → STT → cleanup → insert → history
  hotkey.rs               low-level keyboard hook (any combo, tap = hands-free, Esc, stuck-key guard)
  audio.rs                WASAPI capture via cpal, pre-roll ring buffer, warm-mic timeout
  dsp.rs                  polyphase resampler, adaptive speech detection, WAV encoding
  providers.rs            Groq / OpenAI / Deepgram / custom, pooled client, LLM cleanup guardrails
  text.rs                 voice commands, replacements, hallucination filter
  output.rs               paste (full clipboard save/restore) or type, foreground app detection
  history.rs              local history + stats
  settings.rs, secrets.rs settings file (+ 1.x migration), Credential Manager
  overlay.rs, tray.rs, sounds.rs, commands.rs
```

Releases are built by GitHub Actions when a `v*` tag is pushed (draft release with the installers).

## Roadmap

- Offline transcription with a local Whisper model (no API key, nothing leaves the machine).
- Auto-update.
- Per-app profiles (style and language per application).

## Third-party notices

See [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md). No repository license has been chosen yet.
