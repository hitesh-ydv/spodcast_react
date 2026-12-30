import { mkdirSync } from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";

let chatDb = null;

export function initChatDb(baseDir) {
  if (chatDb) return chatDb;

  const dbPath = path.resolve(
    baseDir,
    process.env.CHAT_DATABASE_PATH || "./data/chats.db"
  );
  mkdirSync(path.dirname(dbPath), { recursive: true });

  const db = new DatabaseSync(dbPath);
  db.exec("PRAGMA journal_mode = WAL;");
  db.exec("PRAGMA synchronous = NORMAL;");
  db.exec("PRAGMA foreign_keys = ON;");
  db.exec("PRAGMA busy_timeout = 5000;");
  db.exec("PRAGMA cache_size = -8000;");
  db.exec("PRAGMA temp_store = MEMORY;");

  db.exec(`
    CREATE TABLE IF NOT EXISTS chat_profiles (
      user_id TEXT PRIMARY KEY,
      username TEXT UNIQUE COLLATE NOCASE,
      display_name TEXT NOT NULL DEFAULT '',
      avatar TEXT NOT NULL DEFAULT '',
      bio TEXT NOT NULL DEFAULT '',
      show_now_playing INTEGER NOT NULL DEFAULT 1,
      updated_at INTEGER NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_chat_profiles_username
    ON chat_profiles(username);

    CREATE INDEX IF NOT EXISTS idx_chat_profiles_name
    ON chat_profiles(display_name);

    CREATE TABLE IF NOT EXISTS chat_relations (
      requester_id TEXT NOT NULL,
      target_id TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'pending',
      created_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL,
      PRIMARY KEY(requester_id, target_id)
    );

    CREATE INDEX IF NOT EXISTS idx_chat_rel_target
    ON chat_relations(target_id, status, updated_at DESC);

    CREATE INDEX IF NOT EXISTS idx_chat_rel_requester
    ON chat_relations(requester_id, status, updated_at DESC);

    CREATE TABLE IF NOT EXISTS chat_conversations (
      public_id TEXT PRIMARY KEY,
      user_a TEXT NOT NULL,
      user_b TEXT NOT NULL,
      last_text TEXT NOT NULL DEFAULT '',
      last_type TEXT NOT NULL DEFAULT 'text',
      last_sender_id TEXT NOT NULL DEFAULT '',
      last_at INTEGER NOT NULL,
      created_at INTEGER NOT NULL,
      UNIQUE(user_a, user_b)
    );

    CREATE INDEX IF NOT EXISTS idx_chat_conv_a
    ON chat_conversations(user_a, last_at DESC);

    CREATE INDEX IF NOT EXISTS idx_chat_conv_b
    ON chat_conversations(user_b, last_at DESC);

    CREATE TABLE IF NOT EXISTS chat_messages (
      public_id TEXT PRIMARY KEY,
      conv_id TEXT NOT NULL,
      sender_id TEXT NOT NULL,
      type TEXT NOT NULL DEFAULT 'text',
      body TEXT NOT NULL DEFAULT '',
      meta_json TEXT,
      reply_to_id TEXT,
      reply_preview TEXT,
      reactions_json TEXT NOT NULL DEFAULT '{}',
      is_deleted INTEGER NOT NULL DEFAULT 0,
      read_at INTEGER,
      created_at INTEGER NOT NULL,
      FOREIGN KEY(conv_id) REFERENCES chat_conversations(public_id) ON DELETE CASCADE
    );

    CREATE INDEX IF NOT EXISTS idx_chat_msg_conv
    ON chat_messages(conv_id, created_at DESC);

    CREATE INDEX IF NOT EXISTS idx_chat_msg_unread
    ON chat_messages(conv_id, sender_id, read_at);
  `);

  chatDb = db;
  console.log(`[chat-db] SQLite ready at ${dbPath}`);
  return db;
}

export function getChatDb() {
  return chatDb;
}

export function closeChatDb() {
  if (chatDb) {
    try {
      chatDb.close();
    } catch {
      // ignore
    }
    chatDb = null;
  }
}
