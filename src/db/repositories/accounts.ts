import db from '../index';
import { createLogger } from '../../utils/logger';

const logger = createLogger('accounts-repo');

export interface Account {
  realm_id: string;
  access_token: string;
  refresh_token: string;
  token_expiry: number;
  created_at: number;
  updated_at: number;
}

// Get a connected account by realm ID
export function getAccount(realmId: string): Account | null {
  return db.prepare('SELECT * FROM accounts WHERE realm_id = ?').get(realmId) as Account | null;
}

// Get all connected accounts
export function getAllAccounts(): Account[] {
  return db.prepare('SELECT * FROM accounts').all() as Account[];
}

// Create or update an account with OAuth tokens
export function upsertAccount(
  realmId: string,
  accessToken: string,
  refreshToken: string,
  tokenExpiry: number
): void {
  db.prepare(`
    INSERT INTO accounts (realm_id, access_token, refresh_token, token_expiry, updated_at)
    VALUES (?, ?, ?, ?, strftime('%s', 'now'))
    ON CONFLICT(realm_id) DO UPDATE SET
      access_token = excluded.access_token,
      refresh_token = excluded.refresh_token,
      token_expiry = excluded.token_expiry,
      updated_at = strftime('%s', 'now')
  `).run(realmId, accessToken, refreshToken, tokenExpiry);
  
  logger.info({ realmId }, 'Account upserted');
}

// Update tokens after a refresh
export function updateTokens(
  realmId: string,
  accessToken: string,
  refreshToken: string,
  tokenExpiry: number
): void {
  const result = db.prepare(`
    UPDATE accounts 
    SET access_token = ?, refresh_token = ?, token_expiry = ?, updated_at = strftime('%s', 'now')
    WHERE realm_id = ?
  `).run(accessToken, refreshToken, tokenExpiry, realmId);
  
  if (result.changes === 0) {
    throw new Error(`Account not found: ${realmId}`);
  }
  
  logger.info({ realmId }, 'Tokens updated');
}

// Delete a connected account
export function deleteAccount(realmId: string): void {
  db.prepare('DELETE FROM accounts WHERE realm_id = ?').run(realmId);
  logger.info({ realmId }, 'Account deleted');
}

// Check if token is expired or about to expire (with 5 min buffer)
export function isTokenExpired(account: Account, bufferMs: number = 5 * 60 * 1000): boolean {
  return Date.now() + bufferMs >= account.token_expiry;
}
