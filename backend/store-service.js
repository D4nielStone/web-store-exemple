import crypto from 'node:crypto';
import { isDeepStrictEqual } from 'node:util';
import { pool } from './db.js';
import { digest, fail, language, readCookie } from './http.js';

export const bookFields = 'SELECT b.id,b.author,b.genre,t.title,t.description,o.cents,o.stock,m.currency';
export const bookJoins = ` FROM offers o
  JOIN books b ON b.id=o.book_id
  JOIN book_translations t ON t.book_id=b.id AND t.language=$2
  JOIN markets m ON m.country=o.country
  WHERE o.country=$1`;

export async function transaction(work) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const value = await work(client);
    await client.query('COMMIT');
    return value;
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
}

export async function marketCurrency(client, country) {
  if (typeof country !== 'string') fail(400, 'A country code is required.');
  const { rows } = await client.query('SELECT currency FROM markets WHERE country=$1', [country]);
  if (!rows[0]) fail(400, 'Unsupported country.');
  return rows[0].currency;
}

export async function currentProfile(client, req) {
  const token = readCookie(req, 'folio_session');
  if (!token) return null;
  const { rows } = await client.query(`SELECT p.id,p.email
    FROM profiles p JOIN account_sessions s ON s.profile_id=p.id
    WHERE s.token_hash=$1 AND s.expires_at>now()`, [digest(token)]);
  return rows[0] || null;
}

export async function lockCart(client, cartId) {
  await client.query('SELECT pg_advisory_xact_lock(hashtextextended($1,0))', [cartId]);
}

export async function quoteCart(client, cartId, country, lang, currency) {
  const { rows } = await client.query(`SELECT c.book_id AS id,c.quantity,b.author,t.title,o.cents,o.stock
    FROM cart_items c JOIN books b ON b.id=c.book_id
    JOIN book_translations t ON t.book_id=b.id AND t.language=$1
    LEFT JOIN offers o ON o.book_id=b.id AND o.country=$2
    WHERE c.cart_id=$3 ORDER BY b.display_order,b.id`, [lang, country, cartId]);
  let totalCents = 0;
  for (const line of rows) {
    const eligible = line.stock !== null && line.stock >= line.quantity;
    line.lineCents = eligible ? line.quantity * line.cents : null;
    if (eligible) totalCents += line.lineCents;
  }
  return {
    country,
    currency,
    items: rows,
    totalCents,
    canReview: rows.length > 0 && rows.every((line) => line.lineCents !== null),
  };
}

export async function orderConfirmation(client, orderId) {
  const { rows: orders } = await client.query(`SELECT id,country,currency,
    request_payload->>'demoWallet' AS "demoWallet" FROM orders WHERE id=$1`, [orderId]);
  if (!orders[0]) fail(404, 'Order not found.');
  const order = orders[0];
  if (!order.demoWallet) delete order.demoWallet;
  const { rows: items } = await client.query(`SELECT book_id AS "bookId",title,quantity,
    unit_cents AS "unitCents" FROM order_items WHERE order_id=$1 ORDER BY book_id`, [orderId]);
  return {
    ...order,
    items,
    totalCents: items.reduce((sum, item) => sum + item.quantity * item.unitCents, 0),
  };
}

export function normalizeOrder(body) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) fail(400, 'Provide a JSON checkout object.');
  if (Object.keys(body).some((key) => !['country', 'currency', 'language', 'items', 'demoBuyer', 'demoWallet'].includes(key))) {
    fail(400, 'Unknown checkout field.');
  }
  if (typeof body.country !== 'string' || typeof body.currency !== 'string'
      || !Array.isArray(body.items) || body.items.length < 1 || body.items.length > 50) {
    fail(400, 'Provide country, currency, and between 1 and 50 line items.');
  }
  const seen = new Set();
  const items = body.items.map((item) => {
    if (!item || Object.keys(item).some((key) => !['bookId', 'quantity', 'expectedUnitCents'].includes(key))
        || typeof item.bookId !== 'string' || !item.bookId || item.bookId.length > 100
        || seen.has(item.bookId) || !Number.isInteger(item.quantity) || item.quantity < 1 || item.quantity > 999
        || !Number.isInteger(item.expectedUnitCents) || item.expectedUnitCents < 0) {
      fail(400, 'Invalid order item.');
    }
    seen.add(item.bookId);
    return { bookId: item.bookId, quantity: item.quantity, expectedUnitCents: item.expectedUnitCents };
  }).sort((left, right) => left.bookId.localeCompare(right.bookId));
  const payload = { country: body.country, currency: body.currency, language: language(body.language || 'en'), items };
  if (body.demoWallet !== undefined) {
    if (!['paypal', 'mercado-pago'].includes(body.demoWallet)
        || (body.demoWallet === 'mercado-pago' && body.country !== 'BR')) fail(400, 'Unsupported demo wallet.');
    payload.demoWallet = body.demoWallet;
  }
  if (body.demoBuyer !== undefined) payload.demoBuyer = body.demoBuyer;
  return payload;
}

export function sameOrderPayload(previous, submitted) {
  return isDeepStrictEqual(previous, submitted);
}

export function newOrderId() {
  return crypto.randomUUID();
}
