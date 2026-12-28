import json
from pathlib import Path
import sqlite3
import tempfile
import unittest
from unittest.mock import patch

import retention

NOW = 1_798_430_400_000
OLD = NOW - 7 * retention.DAY_MS - 1
THREAD = "01a01cc4-aed9-7b30-9079-7e3db56ee881"
OTHER = "01a02453-e30b-7181-b605-d8113d24af0c"

SCHEMA = """
PRAGMA journal_mode=WAL;
PRAGMA foreign_keys=ON;
CREATE TABLE providers(id TEXT PRIMARY KEY,api_key TEXT);
CREATE TABLE projects(id TEXT PRIMARY KEY);
CREATE TABLE app_settings(key TEXT PRIMARY KEY,value TEXT);
CREATE TABLE installed_plugins(id TEXT PRIMARY KEY);
CREATE TABLE sessions(id TEXT PRIMARY KEY,thread_id TEXT,client_type TEXT DEFAULT 'codex',
  status TEXT DEFAULT 'idle',pinned_at INTEGER,created_at INTEGER,updated_at INTEGER,
  last_message_at INTEGER,archived_at INTEGER,parent_session_id TEXT REFERENCES sessions(id) ON DELETE SET NULL);
CREATE TABLE messages(id TEXT PRIMARY KEY,session_id TEXT REFERENCES sessions(id) ON DELETE CASCADE,
  content TEXT DEFAULT 'history',created_at INTEGER,updated_at INTEGER);
CREATE VIRTUAL TABLE messages_fts USING fts5(message_id UNINDEXED,content);
CREATE TRIGGER messages_fts_ai AFTER INSERT ON messages BEGIN
  INSERT INTO messages_fts VALUES(new.id,new.content); END;
CREATE TRIGGER messages_fts_ad AFTER DELETE ON messages BEGIN
  DELETE FROM messages_fts WHERE message_id=old.id; END;
CREATE TABLE runs(id TEXT PRIMARY KEY,session_id TEXT REFERENCES sessions(id) ON DELETE CASCADE,
  status TEXT DEFAULT 'completed',worker_pid INTEGER,codex_pid INTEGER,created_at INTEGER,
  updated_at INTEGER,started_at INTEGER,ended_at INTEGER,last_event_at INTEGER,heartbeat_at INTEGER);
CREATE TABLE run_events(run_id TEXT REFERENCES runs(id) ON DELETE CASCADE,
  session_id TEXT REFERENCES sessions(id) ON DELETE CASCADE,created_at INTEGER);
CREATE TABLE tasks(id TEXT PRIMARY KEY,session_id TEXT REFERENCES sessions(id) ON DELETE SET NULL,
  status TEXT,created_at INTEGER,updated_at INTEGER);
CREATE TABLE queued_turns(session_id TEXT REFERENCES sessions(id) ON DELETE CASCADE);
CREATE TABLE approval_requests(session_id TEXT REFERENCES sessions(id) ON DELETE CASCADE,
  status TEXT,created_at INTEGER,resolved_at INTEGER);
CREATE TABLE scheduled_jobs(session_id TEXT REFERENCES sessions(id) ON DELETE SET NULL,enabled INTEGER);
CREATE TABLE terminal_sessions(id TEXT PRIMARY KEY,session_id TEXT REFERENCES sessions(id) ON DELETE CASCADE,
  state TEXT,desired_state TEXT,pid INTEGER,created_at INTEGER,updated_at INTEGER,
  last_output_at INTEGER,stopped_at INTEGER);
CREATE TABLE terminal_events(terminal_id TEXT REFERENCES terminal_sessions(id) ON DELETE CASCADE,data TEXT);
CREATE TABLE checkpoints(session_id TEXT REFERENCES sessions(id) ON DELETE CASCADE,created_at INTEGER);
CREATE TABLE message_stars(session_id TEXT REFERENCES sessions(id) ON DELETE CASCADE);
INSERT INTO providers VALUES('provider','keep-secret');
INSERT INTO projects VALUES('project');
INSERT INTO app_settings VALUES('theme','chrono-studio');
INSERT INTO installed_plugins VALUES('chrono-studio');
"""


