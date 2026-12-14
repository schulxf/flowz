import { useEffect, useRef, useState } from "react";
import { ArrowLeft, ArrowRight, Check, ExternalLink, Lock, MousePointerClick, PartyPopper, Zap } from "lucide-react";
import { listen, openExternal } from "../lib/ipc";
import { useT } from "../lib/i18n";
import { useStore } from "../lib/store";
import { TRANSCRIPTION_PROVIDERS, providerInfo } from "../lib/providers";
import { ApiKeyField, MicPicker } from "../components/fields";
import { AppTile, Button, Combo, FlowzMark, Segmented } from "../components/ui";

const STEPS = ["welcome", "key", "mic", "try", "done"] as const;
type Step = (typeof STEPS)[number];

export function Onboarding() {
  const t = useT();
  const { update } = useStore();
  const [step, setStep] = useState<Step>("welcome");
  const [dir, setDir] = useState<1 | -1>(1);
  const idx = STEPS.indexOf(step);

  const go = (to: Step) => {
    setDir(STEPS.indexOf(to) > idx ? 1 : -1);
    setStep(to);
  };
  const next = () => go(STEPS[Math.min(idx + 1, STEPS.length - 1)]);
  const back = () => go(STEPS[Math.max(idx - 1, 0)]);
  const finish = () => update((s) => void (s.onboardingCompleted = true));

  return (
    <div className="onboarding">
      <div className="onb-top">
        <div className="onb-progress" aria-label={t("onb.step", { n: idx + 1, t: STEPS.length })}>
          {STEPS.map((s, i) => (
            <span key={s} className={`onb-dot ${i < idx ? "is-done" : ""} ${i === idx ? "is-current" : ""}`} />
          ))}
        </div>
        {step !== "done" && (
          <button className="link-btn onb-skip" onClick={finish}>
            {t("onb.skip")}
          </button>
        )}
      </div>

      <div className={`onb-stage dir-${dir === 1 ? "fwd" : "back"}`} key={step}>
        {step === "welcome" && <Welcome onNext={next} />}
        {step === "key" && <KeyStep />}
        {step === "mic" && <MicStep />}
        {step === "try" && <TryStep />}
        {step === "done" && <Done onFinish={finish} />}
      </div>

      {step !== "welcome" && step !== "done" && (
        <div className="onb-nav">
          <Button variant="ghost" icon={<ArrowLeft size={15} />} onClick={back}>
            {t("onb.back")}
          </Button>
          <span className="muted-sm tabular">{t("onb.step", { n: idx + 1, t: STEPS.length })}</span>
          <Button variant="primary" iconRight={<ArrowRight size={15} />} onClick={next}>
            {t("onb.next")}
          </Button>
        </div>
      )}
    </div>
  );
}

function Welcome({ onNext }: { onNext: () => void }) {
  const t = useT();
  const { settings } = useStore();
  return (
    <div className="onb-welcome">
      <div className="onb-ribbon" aria-hidden="true">
        <FlowzMark size={132} strokeWidth={7} />
      </div>
      <h1 className="onb-display">{t("onb.welcome.title")}</h1>
      <p className="onb-lead">{t("onb.welcome.body")}</p>
      <div className="onb-combo">
        <Combo keys={settings.hotkey} size="lg" />
      </div>
      <ul className="onb-points">
        <li>
          <Zap size={15} /> {t("onb.welcome.p1")}
        </li>
        <li>
          <MousePointerClick size={15} /> {t("onb.welcome.p2")}
        </li>
        <li>
          <Lock size={15} /> {t("onb.welcome.p3")}
        </li>
      </ul>
      <Button variant="primary" size="lg" iconRight={<ArrowRight size={16} />} onClick={onNext} autoFocus>
        {t("onb.welcome.cta")}
      </Button>
    </div>
  );
}

function KeyStep() {
  const t = useT();
  const { settings, update } = useStore();
  const provider = settings.transcription.provider;
  const [ok, setOk] = useState<number | null>(null);
  const [other, setOther] = useState(provider !== "groq");

  return (
    <div className="onb-card">
      <h2 className="onb-title">{t("onb.key.title")}</h2>
      <p className="onb-body">{t("onb.key.body")}</p>

      {!other ? (
        <Button variant="secondary" icon={<ExternalLink size={14} />} onClick={() => void openExternal("https://console.groq.com/keys")}>
          {t("onb.key.open")}
        </Button>
      ) : (
        <Segmented
          label={t("tx.provider")}
          value={provider}
          onChange={(v) =>
            update((s) => {
              s.transcription.provider = v;
              s.transcription.model = providerInfo(v).models[0] ?? s.transcription.model;
            })
          }
          options={TRANSCRIPTION_PROVIDERS.filter((p) => p.id !== "custom").map((p) => ({ value: p.id, label: p.name }))}
        />
      )}

      <div className="onb-field">
        <ApiKeyField provider={provider} autoTest onVerified={setOk} />
      </div>
      {ok !== null && (
        <p className="onb-success">
          <Check size={16} /> {t("onb.key.ok", { ms: ok })}
        </p>
      )}
      {!other && (
        <button className="link-btn" onClick={() => setOther(true)}>
          {t("onb.key.other")}
        </button>
      )}
    </div>
  );
}

function MicStep() {
  const t = useT();
  const [heard, setHeard] = useState(false);
  return (
    <div className="onb-card">
      <h2 className="onb-title">{t("onb.mic.title")}</h2>
      <p className="onb-body">{t("onb.mic.body")}</p>
      <div className="onb-field">
        <MicPicker autoStart onHeard={() => setHeard(true)} />
      </div>
      <p className={heard ? "onb-success" : "muted-sm"} aria-live="polite">
        {heard ? (
          <>
            <Check size={16} /> {t("onb.mic.good")}
          </>
        ) : (
          t("onb.mic.quiet")
        )}
      </p>
    </div>
  );
}

function TryStep() {
  const t = useT();
  const { settings } = useStore();
  const [text, setText] = useState("");
  const [success, setSuccess] = useState(false);
  const ref = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    ref.current?.focus();
    const un = listen("engine-state", (s) => {
      if (s.phase === "done") setSuccess(true);
    });
    return () => {
      un.then((f) => f());
    };
  }, []);

  return (
    <div className="onb-card">
      <h2 className="onb-title">{t("onb.try.title")}</h2>
      <p className="onb-body">{t("onb.try.body")}</p>
      <div className="onb-combo">
        <Combo keys={settings.hotkey} size="lg" />
      </div>
      <textarea
        ref={ref}
        className={`textarea onb-try ${success ? "is-success" : ""}`}
        rows={4}
        placeholder={t("onb.try.placeholder")}
        value={text}
        onChange={(e) => setText(e.target.value)}
      />
      {success && (
        <p className="onb-success onb-celebrate">
          <PartyPopper size={16} /> {t("onb.try.success")}
        </p>
      )}
    </div>
  );
}

function Done({ onFinish }: { onFinish: () => void }) {
  const t = useT();
  return (
    <div className="onb-welcome">
      <AppTile size={72} />
      <h1 className="onb-display">{t("onb.done.title")}</h1>
      <p className="onb-lead">{t("onb.done.body")}</p>
      <ul className="onb-tips">
        <li>{t("onb.done.tip1")}</li>
        <li>{t("onb.done.tip2")}</li>
        <li>{t("onb.done.tip3")}</li>
      </ul>
      <Button variant="primary" size="lg" iconRight={<ArrowRight size={16} />} onClick={onFinish} autoFocus>
        {t("onb.done.cta")}
      </Button>
    </div>
  );
}
