/** A D1Like over node:sqlite for Worker tests: in memory, with the real migration applied. */
import { readFileSync } from 'node:fs';
import { DatabaseSync, type SQLInputValue } from 'node:sqlite';
import type { D1Like, D1StatementLike } from '../src/d1';

const MIGRATION = new URL('../migrations/0001_init.sql', import.meta.url);

function toSql(v: unknown): SQLInputValue {
  // D1 rejects undefined; so does this adapter, to catch the same bugs.
  if (v === undefined) throw new TypeError('D1_TYPE_ERROR: undefined is not a supported bind value');
  if (v === null || typeof v === 'string' || typeof v === 'number' || typeof v === 'bigint') return v;
  if (typeof v === 'boolean') return v ? 1 : 0;
  throw new TypeError(`Unsupported bind value: ${typeof v}`);
}

class SqliteStatement implements D1StatementLike {
  constructor(
    private readonly db: DatabaseSync,
    readonly sql: string,
    private readonly params: SQLInputValue[] = [],
  ) {}

  bind(...values: unknown[]): D1StatementLike {
    return new SqliteStatement(this.db, this.sql, values.map(toSql));
  }

  async first<T>(): Promise<T | null> {
    const row = this.db.prepare(this.sql).get(...this.params);
    return row ? ({ ...row } as T) : null;
  }

  async all<T>(): Promise<{ results: T[] }> {
    return { results: this.db.prepare(this.sql).all(...this.params).map((r) => ({ ...r }) as T) };
  }

  async run(): Promise<{ meta: { changes: number } }> {
    return this.runSync();
  }

  runSync(): { meta: { changes: number } } {
    const r = this.db.prepare(this.sql).run(...this.params);
    return { meta: { changes: Number(r.changes) } };
  }
}

export class SqliteD1 implements D1Like {
  readonly db = new DatabaseSync(':memory:');

  constructor() {
    this.db.exec(readFileSync(MIGRATION, 'utf8'));
  }

  prepare(query: string): D1StatementLike {
    return new SqliteStatement(this.db, query);
  }

  async batch(statements: D1StatementLike[]): Promise<unknown[]> {
    this.db.exec('BEGIN');
    try {
      const out = statements.map((s) => (s as SqliteStatement).runSync());
      this.db.exec('COMMIT');
      return out;
    } catch (e) {
      this.db.exec('ROLLBACK');
      throw e;
    }
  }

  /** Every row, for assertions. */
  rows(): Record<string, unknown>[] {
    return this.db
      .prepare('SELECT * FROM subscriptions ORDER BY id')
      .all()
      .map((r) => ({ ...r }));
  }
}
