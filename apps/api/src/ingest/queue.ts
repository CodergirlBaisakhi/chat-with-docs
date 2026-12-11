// In-process job queue. Enough for one server; a multi-server deployment would
// need a persistent queue. Jobs hold the file in memory only.
import { env } from "../env.js";

const CONCURRENCY = env.INGEST_CONCURRENCY;
const pending: (() => Promise<void>)[] = [];
let running = 0;

export function enqueue(job: () => Promise<void>): void {
  pending.push(job);
  pump();
}

function pump(): void {
  while (running < CONCURRENCY && pending.length) {
    const job = pending.shift()!;
    running++;
    job()
      .catch((err: unknown) => console.error("job crashed:", err instanceof Error ? err.name : "unknown"))
      .finally(() => {
        running--;
        pump();
      });
  }
}
