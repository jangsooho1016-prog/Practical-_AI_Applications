import fs from "node:fs";
import path from "node:path";
import type { DatabaseSync as DatabaseSyncType } from "node:sqlite";

if (typeof window !== "undefined") {
  throw new Error("sqlite DB 모듈은 서버에서만 사용할 수 있습니다.");
}

type SqliteModule = typeof import("node:sqlite");

function loadSqlite(): SqliteModule {
  const getBuiltin = (process as unknown as { getBuiltinModule?: (id: string) => unknown })
    .getBuiltinModule;
  const mod = getBuiltin?.("node:sqlite") as SqliteModule | undefined;
  if (!mod) {
    throw new Error("현재 Node 런타임에서 node:sqlite를 사용할 수 없습니다 (Node 22.5+ 필요).");
  }
  return mod;
}

const SCHEMA_SQL = `
PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,
  email TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS sessions (
  token_hash TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  expires_at TEXT NOT NULL,
  created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS sessions_user_idx ON sessions(user_id);

CREATE TABLE IF NOT EXISTS password_resets (
  token_hash TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  expires_at TEXT NOT NULL,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS profiles (
  id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  nickname TEXT NOT NULL,
  diet_type TEXT NOT NULL DEFAULT 'general',
  allergies TEXT NOT NULL DEFAULT '[]',
  disliked_ingredients TEXT NOT NULL DEFAULT '[]',
  preferred_cuisines TEXT NOT NULL DEFAULT '[]',
  default_servings INTEGER NOT NULL DEFAULT 2,
  cooking_level TEXT NOT NULL DEFAULT 'beginner',
  assume_pantry INTEGER NOT NULL DEFAULT 1,
  save_scan_history INTEGER NOT NULL DEFAULT 0,
  onboarding_completed INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS saved_recipes (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  summary TEXT NOT NULL DEFAULT '',
  cuisine TEXT NOT NULL DEFAULT 'other',
  difficulty TEXT NOT NULL,
  total_time_minutes INTEGER NOT NULL,
  servings INTEGER NOT NULL,
  recipe_data TEXT NOT NULL,
  schema_version INTEGER NOT NULL DEFAULT 1,
  content_hash TEXT NOT NULL,
  source_ingredients TEXT,
  preferences_snapshot TEXT,
  ai_model TEXT,
  is_favorite INTEGER NOT NULL DEFAULT 0,
  rating INTEGER,
  memo TEXT,
  tags TEXT NOT NULL DEFAULT '[]',
  cook_count INTEGER NOT NULL DEFAULT 0,
  last_cooked_at TEXT,
  deleted_at TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE UNIQUE INDEX IF NOT EXISTS saved_recipes_user_hash_uq
  ON saved_recipes(user_id, content_hash) WHERE deleted_at IS NULL;

CREATE INDEX IF NOT EXISTS saved_recipes_user_created_idx
  ON saved_recipes(user_id, created_at DESC) WHERE deleted_at IS NULL;

CREATE INDEX IF NOT EXISTS saved_recipes_user_fav_idx
  ON saved_recipes(user_id, is_favorite) WHERE deleted_at IS NULL;

CREATE TABLE IF NOT EXISTS scan_histories (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  ingredients TEXT NOT NULL,
  created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS scan_histories_user_created_idx
  ON scan_histories(user_id, created_at DESC);
`;

const globalForDb = globalThis as unknown as {
  __fridgechefDb?: DatabaseSyncType;
  __fridgechefDbPath?: string;
};

function openAndInit(dbPath: string): DatabaseSyncType {
  if (dbPath !== ":memory:") {
    const dir = path.dirname(dbPath);
    fs.mkdirSync(dir, { recursive: true });
  }
  const { DatabaseSync } = loadSqlite();
  const db = new DatabaseSync(dbPath);
  if (dbPath !== ":memory:") {
    db.exec("PRAGMA journal_mode = WAL;");
  }
  db.exec(SCHEMA_SQL);
  return db;
}

export function getDb(): DatabaseSyncType {
  const targetPath =
    process.env.FRIDGECHEF_DB_PATH?.trim() || path.join(process.cwd(), "data", "fridgechef.db");
  if (!globalForDb.__fridgechefDb || globalForDb.__fridgechefDbPath !== targetPath) {
    if (globalForDb.__fridgechefDb) {
      try {
        globalForDb.__fridgechefDb.close();
      } catch {
        // 무시
      }
    }
    globalForDb.__fridgechefDb = openAndInit(targetPath);
    globalForDb.__fridgechefDbPath = targetPath;
  }
  return globalForDb.__fridgechefDb;
}

/** Vitest 격리용 메모리/임시 DB 초기화 */
export function resetDbForTests(dbPath = ":memory:"): DatabaseSyncType {
  if (globalForDb.__fridgechefDb) {
    try {
      globalForDb.__fridgechefDb.close();
    } catch {
      // 무시
    }
  }
  process.env.FRIDGECHEF_DB_PATH = dbPath;
  globalForDb.__fridgechefDb = openAndInit(dbPath);
  globalForDb.__fridgechefDbPath = dbPath;
  return globalForDb.__fridgechefDb;
}
