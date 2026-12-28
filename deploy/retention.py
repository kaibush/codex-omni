#!/usr/bin/env python3
"""Online history retention for an independent Codex Omni installation.

Read-only by default. Never scans project directories or deletes runtime homes.
"""
import argparse
import contextlib
import fcntl
import json
import os
from pathlib import Path
import re
import sqlite3
import tempfile
import time

DAY_MS = 86_400_000
THREAD_ID = re.compile(r"^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$", re.I)
RUNTIME_TABLES = {
    "thread_history": [("thread_turns", ["thread_id"]), ("thread_items", ["thread_id"]),
                       ("thread_history_projection_state", ["thread_id"]),
                       ("thread_realtime_items", ["thread_id"])],
    "state": [("thread_dynamic_tools", ["thread_id"]), ("thread_attachments", ["thread_id"]),
              ("thread_spawn_edges", ["parent_thread_id", "child_thread_id"]), ("threads", ["id"])],
    "goals": [("thread_goals", ["thread_id"]), ("thread_goal_continuation_deferrals", ["thread_id"])],
    "memories": [("stage1_outputs", ["thread_id"])],
    "queue": [("queued_items", ["thread_id"]), ("queued_thread_revisions", ["thread_id"])],
}
RUNTIME_DB = re.compile(r"^(thread_history|state|goals|memories|queue)_\d+\.sqlite$")
REQUIRED = {
    "sessions", "messages", "runs", "run_events", "tasks", "queued_turns",
    "approval_requests", "scheduled_jobs", "terminal_sessions", "checkpoints", "message_stars",
}


def connect(database, apply=False):
    database = Path(database).resolve(strict=True)
    db = sqlite3.connect(database.as_uri() + ("?mode=rw" if apply else "?mode=ro"),
                         uri=True, timeout=10, isolation_level=None)
    db.row_factory = sqlite3.Row
    db.execute("PRAGMA foreign_keys=ON")
    return db


def validate_schema(db):
    tables = {r[0] for r in db.execute("SELECT name FROM sqlite_master WHERE type='table'")}
    missing = REQUIRED - tables
    if missing:
        raise RuntimeError("Unsupported Omni schema; missing tables: " + ", ".join(sorted(missing)))
    for table in ["messages", "runs", "run_events"]:
        if not any(r[2] == "sessions" and r[3] == "session_id" and r[6] == "CASCADE"
                   for r in db.execute(f'PRAGMA foreign_key_list("{table}")')):
            raise RuntimeError(f"Missing session deletion cascade: {table}")


def alive(pid):
    if not pid or pid <= 0:
        return False
    try:
        os.kill(pid, 0)
        return True
    except ProcessLookupError:
        return False
    except PermissionError:
        return True


