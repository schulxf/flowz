import { useCallback, useEffect, useState } from "react";
import { invoke, listen } from "./ipc";
import type { HistoryEntry, Stats } from "./types";

/** Loads stats and refreshes them whenever a dictation is saved. */
export function useStats(): Stats | null {
  const [stats, setStats] = useState<Stats | null>(null);
  useEffect(() => {
    let alive = true;
    const load = () => invoke("get_stats").then((s) => alive && setStats(s));
    void load();
    const un = listen("history-updated", () => void load());
    return () => {
      alive = false;
      un.then((f) => f());
    };
  }, []);
  return stats;
}

const PAGE = 60;

export function useHistory(query: string) {
  const [items, setItems] = useState<HistoryEntry[] | null>(null);
  const [hasMore, setHasMore] = useState(false);

  const load = useCallback(
    async (offset: number) => {
      const page = await invoke("get_history", { query, limit: PAGE, offset });
      setItems((prev) => (offset === 0 ? page : [...(prev ?? []), ...page]));
      setHasMore(page.length === PAGE);
    },
    [query],
  );

  useEffect(() => {
    const id = window.setTimeout(() => void load(0), query ? 140 : 0);
    return () => window.clearTimeout(id);
  }, [load, query]);

  useEffect(() => {
    const un = listen("history-updated", () => void load(0));
    return () => {
      un.then((f) => f());
    };
  }, [load]);

  return {
    items,
    hasMore,
    loadMore: () => load(items?.length ?? 0),
    remove: (id: string) => setItems((prev) => prev?.filter((h) => h.id !== id) ?? null),
    reload: () => load(0),
  };
}

/** Subscribes to an IPC level event (0..1) while `active`. */
export function useLevelEvent(event: "mic-level" | "audio-level", active = true): number {
  const [level, setLevel] = useState(0);
  useEffect(() => {
    if (!active) {
      setLevel(0);
      return;
    }
    const un = listen(event, setLevel);
    return () => {
      un.then((f) => f());
    };
  }, [event, active]);
  return level;
}
