const { sql } = require('drizzle-orm');
const { sqliteTable, text, integer } = require('drizzle-orm/sqlite-core');

const transactions = sqliteTable('transactions', {
  token: text('token').primaryKey(),
  buyOrder: text('buy_order').notNull(),
  sessionId: text('session_id'),
  amount: integer('amount').notNull(),
  status: text('status').notNull().default('CREATED'),
  responseJson: text('response_json'),
  installmentsNumber: integer('installments_number'),
  installmentsAmount: integer('installments_amount'),
  createdAt: text('created_at').default(sql`CURRENT_TIMESTAMP`),
  updatedAt: text('updated_at').default(sql`CURRENT_TIMESTAMP`),
});

const users = sqliteTable('users', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  username: text('username').notNull().unique(),
  passwordHash: text('password_hash').notNull(),
  salt: text('salt').notNull(),
  createdAt: text('created_at').default(sql`CURRENT_TIMESTAMP`),
});

module.exports = { transactions, users };
