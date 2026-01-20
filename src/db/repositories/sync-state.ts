import db from '../index';
import { createLogger } from '../../utils/logger';

const logger = createLogger('sync-state-repo');

export type SyncStatus = 'PENDING' | 'IN_PROGRESS' | 'SUCCESS' | 'FAILED';
export type ResourceType = 'Customer' | 'Invoice';

export interface SyncState {
  realm_id: string;
  resource_type: ResourceType;
  last_attempt: number | null;
  last_success: number | null;
  cursor: string | null;
  status: SyncStatus;
  error_message: string | null;
}

// Get sync state for a specific realm and resource type
export function getSyncState(realmId: string, resourceType: ResourceType): SyncState | null {
  return db.prepare(`
    SELECT * FROM sync_state WHERE realm_id = ? AND resource_type = ?
  `).get(realmId, resourceType) as SyncState | null;
}

// Get all sync states for a realm
export function getSyncStatesForRealm(realmId: string): SyncState[] {
  return db.prepare('SELECT * FROM sync_state WHERE realm_id = ?').all(realmId) as SyncState[];
}

// Initialize sync state for a new account
export function initializeSyncState(realmId: string): void {
  const stmt = db.prepare(`
    INSERT OR IGNORE INTO sync_state (realm_id, resource_type, status)
    VALUES (?, ?, 'PENDING')
  `);
  
  const resourceTypes: ResourceType[] = ['Customer', 'Invoice'];
  for (const resourceType of resourceTypes) {
    stmt.run(realmId, resourceType);
  }
  
  logger.info({ realmId, resourceTypes }, 'Sync state initialized');
}

// Mark sync as in progress
export function markSyncInProgress(realmId: string, resourceType: ResourceType): void {
  db.prepare(`
    UPDATE sync_state 
    SET status = 'IN_PROGRESS', last_attempt = strftime('%s', 'now'), error_message = NULL
    WHERE realm_id = ? AND resource_type = ?
  `).run(realmId, resourceType);
  
  logger.debug({ realmId, resourceType }, 'Sync marked in progress');
}

// Mark sync as successful and update cursor
export function markSyncSuccess(realmId: string, resourceType: ResourceType, newCursor: string): void {
  db.prepare(`
    UPDATE sync_state 
    SET status = 'SUCCESS', last_success = strftime('%s', 'now'), cursor = ?, error_message = NULL
    WHERE realm_id = ? AND resource_type = ?
  `).run(newCursor, realmId, resourceType);
  
  logger.info({ realmId, resourceType, newCursor }, 'Sync marked successful');
}

// Mark sync as failed with error message
export function markSyncFailed(realmId: string, resourceType: ResourceType, errorMessage: string): void {
  db.prepare(`
    UPDATE sync_state SET status = 'FAILED', error_message = ?
    WHERE realm_id = ? AND resource_type = ?
  `).run(errorMessage, realmId, resourceType);
  
  logger.error({ realmId, resourceType, errorMessage }, 'Sync marked failed');
}

// Get cursor with 5-min overlap for reliable incremental sync
export function getCursorWithOverlap(realmId: string, resourceType: ResourceType, overlapMinutes: number = 5): string | null {
  const state = getSyncState(realmId, resourceType);
  
  if (!state || !state.cursor) {
    return null;
  }
  
  const cursorDate = new Date(state.cursor);
  const overlapDate = new Date(cursorDate.getTime() - overlapMinutes * 60 * 1000);
  
  return overlapDate.toISOString();
}
