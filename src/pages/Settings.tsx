import { useEffect, useRef, useState } from "react";
import { Check, Code2, FileText, Volume2 } from "lucide-react";
import { autostart, invoke, openExternal } from "../lib/ipc";
import { useLang, useT, type I18nKey } from "../lib/i18n";
import { useStore } from "../lib/store";
import { fmtNumber } from "../lib/format";
import { CHAT_MODELS, SPEECH_LANGUAGES, TRANSCRIPTION_PROVIDERS, providerInfo } from "../lib/providers";
import type { AppInfo, ChatProvider, EnhanceStyle, OutputMethod, OverlayPosition, TranscriptionProvider } from "../lib/types";
import { Choices, CopyBtn, Button, Range, RestTube, Seg, Select, SetRow, Switch } from "../components/ui";
import { ApiKeyField, HotkeyField, MicPicker } from "../components/fields";

export type SettingsSection = "general" | "transcription" | "enhancement" | "audio" | "output" | "overlay" | "history" | "about";

const SECTIONS: { id: SettingsSection; label: I18nKey }[] = [
  { id: "general", label: "aj.general" },
  { id: "transcription", label: "aj.transcription" },
  { id: "enhancement", label: "aj.enhancement" },
  { id: "audio", label: "aj.audio" },
  { id: "output", label: "aj.output" },
  { id: "overlay", label: "aj.overlay" },
  { id: "history", label: "aj.history" },
  { id: "about", label: "aj.about" },
];
export const SECTION_IDS = SECTIONS.map((s) => s.id);

export function SettingsPage({ section, onSection }: { section: SettingsSection; onSection: (s: SettingsSection) => void }) {
  const t = useT();
  const { saveStatus } = useStore();
  const label = SECTIONS.find((s) => s.id === section)!.label;

  // The "Salvo" mark flashes argon after each autosave.
  const savedRef = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    const el = savedRef.current;
    if (!el || saveStatus !== "saved") return;
    el.classList.add("is-flash");
    const id = window.setTimeout(() => el.classList.remove("is-flash"), 60);
    return () => window.clearTimeout(id);
  }, [saveStatus]);

  return (
    <div className="page aj">
      <nav className="aj-nav" aria-label={t("nav.settings")}>
        {SECTIONS.map((s) => (
          <button key={s.id} className="aj-link" aria-current={section === s.id ? "page" : undefined} onClick={() => onSection(s.id)}>
            {t(s.label)}
          </button>
        ))}
      </nav>

      <div className="aj-body is-entering" key={section}>
        <header className="aj-head">
          <h1 className="aj-title">{t(label)}</h1>
          <span ref={savedRef} className={`saved ${saveStatus === "error" ? "is-bad" : ""}`} role="status">
            {saveStatus === "error" ? (
              t("settings.saveError")
            ) : saveStatus === "saving" ? (
              t("settings.saving")
            ) : (
              <>
                <Check className="ic" />
                {t("settings.saved")}
              </>
            )}
          </span>
        </header>
        {section === "general" && <General />}
        {section === "transcription" && <Transcription />}
        {section === "enhancement" && <Enhancement />}
        {section === "audio" && <Audio />}
        {section === "output" && <Output />}
        {section === "overlay" && <OverlaySettings />}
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
      <SetRow label={t("gen.hotkey")} desc={t("gen.hotkey.desc")}>
        <HotkeyField />
      </SetRow>
      <SetRow label={t("gen.handsFree")} desc={t("gen.handsFree.desc")}>
        <Switch label={t("gen.handsFree")} checked={settings.handsFreeOnTap} onChange={(v) => update((s) => void (s.handsFreeOnTap = v))} />
      </SetRow>
      <SetRow label={t("gen.lang")} htmlFor="ui-lang">
        <Select id="ui-lang" value={settings.uiLanguage} onChange={(e) => update((s) => void (s.uiLanguage = e.target.value as typeof s.uiLanguage))}>
          <option value="pt-BR">Português (Brasil)</option>
          <option value="en">English</option>
        </Select>
      </SetRow>
      <SetRow label={t("gen.autostart")} desc={t("gen.autostart.desc")}>
        <Switch
          label={t("gen.autostart")}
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
      </SetRow>
    </>
  );
}

