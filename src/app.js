require('dotenv').config();
const express = require('express');
const path = require('path');
const { desc } = require('drizzle-orm');
const db = require('./db');
const { transactions } = require('./schema');
const payRoutes = require('./routes/pay');
const { escapeHtml, basicAuth } = require('./middleware/security');
const { seedDemoUsers } = require('./services/users');

seedDemoUsers();

const app = express();
app.use(express.json());
app.use(express.urlencoded({ extended: true }));
app.use(express.static(path.join(__dirname, '..', 'public')));

app.use('/api/pay', payRoutes);

app.get('/result', (req, res) => {
  const status = req.query.status || 'desconocido';
  const statusClass =
    status === 'authorized'
      ? 'bg-emerald-100 text-emerald-700'
      : status === 'failed'
        ? 'bg-rose-100 text-rose-700'
        : 'bg-slate-100 text-slate-600';
  const safeStatus = escapeHtml(status);
  const safeToken = escapeHtml(req.query.token || '-');
  res.send(`<!doctype html>
<html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Resultado</title><link rel="stylesheet" href="/css/styles.css"></head>
<body class="bg-slate-50 text-slate-800 min-h-screen">
<main class="max-w-2xl mx-auto px-4 py-10">
<h1 class="text-3xl font-bold tracking-tight mb-6">Resultado del pago</h1>
<div class="bg-white rounded-xl shadow-sm ring-1 ring-slate-200 p-6 space-y-3">
<p class="flex items-center gap-2"><span class="text-sm font-medium text-slate-500">Estado:</span>
<span class="inline-flex items-center rounded-full px-3 py-1 text-sm font-semibold ${statusClass}">${safeStatus}</span></p>
<p class="flex items-center gap-2"><span class="text-sm font-medium text-slate-500">Token:</span>
<span class="font-mono text-xs break-all text-slate-700">${safeToken}</span></p>
</div>
<p class="mt-6 flex gap-4 text-sm font-medium">
<a href="/" class="text-indigo-600 hover:text-indigo-500">Volver</a>
<a href="/history" class="text-indigo-600 hover:text-indigo-500">Historial</a></p>
</main>
</body></html>`);
});

app.get('/history', (req, res) => {
  const rows = db
    .select({
      token: transactions.token,
      buy_order: transactions.buyOrder,
      session_id: transactions.sessionId,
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
  const statusLabel = (s) => (s === 'CREATED' ? 'CREATED (no finalizada)' : s);
  const statusBadge = (s) => {
    if (s === 'AUTHORIZED') return 'bg-emerald-100 text-emerald-700';
    if (s === 'FAILED') return 'bg-rose-100 text-rose-700';
    if (s === 'CANCELED' || s === 'ABORTED') return 'bg-amber-100 text-amber-700';
    return 'bg-slate-100 text-slate-600';
  };
  const rowsHtml = rows
    .map((r) => {
      const cuotas = r.installments_number
        ? `${r.installments_number}${r.installments_amount ? ` ($${Number(r.installments_amount).toLocaleString('es-CL')}/mes aprox.)` : ''}`
        : '-';
      return `<tr class="border-b border-slate-100 last:border-0 hover:bg-slate-50">
<td class="px-3 py-2 font-mono text-xs text-slate-600 break-all">${escapeHtml(r.token)}</td>
<td class="px-3 py-2 text-slate-700">${escapeHtml(r.buy_order)}</td>
<td class="px-3 py-2 text-slate-700">$${Number(r.amount).toLocaleString('es-CL')}</td>
<td class="px-3 py-2 text-slate-700">${escapeHtml(cuotas)}</td>
<td class="px-3 py-2"><span class="inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-semibold ${statusBadge(r.status)}">${escapeHtml(statusLabel(r.status))}</span></td>
<td class="px-3 py-2 text-slate-500 text-sm">${escapeHtml(r.created_at)}</td>
</tr>`;
    })
    .join('');

  res.send(`<!doctype html>
<html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Historial</title><link rel="stylesheet" href="/css/styles.css"></head>
<body class="bg-slate-50 text-slate-800 min-h-screen">
<main class="max-w-6xl mx-auto px-4 py-10">
<div class="flex items-center justify-between mb-6">
<h1 class="text-3xl font-bold tracking-tight">Historial</h1>
<a href="/" class="text-sm font-medium text-indigo-600 hover:text-indigo-500">Volver</a>
</div>
<div class="bg-white rounded-xl shadow-sm ring-1 ring-slate-200 overflow-x-auto">
<table class="w-full text-left text-sm">
<thead class="bg-slate-100 text-slate-600 uppercase text-xs tracking-wide"><tr>
<th class="px-3 py-3 font-semibold">Token</th>
<th class="px-3 py-3 font-semibold">Buy Order</th>
<th class="px-3 py-3 font-semibold">Monto</th>
<th class="px-3 py-3 font-semibold">Cuotas (desde Webpay)</th>
<th class="px-3 py-3 font-semibold">Estado</th>
<th class="px-3 py-3 font-semibold">Creado</th>
</tr></thead>
<tbody>${rowsHtml || '<tr><td colspan="6" class="px-3 py-6 text-center text-slate-500">Sin transacciones</td></tr>'}</tbody>
</table>
</div>
</main>
</body></html>`);
});

module.exports = app;
