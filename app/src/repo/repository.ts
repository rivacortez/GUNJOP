/* One persistence boundary for everything the user creates: actions, decisions,
   the decision log, intervention records and saved verification summaries.
   Domain stores (domain/actions.ts, domain/loop.ts) talk only to this interface.

   Privacy rule: raw cycle rows never cross this boundary. The verifier parses CSV
   files inside the browser worker (verify/worker.ts); only a `Comparison` summary
   (metric, periods, n, clusters, effect, CI, checks, verdict) is stored, inside
   `LoopState.measurement`. */
import type { Action } from "../domain/actions";
import type { DiscoveryStore } from "../domain/discoveries";
import type { LoopStore } from "../domain/loop";

export interface Collections {
  actions: Action[];
  loop: LoopStore;
  /** Local verdicts on the agent's discoveries (accepted / dismissed / learned). */
  discoveries: DiscoveryStore;
}
export type Collection = keyof Collections;

export interface Repository {
  readonly kind: "local";
  /** Synchronous first read, for backends that answer without I/O (localStorage).
      Lets the first render show saved state instead of a flash of defaults. */
  peek?<C extends Collection>(c: C): Collections[C] | null;
  load<C extends Collection>(c: C): Promise<Collections[C] | null>;
  save<C extends Collection>(c: C, value: Collections[C]): Promise<void>;
  /** Changes made elsewhere (another tab). Returns unsubscribe. */
  watch(c: Collection, onChange: () => void): () => void;
}
