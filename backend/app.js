import { createHttpApp, errorHandler } from './http.js';
import { createAccountsRouter } from './routes/accounts.js';
import { createCartRouter } from './routes/cart.js';
import { createCatalogRouter } from './routes/catalog.js';
import { createOrdersRouter, createReceiptHistoryRouter } from './routes/orders.js';
import { createPrivacyRouter } from './routes/privacy.js';
import { createSiteRouter } from './routes/site.js';

export function createApp() {
  const app = createHttpApp();
  app.use('/', createSiteRouter());
  app.use('/api', createCatalogRouter());
  app.use('/api/cart', createCartRouter());
  app.use('/api/cart/orders', createReceiptHistoryRouter());
  app.use('/api/orders', createOrdersRouter());
  app.use('/api/account', createAccountsRouter());
  app.use('/api/privacy', createPrivacyRouter());
  app.use(errorHandler);
  app.use((_req, res) => res.status(404).json({ error: 'Not found.' }));
  return app;
}

export const app = createApp();
