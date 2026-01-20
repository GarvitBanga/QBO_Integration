import { createLogger } from '../utils/logger';
import * as syncStateRepo from '../db/repositories/sync-state';
import * as customersRepo from '../db/repositories/customers';
import * as invoicesRepo from '../db/repositories/invoices';
import * as accountsRepo from '../db/repositories/accounts';
import { fetchAllCustomers, fetchAllInvoices, getLatestTimestamp } from '../quickbooks/api';
import { ResourceType } from '../db/repositories/sync-state';

const logger = createLogger('sync-engine');

const OVERLAP_MINUTES = 5;

export interface SyncResult {
  success: boolean;
  resourceType: ResourceType;
  recordsProcessed: number;
  newCursor: string | null;
  error?: string;
}

// Sync a specific resource type for a realm
async function syncResource(realmId: string, resourceType: ResourceType): Promise<SyncResult> {
  logger.info({ realmId, resourceType }, 'Starting resource sync');
  syncStateRepo.markSyncInProgress(realmId, resourceType);
  
  try {
    const cursor = syncStateRepo.getCursorWithOverlap(realmId, resourceType, OVERLAP_MINUTES);
    
    if (cursor) {
      logger.info({ realmId, resourceType, cursor }, 'Incremental sync from cursor');
    } else {
      logger.info({ realmId, resourceType }, 'Initial backfill (no cursor)');
    }

    let records: any[];
    let recordsProcessed = 0;
    let newCursor: string | null = null;

    if (resourceType === 'Customer') {
      records = await fetchAllCustomers(realmId, cursor);
      if (records.length > 0) {
        recordsProcessed = customersRepo.upsertCustomers(realmId, records);
        newCursor = getLatestTimestamp(records);
      }
    } else {
      records = await fetchAllInvoices(realmId, cursor);
      if (records.length > 0) {
        recordsProcessed = invoicesRepo.upsertInvoices(realmId, records);
        newCursor = getLatestTimestamp(records);
      }
    }

    const finalCursor = newCursor || cursor || new Date().toISOString();
    syncStateRepo.markSyncSuccess(realmId, resourceType, finalCursor);

    logger.info({ realmId, resourceType, recordsProcessed, newCursor: finalCursor }, 'Resource sync completed successfully');

    return { success: true, resourceType, recordsProcessed, newCursor: finalCursor };
  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : String(error);
    syncStateRepo.markSyncFailed(realmId, resourceType, errorMessage);
    logger.error({ realmId, resourceType, error: errorMessage }, 'Resource sync failed');
    return { success: false, resourceType, recordsProcessed: 0, newCursor: null, error: errorMessage };
  }
}

// Sync all resources for a realm (customers then invoices)
export async function syncRealm(realmId: string): Promise<SyncResult[]> {
  logger.info({ realmId }, 'Starting realm sync');
  
  const results: SyncResult[] = [];
  const resourceTypes: ResourceType[] = ['Customer', 'Invoice'];

  for (const resourceType of resourceTypes) {
    const result = await syncResource(realmId, resourceType);
    results.push(result);
  }

  const successCount = results.filter(r => r.success).length;
  const totalRecords = results.reduce((sum, r) => sum + r.recordsProcessed, 0);
  
  logger.info({ realmId, successCount, totalResources: resourceTypes.length, totalRecords }, 'Realm sync completed');
  return results;
}

// Sync all connected realms
export async function syncAllRealms(): Promise<Map<string, SyncResult[]>> {
  logger.info('Starting sync for all realms');
  
  const accounts = accountsRepo.getAllAccounts();
  const allResults = new Map<string, SyncResult[]>();

  if (accounts.length === 0) {
    logger.warn('No accounts connected, nothing to sync');
    return allResults;
  }

  logger.info({ accountCount: accounts.length }, 'Found accounts to sync');

  for (const account of accounts) {
    try {
      const results = await syncRealm(account.realm_id);
      allResults.set(account.realm_id, results);
    } catch (error) {
      logger.error({ realmId: account.realm_id, error: String(error) }, 'Failed to sync realm');
    }
  }

  logger.info({ realmsProcessed: allResults.size }, 'All realms sync completed');
  return allResults;
}

// Get sync status summary for all realms
export function getSyncStatus(): { realmId: string; states: syncStateRepo.SyncState[] }[] {
  const accounts = accountsRepo.getAllAccounts();
  return accounts.map(account => ({
    realmId: account.realm_id,
    states: syncStateRepo.getSyncStatesForRealm(account.realm_id),
  }));
}
