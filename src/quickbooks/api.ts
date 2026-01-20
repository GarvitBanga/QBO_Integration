import { qboClient } from './client';
import { createLogger } from '../utils/logger';
import { QBOCustomer } from '../db/repositories/customers';
import { QBOInvoice } from '../db/repositories/invoices';

const logger = createLogger('qbo-api');

const MAX_RESULTS = 1000;

interface QueryResponse<T> {
  QueryResponse: {
    Customer?: T[];
    Invoice?: T[];
  };
}

// Build query with optional cursor for incremental sync
function buildQuery(resourceType: 'Customer' | 'Invoice', cursor: string | null, startPosition: number = 1): string {
  let query = `SELECT * FROM ${resourceType}`;
  if (cursor) {
    query += ` WHERE MetaData.LastUpdatedTime > '${cursor}'`;
  }
  query += ` ORDERBY MetaData.LastUpdatedTime ASC STARTPOSITION ${startPosition} MAXRESULTS ${MAX_RESULTS}`;
  return query;
}

// Fetch all customers with pagination
export async function fetchAllCustomers(realmId: string, cursor: string | null = null): Promise<QBOCustomer[]> {
  logger.info({ realmId, cursor }, 'Fetching customers from QBO');
  
  const allCustomers: QBOCustomer[] = [];
  let startPosition = 1;
  let hasMore = true;

  while (hasMore) {
    const query = buildQuery('Customer', cursor, startPosition);
    logger.debug({ realmId, query }, 'Executing customer query');

    const response = await qboClient.query<QueryResponse<QBOCustomer>>(realmId, query);
    const customers = response.QueryResponse.Customer || [];

    if (customers.length === 0) {
      hasMore = false;
    } else {
      allCustomers.push(...customers);
      startPosition += customers.length;
      if (customers.length < MAX_RESULTS) hasMore = false;
    }

    logger.debug({ realmId, fetched: customers.length, total: allCustomers.length, hasMore }, 'Customer page fetched');
  }

  logger.info({ realmId, count: allCustomers.length }, 'All customers fetched');
  return allCustomers;
}

// Fetch all invoices with pagination
export async function fetchAllInvoices(realmId: string, cursor: string | null = null): Promise<QBOInvoice[]> {
  logger.info({ realmId, cursor }, 'Fetching invoices from QBO');
  
  const allInvoices: QBOInvoice[] = [];
  let startPosition = 1;
  let hasMore = true;

  while (hasMore) {
    const query = buildQuery('Invoice', cursor, startPosition);
    logger.debug({ realmId, query }, 'Executing invoice query');

    const response = await qboClient.query<QueryResponse<QBOInvoice>>(realmId, query);
    const invoices = response.QueryResponse.Invoice || [];

    if (invoices.length === 0) {
      hasMore = false;
    } else {
      allInvoices.push(...invoices);
      startPosition += invoices.length;
      if (invoices.length < MAX_RESULTS) hasMore = false;
    }

    logger.debug({ realmId, fetched: invoices.length, total: allInvoices.length, hasMore }, 'Invoice page fetched');
  }

  logger.info({ realmId, count: allInvoices.length }, 'All invoices fetched');
  return allInvoices;
}

// Get the latest timestamp from records for cursor update
export function getLatestTimestamp<T extends { MetaData?: { LastUpdatedTime: string } }>(records: T[]): string | null {
  if (records.length === 0) return null;
  
  let latest: Date | null = null;
  for (const record of records) {
    if (record.MetaData?.LastUpdatedTime) {
      const date = new Date(record.MetaData.LastUpdatedTime);
      if (!latest || date > latest) latest = date;
    }
  }
  
  return latest ? latest.toISOString() : null;
}
