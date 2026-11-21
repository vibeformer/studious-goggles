/**
 * The small part of the D1 API the Worker uses. Cloudflare's D1Database satisfies it in
 * production; tests use a node:sqlite adapter (worker/test/d1-sqlite.ts).
 */
export interface D1StatementLike {
  bind(...values: unknown[]): D1StatementLike;
  first<T = Record<string, unknown>>(): Promise<T | null>;
  all<T = Record<string, unknown>>(): Promise<{ results: T[] }>;
  run(): Promise<{ meta: { changes: number } }>;
}

export interface D1Like {
  prepare(query: string): D1StatementLike;
  /** Runs the statements in one transaction. */
  batch(statements: D1StatementLike[]): Promise<unknown[]>;
}
