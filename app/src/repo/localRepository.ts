/* The only persistence: everything stays in this browser's localStorage. */
import type { Collection, Collections, Repository } from "./repository";

const KEYS: Record<Collection, string> = {
  actions: "brecha.actions.v1",
  loop: "brecha.loop.v1",
  discoveries: "brecha.discoveries.v1",
};

type KV = Pick<Storage, "getItem" | "setItem">;

export class LocalStorageRepository implements Repository {
  readonly kind = "local" as const;
  private readonly storage: KV | null;

  /** Storage is injectable for tests; defaults to the browser's localStorage. */
  constructor(storage?: KV | null) {
    this.storage =
      storage !== undefined
        ? storage
        : typeof localStorage === "undefined"
          ? null
          : localStorage;
  }

  peek<C extends Collection>(c: C): Collections[C] | null {
    try {
      const raw = this.storage?.getItem(KEYS[c]);
      return raw ? (JSON.parse(raw) as Collections[C]) : null;
    } catch {
      return null; // storage disabled or corrupt JSON: callers fall back to defaults
    }
  }

  load<C extends Collection>(c: C): Promise<Collections[C] | null> {
    return Promise.resolve(this.peek(c));
  }

  save<C extends Collection>(c: C, value: Collections[C]): Promise<void> {
    try {
      this.storage?.setItem(KEYS[c], JSON.stringify(value));
    } catch {
      /* storage full or disabled: the store keeps the value in memory */
    }
    return Promise.resolve();
  }

  watch(c: Collection, onChange: () => void): () => void {
    if (typeof window === "undefined") return () => {};
    const on = (e: StorageEvent) => {
      if (e.key === KEYS[c]) onChange();
    };
    window.addEventListener("storage", on);
    return () => window.removeEventListener("storage", on);
  }
}
