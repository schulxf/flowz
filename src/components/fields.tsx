// Composite controls shared by Ajustes and Onboarding.
import { useEffect, useRef, useState } from "react";
import { Check, ExternalLink, Mic, RotateCcw, Square, TriangleAlert, Wifi } from "lucide-react";
import { errorMessage, invoke, listen, openExternal } from "../lib/ipc";
import { useT } from "../lib/i18n";
import { useStore } from "../lib/store";
import { providerInfo } from "../lib/providers";
import type { InputDevice, TranscriptionProvider } from "../lib/types";
import { Button, Caps, Select, TubeSvg, useLevelRef, useLiveTube } from "./ui";

export const DEFAULT_HOTKEY = [0x11, 0x5b];

// ---------------------------------------------------------------------------
// Hotkey capture
// ---------------------------------------------------------------------------

export function HotkeyField() {
  const t = useT();
  const { settings, update } = useStore();
  const [capturing, setCapturing] = useState(false);
  const [live, setLive] = useState<number[]>([]);

  useEffect(() => {
    if (!capturing) return;
    const un = listen("hotkey-capture", ({ keys, done }) => {
      setLive(keys);
      if (done) {
        setCapturing(false);
        if (keys.length) update((s) => void (s.hotkey = keys));
      }
    });
    return () => {
      un.then((f) => f());
    };
  }, [capturing, update]);

  useEffect(
    () => () => {
      if (capturing) void invoke("cancel_hotkey_capture");
    },
    [capturing],
  );

  const start = async () => {
    setLive([]);
    setCapturing(true);
    await invoke("start_hotkey_capture");
  };
  const cancel = async () => {
    setCapturing(false);
    await invoke("cancel_hotkey_capture");
  };
  const isDefault = settings.hotkey.length === 2 && DEFAULT_HOTKEY.every((k) => settings.hotkey.includes(k));

  return (
    <div className="hk" aria-live="polite">
      {capturing ? (
        live.length ? (
          <Caps keys={live} live />
        ) : (
          <span className="hk-capture">{t("hk.capturing")}</span>
        )
      ) : (
        <Caps keys={settings.hotkey} />
      )}
      {capturing ? (
        <Button variant="ghost" onClick={cancel}>
          {t("common.cancel")}
        </Button>
      ) : (
        <>
          {!isDefault && (
            <Button variant="ghost" icon={<RotateCcw className="ic" />} onClick={() => update((s) => void (s.hotkey = [...DEFAULT_HOTKEY]))}>
              {t("hk.reset")}
            </Button>
          )}
          <Button onClick={start}>{t("hk.record")}</Button>
        </>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// API key
// ---------------------------------------------------------------------------

type TestState = { kind: "idle" } | { kind: "testing" } | { kind: "ok"; ms: number } | { kind: "error"; msg: string };

export function ApiKeyField({
  provider,
  autoTest = false,
  onVerified,
  showTest = true,
}: {
  provider: TranscriptionProvider;
  autoTest?: boolean;
  onVerified?: (ms: number) => void;
  showTest?: boolean;
}) {
  const t = useT();
  const { secrets, setSecrets } = useStore();
  const info = providerInfo(provider);
  const stored = secrets[provider];
  const [editing, setEditing] = useState(!stored);
  const [value, setValue] = useState("");
  const [saving, setSaving] = useState(false);
  const [test, setTest] = useState<TestState>({ kind: "idle" });
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    setEditing(!secrets[provider]);
    setValue("");
    setTest({ kind: "idle" });
  }, [provider]); // eslint-disable-line react-hooks/exhaustive-deps

  const runTest = async () => {
    setTest({ kind: "testing" });
    try {
      const r = await invoke("test_provider", { provider });
      setTest({ kind: "ok", ms: r.latencyMs });
      onVerified?.(r.latencyMs);
    } catch (err) {
      setTest({ kind: "error", msg: errorMessage(err) });
    }
  };

  const save = async () => {
    const key = value.trim();
    if (!key) {
      setTest({ kind: "error", msg: t("key.empty") });
      return;
    }
    setSaving(true);
    try {
      setSecrets(await invoke("set_api_key", { provider, key }));
      setValue("");
      setEditing(false);
      if (autoTest) await runTest();
      else setTest({ kind: "idle" });
    } catch (err) {
      setTest({ kind: "error", msg: errorMessage(err) });
    } finally {
      setSaving(false);
    }
  };

  const remove = async () => {
    setSecrets(await invoke("delete_api_key", { provider }));
    setEditing(true);
    setTest({ kind: "idle" });
    window.setTimeout(() => inputRef.current?.focus(), 0);
  };

  return (
    <div className="onb-form">
      {editing || !stored ? (
        <form
          className="key-edit"
          noValidate
          onSubmit={(e) => {
            e.preventDefault();
            void save();
          }}
        >
          <label className="sr-only" htmlFor={`key-${provider}`}>
            {t("tx.key")}
          </label>
          <input
            ref={inputRef}
            id={`key-${provider}`}
            className="field mono"
            type="password"
            placeholder={info.keyPrefix ? `${info.keyPrefix}…` : t("key.placeholder")}
            value={value}
            onChange={(e) => setValue(e.target.value)}
            autoComplete="off"
            spellCheck={false}
          />
          <Button type="submit" variant="lit" loading={saving}>
            {autoTest ? t("key.saveTest") : t("key.save")}
          </Button>
          {stored && (
            <Button variant="ghost" onClick={() => setEditing(false)}>
              {t("common.cancel")}
            </Button>
          )}
        </form>
      ) : (
        <div className="key-saved">
          <span className="key-mask mono">{stored}</span>
          <Button variant="ghost" onClick={() => setEditing(true)}>
            {t("key.replace")}
          </Button>
          <Button variant="danger" onClick={remove}>
            {t("key.remove")}
          </Button>
        </div>
      )}

      {showTest && stored && !editing && (
        <div className="set-row">
          <Button
            icon={<Wifi className="ic" />}
            loading={test.kind === "testing"}
            onClick={runTest}
          >
            {test.kind === "testing" ? t("tx.testing") : t("tx.test")}
          </Button>
          <TestMsg test={test} />
        </div>
      )}
      {(!showTest || editing || !stored) && test.kind !== "idle" && <TestMsg test={test} />}
      {info.consoleUrl && (
        <button className="linkbtn" type="button" onClick={() => void openExternal(info.consoleUrl!)}>
          {t("key.get", { p: info.name })} <ExternalLink className="ic" />
        </button>
      )}
    </div>
  );
}

function TestMsg({ test }: { test: TestState }) {
  const t = useT();
  if (test.kind === "ok")
    return (
      <span className="msg msg-row is-ok" role="status">
        <Check className="ic" /> {t("tx.test.ok", { ms: test.ms })}
      </span>
    );
  if (test.kind === "error")
    return (
      <span className="msg msg-row is-bad" role="alert">
        <TriangleAlert className="ic" /> {test.msg}
      </span>
    );
  return null;
}

// ---------------------------------------------------------------------------
// Microphone picker + live tube meter
// ---------------------------------------------------------------------------

export function useInputDevices(): InputDevice[] | null {
  const [devices, setDevices] = useState<InputDevice[] | null>(null);
  useEffect(() => {
    invoke("list_input_devices")
      .then(setDevices)
      .catch(() => setDevices([]));
  }, []);
  return devices;
}

export function MicSelect({ id }: { id?: string }) {
  const t = useT();
  const { settings, update } = useStore();
  const devices = useInputDevices();
  const device = settings.audio.device;
  const missing = device && devices && !devices.some((d) => d.name === device);
  const def = devices?.find((d) => d.isDefault);
  return (
    <Select id={id} value={device ?? ""} aria-label={t("audio.device")} onChange={(e) => update((s) => void (s.audio.device = e.target.value || null))}>
      <option value="">
        {t("audio.device.default")}
        {def ? ` · ${def.name}` : ""}
      </option>
      {missing && <option value={device!}>{device}</option>}
      {devices?.map((d) => (
        <option key={d.name} value={d.name}>
          {d.name}
        </option>
      ))}
    </Select>
  );
}

/** Runs the backend mic test while `on`, restarting when the device changes. */
export function useMicTest(on: boolean) {
  const { settings } = useStore();
  const device = settings.audio.device;
  useEffect(() => {
    if (!on) return;
    void invoke("start_mic_test", { device });
    return () => {
      void invoke("stop_mic_test");
    };
  }, [on, device]);
  return useLevelRef("mic-level", on);
}

export function MicMeter({ on, className = "meter-tube", gain = 0.42, onHeard }: { on: boolean; className?: string; gain?: number; onHeard?: () => void }) {
  const level = useMicTest(on);
  const ref = useRef<SVGSVGElement>(null);
  useLiveTube(ref, level, on, gain);
  useEffect(() => {
    if (!on || !onHeard) return;
    const id = window.setInterval(() => {
      if ((level.current ?? 0) > 0.12) {
        onHeard();
        window.clearInterval(id);
      }
    }, 120);
    return () => window.clearInterval(id);
  }, [on, onHeard, level]);
  return <TubeSvg ref={ref} className={className} />;
}

export function MicPicker() {
  const t = useT();
  const [testing, setTesting] = useState(false);
  return (
    <>
      <div className="set-row">
        <MicSelect />
        <Button
          variant={testing ? "lit" : "default"}
          icon={testing ? <Square className="ic" /> : <Mic className="ic" />}
          onClick={() => setTesting(!testing)}
        >
          {testing ? t("audio.test.stop") : t("audio.test.start")}
        </Button>
      </div>
      <div className="meter" aria-hidden="true">
        <MicMeter on={testing} />
      </div>
      <p className="set-desc">{testing ? t("audio.test.live") : t("audio.test.hint")}</p>
    </>
  );
}
