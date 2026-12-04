import crypto from 'node:crypto';
import express from 'express';
import { rateLimit } from 'express-rate-limit';
import { asyncRoute, fail, uuidPattern } from '../http.js';
import { pool } from '../db.js';

const referenceDigest = (reference) => crypto.createHash('sha256')
  .update(Buffer.from(reference.replaceAll('-', ''), 'hex')).digest('hex');

export function createPrivacyRouter() {
  const router = express.Router();
  router.post('/requests', rateLimit({ windowMs: 3_600_000, limit: 3, standardHeaders: true, legacyHeaders: false }),
    asyncRoute(async (req, res) => {
      if (!req.body || Object.keys(req.body).sort().join(',') !== 'message,topic') fail(400, 'Invalid request.');
      const { topic, message } = req.body;
      if (!['access', 'correction', 'deletion', 'objection', 'other'].includes(topic)
          || typeof message !== 'string' || message.trim().length < 1 || message.trim().length > 1000) {
        fail(400, 'Invalid request.');
      }
      const reference = crypto.randomUUID();
      await pool.query('INSERT INTO privacy_requests(reference_hash,topic,message) VALUES($1,$2,$3)',
        [referenceDigest(reference), topic, message.trim()]);
      res.set('Cache-Control', 'no-store').status(201).json({ reference });
    }));

  router.get('/requests/reply', rateLimit({ windowMs: 60_000, limit: 10, standardHeaders: true, legacyHeaders: false }),
    asyncRoute(async (req, res) => {
      const auth = /^Bearer\s+(.+)$/i.exec(req.get('Authorization') || '');
      if (!auth || !uuidPattern.test(auth[1])) fail(401, 'Provide the private request reference.');
      const { rows } = await pool.query('SELECT reply FROM privacy_requests WHERE reference_hash=$1',
        [referenceDigest(auth[1])]);
      if (!rows[0]) fail(404, 'Request not found.');
      res.set('Cache-Control', 'no-store').json({ reply: rows[0].reply });
    }));
  return router;
}
