process.env.RATE_LIMIT_MAX = '2';
process.env.RATE_LIMIT_WINDOW_MS = '60000';

const request = require('supertest');
const app = require('../src/app');
const db = require('../src/db');

afterAll(() => {
  db.sqlite.close();
});

describe('rate limiting', () => {
  test('bloquea con 429 al superar el límite en /api/pay/return', async () => {
    const first = await request(app).get('/api/pay/return');
    const second = await request(app).get('/api/pay/return');
    const third = await request(app).get('/api/pay/return');

    expect(first.status).toBe(302);
    expect(second.status).toBe(302);
    expect(third.status).toBe(429);
    expect(third.body).toEqual({ error: 'rate_limited' });
    expect(third.headers['retry-after']).toBeDefined();
  });
});
