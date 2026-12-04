import { pool } from './db.js';

export async function expireDemoData() {
  await pool.query('DELETE FROM account_sessions WHERE expires_at<=now()');
  await pool.query("DELETE FROM privacy_requests WHERE created_at<=now()-interval '30 days'");
  await pool.query("DELETE FROM cart_items WHERE updated_at<=now()-interval '30 days'");
  await pool.query("DELETE FROM orders WHERE created_at<=now()-interval '30 days'");
}

export function startRetentionWorker({ intervalMs = 60 * 60 * 1000 } = {}) {
  const run = () => expireDemoData().catch((error) => console.error('Demo data expiry failed', error));
  run();
  const timer = setInterval(run, intervalMs);
  timer.unref();
  return () => clearInterval(timer);
}
