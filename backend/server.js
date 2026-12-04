import { createServer } from 'node:http';
import { app } from './app.js';
import { pool } from './db.js';
import { startRetentionWorker } from './retention.js';

const port = Number(process.env.PORT || 8000);
const server = createServer(app);
const stopRetention = startRetentionWorker();

server.listen(port, '0.0.0.0', () => {
  console.log(`Folio listening on ${port}`);
});

function shutdown() {
  stopRetention();
  server.close(async () => {
    await pool.end();
    process.exit(0);
  });
}

process.once('SIGTERM', shutdown);
process.once('SIGINT', shutdown);
