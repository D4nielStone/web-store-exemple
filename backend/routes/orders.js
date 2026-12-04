import express from 'express';
import { rateLimit } from 'express-rate-limit';
import { asyncRoute, bearer, fail, readCookie, digest, uuidPattern, integer } from '../http.js';
import {
  bookFields, bookJoins, currentProfile, marketCurrency, newOrderId,
  normalizeOrder, orderConfirmation, sameOrderPayload, transaction,
} from '../store-service.js';
import { lockCart } from '../store-service.js';

export function createOrdersRouter() {
  const router = express.Router();
  router.post('/', rateLimit({ windowMs: 60_000, limit: 8, standardHeaders: true, legacyHeaders: false }),
    asyncRoute(async (req, res) => {
      const key = req.get('Idempotency-Key');
      if (!uuidPattern.test(key || '')) fail(400, 'Provide a UUID Idempotency-Key header.');
      const payload = normalizeOrder(req.body);
      const cartId = req.get('Authorization') ? bearer(req) : null;
      if (cartId) payload.cartId = cartId;
      const result = await transaction(async (client) => {
        const currency = await marketCurrency(client, payload.country);
        if (currency !== payload.currency) fail(409, 'Currency changed. Review the selected market.');
        const profile = await currentProfile(client, req);
        const profileId = profile?.id || null;
        const expectedProfile = req.get('Folio-Checkout-Account');
        if (expectedProfile !== undefined && expectedProfile !== (profileId || 'guest')) {
          fail(409, 'Your sign-in changed. Review the cart again.');
        }
        const orderId = newOrderId();
        const inserted = await client.query(`INSERT INTO orders
          (id,attempt_key,request_payload,country,currency,profile_id)
          VALUES($1,$2,$3,$4,$5,$6) ON CONFLICT(attempt_key) DO NOTHING RETURNING id`,
        [orderId, key, payload, payload.country, currency, profileId]);
        if (!inserted.rowCount) {
          const prior = (await client.query('SELECT id,request_payload,profile_id FROM orders WHERE attempt_key=$1', [key])).rows[0];
          if (!sameOrderPayload(prior.request_payload, payload) || prior.profile_id !== profileId) {
            fail(409, 'This checkout key was used for a different order.');
          }
          return { body: await orderConfirmation(client, prior.id), status: 200 };
        }
        if (payload.demoBuyer !== undefined) fail(400, 'Review this cart again in the current storefront.');
        if (cartId) {
          await lockCart(client, cartId);
          const rows = (await client.query('SELECT book_id,quantity FROM cart_items WHERE cart_id=$1', [cartId])).rows;
          const reviewed = Object.fromEntries(payload.items.map((item) => [item.bookId, item.quantity]));
          if (JSON.stringify(Object.entries(reviewed).sort()) !== JSON.stringify(rows.map((row) => [row.book_id, row.quantity]).sort())) {
            fail(409, 'Cart contents changed. Review the cart again.');
          }
        }
        for (const item of payload.items) {
          const offer = (await client.query(`${bookFields}${bookJoins} AND b.id=$3 FOR UPDATE OF o`,
            [payload.country, payload.language, item.bookId])).rows[0];
          if (!offer) fail(409, `${item.bookId} is unavailable in this country. Remove it from your cart.`);
          if (offer.cents !== item.expectedUnitCents) fail(409, `The price of ${item.bookId} changed. Refresh your cart.`);
          if (offer.stock < item.quantity) fail(409, `Only ${offer.stock} units of ${item.bookId} remain. Adjust your cart.`);
          await client.query('UPDATE offers SET stock=stock-$1 WHERE country=$2 AND book_id=$3',
            [item.quantity, payload.country, item.bookId]);
          await client.query('INSERT INTO order_items VALUES($1,$2,$3,$4,$5)',
            [orderId, item.bookId, offer.title, item.quantity, offer.cents]);
        }
        if (cartId) await client.query('DELETE FROM cart_items WHERE cart_id=$1', [cartId]);
        return { body: await orderConfirmation(client, orderId), status: 201 };
      });
      res.set('Cache-Control', 'private, no-store').status(result.status).json(result.body);
    }));

  router.get('/:orderId', asyncRoute(async (req, res) => {
    const { orderId } = req.params;
    if (!uuidPattern.test(orderId)) fail(404, 'Order not found.');
    const data = await transaction(async (client) => {
      const profile = await currentProfile(client, req);
      const visible = await client.query('SELECT 1 FROM orders WHERE id=$1 AND (profile_id IS NULL OR profile_id=$2)',
        [orderId, profile?.id || null]);
      if (!visible.rowCount) fail(404, 'Order not found.');
      return orderConfirmation(client, orderId);
    });
    res.set('Cache-Control', 'private, no-store').json(data);
  }));

  return router;
}

export function createReceiptHistoryRouter() {
  const router = express.Router();
  router.get('/', asyncRoute(async (req, res) => {
    const cartId = bearer(req);
    const page = integer(req.query.page, 1, 'page');
    const data = await transaction(async (client) => {
      const profile = await currentProfile(client, req);
      const { rows } = await client.query(`SELECT id,created_at AS "createdAt",country,currency FROM orders
        WHERE ((profile_id IS NULL AND request_payload->>'cartId'=$1) OR profile_id=$2)
        ORDER BY created_at DESC,id DESC LIMIT 21 OFFSET $3`,
      [cartId, profile?.id || null, (page - 1) * 20]);
      return { orders: rows.slice(0, 20), hasMore: rows.length > 20 };
    });
    res.set('Cache-Control', 'private, no-store').json(data);
  }));
  return router;
}
