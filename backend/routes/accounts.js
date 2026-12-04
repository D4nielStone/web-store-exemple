import crypto from 'node:crypto';
import express from 'express';
import { rateLimit } from 'express-rate-limit';
import { OAuth2Client } from 'google-auth-library';
import {
  asyncRoute, digest, emailAddress, fail, readCookie, writeCookie,
} from '../http.js';
import { currentProfile, transaction } from '../store-service.js';

const oauth = new OAuth2Client();
const sessionLifetimeSeconds = 7 * 24 * 60 * 60;

async function createSession(client, req, res, profile) {
  const priorToken = readCookie(req, 'folio_session');
  if (priorToken) {
    await client.query('DELETE FROM account_sessions WHERE token_hash=$1', [digest(priorToken)]);
  }
  const token = crypto.randomBytes(32).toString('base64url');
  await client.query("INSERT INTO account_sessions VALUES($1,$2,now()+interval '7 days')",
    [digest(token), profile.id]);
  writeCookie(res, req, 'folio_session', token, sessionLifetimeSeconds);
  writeCookie(res, req, 'folio_google_nonce', '', 0);
  return { email: profile.email };
}

function scryptHash(password, salt) {
  return crypto.scryptSync(password, salt, 64, { N: 32768, r: 8, p: 1, maxmem: 64 * 1024 * 1024 }).toString('hex');
}

function validPassword(password, storedHash) {
  const [method, salt, expected] = storedHash.split('$');
  const params = /^scrypt:(\d+):(\d+):(\d+)$/.exec(method || '');
  if (!params || !/^[0-9a-f]{128}$/i.test(expected || '')) return false;
  const actual = crypto.scryptSync(password, salt, 64, {
    N: Number(params[1]),
    r: Number(params[2]),
    p: Number(params[3]),
    maxmem: 128 * Number(params[1]) * Number(params[2]) + 1024 * 1024,
  });
  return crypto.timingSafeEqual(actual, Buffer.from(expected, 'hex'));
}

export function createAccountsRouter() {
  const router = express.Router();
  router.use((_req, res, next) => {
    res.set('Cache-Control', 'no-store');
    next();
  });

  router.get('/', asyncRoute(async (req, res) => {
    const data = await transaction(async (client) => {
      const profile = await currentProfile(client, req);
      const googleClientId = process.env.GOOGLE_CLIENT_ID || null;
      const nonce = googleClientId && !profile
        ? (readCookie(req, 'folio_google_nonce') || crypto.randomBytes(32).toString('base64url'))
        : null;
      return { profile, googleClientId, nonce };
    });
    if (data.nonce) writeCookie(res, req, 'folio_google_nonce', data.nonce, 600);
    res.json({ email: data.profile?.email || null, googleClientId: data.googleClientId, nonce: data.nonce });
  }));

  router.post('/:action', rateLimit({ windowMs: 60_000, limit: 10, standardHeaders: true, legacyHeaders: false }),
    asyncRoute(async (req, res) => {
      const { action } = req.params;
      const body = req.body;
      if (!body || typeof body !== 'object' || Array.isArray(body)) fail(400, 'Invalid account request.');
      const result = await transaction(async (client) => {
        if (['signup', 'login'].includes(action)) {
          const email = emailAddress(body.email);
          const { password } = body;
          if (typeof password !== 'string' || password.length < 1 || password.length > 256) fail(400, 'Invalid password.');
          let profile;
          if (action === 'signup') {
            if (password.length < 12) fail(400, 'Password must contain at least 12 characters.');
            const salt = crypto.randomBytes(16).toString('hex');
            const passwordHash = `scrypt:32768:8:1$${salt}$${scryptHash(password, salt)}`;
            const inserted = await client.query(`INSERT INTO profiles(id,email,password_hash)
              VALUES($1,$2,$3) ON CONFLICT DO NOTHING RETURNING id,email`,
            [crypto.randomUUID(), email, passwordHash]);
            profile = inserted.rows[0];
            if (!profile) fail(409, 'An account already uses this email.');
          } else {
            profile = (await client.query('SELECT id,email,password_hash FROM profiles WHERE email=$1', [email])).rows[0];
            const dummy = 'scrypt:32768:8:1$00000000000000000000000000000000$' + '0'.repeat(128);
            if (!validPassword(password, profile?.password_hash || dummy) || !profile?.password_hash) {
              fail(401, 'Email or password is incorrect.');
            }
          }
          return createSession(client, req, res, profile);
        }

        if (action === 'google') {
          const clientId = process.env.GOOGLE_CLIENT_ID;
          const credential = body.credential;
          const nonce = readCookie(req, 'folio_google_nonce');
          if (!clientId) fail(503, 'Google sign-in is unavailable.');
          if (!nonce || typeof credential !== 'string') fail(401, 'Google sign-in expired.');
          let ticket;
          try {
            ticket = await oauth.verifyIdToken({ idToken: credential, audience: clientId });
          } catch {
            fail(401, 'Google sign-in could not be verified.');
          }
          const claims = ticket.getPayload();
          if (claims.nonce !== nonce || claims.email_verified !== true || !claims.sub) {
            fail(401, 'Google identity could not be verified.');
          }
          const email = emailAddress(claims.email);
          await client.query(`INSERT INTO profiles(id,email,google_subject)
            VALUES($1,$2,$3) ON CONFLICT DO NOTHING`, [crypto.randomUUID(), email, claims.sub]);
          const profile = (await client.query('SELECT id,email FROM profiles WHERE google_subject=$1', [claims.sub])).rows[0];
          if (!profile) fail(409, 'This email already has another sign-in method.');
          return createSession(client, req, res, profile);
        }

        if (action === 'logout' || action === 'delete') {
          if (action === 'delete') {
            const profile = await currentProfile(client, req);
            if (!profile) fail(401, 'Sign in is required.');
            await client.query('DELETE FROM orders WHERE profile_id=$1', [profile.id]);
            await client.query('DELETE FROM profiles WHERE id=$1', [profile.id]);
          } else {
            await client.query('DELETE FROM account_sessions WHERE token_hash=$1',
              [digest(readCookie(req, 'folio_session') || '')]);
          }
          writeCookie(res, req, 'folio_session', '', 0);
          writeCookie(res, req, 'folio_google_nonce', '', 0);
          return { email: null };
        }
        fail(404, 'Unknown account action.');
      });
      res.json(result);
    }));
  return router;
}
