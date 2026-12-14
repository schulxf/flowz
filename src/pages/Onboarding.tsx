import { useCallback, useEffect, useRef, useState } from "react";
import { ArrowLeft, ArrowRight, Check, ChevronUp, Volume2, Wifi } from "lucide-react";
import { invoke, listen } from "../lib/ipc";
import { comboLabel, useLang, useT } from "../lib/i18n";
import { useStore } from "../lib/store";
import { fmtNumber } from "../lib/format";
import { TRANSCRIPTION_PROVIDERS, providerInfo } from "../lib/providers";
import type { TranscriptionProvider } from "../lib/types";
import { ApiKeyField, MicMeter, MicSelect } from "../components/fields";
import { Button, Caps, Choices, Mark, RestTube } from "../components/ui";

const STEPS = 5;

export function Onboarding() {
  const t = useT();
  const { update } = useStore();
  const [step, setStep] = useState(1);
  const finish = () => update((s) => void (s.onboardingCompleted = true));
  const next = () => (step === STEPS ? finish() : setStep(step + 1));
  const nextLabel = step === 1 ? t("onb.start") : step === STEPS ? t("onb.open") : t("onb.next");

  return (
    <section className="onb" aria-labelledby="onb-label">
      <div className="onb-top">
        <h1 className="sr-only" id="onb-label">
          {t("onb.label")}
        </h1>
        <div className="onb-steps" aria-hidden="true">
          {Array.from({ length: STEPS }, (_, i) => (
            <i key={i} className={i < step ? "is-lit" : ""} />
          ))}
        </div>
        <span className="onb-count">{t("onb.count", { n: step, t: STEPS })}</span>
        {step < STEPS && (
          <Button variant="ghost" className="onb-skip" onClick={finish}>
            {t("onb.skip")}
          </Button>
        )}
      </div>

      <div className="onb-body">
        <div className="step" key={step}>
          {step === 1 && <Welcome />}
          {step === 2 && <KeyStep />}
          {step === 3 && <MicStep />}
          {step === 4 && <TryStep />}
          {step === 5 && <DoneStep />}
        </div>
      </div>

      <div className="onb-foot">
        <Button variant="ghost" icon={<ArrowLeft className="ic" />} onClick={() => setStep(step - 1)} disabled={step === 1} style={{ visibility: step === 1 ? "hidden" : undefined }}>
          {t("onb.back")}
        </Button>
        <Button variant="lit" size="lg" iconRight={<ArrowRight className="ic" />} onClick={next} autoFocus={step === 1}>
          {nextLabel}
        </Button>
      </div>
    </section>
  );
}

function Welcome() {
  const t = useT();
  return (
    <>
      <p className="micro">{t("onb.welcome.eyebrow")}</p>
      <h2 className="onb-h">{t("onb.welcome.title")}</h2>
      <p className="onb-p">{t("onb.welcome.body")}</p>
      <div>
        <RestTube className="onb-tube" />
      </div>
    </>
  );
}

function KeyStep() {
  const t = useT();
  const { settings, update, secrets } = useStore();
  const provider = settings.transcription.provider === "custom" ? "groq" : settings.transcription.provider;
  const [ok, setOk] = useState<number | null>(null);
  const pick = (id: TranscriptionProvider) =>
    update((s) => {
      s.transcription.provider = id;
      s.transcription.model = providerInfo(id).models[0] ?? s.transcription.model;
    });

  return (
    <>
      <p className="micro">{t("onb.key.eyebrow")}</p>
      <h2 className="onb-h2">{t("onb.key.title")}</h2>
      <div className="onb-split">
        <Choices
          label={t("tx.provider")}
          value={provider}
          onChange={(v) => {
            setOk(null);
            pick(v);
          }}
          options={TRANSCRIPTION_PROVIDERS.filter((p) => p.id !== "custom").map((p) => ({
            value: p.id,
            name: p.name,
            desc: p.id === "groq" ? t("onb.key.groq") : t(p.desc),
            tag: p.recommended ? t("common.recommended") : undefined,
          }))}
        />
        <div className="onb-form">
          <span className="set-label">{secrets[provider] ? t("onb.key.saved") : t("onb.key.paste")}</span>
          <ApiKeyField provider={provider} autoTest onVerified={setOk} />
          {ok !== null ? (
            <p className="ok-line" role="status">
              <Wifi className="ic" /> {t("onb.key.ok", { ms: ok })}
            </p>
          ) : (
            <p className="msg">{t("onb.key.where")}</p>
          )}
        </div>
      </div>
    </>
  );
}

