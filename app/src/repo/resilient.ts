/* API with a safety net, for a server that sleeps (Render free tier, ~60 s cold start).

   - Every write goes to the local mirror FIRST, then into a persisted queue (latest
     snapshot per collection), then to the server. A write is never lost: if the
     server fails, the snapshot stays queued and is sent when it comes back.
   - First contact wakes the server: health check with a timeout, retried with
     exponential backoff; the UI shows "waking" meanwhile.
   - If the server stays unreachable: state "offline", the app keeps working on the
     local mirror, and a background reconnect retries with backoff.
   - After a reconnect the queue is flushed and stores are told to re-read.

   Pure: only type imports, every dependency injected (tested under node --test). */
import type { Collection, Collections, Repository } from "./repository";

export type ConnState = "waking" | "online" | "offline";
export interface ConnStatus {
  state: ConnState;
  pending: number;
}

export interface RemoteRepository extends Repository {
  ping(): Promise<void>;
}

type KV = Pick<Storage, "getItem" | "setItem" | "removeItem">;

/** Pending snapshots, persisted so a reload never drops an unsynced write. */
export class PendingQueue {
  private readonly key: string;
  private readonly storage: KV | null;
  private memory: Partial<Record<Collection, unknown>> = {};
  constructor(storage: KV | null, key = "brecha.pending.v1") {
    this.storage = storage;
    this.key = key;
    try {
      const raw = storage?.getItem(key);
      if (raw) this.memory = JSON.parse(raw) as typeof this.memory;
    } catch {
      this.memory = {};
    }
  }
  private persist() {
    try {
      if (Object.keys(this.memory).length)
        this.storage?.setItem(this.key, JSON.stringify(this.memory));
      else this.storage?.removeItem(this.key);
    } catch {
      /* storage disabled: queue lives in memory */
    }
  }
  put<C extends Collection>(c: C, v: Collections[C]) {
    this.memory[c] = v;
    this.persist();
  }
  get<C extends Collection>(c: C): Collections[C] | undefined {
    return this.memory[c] as Collections[C] | undefined;
  }
  /** Remove only if nothing newer was queued meanwhile. */
  settle<C extends Collection>(c: C, sent: Collections[C]) {
    if (this.memory[c] === sent) {
      delete this.memory[c];
      this.persist();
    }
  }
  collections(): Collection[] {
    return Object.keys(this.memory) as Collection[];
  }
  get size() {
    return this.collections().length;
  }
}

export interface ResilientOptions {
  /** Per-attempt timeout of the wake-up health check. */
  timeoutMs?: number;
  /** Health-check attempts on first contact before going offline. */
  attempts?: number;
  /** First backoff; doubles up to maxBackoffMs. */
  backoffMs?: number;
  maxBackoffMs?: number;
  sleep?: (ms: number) => Promise<void>;
  /** Background reconnect scheduler (setTimeout by default). */
  schedule?: (fn: () => void, ms: number) => void;
}

export class ResilientRepository implements Repository {
  readonly kind = "api" as const;
  private status: ConnStatus;
  private readonly statusListeners = new Set<(s: ConnStatus) => void>();
  private readonly changeListeners = new Set<() => void>();
  private connecting: Promise<boolean> | null = null;
  private flushing: Promise<void> = Promise.resolve();
  private reconnectScheduled = false;
  private reconnectDelay: number;
  private readonly o: Required<ResilientOptions>;
  private readonly remote: RemoteRepository;
  private readonly local: Repository;
  private readonly queue: PendingQueue;

  constructor(
    remote: RemoteRepository,
    local: Repository,
    queue: PendingQueue,
    opts: ResilientOptions = {},
  ) {
    this.remote = remote;
    this.local = local;
    this.queue = queue;
    this.o = {
      timeoutMs: opts.timeoutMs ?? 25_000,
      attempts: opts.attempts ?? 5,
      backoffMs: opts.backoffMs ?? 2_000,
      maxBackoffMs: opts.maxBackoffMs ?? 60_000,
      sleep: opts.sleep ?? ((ms) => new Promise((r) => setTimeout(r, ms))),
      schedule: opts.schedule ?? ((fn, ms) => void setTimeout(fn, ms)),
    };
    this.reconnectDelay = this.o.backoffMs;
    this.status = { state: "waking", pending: queue.size };
  }

