import fs from 'node:fs/promises';
import path from 'node:path';
import express from 'express';
import { dist, pool } from '../db.js';
import { asyncRoute } from '../http.js';

export function createSiteRouter() {
  const router = express.Router();
  router.get(['/','/index.html'], asyncRoute(async (_req, res) => {
    const html = await fs.readFile(path.join(dist, 'index.html'), 'utf8');
    res.type('html').send(html.replace('data-catalog="catalog.json"', 'data-catalog="/api/books"'));
  }));
  router.get('/privacy.html', asyncRoute(async (_req, res) => {
    const html = await fs.readFile(path.join(dist, 'privacy.html'), 'utf8');
    res.type('html').send(html.replace('data-mode="preview"', 'data-mode="api"'));
  }));
  router.get('/cart.html', asyncRoute(async (_req, res) => {
    const html = await fs.readFile(path.join(dist, 'cart.html'), 'utf8');
    res.type('html').send(html.replace('data-catalog="catalog.json"', 'data-catalog="/api/books"'));
  }));
  router.get('/healthz', asyncRoute(async (_req, res) => {
    await pool.query('SELECT 1');
    res.json({ status: 'ok' });
  }));
  router.use(express.static(dist, { index: false }));
  return router;
}