class RetentionTests(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.root = Path(self.tmp.name)
        self.database = self.root / "codex-omni.db"
        self.db = sqlite3.connect(self.database)
        self.addCleanup(self.db.close)
        self.db.executescript(SCHEMA)

    def session(self, name, **extra):
        values = {"id": name, "created_at": OLD, "updated_at": OLD, **extra}
        self.db.execute("INSERT INTO sessions (" + ",".join(values) + ") VALUES (" +
                        ",".join("?" for _ in values) + ")", list(values.values()))

    def clean(self, apply=True):
        self.db.commit()
        return retention.run(self.database, apply=apply, now_ms=NOW)

    def ids(self):
        return {r[0] for r in self.db.execute("SELECT id FROM sessions")}

    def rollout(self, thread=THREAD, home="clients/codex"):
        path = self.root / "runtime" / home / "sessions/2026/12/01" / f"rollout-2026-12-01T00-00-00-{thread}.jsonl"
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text("old history")
        return path

    def test_preview_never_deletes_or_writes_pending_queue(self):
        self.session("expired", thread_id=THREAD)
        rollout = self.rollout()
        result = self.clean(apply=False)
        self.assertEqual(result["sessionIds"], ["expired"])
        self.assertEqual(self.ids(), {"expired"})
        self.assertTrue(rollout.exists())
        self.assertFalse((self.root / "retention-pending.json").exists())
        self.assertFalse((self.root / "retention.lock").exists())

    def test_activity_and_in_use_history_are_protected(self):
        protections = {
            "running": {"status": "running"}, "unknown": {"status": "future-state"},
            "pinned": {"pinned_at": OLD}, "recent": {"updated_at": NOW},
            "boundary": {"updated_at": NOW - 7 * retention.DAY_MS},
            "last_message": {"last_message_at": NOW}, "archived_recently": {"archived_at": NOW},
        }
        for name, values in protections.items():
            self.session(name, **values)
        for name in ["message", "run", "heartbeat", "run_event", "queue", "approval", "schedule",
                     "task", "recent_task", "star", "checkpoint", "terminal", "live_pid"]:
            self.session(name)
        self.session("expired")
        self.db.execute("INSERT INTO messages VALUES('m','message','fresh',?,?)", (NOW, NOW))
        for sid, status, heartbeat, pid in [("run", "running", OLD, None),
                                           ("heartbeat", "completed", NOW, None),
                                           ("live_pid", "completed", OLD, 12345)]:
            self.db.execute("""INSERT INTO runs(id,session_id,status,heartbeat_at,worker_pid,
                created_at,updated_at,started_at) VALUES(?,?,?,?,?,?,?,?)""",
                            (sid, sid, status, heartbeat, pid, OLD, OLD, OLD))
        self.db.execute("INSERT INTO run_events(session_id,created_at) VALUES('run_event',?)", (NOW,))
        self.db.execute("INSERT INTO queued_turns VALUES('queue')")
        self.db.execute("INSERT INTO approval_requests VALUES('approval','pending',?,NULL)", (OLD,))
        self.db.execute("INSERT INTO scheduled_jobs VALUES('schedule',1)")
        self.db.execute("INSERT INTO tasks VALUES('t','task','todo',?,?)", (OLD, OLD))
        self.db.execute("INSERT INTO tasks VALUES('rt','recent_task','done',?,?)", (NOW, NOW))
        self.db.execute("INSERT INTO message_stars VALUES('star')")
        self.db.execute("INSERT INTO checkpoints VALUES('checkpoint',?)", (NOW,))
        self.db.execute("INSERT INTO terminal_sessions(id,session_id,state,desired_state,created_at,updated_at) VALUES('term','terminal','running','running',?,?)", (OLD, OLD))
        before = self.ids()
        with patch.object(retention, "alive", side_effect=lambda pid: pid == 12345):
            result = self.clean()
        self.assertEqual(result["sessionIds"], ["expired"])
        self.assertEqual(self.ids(), before - {"expired"})

    def test_cascades_remove_history_and_search_but_keep_configuration(self):
        self.session("expired")
        self.session("fork", parent_session_id="expired", updated_at=NOW)
        self.db.execute("INSERT INTO messages VALUES('m','expired','find me',?,?)", (OLD, OLD))
        self.db.execute("INSERT INTO runs(id,session_id,created_at,updated_at,started_at) VALUES('r','expired',?,?,?)", (OLD, OLD, OLD))
        self.db.execute("INSERT INTO run_events VALUES('r','expired',?)", (OLD,))
        self.db.execute("INSERT INTO terminal_sessions(id,session_id,state,desired_state,created_at,updated_at) VALUES('term','expired','exited','stopped',?,?)", (OLD, OLD))
        self.db.execute("INSERT INTO terminal_events VALUES('term','output')")
        self.db.execute("INSERT INTO scheduled_jobs VALUES('expired',0)")
        self.clean()
        for table in ["messages", "messages_fts", "runs", "run_events", "terminal_sessions", "terminal_events"]:
            self.assertEqual(self.db.execute(f"SELECT count(*) FROM {table}").fetchone()[0], 0, table)
        for table in ["providers", "projects", "app_settings", "installed_plugins"]:
            self.assertEqual(self.db.execute(f"SELECT count(*) FROM {table}").fetchone()[0], 1, table)
        self.assertIsNone(self.db.execute("SELECT parent_session_id FROM sessions WHERE id='fork'").fetchone()[0])
        self.assertIsNone(self.db.execute("SELECT session_id FROM scheduled_jobs").fetchone()[0])
        self.assertEqual(list(self.db.execute("PRAGMA foreign_key_check")), [])

    def test_only_expired_finished_tasks_are_removed(self):
        self.session("expired")
        self.session("keep", updated_at=NOW)
        for row in [("gone", "expired", "done", OLD, OLD), ("standalone", None, "cancelled", OLD, OLD),
                    ("active", None, "todo", OLD, OLD), ("recent", None, "done", NOW, NOW),
                    ("attached", "keep", "done", OLD, OLD)]:
            self.db.execute("INSERT INTO tasks VALUES(?,?,?,?,?)", row)
        result = self.clean()
        self.assertEqual(result["tasks"], 2)
        self.assertEqual({r[0] for r in self.db.execute("SELECT id FROM tasks")}, {"active", "recent", "attached"})

    def test_runtime_cleanup_preserves_shared_threads_credentials_and_outside_files(self):
        self.session("expired", thread_id=THREAD)
        self.session("shared-expired", thread_id=OTHER)
        self.session("shared-live", thread_id=OTHER, updated_at=NOW)
        deleted = self.rollout()
        kept = self.rollout(OTHER)
        legacy = self.rollout(home="providers/legacy")
        home = self.root / "runtime/clients/codex"
        auth = home / "auth.json"
        auth.write_text("keep credentials")
        outside = self.root / "outside"
        outside.mkdir()
        outside_file = outside / f"rollout-date-{THREAD}.jsonl"
        outside_file.write_text("keep outside")
        (home / "archived_sessions").symlink_to(outside, target_is_directory=True)
        result = self.clean()
        self.assertFalse(deleted.exists())
        self.assertFalse(legacy.exists())
        self.assertTrue(kept.exists())
        self.assertEqual(auth.read_text(), "keep credentials")
        self.assertTrue(outside_file.exists())
        self.assertEqual(result["sharedThreads"], 1)

    def test_runtime_sqlite_removes_selected_rows_with_foreign_keys(self):
        self.session("expired", thread_id=THREAD)
        self.rollout()
        path = self.root / "runtime/clients/codex/state_5.sqlite"
        with sqlite3.connect(path) as db:
            db.executescript("CREATE TABLE threads(id TEXT PRIMARY KEY); CREATE TABLE thread_dynamic_tools(thread_id TEXT REFERENCES threads(id));")
            for thread in [THREAD, OTHER]:
                db.execute("INSERT INTO threads VALUES(?)", (thread,))
                db.execute("INSERT INTO thread_dynamic_tools VALUES(?)", (thread,))
        result = self.clean()
        self.assertEqual(result["runtimeRows"], 2)
        with sqlite3.connect(path) as db:
            self.assertEqual(list(db.execute("SELECT id FROM threads")), [(OTHER,)])
            self.assertEqual(list(db.execute("PRAGMA foreign_key_check")), [])

    def test_symlinked_clients_parent_never_scans_outside_runtime(self):
        self.session("expired", thread_id=THREAD)
        outside = self.root / "external-clients/codex/sessions"
        outside.mkdir(parents=True)
        rollout = outside / f"rollout-date-{THREAD}.jsonl"
        rollout.write_text("keep outside runtime")
        runtime = self.root / "runtime"
        runtime.mkdir()
        (runtime / "clients").symlink_to(self.root / "external-clients", target_is_directory=True)
        self.clean()
        self.assertTrue(rollout.exists())

    def test_interrupted_runtime_cleanup_is_retried_after_sessions_are_deleted(self):
        self.session("expired", thread_id=THREAD)
        rollout = self.rollout()
        with patch.object(retention, "purge_runtime", side_effect=RuntimeError("interrupted")):
            with self.assertRaisesRegex(RuntimeError, "interrupted"):
                self.clean()
        self.assertEqual(self.ids(), set())
        self.assertTrue(rollout.exists())
        self.assertEqual(json.loads((self.root / "retention-pending.json").read_text())["codex"], [THREAD])
        self.clean()
        self.assertFalse(rollout.exists())
        self.assertEqual(json.loads((self.root / "retention-pending.json").read_text())["codex"], [])

    def test_locked_runtime_database_keeps_retry_queue(self):
        self.session("expired", thread_id=THREAD)
        self.rollout()
        path = self.root / "runtime/clients/codex/state_5.sqlite"
        with sqlite3.connect(path) as db:
            db.execute("CREATE TABLE threads(id TEXT PRIMARY KEY)")
            db.execute("INSERT INTO threads VALUES(?)", (THREAD,))
        with patch.object(retention, "purge_runtime_db", side_effect=sqlite3.OperationalError("locked")):
            result = self.clean()
        self.assertTrue(result["errors"])
        self.assertEqual(json.loads((self.root / "retention-pending.json").read_text())["codex"], [THREAD])
        self.clean()
        with sqlite3.connect(path) as db:
            self.assertEqual(list(db.execute("SELECT * FROM threads")), [])

    def test_failed_deletion_rolls_back_tasks_and_never_purges_runtime(self):
        self.session("expired", thread_id=THREAD)
        rollout = self.rollout()
        self.db.execute("INSERT INTO tasks VALUES('t','expired','done',?,?)", (OLD, OLD))
        self.db.executescript("CREATE TRIGGER abort_delete BEFORE DELETE ON sessions BEGIN SELECT RAISE(ABORT,'test rollback'); END;")
        with self.assertRaisesRegex(sqlite3.IntegrityError, "test rollback"):
            self.clean()
        self.assertEqual(self.ids(), {"expired"})
        self.assertEqual(list(self.db.execute("SELECT id FROM tasks")), [("t",)])
        self.assertTrue(rollout.exists())

    def test_unknown_schema_and_symlink_runtime_fail_closed(self):
        self.session("expired")
        self.db.execute("DROP TABLE queued_turns")
        with self.assertRaisesRegex(RuntimeError, "missing tables"):
            self.clean()
        self.assertEqual(self.ids(), {"expired"})
        (self.root / "runtime").symlink_to(self.root, target_is_directory=True)
        with self.assertRaisesRegex(RuntimeError, "symlink"):
            self.clean()

    def test_claude_transcripts_are_cleaned_without_removing_client_settings(self):
        self.session("expired", thread_id=THREAD, client_type="claude-code")
        home = self.root / "runtime/clients/claude-code"
        projects = home / "projects/example"
        projects.mkdir(parents=True)
        transcript = projects / f"{THREAD}.jsonl"
        transcript.write_text("old transcript")
        other = projects / f"{OTHER}.jsonl"
        other.write_text("keep transcript")
        settings = home / "settings.json"
        settings.write_text("keep settings")
        self.clean()
        self.assertFalse(transcript.exists())
        self.assertTrue(other.exists())
        self.assertEqual(settings.read_text(), "keep settings")


if __name__ == "__main__":
    unittest.main()
