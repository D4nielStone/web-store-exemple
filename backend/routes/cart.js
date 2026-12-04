import express from 'express';
import { rateLimit } from 'express-rate-limit';
import { asyncRoute, bearer, fail, language } from '../http.js';
import { currentProfile, lockCart, marketCurrency, orderConfirmation, quoteCart, transaction } from '../store-service.js';

export function createCartRouter() {
  const router = express.Router();
  const dataLimit = rateLimit({ windowMs: 60_000, limit: 4, standardHeaders: true, legacyHeaders: false });

  router.get('/', asyncRoute(async (req, res) => {
    const cartId = bearer(req);
    const country = req.query.country || 'US';
    const lang = language(req.query.language || 'en');
    const data = await transaction(async (client) => {
      const currency = await marketCurrency(client, country);
      const quote = await quoteCart(client, cartId, country, lang, currency);
      quote.account = await currentProfile(client, req);
      return quote;
    });
    res.set('Cache-Control', 'private, no-store').json(data);
  }));

  router.put('/items/:bookId', asyncRoute(async (req, res) => {
    const cartId = bearer(req);
    const country = req.query.country || 'US';
    const lang = language(req.query.language || 'en');
    const result = await transaction(async (client) => {
      const currency = await marketCurrency(client, country);
      const body = req.body;
      if (!body || Object.keys(body).sort().join(',') !== 'previousQuantity,quantity') {
        fail(400, 'Provide quantity and previousQuantity.');
      }
      const { quantity, previousQuantity } = body;
      if (![quantity, previousQuantity].every((value) => Number.isInteger(value) && value >= 0 && value <= 999)) {
        fail(400, 'Quantities must be integers from 0 to 999.');
      }
      await lockCart(client, cartId);
      const current = (await client.query('SELECT quantity FROM cart_items WHERE cart_id=$1 AND book_id=$2',
        [cartId, req.params.bookId])).rows[0]?.quantity || 0;
      if (current !== previousQuantity) fail(409, 'Cart quantity changed. Refresh the cart.');
      if (quantity === 0) {
        await client.query('DELETE FROM cart_items WHERE cart_id=$1 AND book_id=$2', [cartId, req.params.bookId]);
      } else {
        if (quantity > current) {
          const stock = (await client.query('SELECT stock FROM offers WHERE country=$1 AND book_id=$2',
            [country, req.params.bookId])).rows[0]?.stock;
          if (stock === undefined || quantity > stock) fail(409, 'The selected market cannot supply that quantity.');
          if (!current) {
            const count = Number((await client.query('SELECT count(*) FROM cart_items WHERE cart_id=$1', [cartId])).rows[0].count);
            if (count >= 50) fail(409, 'The cart can hold up to 50 distinct books.');
          }
        }
        await client.query(`INSERT INTO cart_items(cart_id,book_id,quantity) VALUES($1,$2,$3)
          ON CONFLICT(cart_id,book_id) DO UPDATE SET quantity=excluded.quantity,updated_at=now()`,
        [cartId, req.params.bookId, quantity]);
      }
      const quote = await quoteCart(client, cartId, country, lang, currency);
      quote.account = await currentProfile(client, req);
      return quote;
    });
    res.set('Cache-Control', 'private, no-store').json(result);
  }));

  router.get('/data', dataLimit, asyncRoute(async (req, res) => {
    const cartId = bearer(req);
    const data = await transaction(async (client) => {
      await client.query('SET TRANSACTION ISOLATION LEVEL REPEATABLE READ');
      const profile = await currentProfile(client, req);
      const cart = (await client.query('SELECT book_id,quantity FROM cart_items WHERE cart_id=$1', [cartId])).rows;
      const orders = (await client.query(`SELECT id,created_at FROM orders
        WHERE ((profile_id IS NULL AND request_payload->>'cartId'=$1) OR profile_id=$2)
        ORDER BY created_at DESC`, [cartId, profile?.id || null])).rows;
      for (const order of orders) Object.assign(order, await orderConfirmation(client, order.id));
      return { email: profile?.email, cart, orders };
    });
    res.set('Cache-Control', 'private, no-store').json(data);
  }));

  router.delete('/data', dataLimit, asyncRoute(async (req, res) => {
    const cartId = bearer(req);
    await transaction(async (client) => {
      const profile = await currentProfile(client, req);
      await lockCart(client, cartId);
      await client.query('DELETE FROM cart_items WHERE cart_id=$1', [cartId]);
      await client.query(`DELETE FROM orders WHERE request_payload->>'cartId'=$1
        AND (profile_id IS NULL OR profile_id=$2)`, [cartId, profile?.id || null]);
    });
    res.status(204).end();
  }));
  return router;
}
