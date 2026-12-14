import { useMemo, useState } from "react";
import { ChevronDown, ChevronUp, Search, Sparkles, Trash2 } from "lucide-react";
import { invoke } from "../lib/ipc";
import { useLang, useT } from "../lib/i18n";
import { useHistory } from "../lib/hooks";
import { dayKey, fmtDayHeading, fmtNumber, fmtTime } from "../lib/format";
import type { HistoryEntry } from "../lib/types";
import { Button, CopyBtn, appDisplayName } from "../components/ui";

export function HistoryPage() {
  const t = useT();
  const lang = useLang();
  const [query, setQuery] = useState("");
  const [confirming, setConfirming] = useState(false);
  const { items, hasMore, loadMore, remove } = useHistory(query.trim());

  const groups = useMemo(() => {
    const out: { key: string; heading: string; entries: HistoryEntry[] }[] = [];
    for (const h of items ?? []) {
      const key = dayKey(h.timestamp);
      let g = out[out.length - 1];
      if (!g || g.key !== key) {
        g = { key, heading: fmtDayHeading(h.timestamp, lang, t("common.today"), t("common.yesterday")), entries: [] };
        out.push(g);
      }
      g.entries.push(h);
    }
    return out;
  }, [items, lang, t]);

  const total = items?.length ?? 0;
  const isEmpty = items !== null && total === 0 && !query;

  const clearAll = async () => {
    await invoke("clear_history");
    setConfirming(false);
  };

  return (
    <div className="page is-entering">
      <header className="page-head">
        <div>
          <h1 className="page-title">{t("history.title")}</h1>
          <p className="page-sub">{t("history.sub")}</p>
        </div>
      </header>

      {!isEmpty && (
        <div className="hist-tools">
          <label className="search">
            <span className="sr-only">{t("history.search")}</span>
            <Search className="ic" aria-hidden="true" />
            <input
              className="field"
              type="search"
              placeholder={t("history.search")}
              value={query}
              autoComplete="off"
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={(e) => e.key === "Escape" && setQuery("")}
            />
          </label>
          <Button variant="ghost" icon={<Trash2 className="ic" />} onClick={() => setConfirming(true)} disabled={confirming}>
            {t("history.clear")}
          </Button>
        </div>
      )}

      {confirming && (
        <div className="confirm" role="alertdialog" aria-labelledby="hist-confirm">
          <p id="hist-confirm">{t("history.clear.confirm", { n: hasMore ? `${fmtNumber(total, lang)}+` : fmtNumber(total, lang) })}</p>
          <Button variant="ghost" onClick={() => setConfirming(false)} autoFocus>
            {t("common.cancel")}
          </Button>
          <Button variant="warn" onClick={clearAll}>
            {t("history.clear.yes")}
          </Button>
        </div>
      )}

      {isEmpty && (
        <div className="empty">
          <p className="empty-title">{t("history.empty.title")}</p>
          <p className="dim">{t("history.empty.body")}</p>
        </div>
      )}

      {items && total === 0 && query && (
        <div className="empty">
          <p className="empty-title">{t("history.noResults", { q: query.trim() })}</p>
          <p className="dim">{t("history.noResults.body")}</p>
        </div>
      )}

      {groups.map((g) => (
        <section key={g.key} aria-label={g.heading}>
          <h2 className="micro hist-day">{g.heading}</h2>
          <ul>
            {g.entries.map((h) => (
              <Entry key={h.id} entry={h} onDeleted={() => remove(h.id)} />
            ))}
          </ul>
        </section>
      ))}

      {hasMore && (
        <div className="more">
          <Button onClick={() => void loadMore()}>{t("history.more")}</Button>
        </div>
      )}
    </div>
  );
}

function Entry({ entry: h, onDeleted }: { entry: HistoryEntry; onDeleted: () => void }) {
  const t = useT();
  const lang = useLang();
  const [open, setOpen] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const differs = h.rawText.trim() !== h.text.trim();

  const del = async () => {
    setLeaving(true);
    window.setTimeout(onDeleted, 220);
    await invoke("delete_history_entry", { id: h.id });
  };

  return (
    <li className={`entry ${leaving ? "is-leaving" : ""}`}>
      <span className="entry-time num">{fmtTime(h.timestamp, lang)}</span>
      <div className="entry-body">
        <p className="entry-text">{h.text}</p>
        <div className="meta">
          <span title={h.appTitle ?? undefined}>{appDisplayName(h.app, t("common.unknownApp"))}</span>
          {h.durationMs > 0 && <span>{(h.durationMs / 1000).toLocaleString(lang === "en" ? "en-US" : "pt-BR", { maximumFractionDigits: 1 })} s</span>}
          {h.latencyMs > 0 && <span>{fmtNumber(h.latencyMs, lang)} ms</span>}
          <span>{t("history.words", { n: h.words })}</span>
          {h.enhanced && (
            <span className="enh">
              <Sparkles className="ic" />
              {t("common.enhanced")}
            </span>
          )}
          {h.enhanced && differs && (
            <button className="linkbtn mono" onClick={() => setOpen(!open)} aria-expanded={open}>
              {open ? t("history.hideOriginal") : t("history.showOriginal")}
              {open ? <ChevronUp className="ic" /> : <ChevronDown className="ic" />}
            </button>
          )}
        </div>
        {open && (
          <div className="orig">
            <span className="micro">{t("history.original")}</span>
            <p>{h.rawText}</p>
          </div>
        )}
      </div>
      <div className="entry-actions">
        <CopyBtn text={h.text} />
        <Button variant="danger" size="sm" icon={<Trash2 className="ic" />} onClick={del} aria-label={t("history.delete")}>
          {t("history.delete")}
        </Button>
      </div>
    </li>
  );
}
