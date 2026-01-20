import { getQBOBaseUrl } from '../config';
import { createLogger } from '../utils/logger';
import { ensureValidTokens, refreshTokens } from './auth';

const logger = createLogger('qbo-client');

export class QBOError extends Error {
  constructor(
    public statusCode: number,
    public responseBody: string,
    public isTransient: boolean = false
  ) {
    super(`QBO API Error ${statusCode}: ${responseBody}`);
    this.name = 'QBOError';
  }
}

// Check if error is transient and it can be retry
function isTransientError(error: unknown): boolean {
  if (error instanceof QBOError) {
    return error.statusCode >= 500 || error.statusCode === 429;
  }
  if (error instanceof TypeError && error.message.includes('fetch')) {
    return true;
  }
  return false;
}

function sleep(ms: number): Promise<void> {
  return new Promise(resolve => setTimeout(resolve, ms));
}

// QBO client with auto token refresh- also enabled backoff
export class QBOClient {
  private maxRetries = 3;
  private baseBackoffMs = 1000;

  //authenticated request to QBO API
  async request<T>(realmId: string, endpoint: string, options: RequestInit = {}): Promise<T> {
    const accessToken = await ensureValidTokens(realmId);
    return this.executeWithRetry<T>(realmId, endpoint, accessToken, options, this.maxRetries);
  }

  private async executeWithRetry<T>(
    realmId: string,
    endpoint: string,
    accessToken: string,
    options: RequestInit,
    retriesLeft: number
  ): Promise<T> {
    const url = `${getQBOBaseUrl()}/v3/company/${realmId}${endpoint}`;

    try {
      logger.debug({ realmId, endpoint }, 'Making QBO API request');

      const response = await fetch(url, {
        ...options,
        headers: {
          'Accept': 'application/json',
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${accessToken}`,
          ...options.headers,
        },
      });

      if (response.status === 401) {
        logger.warn({ realmId }, 'Got 401, attempting token refresh');
        const tokens = await refreshTokens(realmId);
        return this.executeWithRetry<T>(realmId, endpoint, tokens.access_token, options, 0);
      }

      if (!response.ok) {
        const bodyText = await response.text();
        throw new QBOError(response.status, bodyText, response.status >= 500 || response.status === 429);
      }

      return response.json() as Promise<T>;
    } catch (error) {
      if (isTransientError(error) && retriesLeft > 0) {
        const backoffMs = this.baseBackoffMs * Math.pow(2, this.maxRetries - retriesLeft);
        logger.warn({ realmId, retriesLeft, backoffMs }, 'Transient error, retrying...');
        await sleep(backoffMs);
        return this.executeWithRetry<T>(realmId, endpoint, accessToken, options, retriesLeft - 1);
      }
      throw error;
    }
  }

  // Execute QBO Query API request
  async query<T>(realmId: string, query: string): Promise<T> {
    return this.request<T>(realmId, `/query?query=${encodeURIComponent(query)}`);
  }
}

export const qboClient = new QBOClient();
