import { useEffect, useState } from "react";
import {
  AppWindow,
  Clipboard,
  FolderOpen,
  Code2,
  History as HistoryIcon,
  Info,
  Keyboard,
  Languages,
  Mic,
  Monitor,
  Moon,
  PanelBottom,
  PanelTop,
  ShieldCheck,
  Sparkles,
  Sun,
  Volume2,
  Waves,
} from "lucide-react";
import { autostart, invoke, openExternal } from "../lib/ipc";
import { useT, type I18nKey } from "../lib/i18n";
import { useStore } from "../lib/store";
import { CHAT_MODELS, SPEECH_LANGUAGES, TRANSCRIPTION_PROVIDERS, providerInfo } from "../lib/providers";
import type { AppInfo, ChatProvider, EnhanceStyle, Settings } from "../lib/types";
import { AppTile, Badge, Button, CopyButton, Row, Segmented, Select, Slider, Switch, TextInput } from "../components/ui";
import { ApiKeyField, HotkeyField, MicPicker } from "../components/fields";

export type SettingsSection = "general" | "transcription" | "enhancement" | "audio" | "output" | "overlay" | "history" | "about";

const SECTIONS: { id: SettingsSection; icon: typeof Mic; label: I18nKey }[] = [
  { id: "general", icon: Keyboard, label: "settings.section.general" },
  { id: "transcription", icon: Waves, label: "settings.section.transcription" },
  { id: "enhancement", icon: Sparkles, label: "settings.section.enhancement" },
  { id: "audio", icon: Mic, label: "settings.section.audio" },
  { id: "output", icon: Clipboard, label: "settings.section.output" },
  { id: "overlay", icon: AppWindow, label: "settings.section.overlay" },
  { id: "history", icon: HistoryIcon, label: "settings.section.history" },
  { id: "about", icon: Info, label: "settings.section.about" },
];

export function SettingsPage({ section, onSection }: { section: SettingsSection; onSection: (s: SettingsSection) => void }) {
  const t = useT();
  return (
    <div className="settings">
      <nav className="settings-nav" aria-label={t("settings.title")}>
        <h1 className="settings-title">{t("settings.title")}</h1>
        <ul>
          {SECTIONS.map(({ id, icon: Icon, label }) => (
            <li key={id}>
              <button
                className={`settings-nav-item ${section === id ? "is-active" : ""}`}
                aria-current={section === id ? "page" : undefined}
                onClick={() => onSection(id)}
              >
                <Icon size={15} strokeWidth={1.9} />
                {t(label)}
              </button>
            </li>
          ))}
        </ul>
      </nav>
      <div className="settings-panel" key={section}>
        <h2 className="settings-panel-title">{t(SECTIONS.find((s) => s.id === section)!.label)}</h2>
        {section === "general" && <General />}
        {section === "transcription" && <Transcription />}
        {section === "enhancement" && <Enhancement />}
        {section === "audio" && <Audio />}
        {section === "output" && <Output />}
        {section === "overlay" && <Overlay />}
        {section === "history" && <HistorySettings />}
        {section === "about" && <About />}
      </div>
    </div>
  );
}


function General() {
  const t = useT();
  const { settings, update } = useStore();
  const [auto, setAuto] = useState<boolean | null>(null);
  useEffect(() => {
    autostart.isEnabled().then(setAuto, () => setAuto(false));
  }, []);

  return (
    <>
      <div className="group">
        <Row label={t("general.hotkey")} description={t("general.hotkey.body")}>
          <HotkeyField />
        </Row>
        <Row label={t("general.handsFree")} description={t("general.handsFree.body")}>
          <Switch
            label={t("general.handsFree")}
            checked={settings.handsFreeOnTap}
            onChange={(v) => update((s) => void (s.handsFreeOnTap = v))}
          />
        </Row>
      </div>

      <div className="group">
        <Row label={t("general.uiLanguage")}>
          <Segmented
            label={t("general.uiLanguage")}
            value={settings.uiLanguage}
            onChange={(v) => update((s) => void (s.uiLanguage = v))}
            options={[
              { value: "pt-BR", label: "Português", icon: <Languages size={14} /> },
              { value: "en", label: "English" },
            ]}
          />
        </Row>
        <Row label={t("general.theme")}>
          <Segmented
            label={t("general.theme")}
            value={settings.theme}
            onChange={(v) => update((s) => void (s.theme = v))}
            options={[
              { value: "system", label: t("general.theme.system"), icon: <Monitor size={14} /> },
              { value: "dark", label: t("general.theme.dark"), icon: <Moon size={14} /> },
              { value: "light", label: t("general.theme.light"), icon: <Sun size={14} /> },
            ]}
          />
        </Row>
        <Row label={t("general.autostart")} description={t("general.autostart.body")}>
          <Switch
            label={t("general.autostart")}
            checked={!!auto}
            disabled={auto === null}
            onChange={async (v) => {
              setAuto(v);
              try {
                await autostart.set(v);
              } catch {
                setAuto(!v);
              }
            }}
          />
        </Row>
      </div>
    </>
  );
}

