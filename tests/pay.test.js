jest.mock('../src/services/transbank', () => ({
  tx: jest.fn(),
}));

const request = require('supertest');
const { eq } = require('drizzle-orm');
const app = require('../src/app');
const db = require('../src/db');
const { transactions } = require('../src/schema');
const { tx } = require('../src/services/transbank');

const AUTH = 'Basic ' + Buffer.from('admin:test').toString('base64');

const mockTx = {
  create: jest.fn(),
  commit: jest.fn(),
};

beforeEach(() => {
  db.delete(transactions).run();
  tx.mockReturnValue(mockTx);
  mockTx.create.mockReset();
  mockTx.commit.mockReset();
});

afterAll(() => {
  db.sqlite.close();
});

describe('POST /api/pay/create', () => {
  test('crea una transacción y la guarda como CREATED', async () => {
    mockTx.create.mockResolvedValue({ token: 'tok-123', url: 'https://webpay/pay?token=tok-123' });

    const res = await request(app).post('/api/pay/create').send({ amount: 5000, sessionId: 'S1' });

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ token: 'tok-123', url: 'https://webpay/pay?token=tok-123', buyOrder: expect.stringMatching(/^\d+$/) });

    expect(mockTx.create).toHaveBeenCalledWith(
      expect.stringMatching(/^\d+$/),
      'S1',
      5000,
      'http://localhost:3000/api/pay/return'
    );

    const row = db.select().from(transactions).where(eq(transactions.token, 'tok-123')).get();
    expect(row).toBeDefined();
    expect(row.amount).toBe(5000);
    expect(row.sessionId).toBe('S1');
    expect(row.status).toBe('CREATED');
  });

  test('usa monto por defecto 1000 cuando no se envía', async () => {
    mockTx.create.mockResolvedValue({ token: 'tok-def', url: 'https://webpay/pay?token=tok-def' });

    const res = await request(app).post('/api/pay/create').send({});

    expect(res.status).toBe(200);
    expect(mockTx.create).toHaveBeenCalledWith(expect.any(String), expect.any(String), 1000, expect.any(String));
  });

  test.each([-1, 1.5, 'abc'])('rechaza monto inválido: %p', async (amount) => {
    const res = await request(app).post('/api/pay/create').send({ amount });

    expect(res.status).toBe(400);
    expect(res.body).toEqual({ error: 'invalid_amount' });
    expect(mockTx.create).not.toHaveBeenCalled();
  });

  test('responde 500 si falla el servicio de Transbank', async () => {
    mockTx.create.mockRejectedValue(new Error('transbank down'));

    const res = await request(app).post('/api/pay/create').send({ amount: 1000 });

    expect(res.status).toBe(500);
    expect(res.body.error).toBe('create_failed');
    expect(res.body.detail).toContain('transbank down');
  });
});

