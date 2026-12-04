import express from 'express';
import { asyncRoute, fail, integer, language } from '../http.js';
import { bookFields, bookJoins, marketCurrency, transaction } from '../store-service.js';

export function createCatalogRouter() {
  const router = express.Router();
  router.get(['/books', '/books/:bookId'], asyncRoute(async (req, res) => {
    const { country = 'US', language: lang = 'en' } = req.query;
    language(lang);
    const result = await transaction(async (client) => {
      const currency = await marketCurrency(client, country);
      if (req.params.bookId) {
        const { rows } = await client.query(`${bookFields}${bookJoins} AND b.id=$3`, [country, lang, req.params.bookId]);
        if (!rows[0]) fail(404, 'Book unavailable in this country.');
        return { ...rows[0], country };
      }
      const page = integer(req.query.page, 1, 'page');
      const pageSize = Math.min(integer(req.query.pageSize, 20, 'pageSize'), 50);
      const values = [country, lang];
      let where = '';
      if (req.query.q?.trim()) {
        values.push(req.query.q.trim());
        where += ` AND (strpos(lower(t.title),lower($${values.length}))>0 OR strpos(lower(b.author),lower($${values.length}))>0)`;
      }
      if (req.query.genre) {
        values.push(req.query.genre);
        where += ` AND b.genre=$${values.length}`;
      }
      const sort = { featured: 'b.display_order', title: 't.title', price: 'o.cents' }[req.query.sort || 'featured'];
      if (!sort) fail(400, 'Unknown sort option.');
      const total = (await client.query(`SELECT count(*) AS total${bookJoins}${where}`, values)).rows[0].total;
      const books = (await client.query(
        `${bookFields}${bookJoins}${where} ORDER BY ${sort},b.id LIMIT $${values.length + 1} OFFSET $${values.length + 2}`,
        [...values, pageSize, (page - 1) * pageSize],
      )).rows;
      return { books, total, country, currency, page, pageSize };
    });
    res.json(result);
  }));
  return router;
}