function Transcription() {
  const t = useT();
  const { settings, update } = useStore();
  const tx = settings.transcription;
  const info = providerInfo(tx.provider);

  const pickProvider = (id: Settings["transcription"]["provider"]) =>
    update((s) => {
      if (s.transcription.provider === id) return;
      s.transcription.provider = id;
      const models = providerInfo(id).models;
      if (!models.includes(s.transcription.model)) s.transcription.model = models[0] ?? "";
    });

  return (
    <>
      <h3 className="group-title">{t("tx.provider")}</h3>
      <div className="provider-grid" role="radiogroup" aria-label={t("tx.provider")}>
        {TRANSCRIPTION_PROVIDERS.map((p) => (
          <button
            key={p.id}
            role="radio"
            aria-checked={tx.provider === p.id}
            className={`provider-card ${tx.provider === p.id ? "is-active" : ""}`}
            onClick={() => pickProvider(p.id)}
          >
            <span className="provider-head">
              <span className="provider-name">{p.id === "custom" ? t("enh.custom") : p.name}</span>
              {p.recommended && <Badge tone="accent">{t("tx.recommended")}</Badge>}
              <span className="provider-radio" aria-hidden="true" />
            </span>
            <span className="provider-desc">{t(p.desc)}</span>
          </button>
        ))}
      </div>

      <div className="group">
        <Row label={t("tx.apiKey")} description={t("tx.apiKey.body")} stacked>
          <ApiKeyField provider={tx.provider} />
        </Row>
        {tx.provider === "custom" && (
          <Row label={t("tx.baseUrl")} description={t("tx.baseUrl.body")} stacked htmlFor="tx-base">
            <TextInput
              id="tx-base"
              mono
              placeholder="https://api.example.com/v1"
              value={tx.customBaseUrl}
              onChange={(e) => update((s) => void (s.transcription.customBaseUrl = e.target.value))}
            />
          </Row>
        )}
        <Row label={t("tx.model")} description={t("tx.model.body")} stacked htmlFor="tx-model">
          <ModelInput
            id="tx-model"
            value={tx.model}
            suggestions={info.models}
            onChange={(v) => update((s) => void (s.transcription.model = v))}
          />
        </Row>
        <Row label={t("tx.language")} description={t("tx.language.body")}>
          <Select
            value={tx.language}
            aria-label={t("tx.language")}
            onChange={(e) => update((s) => void (s.transcription.language = e.target.value))}
          >
            <option value="">{t("tx.language.auto")}</option>
            {SPEECH_LANGUAGES.map((l) => (
              <option key={l.code} value={l.code}>
                {l.label}
              </option>
            ))}
          </Select>
        </Row>
      </div>
    </>
  );
}