function MicStep() {
  const t = useT();
  const [heard, setHeard] = useState(false);
  const onHeard = useCallback(() => setHeard(true), []);
  return (
    <>
      <p className="micro">{t("onb.mic.eyebrow")}</p>
      <h2 className="onb-h2">{t("onb.mic.title")}</h2>
      <div>
        <MicSelect />
      </div>
      <MicMeter on className="onb-mic" gain={0.5} onHeard={onHeard} />
      <p className={heard ? "ok-line" : "msg"} aria-live="polite">
        {heard ? (
          <>
            <Check className="ic" /> {t("onb.mic.good")}
          </>
        ) : (
          t("onb.mic.quiet")
        )}
      </p>
    </>
  );
}

function TryStep() {
  const t = useT();
  const lang = useLang();
  const { settings } = useStore();
  const [text, setText] = useState("");
  const [latency, setLatency] = useState<number | null>(null);
  const ref = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    ref.current?.focus();
    const un = listen("engine-state", (s) => {
      if (s.phase !== "done") return;
      void invoke("get_history", { query: "", limit: 1, offset: 0 }).then((h) => setLatency(h[0]?.latencyMs ?? 0));
    });
    return () => {
      un.then((f) => f());
    };
  }, []);

  return (
    <>
      <p className="micro">{t("onb.try.eyebrow")}</p>
      <div className="try">
        <Caps keys={settings.hotkey} size="lg" />
        <div className="try-stage">
          <h2 className="onb-h2">{t("onb.try.title")}</h2>
          <label className="sr-only" htmlFor="try-area">
            {t("onb.try.placeholder", { keys: comboLabel(settings.hotkey) })}
          </label>
          <textarea
            ref={ref}
            id="try-area"
            className="field"
            rows={3}
            placeholder={t("onb.try.placeholder", { keys: comboLabel(settings.hotkey) })}
            value={text}
            onChange={(e) => setText(e.target.value)}
          />
          {latency !== null && (
            <span className="ok-line" role="status">
              <Check className="ic" />
              {latency > 0 ? t("onb.try.ok", { ms: fmtNumber(latency, lang) }) : t("onb.try.okNoMs")}
            </span>
          )}
        </div>
      </div>
    </>
  );
}

function DoneStep() {
  const t = useT();
  const { settings } = useStore();
  const now = new Date();
  const time = now.toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit" });
  const date = now.toLocaleDateString(undefined, { day: "2-digit", month: "2-digit", year: "numeric" });
  return (
    <>
      <p className="micro">{t("onb.done.eyebrow")}</p>
      <h2 className="onb-h">{t("onb.done.title")}</h2>
      <p className="onb-p">
        {t("onb.done.hold")} <Caps keys={settings.hotkey} /> {t("onb.done.body")}
      </p>
      <div className="tray-call" aria-hidden="true">
        <span className="tray-pin">
          <ArrowRight className="ic" />
          Flowz
        </span>
        <div className="tray-demo">
          <ChevronUp className="ic" />
          <Mark />
          <Wifi className="ic" />
          <Volume2 className="ic" />
          <span className="tray-time">
            <span>{time}</span>
            <span>{date}</span>
          </span>
        </div>
      </div>
    </>
  );
}
