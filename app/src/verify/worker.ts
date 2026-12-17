/* Web Worker entry: runs verify/run.ts off the main thread. Local processing only. */
import { run, type Job } from "./run";

interface Ctx {
  onmessage: ((e: MessageEvent<Job>) => void) | null;
  postMessage(message: unknown): void;
}
const ctx = self as unknown as Ctx;

ctx.onmessage = (e) => {
  try {
    ctx.postMessage({ ok: true, result: run(e.data) });
  } catch (err) {
    ctx.postMessage({
      ok: false,
      error: err instanceof Error ? err.message : String(err),
    });
  }
};
