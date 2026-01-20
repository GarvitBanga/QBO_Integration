# QuickBooks Online Sync Service

Syncs Customers and Invoices from QuickBooks Online into a local SQLite database.

## Setup

```bash
npm install
cp .env.example .env
```

Edit `.env` with your QuickBooks app credentials (from https://developer.intuit.com/app/developer/dashboard):

```env
QBO_CLIENT_ID=your_client_id
QBO_CLIENT_SECRET=your_client_secret
```

The SQLite database is created automatically on first run.

## Quick Start

```bash
./connect.sh
```

Or:

```bash
npm run connect
```

This will:

1. Prompt for your Realm ID and Authorization Code (from [OAuth Playground](https://developer.intuit.com/app/developer/playground))
2. Connect your QuickBooks account
3. Run initial sync
4. Optionally start continuous syncing

## API Mode

To run the API server with scheduled syncing:

```bash
npm run server
```

### Endpoints

| Method | Endpoint           | Description                   |
| ------ | ------------------ | ----------------------------- |
| GET    | /api/health        | Health check with sync status |
| POST   | /api/auth/connect  | Connect QBO account           |
| POST   | /api/sync/:realmId | Sync specific account         |
| GET    | /api/data/:realmId | View synced data              |

## How It Works

**Authorization**: Exchanges auth code for tokens, auto-refreshes before expiry, persists new refresh tokens.

**Syncing**: Polls every 5 minutes. Uses timestamp-based queries with 5-minute overlap to catch updates. UPSERT prevents duplicates.

**Reliability**: Tracks sync state per account per resource type. On failure, cursor is not updated so next cycle retries from last success. Exponential backoff for transient errors.

**Multi-tenant**: Supports multiple QBO companies syncing independently.

## Database Schema

```sql
accounts (realm_id, access_token, refresh_token, token_expiry)
sync_state (realm_id, resource_type, status, cursor, last_attempt, last_success, error_message)
customers (realm_id, qbo_id, raw_data)
invoices (realm_id, qbo_id, raw_data, customer_ref)
```
