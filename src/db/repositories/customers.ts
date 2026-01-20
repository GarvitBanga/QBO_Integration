import db from '../index';
import { createLogger } from '../../utils/logger';

const logger = createLogger('customers-repo');

export interface Customer {
  realm_id: string;
  qbo_id: string;
  raw_data: string;
  updated_at: number;
}

export interface QBOCustomer {
  Id: string;
  DisplayName?: string;
  CompanyName?: string;
  MetaData?: { LastUpdatedTime: string };
  [key: string]: unknown;
}

// Upsert a single customer
export function upsertCustomer(realmId: string, customer: QBOCustomer): void {
  db.prepare(`
    INSERT INTO customers (realm_id, qbo_id, raw_data, updated_at)
    VALUES (?, ?, ?, strftime('%s', 'now'))
    ON CONFLICT(realm_id, qbo_id) DO UPDATE SET
      raw_data = excluded.raw_data,
      updated_at = strftime('%s', 'now')
  `).run(realmId, customer.Id, JSON.stringify(customer));
}

// Bulk upsert customers in a transaction
export function upsertCustomers(realmId: string, customers: QBOCustomer[]): number {
  const stmt = db.prepare(`
    INSERT INTO customers (realm_id, qbo_id, raw_data, updated_at)
    VALUES (?, ?, ?, strftime('%s', 'now'))
    ON CONFLICT(realm_id, qbo_id) DO UPDATE SET
      raw_data = excluded.raw_data,
      updated_at = strftime('%s', 'now')
  `);
  
  const upsertMany = db.transaction((customers: QBOCustomer[]) => {
    for (const customer of customers) {
      stmt.run(realmId, customer.Id, JSON.stringify(customer));
    }
    return customers.length;
  });
  
  const count = upsertMany(customers);
  logger.info({ realmId, count }, 'Customers upserted');
  
  return count;
}

// Get a customer by realm and QBO ID
export function getCustomer(realmId: string, qboId: string): Customer | null {
  return db.prepare(`
    SELECT * FROM customers WHERE realm_id = ? AND qbo_id = ?
  `).get(realmId, qboId) as Customer | null;
}

// Get all customers for a realm
export function getCustomersForRealm(realmId: string): Customer[] {
  return db.prepare('SELECT * FROM customers WHERE realm_id = ?').all(realmId) as Customer[];
}

// Count customers for a realm
export function countCustomers(realmId: string): number {
  const row = db.prepare('SELECT COUNT(*) as count FROM customers WHERE realm_id = ?').get(realmId) as { count: number };
  return row.count;
}
