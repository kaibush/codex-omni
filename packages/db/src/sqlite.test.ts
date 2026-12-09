import { mkdtempSync, rmSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { SqliteDatabase } from "./sqlite.js";

const tempDirs: string[] = [];

afterEach(() => {
  for (const dir of tempDirs.splice(0)) rmSync(dir, { recursive: true, force: true });
});

describe("SqliteDatabase (node:sqlite compatibility)", () => {
  it("supports plain object rows, undefined-to-null binding, named params, and pragmas", () => {
    const db = new SqliteDatabase(":memory:");
    try {
      db.pragma("foreign_keys = ON");
      expect(db.pragma("foreign_keys", { simple: true })).toBe(1);
      db.exec("CREATE TABLE items (id TEXT PRIMARY KEY, note TEXT)");

      const inserted = db.prepare("INSERT INTO items (id, note) VALUES (?, ?)").run("a", undefined);
      expect(inserted.changes).toBe(1);

      db.prepare("INSERT INTO items (id, note) VALUES (@id, @note)").run({
        id: "b",
        note: "hello",
        ignoredExtra: 42
      });

      const rowA = db.prepare("SELECT id, note FROM items WHERE id = ?").get("a");
      expect(Object.getPrototypeOf(rowA)).toBe(Object.prototype);
      expect(rowA).toEqual({ id: "a", note: null });

      const rows = db.prepare("SELECT id, note FROM items ORDER BY id").all();
      expect(rows).toEqual([
        { id: "a", note: null },
        { id: "b", note: "hello" }
      ]);
    } finally {
      db.close();
      expect(db.open).toBe(false);
    }
  });

  it("supports nested savepoint transactions and rollback", () => {
    const db = new SqliteDatabase(":memory:");
    try {
      db.exec("CREATE TABLE log (entry TEXT)");
      const outer = db.transaction(() => {
        db.prepare("INSERT INTO log VALUES (?)").run("outer-1");
        const inner = db.transaction(() => {
          db.prepare("INSERT INTO log VALUES (?)").run("inner-rollback");
          throw new Error("boom");
        });
        expect(() => inner()).toThrow("boom");
        db.prepare("INSERT INTO log VALUES (?)").run("outer-2");
      });
      outer();

      expect(db.prepare("SELECT entry FROM log").all()).toEqual([
        { entry: "outer-1" },
        { entry: "outer-2" }
      ]);
    } finally {
      db.close();
    }
  });

  it("enforces fileMustExist and normalizes SQLITE_BUSY errors", () => {
    const dir = mkdtempSync(path.join(os.tmpdir(), "omni-sqlite-test-"));
    tempDirs.push(dir);
    const missing = path.join(dir, "missing.sqlite");
    expect(() => new SqliteDatabase(missing, { fileMustExist: true })).toThrow(/unable to open/);

    const file = path.join(dir, "busy.sqlite");
    const writer = new SqliteDatabase(file);
    const contender = new SqliteDatabase(file, { timeout: 10 });
    try {
      writer.exec("CREATE TABLE t (x INTEGER)");
      writer.exec("BEGIN EXCLUSIVE");
      writer.prepare("INSERT INTO t VALUES (1)").run();

      let caught: { code?: string } | undefined;
      try {
        contender.prepare("INSERT INTO t VALUES (2)").run();
      } catch (error) {
        caught = error as { code?: string };
      }
      expect(caught?.code).toBe("SQLITE_BUSY");
    } finally {
      try {
        writer.exec("ROLLBACK");
      } catch {
        /* ignore */
      }
      contender.close();
      writer.close();
    }
  });
});
