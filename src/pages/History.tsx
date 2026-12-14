import { useMemo, useState } from "react";
import { ChevronDown, History as HistoryIcon, Search, Trash2, X } from "lucide-react";
import { invoke } from "../lib/ipc";
import { useLang, useT } from "../lib/i18n";
import { useHistory } from "../lib/hooks";
import { dayKey, fmtDayHeading, fmtTime } from "../lib/format";
import type { HistoryEntry } from "../lib/types";
import { AppDot, Badge, Button, CopyButton, IconButton, PageHeader, TextInput, appDisplayName } from "../components/ui";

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
        g = { key, heading: fmtDayHeading(h.timestamp, lang, t("history.today"), t("history.yesterday")), entries: [] };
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
    <div className="page page-history">
      <PageHeader
        title={t("history.title")}
        subtitle={t("history.subtitle")}
        actions={
          !isEmpty &&
          (confirming ? (
            <div className="confirm-inline" role="alertdialog" aria-label={t("history.clear")}>
              <span>{t("history.clearConfirm", { n: hasMore ? `${total}+` : total })}</span>
              <Button size="sm" variant="ghost" onClick={() => setConfirming(false)} autoFocus>
                {t("history.cancel")}
              </Button>
              <Button size="sm" variant="danger" onClick={clearAll}>
                {t("history.clearYes")}
              </Button>
            </div>
          ) : (
            <Button size="sm" variant="danger-ghost" icon={<Trash2 size={14} />} onClick={() => setConfirming(true)}>
              {t("history.clear")}
            </Button>
          ))
        }
      />

      {!isEmpty && (
        <TextInput
          className="history-search"
          icon={<Search size={15} />}
          placeholder={t("history.search")}
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          aria-label={t("history.search")}
          onKeyDown={(e) => e.key === "Escape" && setQuery("")}
          trailing={
            query && (
              <IconButton label={t("history.cancel")} onClick={() => setQuery("")}>
                <X size={14} />
              </IconButton>
            )
          }
        />
      )}

      {isEmpty && (
        <div className="empty-state">
          <span className="empty-icon">
            <HistoryIcon size={22} />
          </span>
          <h3>{t("history.empty.title")}</h3>
          <p>{t("history.empty.body")}</p>
        </div>
      )}

      {items && total === 0 && query && <p className="muted-sm history-noresults">{t("history.noResults", { q: query })}</p>}

      {groups.map((g) => (
        <section key={g.key} className="history-group">
          <h2 className="history-day">{g.heading}</h2>
          <ul className="history-list">
            {g.entries.map((h) => (
              <HistoryItem key={h.id} entry={h} onDeleted={() => remove(h.id)} />
            ))}
          </ul>
        </section>
      ))}

      {hasMore && (
        <div className="history-more">
          <Button variant="ghost" onClick={() => void loadMore()}>
            {t("history.loadMore")}
          </Button>
        </div>
      )}
    </div>
  );
}

function HistoryItem({ entry: h, onDeleted }: { entry: HistoryEntry; onDeleted: () => void }) {
  const t = useT();
  const lang = useLang();
  const [open, setOpen] = useState(false);
  const differs = h.rawText.trim() !== h.text.trim();

  const del = async () => {
    onDeleted();
    await invoke("delete_history_entry", { id: h.id });
  };

  return (
    <li className={`history-item ${open ? "is-open" : ""}`}>
      <div className="history-time tabular">{fmtTime(h.timestamp, lang)}</div>
      <div className="history-body">
        <p className="history-text">{h.text}</p>
        <div className="history-meta">
          <span className="history-app" title={h.appTitle ?? undefined}>
            <AppDot app={h.app} />
            {appDisplayName(h.app, t("history.unknownApp"))}
          </span>
          <span>{t("history.words", { n: h.words })}</span>
          <span>{t("history.duration", { s: (h.durationMs / 1000).toFixed(1) })}</span>
          <span className="tabular">{t("history.latency", { ms: h.latencyMs })}</span>
          {h.enhanced && <Badge tone="accent">{t("history.enhanced")}</Badge>}
          {h.enhanced && differs && (
            <button className="history-toggle" onClick={() => setOpen(!open)} aria-expanded={open}>
              {open ? t("history.collapse") : t("history.expand")}
              <ChevronDown size={13} className="chev" />
            </button>
          )}
        </div>
        {open && (
          <div className="history-raw">
            <div className="history-raw-label">{t("history.raw")}</div>
            <p>{h.rawText}</p>
          </div>
        )}
      </div>
      <div className="history-actions">
        <CopyButton text={h.text} compact />
        <IconButton label={t("history.delete")} className="is-danger" onClick={del}>
          <Trash2 size={15} />
        </IconButton>
      </div>
    </li>
  );
}