/** Free-text model field with one-click suggestions. */
function ModelField({ id, value, suggestions, onChange }: { id: string; value: string; suggestions: string[]; onChange: (v: string) => void }) {
  return (
    <div className="sub-field">
      <input id={id} className="field mono" value={value} spellCheck={false} autoComplete="off" onChange={(e) => onChange(e.target.value)} />
      {suggestions.length > 0 && (
        <div className="model-chips">
          {suggestions.map((m) => (
            <button key={m} type="button" className="seg-btn mono" aria-pressed={m === value} onClick={() => onChange(m)}>
              {m}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

function Transcription() {
  const t = useT();
  const { settings, update } = useStore();
  const tx = settings.transcription;
  const info = providerInfo(tx.provider);

  const pick = (id: TranscriptionProvider) =>
    update((s) => {
      if (s.transcription.provider === id) return;
      s.transcription.provider = id;
      const models = providerInfo(id).models;
      if (!models.includes(s.transcription.model)) s.transcription.model = models[0] ?? "";
    });

  return (
    <>
      <SetRow label={t("tx.provider")} stack>
        <Choices
          label={t("tx.provider")}
          value={tx.provider}
          onChange={pick}
          options={TRANSCRIPTION_PROVIDERS.map((p) => ({
            value: p.id,
            name: p.id === "custom" ? t("tx.custom") : p.name,
            desc: t(p.desc),
            tag: p.recommended ? t("common.recommended") : undefined,
          }))}
        />
        {tx.provider === "custom" && (
          <label className="sub-field">
            <span className="set-label">{t("tx.baseUrl")}</span>
            <input
              className="field mono"
              placeholder="https://seu-servidor/v1"
              value={tx.customBaseUrl}
              spellCheck={false}
              autoComplete="off"
              onChange={(e) => update((s) => void (s.transcription.customBaseUrl = e.target.value))}
            />
          </label>
        )}
      </SetRow>
      <SetRow label={t("tx.key")} desc={t("tx.key.desc")} stack>
        <ApiKeyField provider={tx.provider} />
      </SetRow>
      <SetRow label={t("tx.model")} desc={t("tx.model.desc")} stack htmlFor="tx-model">
        <ModelField id="tx-model" value={tx.model} suggestions={info.models} onChange={(v) => update((s) => void (s.transcription.model = v))} />
      </SetRow>
      <SetRow label={t("tx.lang")} desc={t("tx.lang.desc")} htmlFor="tx-lang">
        <Select id="tx-lang" value={tx.language} onChange={(e) => update((s) => void (s.transcription.language = e.target.value))}>
          <option value="">{t("tx.lang.auto")}</option>
          {SPEECH_LANGUAGES.map((l) => (
            <option key={l.code} value={l.code}>
              {l.label}
            </option>
          ))}
        </Select>
      </SetRow>
    </>
  );
}

const STYLES: { id: EnhanceStyle; name: I18nKey; desc: I18nKey }[] = [
  { id: "clean", name: "enh.clean", desc: "enh.clean.desc" },
  { id: "formal", name: "enh.formal", desc: "enh.formal.desc" },
  { id: "casual", name: "enh.casual", desc: "enh.casual.desc" },
  { id: "custom", name: "enh.custom", desc: "enh.custom.desc" },
];

function Enhancement() {
  const t = useT();
  const { settings, update, secrets } = useStore();
  const e = settings.enhancement;
  const off = !e.enabled;
  const providerName = e.provider === "custom" ? t("tx.custom") : providerInfo(e.provider).name;

  return (
    <>
      <SetRow label={t("enh.enabled")} desc={t("enh.enabled.desc")}>
        <Switch label={t("enh.enabled")} checked={e.enabled} onChange={(v) => update((s) => void (s.enhancement.enabled = v))} />
      </SetRow>
      <div className={off ? "is-dim" : ""} aria-disabled={off}>
        <SetRow label={t("enh.style")} stack>
          <Choices
            label={t("enh.style")}
            value={e.style}
            disabled={off}
            onChange={(v) => update((s) => void (s.enhancement.style = v))}
            options={STYLES.map((st) => ({ value: st.id, name: t(st.name), desc: t(st.desc) }))}
          />
          {e.style === "custom" && (
            <label className="sub-field">
              <span className="set-label">{t("enh.prompt")}</span>
              <textarea
                className="field"
                rows={4}
                placeholder={t("enh.prompt.placeholder")}
                value={e.customPrompt}
                onChange={(ev) => update((s) => void (s.enhancement.customPrompt = ev.target.value))}
              />
            </label>
          )}
        </SetRow>
        <SetRow label={t("enh.provider")} desc={!secrets[e.provider] ? t("enh.noKey", { p: providerName }) : undefined}>
          <Seg<ChatProvider>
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
              { value: "custom", label: t("tx.custom") },
            ]}
          />
        </SetRow>
        <SetRow label={t("enh.model")} stack htmlFor="enh-model">
          <ModelField id="enh-model" value={e.model} suggestions={CHAT_MODELS[e.provider]} onChange={(v) => update((s) => void (s.enhancement.model = v))} />
        </SetRow>
        <SetRow label={t("enh.context")} desc={t("enh.context.desc")}>
          <Switch label={t("enh.context")} checked={e.useAppContext} onChange={(v) => update((s) => void (s.enhancement.useAppContext = v))} />
        </SetRow>
      </div>
    </>
  );
}

function Audio() {
  const t = useT();
  const { settings, update } = useStore();
  const a = settings.audio;
  return (
    <>
      <SetRow label={t("audio.device")} stack>
        <MicPicker />
      </SetRow>
      <SetRow label={t("audio.warm")} stack>
        <div className="slider-row">
          <Range
            label={t("audio.warm")}
            min={0}
            max={120}
            step={5}
            value={a.keepMicWarmSeconds}
            onChange={(v) => update((s) => void (s.audio.keepMicWarmSeconds = v))}
            format={(v) => (v === 0 ? t("common.off") : `${v} s`)}
          />
        </div>
        <p className="set-desc">{a.keepMicWarmSeconds > 0 ? t("audio.warm.on") : t("audio.warm.off")}</p>
      </SetRow>
      <SetRow label={t("audio.trim")} desc={t("audio.trim.desc")}>
        <Switch label={t("audio.trim")} checked={a.trimSilence} onChange={(v) => update((s) => void (s.audio.trimSilence = v))} />
      </SetRow>
      <SetRow label={t("audio.sounds")} desc={t("audio.sounds.desc")}>
        <Switch label={t("audio.sounds")} checked={a.sounds} onChange={(v) => update((s) => void (s.audio.sounds = v))} />
        <div className={`slider-row slider-row-3 ${a.sounds ? "" : "is-dim"}`}>
          <Range
            label={t("audio.volume")}
            min={0}
            max={1}
            step={0.05}
            value={a.soundVolume}
            disabled={!a.sounds}
            onChange={(v) => update((s) => void (s.audio.soundVolume = v))}
            format={(v) => `${Math.round(v * 100)}%`}
          />
          <Button size="sm" icon={<Volume2 className="ic" />} disabled={!a.sounds} onClick={() => void invoke("play_test_sound")}>
            {t("audio.listen")}
          </Button>
        </div>
      </SetRow>
    </>
  );
}

function Output() {
  const t = useT();
  const { settings, update } = useStore();
  const o = settings.output;
  return (
    <>
      <SetRow label={t("out.method")} stack>
        <Choices<OutputMethod>
          label={t("out.method")}
          value={o.method}
          onChange={(v) => update((s) => void (s.output.method = v))}
          options={[
            { value: "paste", name: t("out.paste"), desc: t("out.paste.desc"), tag: t("common.recommended") },
            { value: "type", name: t("out.type"), desc: t("out.type.desc") },
          ]}
        />
      </SetRow>
      <SetRow label={t("out.restore")} desc={t("out.restore.desc")} dim={o.method !== "paste"}>
        <Switch
          label={t("out.restore")}
          checked={o.restoreClipboard}
          disabled={o.method !== "paste"}
          onChange={(v) => update((s) => void (s.output.restoreClipboard = v))}
        />
      </SetRow>
      <SetRow label={t("out.space")} desc={t("out.space.desc")}>
        <Switch label={t("out.space")} checked={o.trailingSpace} onChange={(v) => update((s) => void (s.output.trailingSpace = v))} />
      </SetRow>
    </>
  );
}

const MINI_D = "M2 5 C9 0.5, 14 0.5, 20 5 S31 9.5, 37 5 S48 0.5, 54 5";

function OverlaySettings() {
  const t = useT();
  const { settings, update } = useStore();
  const ov = settings.overlay;
  return (
    <>
      <SetRow label={t("ov.show")} desc={t("ov.show.desc")}>
        <Switch label={t("ov.show")} checked={ov.enabled} onChange={(v) => update((s) => void (s.overlay.enabled = v))} />
      </SetRow>
      <div className="set">
        <div style={{ display: "grid", gap: "var(--space-3)", justifyItems: "start" }}>
          <div className="set-label">{t("ov.position")}</div>
          <Seg<OverlayPosition>
            label={t("ov.position")}
            value={ov.position}
            onChange={(v) => update((s) => void (s.overlay.position = v))}
            options={[
              { value: "bottom", label: t("ov.bottom") },
              { value: "top", label: t("ov.top") },
            ]}
          />
          <p className="set-desc">{t("ov.position.desc")}</p>
        </div>
        <div className={`mini-screen ${ov.enabled ? "" : "is-off"}`} data-pos={ov.position} aria-hidden="true">
          <div className="mini-pill">
            <svg className="tube" viewBox="0 0 56 10">
              <path className="tube-glow" d={MINI_D} />
              <path className="tube-core" d={MINI_D} />
            </svg>
          </div>
        </div>
      </div>
    </>
  );
}

function HistorySettings() {
  const t = useT();
  const lang = useLang();
  const { settings, update } = useStore();
  const h = settings.history;
  const options = [100, 250, 500, 1000, 5000];
  if (!options.includes(h.maxEntries)) options.push(h.maxEntries);
  return (
    <>
      <SetRow label={t("hist.enabled")} desc={t("hist.enabled.desc")}>
        <Switch label={t("hist.enabled")} checked={h.enabled} onChange={(v) => update((s) => void (s.history.enabled = v))} />
      </SetRow>
      <SetRow label={t("hist.max")} desc={t("hist.max.desc")} htmlFor="hist-max" dim={!h.enabled}>
        <Select
          id="hist-max"
          value={String(h.maxEntries)}
          disabled={!h.enabled}
          onChange={(e) => update((s) => void (s.history.maxEntries = Number(e.target.value)))}
        >
          {options
            .sort((a, b) => a - b)
            .map((n) => (
              <option key={n} value={n}>
                {fmtNumber(n, lang)}
              </option>
            ))}
        </Select>
      </SetRow>
    </>
  );
}

function About() {
  const t = useT();
  const [info, setInfo] = useState<AppInfo | null>(null);
  useEffect(() => {
    void invoke("get_app_info").then(setInfo);
  }, []);
  return (
    <div className="about">
      <RestTube className="about-mark" />
      <div className="about-name">
        <h3>Flowz</h3>
        {info && <span className="mono dim">{info.version}</span>}
      </div>
      {info?.migratedFromV1 && <p className="notice">{t("about.migrated")}</p>}
      {info && (
        <div>
          <div className="set-label">{t("about.data")}</div>
          <code className="path">{info.dataDir}</code>
        </div>
      )}
      <div className="set-row">
        {info && <CopyBtn text={info.dataDir} size="md" />}
        <Button icon={<FileText className="ic" />} onClick={() => void invoke("open_log_folder")}>
          {t("about.logs")}
        </Button>
        <Button variant="ghost" icon={<Code2 className="ic" />} onClick={() => void openExternal("https://github.com/schulxf/flowz")}>
          GitHub
        </Button>
      </div>
      <p className="dim">{t("about.made")}</p>
    </div>
  );
}
