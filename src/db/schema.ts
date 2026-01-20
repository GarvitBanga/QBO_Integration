import db from './index';
import { createLogger } from '../utils/logger';

const logger = createLogger('schema');

export function initializeSchema(): void {
  logger.info('Initializing database schema...');

  db.exec(`
    CREATE TABLE IF NOT EXISTS accounts (
      realm_id TEXT PRIMARY KEY,
      access_token TEXT NOT NULL,
      refresh_token TEXT NOT NULL,
      token_expiry INTEGER NOT NULL,
      created_at INTEGER DEFAULT (strftime('%s', 'now')),
      updated_at INTEGER DEFAULT (strftime('%s', 'now'))
    )
  `);
  logger.info('Created/verified accounts table');

  db.exec(`
    CREATE TABLE IF NOT EXISTS sync_state (
      realm_id TEXT NOT NULL,
      resource_type TEXT NOT NULL,
      last_attempt INTEGER,
      last_success INTEGER,
      cursor TEXT,
      status TEXT DEFAULT 'PENDING',
      error_message TEXT,
      PRIMARY KEY (realm_id, resource_type),
      FOREIGN KEY (realm_id) REFERENCES accounts(realm_id) ON DELETE CASCADE
    )
  `);
  logger.info('Created/verified sync_state table');

  db.exec(`
    CREATE TABLE IF NOT EXISTS customers (
      realm_id TEXT NOT NULL,
      qbo_id TEXT NOT NULL,
      raw_data TEXT NOT NULL,
      updated_at INTEGER DEFAULT (strftime('%s', 'now')),
      PRIMARY KEY (realm_id, qbo_id),
      FOREIGN KEY (realm_id) REFERENCES accounts(realm_id) ON DELETE CASCADE
    )
  `);
  logger.info('Created/verified customers table');

  db.exec(`
    CREATE TABLE IF NOT EXISTS invoices (
      realm_id TEXT NOT NULL,
      qbo_id TEXT NOT NULL,
      raw_data TEXT NOT NULL,
      customer_ref TEXT,
      updated_at INTEGER DEFAULT (strftime('%s', 'now')),
      PRIMARY KEY (realm_id, qbo_id),
      FOREIGN KEY (realm_id) REFERENCES accounts(realm_id) ON DELETE CASCADE
    )
  `);
  logger.info('Created/verified invoices table');

  db.exec(`
    CREATE INDEX IF NOT EXISTS idx_customers_realm ON customers(realm_id);
    CREATE INDEX IF NOT EXISTS idx_invoices_realm ON invoices(realm_id);
    CREATE INDEX IF NOT EXISTS idx_invoices_customer_ref ON invoices(realm_id, customer_ref);
    CREATE INDEX IF NOT EXISTS idx_sync_state_realm ON sync_state(realm_id);
  `);
  logger.info('Created/verified indexes');

  logger.info('Database schema initialization complete');
}
