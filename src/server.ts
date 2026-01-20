import express, { Request, Response, NextFunction } from 'express';
import { config } from './config';
import { createLogger } from './utils/logger';
import { initializeSchema } from './db/schema';
import { exchangeCodeForTokens } from './quickbooks/auth';
import { syncRealm, syncAllRealms, getSyncStatus } from './sync/engine';
import * as syncStateRepo from './db/repositories/sync-state';
import * as accountsRepo from './db/repositories/accounts';
import * as customersRepo from './db/repositories/customers';
import * as invoicesRepo from './db/repositories/invoices';

const logger = createLogger('server');

export const app = express();
app.use(express.json());

app.use((req: Request, _res: Response, next: NextFunction) => {
  logger.info({ method: req.method, path: req.path }, 'Incoming request');
  next();
});

app.get('/api/health', (_req: Request, res: Response) => {
  const accounts = accountsRepo.getAllAccounts();
  const syncStatus = getSyncStatus();
  
  res.json({
    status: 'ok',
    timestamp: new Date().toISOString(),
    accounts: accounts.length,
    syncStatus: syncStatus.map(s => ({
      realmId: s.realmId,
      resources: s.states.map(state => ({
        type: state.resource_type,
        status: state.status,
        lastSuccess: state.last_success ? new Date(state.last_success * 1000).toISOString() : null,
      })),
    })),
  });
});

app.post('/api/auth/connect', async (req: Request, res: Response) => {
  try {
    const { realmId, authCode } = req.body;

    if (!realmId || !authCode) {
      res.status(400).json({ success: false, error: 'Missing required fields: realmId and authCode' });
      return;
    }

    logger.info({ realmId }, 'Connecting new account');

    await exchangeCodeForTokens(authCode, realmId);
    syncStateRepo.initializeSyncState(realmId);

    logger.info({ realmId }, 'Account connected successfully');
    res.json({ success: true, message: 'Account connected successfully', realmId });
  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : String(error);
    logger.error({ error: errorMessage }, 'Failed to connect account');
    res.status(500).json({ success: false, error: errorMessage });
  }
});

app.post('/api/sync/:realmId', async (req: Request, res: Response) => {
  try {
    const { realmId } = req.params;

    const account = accountsRepo.getAccount(realmId);
    if (!account) {
      res.status(404).json({ success: false, error: `Account not found: ${realmId}` });
      return;
    }

    logger.info({ realmId }, 'Manual sync triggered');
    const results = await syncRealm(realmId);

    const customerResult = results.find(r => r.resourceType === 'Customer');
    const invoiceResult = results.find(r => r.resourceType === 'Invoice');

    res.json({
      success: results.every(r => r.success),
      realmId,
      customers: { processed: customerResult?.recordsProcessed || 0, success: customerResult?.success || false, error: customerResult?.error },
      invoices: { processed: invoiceResult?.recordsProcessed || 0, success: invoiceResult?.success || false, error: invoiceResult?.error },
    });
  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : String(error);
    logger.error({ error: errorMessage }, 'Sync failed');
    res.status(500).json({ success: false, error: errorMessage });
  }
});

app.post('/api/sync', async (_req: Request, res: Response) => {
  try {
    logger.info('Manual sync all triggered');
    const results = await syncAllRealms();

    const summary = Array.from(results.entries()).map(([realmId, realmResults]) => ({
      realmId,
      success: realmResults.every(r => r.success),
      customers: realmResults.find(r => r.resourceType === 'Customer')?.recordsProcessed || 0,
      invoices: realmResults.find(r => r.resourceType === 'Invoice')?.recordsProcessed || 0,
    }));

    res.json({ success: true, realms: summary });
  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : String(error);
    logger.error({ error: errorMessage }, 'Sync all failed');
    res.status(500).json({ success: false, error: errorMessage });
  }
});

app.get('/api/data/:realmId', (req: Request, res: Response) => {
  try {
    const { realmId } = req.params;

    const account = accountsRepo.getAccount(realmId);
    if (!account) {
      res.status(404).json({ success: false, error: `Account not found: ${realmId}` });
      return;
    }

    const customers = customersRepo.getCustomersForRealm(realmId);
    const invoices = invoicesRepo.getInvoicesForRealm(realmId);
    const syncStates = syncStateRepo.getSyncStatesForRealm(realmId);

    res.json({
      success: true,
      realmId,
      stats: { customers: customers.length, invoices: invoices.length },
      syncStates: syncStates.map(s => ({
        resourceType: s.resource_type,
        status: s.status,
        lastAttempt: s.last_attempt ? new Date(s.last_attempt * 1000).toISOString() : null,
        lastSuccess: s.last_success ? new Date(s.last_success * 1000).toISOString() : null,
        cursor: s.cursor,
        error: s.error_message,
      })),
      customers: customers.slice(0, 10).map(c => ({ qboId: c.qbo_id, data: JSON.parse(c.raw_data) })),
      invoices: invoices.slice(0, 10).map(i => ({ qboId: i.qbo_id, customerRef: i.customer_ref, data: JSON.parse(i.raw_data) })),
    });
  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : String(error);
    logger.error({ error: errorMessage }, 'Failed to get data');
    res.status(500).json({ success: false, error: errorMessage });
  }
});

export function startServer(): void {
  initializeSchema();

  app.listen(config.server.port, () => {
    logger.info({ port: config.server.port }, 'Server started');
    logger.info('Endpoints:');
    logger.info('  GET  /api/health           - Health check');
    logger.info('  POST /api/auth/connect     - Connect a QBO account');
    logger.info('  POST /api/sync/:realmId    - Sync a specific account');
    logger.info('  POST /api/sync             - Sync all accounts');
    logger.info('  GET  /api/data/:realmId    - Get data for an account');
  });
}