def plan(db, cutoff):
    validate_schema(db)
    # Activity comes from the history too; old session metadata alone is insufficient.
    sessions = db.execute("""
        SELECT s.id,s.thread_id,s.client_type FROM sessions s
        WHERE s.status IN ('idle','failed','cancelled','interrupted')
          AND s.pinned_at IS NULL
          AND max(s.created_at,s.updated_at,coalesce(s.last_message_at,0),coalesce(s.archived_at,0)) < :cutoff
          AND NOT EXISTS (SELECT 1 FROM messages m WHERE m.session_id=s.id
              AND max(m.created_at,coalesce(m.updated_at,0)) >= :cutoff)
          AND NOT EXISTS (SELECT 1 FROM runs r WHERE r.session_id=s.id AND
              (r.status NOT IN ('completed','failed','cancelled','interrupted') OR
               max(r.created_at,r.updated_at,r.started_at,coalesce(r.ended_at,0),
                   coalesce(r.last_event_at,0),coalesce(r.heartbeat_at,0)) >= :cutoff))
          AND NOT EXISTS (SELECT 1 FROM run_events e WHERE e.session_id=s.id AND e.created_at >= :cutoff)
          AND NOT EXISTS (SELECT 1 FROM queued_turns q WHERE q.session_id=s.id)
          AND NOT EXISTS (SELECT 1 FROM approval_requests a WHERE a.session_id=s.id AND
              (a.status='pending' OR max(a.created_at,coalesce(a.resolved_at,0)) >= :cutoff))
          AND NOT EXISTS (SELECT 1 FROM scheduled_jobs j WHERE j.session_id=s.id AND j.enabled=1)
          AND NOT EXISTS (SELECT 1 FROM tasks t WHERE t.session_id=s.id AND
              (t.status NOT IN ('done','cancelled') OR max(t.created_at,t.updated_at) >= :cutoff))
          AND NOT EXISTS (SELECT 1 FROM checkpoints c WHERE c.session_id=s.id AND c.created_at >= :cutoff)
          AND NOT EXISTS (SELECT 1 FROM message_stars ms WHERE ms.session_id=s.id)
          AND NOT EXISTS (SELECT 1 FROM terminal_sessions t WHERE t.session_id=s.id AND
              (t.state NOT IN ('stopped','exited','failed') OR t.desired_state='running' OR
               max(t.created_at,t.updated_at,coalesce(t.last_output_at,0),coalesce(t.stopped_at,0)) >= :cutoff))
        ORDER BY s.id
    """, {"cutoff": cutoff}).fetchall()
    live_sessions = set()
    for r in db.execute("SELECT session_id,worker_pid,codex_pid FROM runs"):
        if alive(r[1]) or alive(r[2]):
            live_sessions.add(r[0])
    for r in db.execute("SELECT session_id,pid FROM terminal_sessions"):
        if alive(r[1]):
            live_sessions.add(r[0])
    sessions = [r for r in sessions if r["id"] not in live_sessions]
    ids = {r["id"] for r in sessions}
    tasks = [r[0] for r in db.execute("""
        SELECT id,session_id FROM tasks WHERE status IN ('done','cancelled')
        AND max(created_at,updated_at) < ?
    """, (cutoff,)) if r[1] is None or r[1] in ids]
    threads = {"codex": [], "claude-code": []}
    for r in sessions:
        client = r["client_type"]
        if client in threads and r["thread_id"] and THREAD_ID.fullmatch(r["thread_id"]):
            threads[client].append(r["thread_id"])
    return {"sessions": sorted(ids), "tasks": sorted(tasks), "threads": threads}


def write_pending(path, pending):
    fd, name = tempfile.mkstemp(prefix=".retention-", dir=path.parent)
    try:
        with os.fdopen(fd, "w") as f:
            json.dump(pending, f, sort_keys=True)
            f.flush()
            os.fsync(f.fileno())
        os.replace(name, path)
    finally:
        if os.path.exists(name):
            os.unlink(name)


def read_pending(path):
    if not path.exists():
        return {"codex": [], "claude-code": []}
    pending = json.loads(path.read_text())
    if (not isinstance(pending, dict) or set(pending) != {"codex", "claude-code"}
            or any(not isinstance(ids, list) or any(not isinstance(i, str) or not THREAD_ID.fullmatch(i)
                                                    for i in ids) for ids in pending.values())):
        raise RuntimeError("Invalid pending retention queue")
    return pending


def walk_files(root):
    if root.is_symlink() or not root.is_dir():
        return
    for base, dirs, files in os.walk(root, followlinks=False):
        dirs[:] = [d for d in dirs if not (Path(base) / d).is_symlink()]
        for name in files:
            p = Path(base) / name
            if not p.is_symlink() and p.is_file() and p.resolve().is_relative_to(root.resolve()):
                yield p


def purge_runtime_db(path, thread_ids):
    match = RUNTIME_DB.fullmatch(path.name)
    if not match or path.is_symlink():
        return 0
    with contextlib.closing(connect(path, apply=True)) as db:
        tables = {r[0] for r in db.execute("SELECT name FROM sqlite_master WHERE type='table'")}
        db.execute("BEGIN IMMEDIATE")
        try:
            removed = 0
            for table, columns in RUNTIME_TABLES[match[1]]:
                if table not in tables:
                    continue
                available = {r[1] for r in db.execute(f'PRAGMA table_info("{table}")')}
                columns = [c for c in columns if c in available]
                if not columns:
                    continue
                where = " OR ".join(f'"{c}"=?' for c in columns)
                for thread in thread_ids:
                    removed += db.execute(f'DELETE FROM "{table}" WHERE {where}',
                                          [thread] * len(columns)).rowcount
            db.commit()
            return removed
        except Exception:
            db.rollback()
            raise


def runtime_homes(runtime, client):
    client_home = runtime / "clients" / client
    if (client_home.is_dir() and not client_home.is_symlink()
            and client_home.resolve().is_relative_to(runtime.resolve())):
        yield client_home
    legacy = runtime / "providers"
    if legacy.is_dir() and not legacy.is_symlink():
        for home in legacy.iterdir():
            if home.is_dir() and not home.is_symlink():
                yield home


