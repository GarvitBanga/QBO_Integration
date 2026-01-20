import { config, QBO_OAUTH_TOKEN_URL } from '../config';
import { createLogger } from '../utils/logger';
import * as accountsRepo from '../db/repositories/accounts';

const logger = createLogger('qbo-auth');

export interface TokenResponse {
  access_token: string;
  refresh_token: string;
  expires_in: number;
  token_type: string;
  x_refresh_token_expires_in?: number;
}

// Exchange auth code for access and refresh tokens - Step 2 oauth
export async function exchangeCodeForTokens(authCode: string, realmId: string): Promise<TokenResponse> {
  logger.info({ realmId }, 'Exchanging auth code for tokens');

  const credentials = Buffer.from(`${config.qbo.clientId}:${config.qbo.clientSecret}`).toString('base64');

  const body = new URLSearchParams({
    grant_type: 'authorization_code',
    code: authCode,
    redirect_uri: config.qbo.redirectUri,
  });

  const response = await fetch(QBO_OAUTH_TOKEN_URL, {
    method: 'POST',
    headers: {
      'Accept': 'application/json',
      'Content-Type': 'application/x-www-form-urlencoded',
      'Authorization': `Basic ${credentials}`,
    },
    body: body.toString(),
  });

  if (!response.ok) {
    const errorText = await response.text();
    logger.error({ status: response.status, error: errorText }, 'Token exchange failed');
    throw new Error(`Token exchange failed: ${response.status} - ${errorText}`);
  }

  const tokens = await response.json() as TokenResponse;
  const tokenExpiry = Date.now() + (tokens.expires_in * 1000);
  
  accountsRepo.upsertAccount(realmId, tokens.access_token, tokens.refresh_token, tokenExpiry);
  logger.info({ realmId, expiresIn: tokens.expires_in }, 'Tokens obtained and saved');
  
  return tokens;
}

// Refresh tokens using the refresh token
export async function refreshTokens(realmId: string): Promise<TokenResponse> {
  logger.info({ realmId }, 'Refreshing tokens');

  const account = accountsRepo.getAccount(realmId);
  if (!account) {
    throw new Error(`No account found for realm: ${realmId}`);
  }

  const credentials = Buffer.from(`${config.qbo.clientId}:${config.qbo.clientSecret}`).toString('base64');

  const body = new URLSearchParams({
    grant_type: 'refresh_token',
    refresh_token: account.refresh_token,
  });

  const response = await fetch(QBO_OAUTH_TOKEN_URL, {
    method: 'POST',
    headers: {
      'Accept': 'application/json',
      'Content-Type': 'application/x-www-form-urlencoded',
      'Authorization': `Basic ${credentials}`,
    },
    body: body.toString(),
  });

  if (!response.ok) {
    const errorText = await response.text();
    logger.error({ status: response.status, error: errorText, realmId }, 'Token refresh failed');
    throw new Error(`Token refresh failed: ${response.status} - ${errorText}`);
  }

  const tokens = await response.json() as TokenResponse;
  const tokenExpiry = Date.now() + (tokens.expires_in * 1000);
  
  accountsRepo.updateTokens(realmId, tokens.access_token, tokens.refresh_token, tokenExpiry);
  logger.info({ realmId, expiresIn: tokens.expires_in }, 'Tokens refreshed and saved');
  
  return tokens;
}

// Ensure valid tokens exist, refresh if soon expiry or already expired
export async function ensureValidTokens(realmId: string): Promise<string> {
  const account = accountsRepo.getAccount(realmId);
  if (!account) {
    throw new Error(`No account found for realm: ${realmId}`);
  }

  if (accountsRepo.isTokenExpired(account)) {
    logger.info({ realmId }, 'Token expired or expiring soon, refreshing...');
    const tokens = await refreshTokens(realmId);
    return tokens.access_token;
  }

  return account.access_token;
}
