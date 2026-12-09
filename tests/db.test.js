const { eq } = require('drizzle-orm');
const db = require('../src/db');
const { transactions } = require('../src/schema');

describe('db / schema transactions', () => {
  beforeEach(() => {
    db.delete(transactions).run();
  });

  afterAll(() => {
    db.sqlite.close();
  });

  test('inserta y recupera una transacción con valores por defecto', () => {
    db.insert(transactions)
      .values({
        token: 'TOKEN-1',
        buyOrder: 'ORDER-1',
        sessionId: 'SESS-1',
        amount: 1000,
      })
      .run();

    const row = db.select().from(transactions).where(eq(transactions.token, 'TOKEN-1')).get();

    expect(row).toBeDefined();
    expect(row.buyOrder).toBe('ORDER-1');
    expect(row.sessionId).toBe('SESS-1');
    expect(row.amount).toBe(1000);
    expect(row.status).toBe('CREATED');
    expect(row.responseJson).toBeNull();
    expect(row.installmentsNumber).toBeNull();
    expect(row.installmentsAmount).toBeNull();
    expect(row.createdAt).toBeTruthy();
    expect(row.updatedAt).toBeTruthy();
  });

  test('rechaza el insert sin buy_order (NOT NULL)', () => {
    expect(() =>
      db.insert(transactions).values({ token: 'TOKEN-X', amount: 1000 }).run()
    ).toThrow();
  });

  test('actualiza estado, respuesta y cuotas', () => {
    db.insert(transactions)
      .values({ token: 'TOKEN-2', buyOrder: 'ORDER-2', amount: 2000 })
      .run();

    db.update(transactions)
      .set({
        status: 'AUTHORIZED',
        responseJson: JSON.stringify({ status: 'AUTHORIZED' }),
        installmentsNumber: 3,
        installmentsAmount: 700,
        updatedAt: new Date().toISOString(),
      })
      .where(eq(transactions.token, 'TOKEN-2'))
      .run();

    const row = db.select().from(transactions).where(eq(transactions.token, 'TOKEN-2')).get();

    expect(row.status).toBe('AUTHORIZED');
    expect(JSON.parse(row.responseJson)).toEqual({ status: 'AUTHORIZED' });
    expect(row.installmentsNumber).toBe(3);
    expect(row.installmentsAmount).toBe(700);
  });

  test('elimina una transacción', () => {
    db.insert(transactions)
      .values({ token: 'TOKEN-3', buyOrder: 'ORDER-3', amount: 500 })
      .run();

    db.delete(transactions).where(eq(transactions.token, 'TOKEN-3')).run();

    const row = db.select().from(transactions).where(eq(transactions.token, 'TOKEN-3')).get();
    expect(row).toBeUndefined();
  });
});
