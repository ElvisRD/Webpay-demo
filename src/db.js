require('dotenv').config();
const Database = require('better-sqlite3');
const { drizzle } = require('drizzle-orm/better-sqlite3');
const schema = require('./schema');

const dbPath = process.env.DB_PATH || 'data.sqlite';
const sqlite = new Database(dbPath);

sqlite.exec(`
  CREATE TABLE IF NOT EXISTS transactions (
    token TEXT PRIMARY KEY,
    buy_order TEXT NOT NULL,
    session_id TEXT,
    amount INTEGER NOT NULL,
    status TEXT NOT NULL DEFAULT 'CREATED',
    response_json TEXT,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
  )
`);

try {
  sqlite.exec('ALTER TABLE transactions ADD COLUMN installments_number INTEGER');
} catch (e) {}
try {
  sqlite.exec('ALTER TABLE transactions ADD COLUMN installments_amount INTEGER');
} catch (e) {}

sqlite.exec(`
  CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    username TEXT NOT NULL UNIQUE,
    password_hash TEXT NOT NULL,
    salt TEXT NOT NULL,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP
  )
`);

const db = drizzle(sqlite, { schema });

module.exports = db;
module.exports.sqlite = sqlite;
