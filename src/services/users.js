const crypto = require('crypto');
const { eq } = require('drizzle-orm');
const db = require('../db');
const { users } = require('../schema');

function hashPassword(password, salt = crypto.randomBytes(16).toString('hex')) {
  const hash = crypto.scryptSync(password, salt, 64).toString('hex');
  return { salt, hash };
}

function verifyPassword(password, salt, hash) {
  const derived = crypto.scryptSync(password, salt, 64);
  const stored = Buffer.from(hash, 'hex');
  if (derived.length !== stored.length) return false;
  return crypto.timingSafeEqual(derived, stored);
}

function findUser(username) {
  return db.select().from(users).where(eq(users.username, username)).get();
}

function createUser(username, password) {
  const { salt, hash } = hashPassword(password);
  db.insert(users).values({ username, passwordHash: hash, salt }).run();
  return findUser(username);
}

function authenticate(username, password) {
  const user = findUser(username);
  if (!user) return false;
  return verifyPassword(password, user.salt, user.passwordHash);
}

const DEMO_USERS = [
  { username: 'demo1', password: 'demo1234' },
  { username: 'demo2', password: 'demo1234' },
];

function seedDemoUsers() {
  for (const user of DEMO_USERS) {
    if (!findUser(user.username)) {
      createUser(user.username, user.password);
    }
  }
}

module.exports = {
  hashPassword,
  verifyPassword,
  findUser,
  createUser,
  authenticate,
  seedDemoUsers,
  DEMO_USERS,
};
