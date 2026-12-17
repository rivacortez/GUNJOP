/* Browser side of the discoveries feed: one shared fetch of GET /discoveries, live mode
   only. In bundled or snapshot mode (or when the fetch fails) there are NO discoveries:
   nothing is ever simulated. Components read it through useDiscoveryFeed(). */
import { useEffect, useSyncExternalStore } from "react";
import {
  writeErrorMessage,
  parseFeed,
  parseDossier,
  parseRun,
  parseRunStart,
  type AgentStatus,
  type Discovery,
  type RunInfo,
  type RunStart,
  type FeedbackBody,
  type Revision,
} from "../domain/discoveries";
import {
  fetchDiscoveries,
  fetchDiscoveryDossier,
  fetchDiscoveryPayload,
  fetchDiscoveryRun,
  isLocalApi,
  postDiscoveryFeedback,
  postDiscoveryRun,
} from "./remote";
import { API_URL, DATA_SOURCE } from "./source";

export interface FeedState {
  /** unavailable: no live API. loading: first fetch. ready: items loaded. error: live API failed. */
  phase: "unavailable" | "loading" | "ready" | "error";
  status: AgentStatus | null;
  items: Discovery[];
}

const live = (): boolean => !!API_URL && DATA_SOURCE.mode === "live";
const TOKEN: string | undefined = import.meta.env.VITE_BRECHA_LOCAL_TOKEN?.trim() || undefined;
/** Writes (feedback, runs) are allowed only in live mode against a local API. */
export const canWrite = (): boolean => live() && isLocalApi(API_URL);

let state: FeedState = { phase: "unavailable", status: null, items: [] };
let started = false;
let inflight: Promise<void> | null = null;
const listeners = new Set<() => void>();
const set = (next: FeedState) => {
  state = next;
  listeners.forEach((l) => l());
};

export function refreshDiscoveries(): Promise<void> {
  if (!live()) return Promise.resolve();
  inflight ??= (async () => {
    if (state.phase !== "ready") set({ ...state, phase: "loading" });
    try {
      const feed = parseFeed(await fetchDiscoveries(API_URL));
      if (!feed) throw new Error("respuesta inválida");
      set({ phase: "ready", status: feed.status, items: feed.items });
    } catch {
      set({ phase: "error", status: null, items: [] });
    } finally {
      inflight = null;
    }
  })();
  return inflight;
}

/** What was sent to the model (the server answers 404 when nothing was). */
export const loadPayload = (id: string): Promise<unknown> => fetchDiscoveryPayload(API_URL, id);

/** Full dossier with the revision history; null when it cannot be read. */
export async function loadDossier(id: string): Promise<{ discovery: Discovery; revisions: Revision[] } | null> {
  try {
    return parseDossier(await fetchDiscoveryDossier(API_URL, id));
  } catch {
    return null;
  }
}

/** Sends the human verdict to the server. Resolves with a one-line Spanish message when the
    write did not land (guard refusal, agent off, offline) and null when it did, or when there
    is no writable API at all. Never throws: the local store already holds the verdict. */
export async function sendFeedback(id: string, body: FeedbackBody): Promise<string | null> {
  if (!canWrite()) return null;
  const r = await postDiscoveryFeedback(API_URL, id, body, { token: TOKEN });
  return r.ok ? null : writeErrorMessage(r.status, r.detail);
}

/** Starts an analysis of a period (force repeats data that was already analysed). */
export async function startRun(range: { from?: string; to?: string; force?: boolean }): Promise<RunStart> {
  const start = parseRunStart(await postDiscoveryRun(API_URL, range, { token: TOKEN }));
  if (!start) throw new Error("El servidor no devolvió el identificador del análisis.");
  return start;
}
export async function loadRun(runId: string): Promise<RunInfo> {
  return parseRun(await fetchDiscoveryRun(API_URL, runId));
}

function subscribe(l: () => void) {
  listeners.add(l);
  if (!started) {
    started = true;
    void refreshDiscoveries();
  }
  return () => listeners.delete(l);
}

export function useDiscoveryFeed(refreshOnMount = false): FeedState {
  useEffect(() => {
    if (refreshOnMount) void refreshDiscoveries();
  }, [refreshOnMount]);
  return useSyncExternalStore(subscribe, () => state);
}

/** Re-reads the feed every few seconds while `active` (a change or evidence request is being
    answered by the agent, which publishes a new revision when it finishes). */
export function useRefreshWhile(active: boolean, ms = 3000): void {
  useEffect(() => {
    if (!active) return;
    const t = setInterval(() => void refreshDiscoveries(), ms);
    return () => clearInterval(t);
  }, [active, ms]);
}