/** Text input with one-click model chips. */
function ModelInput({ id, value, suggestions, onChange }: { id: string; value: string; suggestions: string[]; onChange: (v: string) => void }) {
  return (
    <div className="model-input">
      <TextInput id={id} mono value={value} onChange={(e) => onChange(e.target.value)} />
      {suggestions.length > 0 && (
        <div className="model-chips">
          {suggestions.map((m) => (
            <button key={m} className={`model-chip ${m === value ? "is-active" : ""}`} onClick={() => onChange(m)}>
              {m}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

const STYLES: { id: EnhanceStyle; label: I18nKey; desc: I18nKey; sample: string }[] = [
  { id: "clean", label: "enh.clean", desc: "enh.clean.desc", sample: "Vamos marcar a reunião para quinta." },
  { id: "formal", label: "enh.formal", desc: "enh.formal.desc", sample: "Gostaria de agendar a reunião para quinta-feira." },
  { id: "casual", label: "enh.casual", desc: "enh.casual.desc", sample: "Bora marcar pra quinta?" },
  { id: "custom", label: "enh.custom", desc: "enh.custom.desc", sample: "" },
];

function Enhancement() {
  const t = useT();
  const { settings, update, secrets } = useStore();
  const e = settings.enhancement;
  const off = !e.enabled;
  const providerHasKey = !!secrets[e.provider];
  const providerName = e.provider === "custom" ? t("enh.custom") : providerInfo(e.provider).name;

  return (
    <>
      <div className="group">
        <Row label={t("enh.enabled")} description={t("enh.enabled.body")}>
          <Switch label={t("enh.enabled")} checked={e.enabled} onChange={(v) => update((s) => void (s.enhancement.enabled = v))} />
        </Row>
      </div>

      <fieldset className="fieldset" disabled={off}>
        <h3 className="group-title">{t("enh.style")}</h3>
        <div className="style-grid" role="radiogroup" aria-label={t("enh.style")}>
          {STYLES.map((st) => (
            <button
              key={st.id}
              role="radio"
              aria-checked={e.style === st.id}
              className={`style-card ${e.style === st.id ? "is-active" : ""}`}
              onClick={() => update((s) => void (s.enhancement.style = st.id))}
            >
              <span className="style-name">{t(st.label)}</span>
              <span className="style-desc">{t(st.desc)}</span>
              {st.sample && <span className="style-sample">“{st.sample}”</span>}
            </button>
          ))}
        </div>

        {e.style === "custom" && (
          <div className="group">
            <Row label={t("enh.prompt")} stacked htmlFor="enh-prompt">
              <textarea
                id="enh-prompt"
                className="textarea"
                rows={4}
                placeholder={t("enh.prompt.placeholder")}
                value={e.customPrompt}
                onChange={(ev) => update((s) => void (s.enhancement.customPrompt = ev.target.value))}
              />
            </Row>
          </div>
        )}

        <div className="group">
          <Row label={t("enh.provider")} description={!providerHasKey && !off ? t("enh.noKey", { p: providerName }) : undefined}>
            <Segmented<ChatProvider>
              label={t("enh.provider")}
              value={e.provider}
              onChange={(v) =>
                update((s) => {
                  s.enhancement.provider = v;
                  const models = CHAT_MODELS[v];
                  if (models.length && !models.includes(s.enhancement.model)) s.enhancement.model = models[0];
                })
              }
              options={[
                { value: "groq", label: "Groq" },
                { value: "openai", label: "OpenAI" },
                { value: "custom", label: t("enh.custom") },
              ]}
            />
          </Row>
          <Row label={t("enh.model")} stacked htmlFor="enh-model">
            <ModelInput
              id="enh-model"
              value={e.model}
              suggestions={CHAT_MODELS[e.provider]}
              onChange={(v) => update((s) => void (s.enhancement.model = v))}
            />
          </Row>
          <Row label={t("enh.context")} description={t("enh.context.body")}>
            <Switch
              label={t("enh.context")}
              checked={e.useAppContext}
              onChange={(v) => update((s) => void (s.enhancement.useAppContext = v))}
            />
          </Row>
        </div>
      </fieldset>
    </>
  );
}

function Audio() {
  const t = useT();
  const { settings, update } = useStore();
  const a = settings.audio;
  return (
    <>
      <div className="group">
        <Row label={t("audio.device")} description={t("audio.device.body")} stacked>
          <MicPicker />
        </Row>
        <Row
          label={t("audio.warm")}
          description={
            <>
              {t("audio.warm.body")}
              {a.keepMicWarmSeconds > 0 && (
                <span className="row-note">
                  <ShieldCheck size={13} />
                  {t("audio.warm.privacy")}
                </span>
              )}
            </>
          }
        >
          <Slider
            label={t("audio.warm")}
            min={0}
            max={120}
            step={5}
            value={a.keepMicWarmSeconds}
            onChange={(v) => update((s) => void (s.audio.keepMicWarmSeconds = v))}
            format={(v) => (v === 0 ? t("common.off") : t("audio.warm.value", { s: v }))}
          />
        </Row>
        <Row label={t("audio.trim")} description={t("audio.trim.body")}>
          <Switch label={t("audio.trim")} checked={a.trimSilence} onChange={(v) => update((s) => void (s.audio.trimSilence = v))} />
        </Row>
      </div>

      <div className="group">
        <Row label={t("audio.sounds")} description={t("audio.sounds.body")}>
          <Switch label={t("audio.sounds")} checked={a.sounds} onChange={(v) => update((s) => void (s.audio.sounds = v))} />
        </Row>
        <Row label={t("audio.volume")}>
          <div className="volume-row">
            <Slider
              label={t("audio.volume")}
              min={0}
              max={1}
              step={0.05}
              value={a.soundVolume}
              onChange={(v) => update((s) => void (s.audio.soundVolume = v))}
              format={(v) => `${Math.round(v * 100)}%`}
            />
            <Button size="sm" variant="secondary" icon={<Volume2 size={14} />} disabled={!a.sounds} onClick={() => void invoke("play_test_sound")}>
              {t("audio.testSound")}
            </Button>
          </div>
        </Row>
      </div>
    </>
  );
}

function Output() {
  const t = useT();
  const { settings, update } = useStore();
  const o = settings.output;
  return (
    <>
      <h3 className="group-title">{t("out.method")}</h3>
      <div className="style-grid style-grid-2" role="radiogroup" aria-label={t("out.method")}>
        {(["paste", "type"] as const).map((m) => (
          <button
            key={m}
            role="radio"
            aria-checked={o.method === m}
            className={`style-card ${o.method === m ? "is-active" : ""}`}
            onClick={() => update((s) => void (s.output.method = m))}
          >
            <span className="style-name">{t(m === "paste" ? "out.paste" : "out.type")}</span>
            <span className="style-desc">{t(m === "paste" ? "out.paste.desc" : "out.type.desc")}</span>
          </button>
        ))}
      </div>
      <div className="group">
        <Row label={t("out.restore")} description={t("out.restore.body")}>
          <Switch
            label={t("out.restore")}
            checked={o.restoreClipboard}
            disabled={o.method !== "paste"}
            onChange={(v) => update((s) => void (s.output.restoreClipboard = v))}
          />
        </Row>
        <Row label={t("out.space")} description={t("out.space.body")}>
          <Switch label={t("out.space")} checked={o.trailingSpace} onChange={(v) => update((s) => void (s.output.trailingSpace = v))} />
        </Row>
      </div>
    </>
  );
}

function Overlay() {
  const t = useT();
  const { settings, update } = useStore();
  const ov = settings.overlay;
  return (
    <div className="group">
      <Row label={t("ov.enabled")} description={t("ov.enabled.body")}>
        <Switch label={t("ov.enabled")} checked={ov.enabled} onChange={(v) => update((s) => void (s.overlay.enabled = v))} />
      </Row>
      <Row label={t("ov.position")}>
        <Segmented
          label={t("ov.position")}
          value={ov.position}
          onChange={(v) => update((s) => void (s.overlay.position = v))}
          options={[
            { value: "bottom", label: t("ov.bottom"), icon: <PanelBottom size={14} /> },
            { value: "top", label: t("ov.top"), icon: <PanelTop size={14} /> },
          ]}
        />
      </Row>
      <div className="overlay-preview" data-pos={ov.position} aria-hidden="true">
        <div className="overlay-preview-screen">
          <span className="overlay-preview-pill">
            <span className="overlay-preview-dot" />
            <span className="overlay-preview-bars">
              {[5, 9, 6, 11, 7, 10, 4, 8].map((h, i) => (
                <i key={i} style={{ height: h, animationDelay: `${i * 90}ms` }} />
              ))}
            </span>
          </span>
          <span className="overlay-preview-taskbar" />
        </div>
      </div>
    </div>
  );
}

function HistorySettings() {
  const t = useT();
  const { settings, update } = useStore();
  const h = settings.history;
  return (
    <div className="group">
      <Row label={t("hist.enabled")} description={t("hist.enabled.body")}>
        <Switch label={t("hist.enabled")} checked={h.enabled} onChange={(v) => update((s) => void (s.history.enabled = v))} />
      </Row>
      <Row label={t("hist.max")} description={t("hist.max.body")}>
        <Select
          value={String(h.maxEntries)}
          aria-label={t("hist.max")}
          disabled={!h.enabled}
          onChange={(e) => update((s) => void (s.history.maxEntries = Number(e.target.value)))}
        >
          {[100, 250, 500, 1000, 5000].map((n) => (
            <option key={n} value={n}>
              {n.toLocaleString()}
            </option>
          ))}
        </Select>
      </Row>
    </div>
  );
}

function About() {
  const t = useT();
  const [info, setInfo] = useState<AppInfo | null>(null);
  useEffect(() => {
    void invoke("get_app_info").then(setInfo);
  }, []);
  return (
    <>
      <div className="about-hero">
        <AppTile size={56} />
        <div>
          <div className="about-name">Flowz</div>
          <div className="muted-sm">{t("about.tagline")}</div>
          {info && <div className="about-version tabular">{t("about.version", { v: info.version })}</div>}
        </div>
      </div>
      {info?.migratedFromV1 && <p className="notice">{t("about.migrated")}</p>}
      <div className="group">
        <Row label={t("about.data")} description={info ? <code className="path">{info.dataDir}</code> : undefined}>
          {info && <CopyButton text={info.dataDir} />}
        </Row>
        <Row label={t("about.logsLabel")} description={info ? <code className="path">{info.logDir}</code> : undefined}>
          <Button size="sm" variant="secondary" icon={<FolderOpen size={14} />} onClick={() => void invoke("open_log_folder")}>
            {t("about.logs")}
          </Button>
        </Row>
        <Row label={t("about.github")}>
          <Button size="sm" variant="ghost" icon={<Code2 size={14} />} onClick={() => void openExternal("https://github.com/schulxf/flowz")}>
            github.com/schulxf/flowz
          </Button>
        </Row>
      </div>
    </>
  );
}

