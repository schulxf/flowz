import { useEffect, useLayoutEffect, useMemo, useState } from "react";
import { BookOpen, History as HistoryIcon, House, Settings as SettingsIcon } from "lucide-react";
import { invoke, listen } from "./lib/ipc";
import { I18nContext, makeT, useT, type I18nKey } from "./lib/i18n";
import { StoreProvider, useResolvedTheme, useStore } from "./lib/store";
import type { EngineState, SecretStatus, Settings } from "./lib/types";
import { Titlebar } from "./components/Titlebar";
import { StatusChip } from "./components/StatusChip";
import { Combo } from "./components/ui";
import { HomePage } from "./pages/Home";
import { HistoryPage } from "./pages/History";
import { DictionaryPage } from "./pages/Dictionary";
import { SettingsPage, type SettingsSection } from "./pages/Settings";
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
      <ThemedApp />
    </StoreProvider>
  );
}

function ThemedApp() {
  const { settings } = useStore();
  const theme = useResolvedTheme(settings.theme);
  const i18n = useMemo(() => ({ t: makeT(settings.uiLanguage), lang: settings.uiLanguage }), [settings.uiLanguage]);

  useLayoutEffect(() => {
    document.documentElement.dataset.theme = theme;
    document.documentElement.lang = settings.uiLanguage;
  }, [theme, settings.uiLanguage]);

  return (
    <I18nContext.Provider value={i18n}>
      <div className="app-frame">
        <Titlebar />
        {settings.onboardingCompleted ? <Shell /> : <Onboarding />}
      </div>
    </I18nContext.Provider>
  );
}

const NAV: { id: Page; icon: typeof House; label: I18nKey }[] = [
  { id: "home", icon: House, label: "nav.home" },
  { id: "history", icon: HistoryIcon, label: "nav.history" },
  { id: "dictionary", icon: BookOpen, label: "nav.dictionary" },
  { id: "settings", icon: SettingsIcon, label: "nav.settings" },
];

function Shell() {
  const t = useT();
  const { settings } = useStore();
  const initial = (new URLSearchParams(window.location.search).get("page") as Page) ?? "home";
  const initialSection = new URLSearchParams(window.location.search).get("section") as SettingsSection | null;
  const [page, setPage] = useState<Page>(NAV.some((n) => n.id === initial) ? initial : "home");
  const [section, setSection] = useState<SettingsSection>(initialSection ?? "general");

  // The tray can ask us to open a page ("settings", "history", "settings/audio"...).
  useEffect(() => {
    const un = listen("navigate", (target) => {
      const [p, s] = target.split("/");
      if (NAV.some((n) => n.id === p)) setPage(p as Page);
      if (s) setSection(s as SettingsSection);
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
    <div className="shell">
      <nav className="sidebar" aria-label="Flowz">
        <ul className="nav">
          {NAV.map(({ id, icon: Icon, label }, i) => (
            <li key={id}>
              <button
                className={`nav-item ${page === id ? "is-active" : ""}`}
                aria-current={page === id ? "page" : undefined}
                onClick={() => setPage(id)}
                title={`${t(label)} (Ctrl+${i + 1})`}
              >
                <Icon size={17} strokeWidth={1.9} />
                <span>{t(label)}</span>
              </button>
            </li>
          ))}
        </ul>

        <div className="sidebar-foot">
          <button className="sidebar-hotkey" onClick={() => go("settings", "general")}>
            <span className="sidebar-hotkey-label">{t("nav.hotkey")}</span>
            <Combo keys={settings.hotkey} size="sm" />
          </button>
          <StatusChip />
        </div>
      </nav>

      <main className="content" key={page}>
        {page === "home" && <HomePage go={go} />}
        {page === "history" && <HistoryPage />}
        {page === "dictionary" && <DictionaryPage />}
        {page === "settings" && <SettingsPage section={section} onSection={setSection} />}
      </main>
    </div>
  );
}
