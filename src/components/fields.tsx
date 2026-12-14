// Composite controls shared by Settings and Onboarding.
import { useEffect, useRef, useState } from "react";
import { Check, ExternalLink, KeyRound, Mic, RotateCcw, Square, Wifi, XCircle } from "lucide-react";
import { errorMessage, invoke, listen, openExternal } from "../lib/ipc";
import { useT } from "../lib/i18n";
import { useStore } from "../lib/store";
import { providerInfo } from "../lib/providers";
import { useLevelEvent } from "../lib/hooks";
import type { InputDevice, TranscriptionProvider } from "../lib/types";
import { Button, Combo, LevelMeter, Select, Spinner, TextInput, useSmoothedLevel } from "./ui";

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
        if (keys.length) {
          update((s) => {
            s.hotkey = keys;
          });
        }
      }
    });
    return () => {
      un.then((f) => f());
    };
  }, [capturing, update]);

  // Stop capturing if the page unmounts mid-capture.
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
    <div className="hotkey-field">
      <div className={`hotkey-display ${capturing ? "is-capturing" : ""}`} aria-live="polite">
        {capturing ? (
          live.length ? (
            <Combo keys={live} live />
          ) : (
            <span className="hotkey-wait">{t("general.hotkey.capturing")}</span>
          )
        ) : (
          <Combo keys={settings.hotkey} />
        )}
      </div>
      {capturing ? (
        <Button size="sm" variant="ghost" onClick={cancel}>
          {t("general.hotkey.cancel")}
        </Button>
      ) : (
        <>
          {!isDefault && (
            <Button
              size="sm"
              variant="ghost"
              icon={<RotateCcw size={13} />}
              onClick={() =>
                update((s) => {
                  s.hotkey = [...DEFAULT_HOTKEY];
                })
              }
            >
              {t("general.hotkey.reset")}
            </Button>
          )}
          <Button size="sm" onClick={start}>
            {t("general.hotkey.change")}
          </Button>
        </>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// API key
// ---------------------------------------------------------------------------

type TestState = { kind: "idle" } | { kind: "testing" } | { kind: "ok"; ms: number } | { kind: "error"; msg: string };

export function ApiKeyField({ provider, autoTest = false, onVerified }: { provider: TranscriptionProvider; autoTest?: boolean; onVerified?: (ms: number) => void }) {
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
    if (!key) return;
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
    <div className="apikey">
      {editing || !stored ? (
        <form
          className="inline-form"
          onSubmit={(e) => {
            e.preventDefault();
            void save();
          }}
        >
          <TextInput
            ref={inputRef}
            type="password"
            mono
            icon={<KeyRound size={14} />}
            placeholder={info.keyPrefix ? `${info.keyPrefix}…` : t("tx.apiKey.placeholder")}
            value={value}
            onChange={(e) => setValue(e.target.value)}
            aria-label={t("tx.apiKey")}
            autoComplete="off"
          />
          <Button type="submit" variant="primary" loading={saving} disabled={!value.trim()}>
            {t("tx.apiKey.save")}
          </Button>
          {stored && (
            <Button variant="ghost" onClick={() => setEditing(false)}>
              {t("history.cancel")}
            </Button>
          )}
        </form>
      ) : (
        <div className="apikey-stored">
          <span className="apikey-hint">
            <Check size={14} className="ok-ico" />
            <span>{t("tx.apiKey.stored")}</span>
            <code>{stored}</code>
          </span>
          <div className="apikey-actions">
            <Button size="sm" variant="ghost" onClick={() => setEditing(true)}>
              {t("tx.apiKey.replace")}
            </Button>
            <Button size="sm" variant="danger-ghost" onClick={remove}>
              {t("tx.apiKey.remove")}
            </Button>
          </div>
        </div>
      )}

      <div className="apikey-foot">
        {stored && (
          <Button
            size="sm"
            variant="secondary"
            icon={test.kind === "testing" ? <Spinner size={13} /> : <Wifi size={14} />}
            onClick={runTest}
            disabled={test.kind === "testing"}
          >
            {test.kind === "testing" ? t("tx.testing") : t("tx.test")}
          </Button>
        )}
        {test.kind === "ok" && (
          <span className="inline-status is-ok" role="status">
            <Check size={14} /> {t("tx.test.ok", { ms: test.ms })}
          </span>
        )}
        {test.kind === "error" && (
          <span className="inline-status is-bad" role="alert">
            <XCircle size={14} /> {test.msg}
          </span>
        )}
        {info.consoleUrl && (
          <button className="link-btn apikey-get" onClick={() => void openExternal(info.consoleUrl!)}>
            {t("tx.apiKey.get")} <ExternalLink size={12} />
          </button>
        )}
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Microphone picker + live meter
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

export function MicPicker({ autoStart = false, onHeard }: { autoStart?: boolean; onHeard?: () => void }) {
  const t = useT();
  const { settings, update } = useStore();
  const devices = useInputDevices();
  const [testing, setTesting] = useState(false);
  const raw = useLevelEvent("mic-level", testing);
  const level = useSmoothedLevel(raw, 0.6, 0.1);
  const heard = useRef(false);
  const device = settings.audio.device;

  useEffect(() => {
    if (testing && raw > 0.12 && !heard.current) {
      heard.current = true;
      onHeard?.();
    }
  }, [raw, testing, onHeard]);

  // (Re)start the meter when the device changes while testing.
  useEffect(() => {
    if (!testing) return;
    void invoke("start_mic_test", { device });
    return () => {
      void invoke("stop_mic_test");
    };
  }, [testing, device]);

  useEffect(() => {
    if (autoStart) setTesting(true);
  }, [autoStart]);

  const selectValue = device ?? "";
  const missing = device && devices && !devices.some((d) => d.name === device);

  return (
    <div className="mic-picker">
      <div className="inline-form">
        <Select
          value={selectValue}
          aria-label={t("audio.device")}
          onChange={(e) =>
            update((s) => {
              s.audio.device = e.target.value || null;
            })
          }
        >
          <option value="">
            {t("audio.device.default")}
            {devices?.find((d) => d.isDefault) ? ` · ${devices.find((d) => d.isDefault)!.name}` : ""}
          </option>
          {missing && <option value={device!}>{device}</option>}
          {devices?.map((d) => (
            <option key={d.name} value={d.name}>
              {d.name}
            </option>
          ))}
        </Select>
        <Button
          variant={testing ? "secondary" : "secondary"}
          icon={testing ? <Square size={12} fill="currentColor" /> : <Mic size={15} />}
          onClick={() => setTesting(!testing)}
        >
          {testing ? t("audio.meter.stop") : t("audio.meter.start")}
        </Button>
      </div>
      <div className={`mic-meter ${testing ? "is-live" : ""}`}>
        <LevelMeter level={level} bars={32} />
      </div>
    </div>
  );
}
