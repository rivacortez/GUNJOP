/* Local verdicts on discoveries, persisted through the repository (localStorage).
   Same pattern as domain/loop.ts. The server copy of the feedback is best-effort;
   this store is the source of truth for the UI. */
import { useMemo, useSyncExternalStore } from "react";
import { useDiscoveryFeed } from "../data/discoveriesFeed";
import { repository } from "../repo";
import {
  countByStatus,
  emptyDiscoveryStore,
  recordAction,
  markLearned,
  mergeFeed,
  statusOf,
  validDiscoveryStore,
  type Discovery,
  type LocalAction,
  type DiscoveryStore,
} from "./discoveries";

let current: DiscoveryStore = validDiscoveryStore(repository.peek?.("discoveries")) ?? emptyDiscoveryStore();
const listeners = new Set<() => void>();
const notify = () => listeners.forEach((l) => l());
function reload() {
  repository
    .load("discoveries")
    .then((v) => {
      const ok = validDiscoveryStore(v);
      if (ok) {
        current = ok;
        notify();
      }
    })
    .catch(() => {
      /* keep what we have */
    });
}
reload();
function commit(next: DiscoveryStore) {
  if (next === current) return;
  current = next;
  repository.save("discoveries", next).catch(() => {
    /* stays in memory for this session */
  });
  notify();
}
function subscribe(l: () => void) {
  listeners.add(l);
  const off = repository.watch("discoveries", reload);
  return () => {
    listeners.delete(l);
    off();
  };
}

const now = () => new Date().toISOString();

export function useDiscoveryRecords() {
  const store = useSyncExternalStore(subscribe, () => current);
  return {
    store,
    act: (
      d: Discovery,
      action: LocalAction,
      role: string,
      extra?: { reason?: string; editedProposal?: string; force?: boolean },
    ) => commit(recordAction(current, d, action, role, now(), extra)),
    learned: (id: string, outcome: string) => commit(markLearned(current, id, outcome, now())),
  };
}

/** Feed + local verdicts: everything the list, the nav badge and Home need. */
export function useDiscoveryView(refreshOnMount = false) {
  const feed = useDiscoveryFeed(refreshOnMount);
  const { store } = useDiscoveryRecords();
  return useMemo(() => {
    const items = feed.phase === "ready" ? mergeFeed(feed.items, store) : [];
    return {
      feed,
      store,
      items,
      counts: countByStatus(items, store),
      statusOf: (d: Discovery) => statusOf(d, store),
    };
  }, [feed, store]);
}
