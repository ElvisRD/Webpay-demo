const express = require('express');
const router = express.Router();
const { eq, desc } = require('drizzle-orm');
const db = require('../db');
const { transactions } = require('../schema');
const { tx } = require('../services/transbank');
const { basicAuth, rateLimit } = require('../middleware/security');

const createLimiter = rateLimit();
const returnLimiter = rateLimit();

router.post('/create', createLimiter, async (req, res) => {
  try {
    const amount = Number(req.body.amount || 1000);
    if (!Number.isInteger(amount) || amount <= 0) {
      return res.status(400).json({ error: 'invalid_amount' });
    }

    const buyOrder = String(Date.now());
    const sessionId = req.body.sessionId || `SESS-${Date.now()}`;
    const returnUrl = `${process.env.PUBLIC_BASE_URL}/api/pay/return`;

    const resp = await tx().create(buyOrder, sessionId, amount, returnUrl);
    db.insert(transactions)
      .values({
        token: resp.token,
        buyOrder,
        sessionId,
        amount,
        status: 'CREATED',
      })
      .run();

    res.json({ token: resp.token, url: resp.url, buyOrder });
  } catch (e) {
    res.status(500).json({ error: 'create_failed', detail: String(e) });
  }
});

router.all('/return', returnLimiter, async (req, res) => {
  const tokenWs = (req.body && req.body.token_ws) || req.query.token_ws;

  if (!tokenWs) {
    // El usuario abortó el pago en Webpay: llega TBK_TOKEN sin token_ws.
    // En este caso NO se debe confirmar (commit) la transacción.
    const abortedToken = (req.body && req.body.TBK_TOKEN) || req.query.TBK_TOKEN;
    if (abortedToken) {
      db.update(transactions)
        .set({
          status: 'CANCELED',
          responseJson: JSON.stringify({
            status: 'CANCELED',
            buy_order: (req.body && req.body.TBK_ORDEN_COMPRA) || (req.query && req.query.TBK_ORDEN_COMPRA),
            session_id: (req.body && req.body.TBK_ID_SESION) || (req.query && req.query.TBK_ID_SESION),
          }),
          updatedAt: new Date().toISOString(),
        })
        .where(eq(transactions.token, abortedToken))
        .run();
      return res.redirect(`/result?status=canceled&token=${abortedToken}`);
    }
    return res.redirect('/result?status=canceled');
  }

  try {
    const commit = await tx().commit(tokenWs);
    const approved = commit.status === 'AUTHORIZED' && Number(commit.response_code) === 0;
    const status = approved ? 'AUTHORIZED' : 'FAILED';

    const installmentsNumber = commit.installments_number != null ? Number(commit.installments_number) : null;
    const installmentsAmount = commit.installments_amount != null ? Number(commit.installments_amount) : null;

    db.update(transactions)
      .set({
        status,
        responseJson: JSON.stringify(commit),
        installmentsNumber,
        installmentsAmount,
        updatedAt: new Date().toISOString(),
      })
      .where(eq(transactions.token, tokenWs))
      .run();

    return res.redirect(`/result?status=${status.toLowerCase()}&token=${tokenWs}`);
  } catch (e) {
    db.update(transactions)
      .set({
        status: 'FAILED',
        responseJson: JSON.stringify({ error: String(e) }),
        updatedAt: new Date().toISOString(),
      })
      .where(eq(transactions.token, tokenWs))
      .run();
    return res.redirect(`/result?status=failed&token=${tokenWs}`);
  }
});

router.get('/tx/:token', (req, res) => {
  const row = db.select().from(transactions).where(eq(transactions.token, req.params.token)).get();
  if (!row) return res.status(404).json({ error: 'not_found' });
  res.json({ ...row, response_json: row.responseJson ? JSON.parse(row.responseJson) : null });
});

router.get('/history', (req, res) => {
  const rows = db
    .select({
      token: transactions.token,
      buy_order: transactions.buyOrder,
      amount: transactions.amount,
      status: transactions.status,
      installments_number: transactions.installmentsNumber,
      installments_amount: transactions.installmentsAmount,
      created_at: transactions.createdAt,
      updated_at: transactions.updatedAt,
    })
    .from(transactions)
    .orderBy(desc(transactions.createdAt))
    .limit(100)
    .all();
  res.json(rows);
});

module.exports = router;
