import { existsSync } from "node:fs";
import { DatabaseSync, type SQLInputValue, type StatementSync } from "node:sqlite";

export type SqliteDatabaseOptions = {
  readonly?: boolean;
  fileMustExist?: boolean;
  timeout?: number;
};

export type SqliteRunResult = {
  changes: number;
  lastInsertRowid: number | bigint;
};

export type SqliteTransaction<Args extends unknown[], Result> = ((...args: Args) => Result) & {
  deferred: (...args: Args) => Result;
  immediate: (...args: Args) => Result;
  exclusive: (...args: Args) => Result;
};

function isNamedParamObject(value: unknown): value is Record<string, unknown> {
  return (
    value !== null &&
    typeof value === "object" &&
    !Array.isArray(value) &&
    !ArrayBuffer.isView(value) &&
    !(value instanceof Date)
  );
}

function normalizeBindValue(value: unknown): SQLInputValue {
  if (value === undefined) return null;
  return value as SQLInputValue;
}

function normalizeBindArgs(args: unknown[]): unknown[] {
  if (args.length === 0) return [];
  if (args.length === 1 && Array.isArray(args[0])) {
    return args[0].map(normalizeBindValue);
  }
  if (args.length === 1 && isNamedParamObject(args[0])) {
    const bound: Record<string, SQLInputValue> = {};
    for (const [key, value] of Object.entries(args[0])) {
      bound[key] = normalizeBindValue(value);
    }
    return [bound];
  }
  return args.map(normalizeBindValue);
}

function toPlainRow<T>(row: T): T {
  if (row && typeof row === "object" && Object.getPrototypeOf(row) === null) {
    return { ...(row as Record<string, unknown>) } as T;
  }
  return row;
}

function normalizeSqliteError(error: unknown): never {
  if (error && typeof error === "object") {
    const err = error as { code?: string; errcode?: number };
    const primaryCode = typeof err.errcode === "number" ? err.errcode & 0xff : undefined;
    if (err.code === "ERR_SQLITE_ERROR" && primaryCode === 5) {
      Object.defineProperty(err, "code", {
        value: "SQLITE_BUSY",
        configurable: true,
        writable: true
      });
    }
  }
  throw error;
}

export class SqliteStatement {
  constructor(private readonly stmt: StatementSync) {}

  get(...params: unknown[]): unknown {
    try {
      const args = normalizeBindArgs(params);
      const row = (this.stmt.get as (...values: unknown[]) => unknown)(...args);
      return toPlainRow(row);
    } catch (error) {
      normalizeSqliteError(error);
    }
  }

  all(...params: unknown[]): unknown[] {
    try {
      const args = normalizeBindArgs(params);
      const rows = (this.stmt.all as (...values: unknown[]) => unknown[])(...args);
      return rows.map((row) => toPlainRow(row));
    } catch (error) {
      normalizeSqliteError(error);
    }
  }

  run(...params: unknown[]): SqliteRunResult {
    try {
      const args = normalizeBindArgs(params);
      const result = (
        this.stmt.run as (...values: unknown[]) => {
          changes: number | bigint;
          lastInsertRowid: number | bigint;
        }
      )(...args);
      return {
        changes: Number(result.changes),
        lastInsertRowid: result.lastInsertRowid
      };
    } catch (error) {
      normalizeSqliteError(error);
    }
  }
}

export class SqliteDatabase {
  private readonly raw: DatabaseSync;
  private isOpen = true;
  private txDepth = 0;

  constructor(filename: string, options: SqliteDatabaseOptions = {}) {
    if (options.fileMustExist && filename !== ":memory:" && !existsSync(filename)) {
      throw Object.assign(new Error(`unable to open database file: ${filename}`), {
        code: "SQLITE_CANTOPEN"
      });
    }
    const dbOptions: Record<string, unknown> = {
      allowBareNamedParameters: true,
      allowUnknownNamedParameters: true
    };
    if (options.readonly) dbOptions.readOnly = true;
    if (typeof options.timeout === "number") dbOptions.timeout = options.timeout;
    try {
      this.raw = new DatabaseSync(
        filename,
        dbOptions as ConstructorParameters<typeof DatabaseSync>[1]
      );
      if (typeof options.timeout === "number" && options.timeout > 0) {
        this.raw.exec(`PRAGMA busy_timeout = ${Math.max(0, Math.floor(options.timeout))}`);
      }
    } catch (error) {
      normalizeSqliteError(error);
    }
  }

  get open() {
    return this.isOpen;
  }

  prepare(sql: string) {
    try {
      return new SqliteStatement(this.raw.prepare(sql));
    } catch (error) {
      normalizeSqliteError(error);
    }
  }

  exec(sql: string) {
    try {
      this.raw.exec(sql);
      return this;
    } catch (error) {
      normalizeSqliteError(error);
    }
  }

  pragma(source: string, options?: { simple?: boolean }): unknown {
    try {
      const rows = this.raw
        .prepare(`PRAGMA ${source}`)
        .all()
        .map((row) => toPlainRow(row) as Record<string, unknown>);
      if (options?.simple) {
        const first = rows[0];
        if (!first) return undefined;
        const keys = Object.keys(first);
        return keys.length ? first[keys[0]!] : undefined;
      }
      return rows;
    } catch (error) {
      normalizeSqliteError(error);
    }
  }

  transaction<Args extends unknown[], Result>(
    fn: (...args: Args) => Result
  ): SqliteTransaction<Args, Result> {
    const execute = (
      mode: "" | "DEFERRED" | "IMMEDIATE" | "EXCLUSIVE",
      args: Args
    ): Result => {
      const depth = this.txDepth;
      if (depth === 0) {
        this.exec(mode ? `BEGIN ${mode}` : "BEGIN");
      } else {
        this.exec(`SAVEPOINT _omni_sp_${depth}`);
      }
      this.txDepth = depth + 1;
      try {
        const result = fn(...args);
        this.txDepth = depth;
        if (depth === 0) {
          this.exec("COMMIT");
        } else {
          this.exec(`RELEASE SAVEPOINT _omni_sp_${depth}`);
        }
        return result;
      } catch (error) {
        this.txDepth = depth;
        try {
          if (depth === 0) {
            this.raw.exec("ROLLBACK");
          } else {
            this.raw.exec(
              `ROLLBACK TO SAVEPOINT _omni_sp_${depth}; RELEASE SAVEPOINT _omni_sp_${depth}`
            );
          }
        } catch {
          // SQLite may have rolled back automatically (e.g. constraint abort/rollback).
        }
        throw error;
      }
    };
    const wrapped = ((...args: Args) => execute("", args)) as SqliteTransaction<Args, Result>;
    wrapped.deferred = (...args: Args) => execute("DEFERRED", args);
    wrapped.immediate = (...args: Args) => execute("IMMEDIATE", args);
    wrapped.exclusive = (...args: Args) => execute("EXCLUSIVE", args);
    return wrapped;
  }

  close() {
    if (!this.isOpen) return this;
    this.isOpen = false;
    this.raw.close();
    return this;
  }
}
