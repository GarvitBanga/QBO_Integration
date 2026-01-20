import db from '../index';
import { createLogger } from '../../utils/logger';

const logger = createLogger('invoices-repo');

export interface Invoice {
  realm_id: string;
  qbo_id: string;
  raw_data: string;
  customer_ref: string | null;
  updated_at: number;
}

export interface QBOInvoice {
  Id: string;
  DocNumber?: string;
  CustomerRef?: { value: string; name?: string };
  TotalAmt?: number;
  MetaData?: { LastUpdatedTime: string };
  [key: string]: unknown;
}

// Extract CustomerRef.value from invoice (required by assignment)
function extractCustomerRef(invoice: QBOInvoice): string | null {
  return invoice.CustomerRef?.value || null;
}

// Upsert a single invoice
export function upsertInvoice(realmId: string, invoice: QBOInvoice): void {
  db.prepare(`
    INSERT INTO invoices (realm_id, qbo_id, raw_data, customer_ref, updated_at)
    VALUES (?, ?, ?, ?, strftime('%s', 'now'))
    ON CONFLICT(realm_id, qbo_id) DO UPDATE SET
      raw_data = excluded.raw_data,
      customer_ref = excluded.customer_ref,
      updated_at = strftime('%s', 'now')
  `).run(realmId, invoice.Id, JSON.stringify(invoice), extractCustomerRef(invoice));
}

// Bulk upsert invoices in a transaction
export function upsertInvoices(realmId: string, invoices: QBOInvoice[]): number {
  const stmt = db.prepare(`
    INSERT INTO invoices (realm_id, qbo_id, raw_data, customer_ref, updated_at)
    VALUES (?, ?, ?, ?, strftime('%s', 'now'))
    ON CONFLICT(realm_id, qbo_id) DO UPDATE SET
      raw_data = excluded.raw_data,
      customer_ref = excluded.customer_ref,
      updated_at = strftime('%s', 'now')
  `);
  
  const upsertMany = db.transaction((invoices: QBOInvoice[]) => {
    for (const invoice of invoices) {
      stmt.run(realmId, invoice.Id, JSON.stringify(invoice), extractCustomerRef(invoice));
    }
    return invoices.length;
  });
  
  const count = upsertMany(invoices);
  logger.info({ realmId, count }, 'Invoices upserted');
  
  return count;
}

// Get an invoice by realm and QBO ID
export function getInvoice(realmId: string, qboId: string): Invoice | null {
  return db.prepare(`
    SELECT * FROM invoices WHERE realm_id = ? AND qbo_id = ?
  `).get(realmId, qboId) as Invoice | null;
}

// Get all invoices for a realm
export function getInvoicesForRealm(realmId: string): Invoice[] {
  return db.prepare('SELECT * FROM invoices WHERE realm_id = ?').all(realmId) as Invoice[];
}

// Get invoices for a specific customer
export function getInvoicesForCustomer(realmId: string, customerRef: string): Invoice[] {
  return db.prepare(`
    SELECT * FROM invoices WHERE realm_id = ? AND customer_ref = ?
  `).all(realmId, customerRef) as Invoice[];
}

// Count invoices for a realm
export function countInvoices(realmId: string): number {
  const row = db.prepare('SELECT COUNT(*) as count FROM invoices WHERE realm_id = ?').get(realmId) as { count: number };
  return row.count;
}
