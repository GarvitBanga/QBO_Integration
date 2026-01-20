import dotenv from 'dotenv';
import path from 'path';

dotenv.config({ path: path.resolve(__dirname, '../../.env') });

export interface Config {
  qbo: {
    clientId: string;
    clientSecret: string;
    redirectUri: string;
    environment: 'sandbox' | 'production';
  };
  server: { port: number };
  sync: { intervalMinutes: number };
  db: { path: string };
}

function getEnvVar(name: string, required: boolean = true): string {
  const value = process.env[name];
  if (!value && required) {
    throw new Error(`Missing required environment variable: ${name}`);
  }
  return value || '';
}

// Default redirect URI for OAuth Playground
const DEFAULT_REDIRECT_URI = 'https://developer.intuit.com/v2/OAuth2Playground/RedirectUrl';

export const config: Config = {
  qbo: {
    clientId: getEnvVar('QBO_CLIENT_ID'),
    clientSecret: getEnvVar('QBO_CLIENT_SECRET'),
    redirectUri: getEnvVar('QBO_REDIRECT_URI', false) || DEFAULT_REDIRECT_URI,
    environment: (getEnvVar('QBO_ENVIRONMENT', false) || 'sandbox') as 'sandbox' | 'production',
  },
  server: {
    port: parseInt(getEnvVar('PORT', false) || '3000', 10),
  },
  sync: {
    intervalMinutes: parseInt(getEnvVar('SYNC_INTERVAL_MINUTES', false) || '5', 10),
  },
  db: {
    path: path.resolve(__dirname, '../../data.db'),
  },
};

// Returns the QBO API base URL based on environment
export function getQBOBaseUrl(): string {
  return config.qbo.environment === 'sandbox'
    ? 'https://sandbox-quickbooks.api.intuit.com'
    : 'https://quickbooks.api.intuit.com';
}

export const QBO_OAUTH_TOKEN_URL = 'https://oauth.platform.intuit.com/oauth2/v1/tokens/bearer';
