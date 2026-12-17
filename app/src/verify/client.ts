/* Main-thread side: send a job to the inline Web Worker. */
import { run, type Job } from "./run";
import VerifyWorker from "./worker?worker&inline";

/** Run a job in a Web Worker; fall back to the main thread (same code) if needed. */
export function runAsync<T>(job: Job): Promise<T> {
  return new Promise((resolve, reject) => {
    let w: Worker;
    try {
      w = new VerifyWorker();
    } catch {
      try {
        resolve(run(job) as T);
      } catch (e) {
        reject(e instanceof Error ? e : new Error(String(e)));
      }
      return;
    }
    w.onmessage = (
      e: MessageEvent<{ ok: boolean; result?: T; error?: string }>,
    ) => {
      w.terminate();
      if (e.data.ok && e.data.result !== undefined) resolve(e.data.result);
      else reject(new Error(e.data.error ?? "Error desconocido."));
    };
    w.onerror = (e) => {
      w.terminate();
      reject(new Error(e.message || "El cálculo falló."));
    };
    w.postMessage(job);
  });
}
