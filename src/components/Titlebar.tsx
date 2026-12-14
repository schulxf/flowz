import { useEffect, useState } from "react";
import { Minus, Square, X, Copy as Restore } from "lucide-react";
import { isTauri, windowControls } from "../lib/ipc";
import { useT } from "../lib/i18n";
import { useStore } from "../lib/store";
import { FlowzMark } from "./ui";

export function Titlebar() {
  const t = useT();
  const { saveStatus } = useStore();
  const [maximized, setMaximized] = useState(false);

  useEffect(() => {
    void windowControls.isMaximized().then(setMaximized);
    const un = windowControls.onResized(() => void windowControls.isMaximized().then(setMaximized));
    return () => {
      un.then((f) => f());
    };
  }, []);

  return (
    <header className="titlebar" data-tauri-drag-region>
      <div className="titlebar-brand" data-tauri-drag-region>
        <FlowzMark size={18} strokeWidth={10} />
        <span className="titlebar-name" data-tauri-drag-region>
          Flowz
        </span>
        {!isTauri && !new URLSearchParams(location.search).has("shot") && (
          <span className="titlebar-mock">preview</span>
        )}
      </div>

      <div className="titlebar-center" data-tauri-drag-region>
        <span className={`save-indicator is-${saveStatus}`} aria-live="polite">
          {saveStatus === "saving" && t("settings.saving")}
          {saveStatus === "saved" && t("settings.saved")}
          {saveStatus === "error" && t("settings.saveError")}
        </span>
      </div>

      <div className="window-controls">
        <button className="wc" aria-label={t("window.minimize")} title={t("window.minimize")} onClick={() => windowControls.minimize()}>
          <Minus size={15} strokeWidth={1.6} />
        </button>
        <button className="wc" aria-label={t("window.maximize")} title={t("window.maximize")} onClick={() => windowControls.toggleMaximize()}>
          {maximized ? <Restore size={12} strokeWidth={1.6} /> : <Square size={11.5} strokeWidth={1.6} />}
        </button>
        <button className="wc wc-close" aria-label={t("window.close")} title={t("window.close")} onClick={() => windowControls.hide()}>
          <X size={16} strokeWidth={1.6} />
        </button>
      </div>
    </header>
  );
}