  /* ---------- status for the UI ---------- */
  getStatus = (): ConnStatus => this.status;
  onStatus = (l: (s: ConnStatus) => void): (() => void) => {
    this.statusListeners.add(l);
    return () => this.statusListeners.delete(l);
  };
  private setState(state: ConnState) {
    const next = { state, pending: this.queue.size };
    if (
      next.state === this.status.state &&
      next.pending === this.status.pending
    )
      return;
    this.status = next;
    this.statusListeners.forEach((l) => l(next));
  }

  /* ---------- connection ---------- */
  private withTimeout<T>(p: Promise<T>): Promise<T> {
    return new Promise<T>((resolve, reject) => {
      let done = false;
      this.o.schedule(() => {
        if (!done) reject(new Error("timeout"));
      }, this.o.timeoutMs);
      p.then(
        (v) => {
          done = true;
          resolve(v);
        },
        (e: unknown) => {
          done = true;
          reject(e instanceof Error ? e : new Error(String(e)));
        },
      );
    });
  }

  /** Wake the server: retries with backoff. Shared by concurrent callers. */
  connect(attempts = this.o.attempts): Promise<boolean> {
    if (this.status.state === "online") return Promise.resolve(true);
    this.connecting ??= (async () => {
      let wait = this.o.backoffMs;
      for (let i = 0; i < attempts; i++) {
        try {
          await this.withTimeout(this.remote.ping());
          this.reconnectDelay = this.o.backoffMs;
          this.setState("online");
          return true;
        } catch {
          if (i < attempts - 1) {
            await this.o.sleep(wait);
            wait = Math.min(wait * 2, this.o.maxBackoffMs);
          }
        }
      }
      this.goOffline();
      return false;
    })().finally(() => {
      this.connecting = null;
    });
    return this.connecting;
  }

  private goOffline() {
    this.setState("offline");
    if (this.reconnectScheduled) return;
    this.reconnectScheduled = true;
    const delay = this.reconnectDelay;
    this.reconnectDelay = Math.min(
      this.reconnectDelay * 2,
      this.o.maxBackoffMs,
    );
    this.o.schedule(() => {
      this.reconnectScheduled = false;
      void this.reconnect();
    }, delay);
  }

  /** Background retry: one health check; on success flush and let stores re-read. */
  async reconnect(): Promise<boolean> {
    const ok = await this.connect(1);
    if (!ok) return false;
    await this.flush();
    if (this.status.state === "online")
      this.changeListeners.forEach((l) => l());
    return this.status.state === "online";
  }

  /** Send queued snapshots in order; stop at the first failure (they stay queued). */
  flush(): Promise<void> {
    this.flushing = this.flushing.then(async () => {
      for (const c of this.queue.collections()) {
        if (this.status.state !== "online") return;
        const snapshot = this.queue.get(c);
        if (snapshot === undefined) continue;
        try {
          await this.remote.save(c, snapshot);
          this.queue.settle(c, snapshot);
          this.setState("online");
        } catch {
          this.goOffline();
          return;
        }
      }
    });
    return this.flushing;
  }

  /* ---------- Repository ---------- */
  peek<C extends Collection>(c: C): Collections[C] | null {
    return this.local.peek?.(c) ?? null;
  }

  async load<C extends Collection>(c: C): Promise<Collections[C] | null> {
    if (await this.connect()) {
      await this.flush(); // the server must see local writes before we read it back
      if (this.status.state === "online" && this.queue.get(c) === undefined) {
        try {
          const v = await this.remote.load(c);
          if (v !== null) await this.local.save(c, v); // refresh the offline mirror
          return v;
        } catch {
          this.goOffline();
        }
      }
    }
    return this.local.load(c);
  }

  async save<C extends Collection>(c: C, value: Collections[C]): Promise<void> {
    await this.local.save(c, value); // never lose a write
    this.queue.put(c, value);
    this.setState(this.status.state);
    if (this.status.state === "online") await this.flush();
  }

  watch(c: Collection, onChange: () => void): () => void {
    const offLocal = this.local.watch(c, onChange);
    this.changeListeners.add(onChange);
    return () => {
      offLocal();
      this.changeListeners.delete(onChange);
    };
  }
}