describe('ALL /api/pay/return', () => {
  beforeEach(() => {
    db.insert(transactions)
      .values({ token: 'tok-ret', buyOrder: 'ORDER-RET', sessionId: 'SESS', amount: 3000, status: 'CREATED' })
      .run();
  });

  test('redirige a canceled si no viene token_ws', async () => {
    const res = await request(app).get('/api/pay/return');

    expect(res.status).toBe(302);
    expect(res.headers.location).toBe('/result?status=canceled');
    expect(mockTx.commit).not.toHaveBeenCalled();
  });

  test('marca AUTHORIZED y guarda cuotas al confirmar pago autorizado', async () => {
    mockTx.commit.mockResolvedValue({
      status: 'AUTHORIZED',
      response_code: 0,
      installments_number: 3,
      installments_amount: 1000,
      card_detail: { card_number: '****' },
    });

    const res = await request(app).post('/api/pay/return').send({ token_ws: 'tok-ret' });

    expect(res.status).toBe(302);
    expect(res.headers.location).toBe('/result?status=authorized&token=tok-ret');
    expect(mockTx.commit).toHaveBeenCalledWith('tok-ret');

    const row = db.select().from(transactions).where(eq(transactions.token, 'tok-ret')).get();
    expect(row.status).toBe('AUTHORIZED');
    expect(row.installmentsNumber).toBe(3);
    expect(row.installmentsAmount).toBe(1000);
    expect(JSON.parse(row.responseJson).status).toBe('AUTHORIZED');
  });

  test('marca FAILED si response_code no es 0 aunque status sea AUTHORIZED', async () => {
    mockTx.commit.mockResolvedValue({ status: 'AUTHORIZED', response_code: -1 });

    const res = await request(app).post('/api/pay/return').send({ token_ws: 'tok-ret' });

    expect(res.headers.location).toBe('/result?status=failed&token=tok-ret');
    const row = db.select().from(transactions).where(eq(transactions.token, 'tok-ret')).get();
    expect(row.status).toBe('FAILED');
  });

  test('marca FAILED si el commit no está autorizado', async () => {
    mockTx.commit.mockResolvedValue({ status: 'FAILED' });

    const res = await request(app).post('/api/pay/return').send({ token_ws: 'tok-ret' });

    expect(res.headers.location).toBe('/result?status=failed&token=tok-ret');
    const row = db.select().from(transactions).where(eq(transactions.token, 'tok-ret')).get();
    expect(row.status).toBe('FAILED');
    expect(row.installmentsNumber).toBeNull();
  });

  test('marca CANCELED sin commit cuando el usuario aborta (TBK_TOKEN)', async () => {
    const res = await request(app)
      .post('/api/pay/return')
      .send({ TBK_TOKEN: 'tok-ret', TBK_ORDEN_COMPRA: 'ORDER-RET', TBK_ID_SESION: 'SESS' });

    expect(res.status).toBe(302);
    expect(res.headers.location).toBe('/result?status=canceled&token=tok-ret');
    expect(mockTx.commit).not.toHaveBeenCalled();

    const row = db.select().from(transactions).where(eq(transactions.token, 'tok-ret')).get();
    expect(row.status).toBe('CANCELED');
  });

  test('marca FAILED si el commit lanza error', async () => {
    mockTx.commit.mockRejectedValue(new Error('commit error'));

    const res = await request(app).post('/api/pay/return').send({ token_ws: 'tok-ret' });

    expect(res.headers.location).toBe('/result?status=failed&token=tok-ret');
    const row = db.select().from(transactions).where(eq(transactions.token, 'tok-ret')).get();
    expect(row.status).toBe('FAILED');
    expect(JSON.parse(row.responseJson).error).toContain('commit error');
  });
});

describe('GET /api/pay/tx/:token', () => {

  test('devuelve la transacción con response_json parseado', async () => {
    db.insert(transactions)
      .values({
        token: 'tok-tx',
        buyOrder: 'ORDER-TX',
        amount: 1500,
        status: 'AUTHORIZED',
        responseJson: JSON.stringify({ status: 'AUTHORIZED' }),
      })
      .run();

    const res = await request(app).get('/api/pay/tx/tok-tx');

    expect(res.status).toBe(200);
    expect(res.body.token).toBe('tok-tx');
    expect(res.body.amount).toBe(1500);
    expect(res.body.response_json).toEqual({ status: 'AUTHORIZED' });
  });

  test('devuelve 404 si no existe', async () => {
    const res = await request(app).get('/api/pay/tx/no-existe');

    expect(res.status).toBe(404);
    expect(res.body).toEqual({ error: 'not_found' });
  });
});

describe('GET /api/pay/history', () => {
  test('devuelve las transacciones ordenadas por creación', async () => {
    db.insert(transactions)
      .values([
        { token: 'tok-a', buyOrder: 'ORDER-A', amount: 100, status: 'CREATED', createdAt: '2024-01-01 00:00:00' },
        { token: 'tok-b', buyOrder: 'ORDER-B', amount: 200, status: 'AUTHORIZED', createdAt: '2024-01-02 00:00:00' },
      ])
      .run();

    const res = await request(app).get('/api/pay/history');

    expect(res.status).toBe(200);
    expect(res.body).toHaveLength(2);
    expect(res.body[0].token).toBe('tok-b');
    expect(res.body[1].token).toBe('tok-a');
  });
});
