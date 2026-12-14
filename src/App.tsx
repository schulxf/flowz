import { useEffect, useLayoutEffect, useMemo, useState } from "react";
import { invoke, listen } from "./lib/ipc";
import { I18nContext, makeT, useT, type I18nKey } from "./lib/i18n";
import { StoreProvider, useStore } from "./lib/store";
import type { EngineState, SecretStatus, Settings } from "./lib/types";
import { Titlebar } from "./components/Titlebar";
import { Caps, GlowDefs } from "./components/ui";
import { HomePage } from "./pages/Home";
import { HistoryPage } from "./pages/History";
import { DictionaryPage } from "./pages/Dictionary";
import { SettingsPage, SECTION_IDS, type SettingsSection } from "./pages/Settings";
import { Onboarding } from "./pages/Onboarding";

export type Page = "home" | "history" | "dictionary" | "settings";

interface Boot {
  settings: Settings;
  secrets: SecretStatus;
  engine: EngineState;
}

export function Root() {
  const [boot, setBoot] = useState<Boot | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    // The core may still be starting up (e.g. migrating 1.x data): retry briefly before failing.
    const load = async (attempt: number): Promise<void> => {
      try {
        const [settings, secrets, engine] = await Promise.all([
          invoke("get_settings"),
          invoke("get_secret_status"),
          invoke("get_engine_state"),
        ]);
        if (!cancelled) setBoot({ settings, secrets, engine });
      } catch (e) {
        if (cancelled) return;
        if (attempt < 20) {
          window.setTimeout(() => void load(attempt + 1), 250);
        } else {
          setError(String(e));
        }
      }
    };
    void load(0);
    return () => {
      cancelled = true;
    };
  }, []);

  if (error) return <div className="boot-error">Flowz: {error}</div>;
  if (!boot) return <div className="boot" />;

  return (
    <StoreProvider initial={boot.settings} initialSecrets={boot.secrets} initialEngine={boot.engine}>
      <LocalizedApp />
    </StoreProvider>
  );
}

function LocalizedApp() {
  const { settings } = useStore();
  const i18n = useMemo(() => ({ t: makeT(settings.uiLanguage), lang: settings.uiLanguage }), [settings.uiLanguage]);

  useLayoutEffect(() => {
    // Neon Crepúsculo has one theme by design.
    document.documentElement.dataset.theme = "dark";
    document.documentElement.lang = settings.uiLanguage;
  }, [settings.uiLanguage]);

  return (
    <I18nContext.Provider value={i18n}>
      <GlowDefs />
      {settings.onboardingCompleted ? (
        <Shell />
      ) : (
        <div className="app is-onboarding">
          <Titlebar showStatus={false} />
          <Onboarding />
        </div>
      )}
    </I18nContext.Provider>
  );
}

const NAV: { id: Page; label: I18nKey }[] = [
  { id: "home", label: "nav.home" },
  { id: "history", label: "nav.history" },
  { id: "dictionary", label: "nav.dictionary" },
  { id: "settings", label: "nav.settings" },
];

function Shell() {
  const t = useT();
  const { settings } = useStore();
  const params = new URLSearchParams(window.location.search);
  const initial = params.get("page") as Page | null;
  const initialSection = params.get("section") as SettingsSection | null;
  const [page, setPage] = useState<Page>(initial && NAV.some((n) => n.id === initial) ? initial : "home");
  const [section, setSection] = useState<SettingsSection>(
    initialSection && SECTION_IDS.includes(initialSection) ? initialSection : "general",
  );

  // The tray (or an error) can ask us to open a page: "settings", "history", "settings/audio"...
  useEffect(() => {
    const un = listen("navigate", (target) => {
      const [p, s] = target.split("/");
      if (NAV.some((n) => n.id === p)) setPage(p as Page);
      if (s && SECTION_IDS.includes(s as SettingsSection)) setSection(s as SettingsSection);
    });
    return () => {
      un.then((f) => f());
    };
  }, []);

  // Ctrl+1..4 jumps between pages.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!e.ctrlKey || e.altKey || e.metaKey) return;
      const i = Number(e.key) - 1;
      if (i >= 0 && i < NAV.length) {
        e.preventDefault();
        setPage(NAV[i].id);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const go = (p: Page, s?: SettingsSection) => {
    setPage(p);
    if (s) setSection(s);
  };

  return (
    <div className="app">
      <Titlebar />
      <nav className="nav" aria-label="Flowz">
        {NAV.map(({ id, label }, i) => (
          <button
            key={id}
            className="nav-link"
            aria-current={page === id ? "page" : undefined}
            onClick={() => setPage(id)}
            title={`${t(label)} · Ctrl+${i + 1}`}
          >
            {t(label)}
          </button>
        ))}
        <button className="nav-hk micro" onClick={() => go("settings", "general")} title={t("nav.hotkeyTitle")}>
          <span>{t("nav.dictate")}</span>
          <Caps keys={settings.hotkey} />
        </button>
      </nav>

      <main className="main" key={page}>
        {page === "home" && <HomePage go={go} />}
        {page === "history" && <HistoryPage />}
        {page === "dictionary" && <DictionaryPage />}
        {page === "settings" && <SettingsPage section={section} onSection={setSection} />}
      </main>
    </div>
  );
}
