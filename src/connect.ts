// Suppress pino logs for clean CLI output
process.env.LOG_LEVEL = 'silent';

import * as readline from 'readline';
import { exchangeCodeForTokens } from './quickbooks/auth';
import { initializeSyncState } from './db/repositories/sync-state';
import { syncRealm, syncAllRealms } from './sync/engine';
import { initializeSchema } from './db/schema';

const rl = readline.createInterface({
  input: process.stdin,
  output: process.stdout
});

function prompt(question: string): Promise<string> {
  return new Promise(resolve => {
    rl.question(question, answer => resolve(answer.trim()));
  });
}

// Simple interval-based sync loop
async function startContinuousSync(intervalMinutes: number) {
  console.log(`\nStarting continuous sync every ${intervalMinutes} minutes...`);
  console.log('Press Ctrl+C to stop.\n');

  const runSync = async () => {
    const now = new Date().toLocaleTimeString();
    console.log(`[${now}] Syncing...`);
    const results = await syncAllRealms();
    
    for (const [realmId, realmResults] of results) {
      const customers = realmResults.find(r => r.resourceType === 'Customer')?.recordsProcessed || 0;
      const invoices = realmResults.find(r => r.resourceType === 'Invoice')?.recordsProcessed || 0;
      console.log(`  ${realmId}: ${customers} customers, ${invoices} invoices`);
    }
  };

  await runSync();
  setInterval(runSync, intervalMinutes * 60 * 1000);
}

async function main() {
  initializeSchema();

  console.log('\n========================================');
  console.log('  QuickBooks Sync - Quick Connect');
  console.log('========================================\n');
  
  console.log('Get your auth code from:');
  console.log('https://developer.intuit.com/app/developer/playground\n');

  const realmId = await prompt('Enter Realm ID: ');
  const authCode = await prompt('Enter Authorization Code: ');

  if (!realmId || !authCode) {
    console.log('\nError: Both Realm ID and Auth Code are required');
    process.exit(1);
  }

  console.log('\nConnecting account...');
  
  try {
    await exchangeCodeForTokens(authCode, realmId);
    initializeSyncState(realmId);
    console.log('Account connected.\n');

    console.log('Running initial sync...');
    const results = await syncRealm(realmId);
    
    const customers = results.find(r => r.resourceType === 'Customer');
    const invoices = results.find(r => r.resourceType === 'Invoice');

    console.log('\n========================================');
    console.log('  Sync Complete');
    console.log('========================================');
    console.log(`  Customers: ${customers?.recordsProcessed || 0}`);
    console.log(`  Invoices:  ${invoices?.recordsProcessed || 0}`);
    console.log('========================================');

    const startSync = await prompt('\nStart continuous syncing? (y/n): ');
    
    if (startSync.toLowerCase() === 'y') {
      rl.close();
      await startContinuousSync(5);
    } else {
      console.log('\nTo start continuous syncing later: npm run dev');
      rl.close();
    }

  } catch (error) {
    console.log(`\nError: ${error instanceof Error ? error.message : error}`);
    rl.close();
    process.exit(1);
  }
}

main();
