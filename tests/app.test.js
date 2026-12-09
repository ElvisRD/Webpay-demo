const request = require('supertest');
const app = require('../src/app');
const db = require('../src/db');
const { transactions } = require('../src/schema');

const AUTH = 'Basic ' + Buffer.from('admin:test').toString('base64');

beforeEach(() => {
  db.delete(transactions).run();
});

afterAll(() => {
  db.sqlite.close();
});

describe('GET /result', () => {
  test('renderiza el estado y token recibidos', async () => {
    const res = await request(app).get('/result?status=authorized&token=abc');

    expect(res.status).toBe(200);
    expect(res.text).toContain('authorized');
    expect(res.text).toContain('abc');
  });

  test('usa valores por defecto cuando faltan parámetros', async () => {
    const res = await request(app).get('/result');

    expect(res.status).toBe(200);
    expect(res.text).toContain('desconocido');
  });

  test('escapa HTML de los parámetros para evitar XSS', async () => {
    const res = await request(app).get(
      '/result?status=%3Cscript%3Ealert(1)%3C/script%3E&token=%3Cimg%20src=x%20onerror=alert(1)%3E'
    );

    expect(res.status).toBe(200);
    expect(res.text).not.toContain('<script>alert(1)</script>');
    expect(res.text).not.toContain('<img src=x');
    expect(res.text).toContain('&lt;script&gt;');
    expect(res.text).toContain('&lt;img');
  });
});

describe('GET /history', () => {
  test('muestra mensaje cuando no hay transacciones', async () => {
    const res = await request(app).get('/history');

    expect(res.status).toBe(200);
    expect(res.text).toContain('Sin transacciones');
  });

  test('lista las transacciones incluyendo cuotas y estado', async () => {
    db.insert(transactions)
      .values({
        token: 'tok-hist',
        buyOrder: 'ORDER-HIST',
        sessionId: 'SESS-HIST',
        amount: 12000,
        status: 'AUTHORIZED',
        installmentsNumber: 3,
        installmentsAmount: 4000,
      })
      .run();

    const res = await request(app).get('/history');

    expect(res.status).toBe(200);
    expect(res.text).toContain('tok-hist');
    expect(res.text).toContain('ORDER-HIST');
    expect(res.text).toContain('3');
    expect(res.text).toContain('AUTHORIZED');
  });

  test('muestra la etiqueta especial para estado CREATED', async () => {
    db.insert(transactions)
      .values({ token: 'tok-created', buyOrder: 'ORDER-C', amount: 500, status: 'CREATED' })
      .run();

    const res = await request(app).get('/history');

    expect(res.text).toContain('CREATED (no finalizada)');
  });

  test('escapa HTML de los valores guardados para evitar XSS', async () => {
    db.insert(transactions)
      .values({
        token: '<script>alert(1)</script>',
        buyOrder: '<img src=x onerror=alert(1)>',
        amount: 500,
        status: 'AUTHORIZED',
      })
      .run();

    const res = await request(app).get('/history');

    expect(res.status).toBe(200);
    expect(res.text).not.toContain('<script>alert(1)</script>');
    expect(res.text).not.toContain('<img src=x');
    expect(res.text).toContain('&lt;script&gt;');
  });
});
