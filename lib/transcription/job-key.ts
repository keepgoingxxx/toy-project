import { AsyncLocalStorage } from "node:async_hooks";

// Scope credentials and exhausted models to one background job or sync review.
export const geminiJob = new AsyncLocalStorage<{ key: string; exhausted: Set<string> } | undefined>();
export function withKey<T>(key: string | undefined, job: () => T) {
  return geminiJob.run(key ? { key, exhausted: new Set() } : undefined, job);
}
