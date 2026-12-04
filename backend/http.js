import crypto from 'node:crypto';
import express from 'express';
import { rateLimit } from 'express-rate-limit';

export const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
export const languages = new Set(['en', 'pt-BR']);

export function createHttpApp() {
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', process.env.FOLIO_RENDER_EDGE === '1' ? 1 : false);
  app.use(express.json({ limit: '32kb' }));
  app.use(rateLimit({
    windowMs: 60_000,
    limit: 120,
    standardHeaders: true,
    legacyHeaders: false,
    skip: (req) => !req.path.startsWith('/api/'),
  }));
  return app;
}

export function fail(status, message) {
  const error = new Error(message);
  error.status = status;
  throw error;
}

export function language(value) {
  if (!languages.has(value)) fail(400, 'Unsupported language. Choose en or pt-BR.');
  return value;
}

export function integer(value, fallback, name) {
  const parsed = value === undefined ? fallback : Number(value);
  if (!Number.isSafeInteger(parsed) || parsed < 1 || parsed > 2_147_483_647) {
    fail(400, `${name} must be a positive integer.`);
  }
  return parsed;
}

export function readCookie(req, name) {
  const raw = req.headers.cookie || '';
  const item = raw.split(';').map((part) => part.trim()).find((part) => part.startsWith(`${name}=`));
  return item ? decodeURIComponent(item.slice(name.length + 1)) : null;
}

export function writeCookie(res, req, name, value, age) {
  const secure = req.secure || process.env.FOLIO_RENDER_EDGE === '1' ? '; Secure' : '';
  res.append('Set-Cookie', `${name}=${encodeURIComponent(value)}; Path=/; Max-Age=${age}; HttpOnly; SameSite=Lax${secure}`);
}

export const digest = (value) => crypto.createHash('sha256').update(value).digest();

export function bearer(req) {
  const match = /^Bearer\s+(.+)$/i.exec(req.headers.authorization || '');
  if (!match || !uuidPattern.test(match[1])) fail(401, 'A cart bearer token is required.');
  return match[1];
}

export function emailAddress(value) {
  if (typeof value !== 'string') fail(400, 'Invalid email address.');
  const email = value.trim().toLowerCase();
  if (email.length > 254 || !/^[^@\s\x00-\x1f]+@[^@\s\x00-\x1f]+\.[^@\s\x00-\x1f]+$/.test(email)) {
    fail(400, 'Invalid email address.');
  }
  return email;
}

export function asyncRoute(handler) {
  return (req, res, next) => Promise.resolve(handler(req, res, next)).catch(next);
}

export function errorHandler(err, _req, res, _next) {
  if (res.headersSent) return;
  const status = err.status || (['ECONNREFUSED', '57P01'].includes(err.code) ? 503 : 500);
  if (status >= 500) console.error(err);
  const message = status === 500 ? 'Internal server error.'
    : status === 503 ? 'Database temporarily unavailable.' : err.message;
  res.status(status).json({ error: message });
}