def purge_runtime(runtime, pending, db):
    # Forks can share a thread. Keep its source until every referencing session is gone.
    shared = {r[0] for r in db.execute("SELECT thread_id FROM sessions WHERE thread_id IS NOT NULL")}
    remaining = {"codex": [], "claude-code": []}
    report = {"runtimeFiles": 0, "runtimeBytes": 0, "runtimeRows": 0, "sharedThreads": 0, "errors": []}
    for client, queue in pending.items():
        ids = set(queue) - shared
        report["sharedThreads"] += len(set(queue) & shared)
        if not ids:
            continue
        errors = []
        for home in runtime_homes(runtime, client):
            directories = ["sessions", "archived_sessions", "shell_snapshots"] if client == "codex" else ["projects"]
            for directory in directories:
                for path in walk_files(home / directory):
                    if client == "codex":
                        match = re.fullmatch(r"rollout-.+-([0-9a-f-]{36})\.jsonl", path.name, re.I)
                        if directory == "shell_snapshots":
                            match = re.fullmatch(r"([0-9a-f-]{36})\..*\.sh", path.name, re.I)
                    else:
                        match = re.fullmatch(r"([0-9a-f-]{36})\.jsonl", path.name, re.I)
                    if not match or match[1] not in ids:
                        continue
                    try:
                        size = path.stat().st_size
                        path.unlink()
                        report["runtimeFiles"] += 1
                        report["runtimeBytes"] += size
                    except OSError as e:
                        errors.append(f"{path}: {e}")
            if client == "codex":
                for path in home.iterdir():
                    if RUNTIME_DB.fullmatch(path.name) and path.is_file() and not path.is_symlink():
                        try:
                            report["runtimeRows"] += purge_runtime_db(path, ids)
                        except (OSError, sqlite3.Error) as e:
                            errors.append(f"{path}: {e}")
        if errors:
            remaining[client] = sorted(ids)
            report["errors"].extend(errors)
    return remaining, report


def run(database, days=7, apply=False, now_ms=None):
    if days <= 0:
        raise ValueError("Retention days must be positive")
    database = Path(database).resolve(strict=True)
    runtime = database.parent / "runtime"
    if runtime.is_symlink():
        raise RuntimeError("Runtime root must not be a symlink")
    cutoff = (int(time.time() * 1000) if now_ms is None else now_ms) - days * DAY_MS
    pending_path = database.parent / "retention-pending.json"
    with contextlib.ExitStack() as stack:
        if apply:
            lock = stack.enter_context((database.parent / "retention.lock").open("a"))
            fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
        db = stack.enter_context(contextlib.closing(connect(database, apply)))
        db.execute("BEGIN IMMEDIATE" if apply else "BEGIN")
        try:
            selected = plan(db, cutoff)
            report = {"mode": "apply" if apply else "preview", "database": str(database),
                      "days": days, "cutoffMs": cutoff, "sessions": len(selected["sessions"]),
                      "tasks": len(selected["tasks"]), "sessionIds": selected["sessions"]}
            if not apply:
                db.rollback()
                return report
            pending = read_pending(pending_path)
            for client, ids in selected["threads"].items():
                pending[client] = sorted(set(pending[client]) | set(ids))
            # Persist before committing deletions so runtime cleanup survives interruption.
            write_pending(pending_path, pending)
            db.executemany("DELETE FROM tasks WHERE id=?", [(i,) for i in selected["tasks"]])
            db.executemany("DELETE FROM sessions WHERE id=?", [(i,) for i in selected["sessions"]])
            db.commit()
        except Exception:
            db.rollback()
            raise
        remaining, runtime_report = purge_runtime(runtime, pending, db)
        write_pending(pending_path, remaining)
        report.update(runtime_report)
        # Passive checkpoint never forces active readers or the server to disconnect.
        db.execute("PRAGMA wal_checkpoint(PASSIVE)")
        return report


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--database", default=os.environ.get("CODEX_OMNI_DATABASE", "/var/lib/codex-omni-npm/codex-omni.db"))
    parser.add_argument("--days", type=int, default=7)
    parser.add_argument("--apply", action="store_true", help="Delete expired history; default is read-only preview")
    args = parser.parse_args()
    report = run(args.database, args.days, args.apply)
    print(json.dumps(report, ensure_ascii=False), flush=True)
    if report.get("errors"):
        raise SystemExit(1)


if __name__ == "__main__":
    main()
