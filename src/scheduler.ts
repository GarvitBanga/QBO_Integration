import cron from 'node-cron';
import { config } from './config';
import { createLogger } from './utils/logger';
import { syncAllRealms } from './sync/engine';

const logger = createLogger('scheduler');

let scheduledTask: cron.ScheduledTask | null = null;
let isRunning = false;

// Run a single sync cycle for all realms
async function runSyncCycle(): Promise<void> {
  if (isRunning) {
    logger.warn('Sync cycle already running, skipping');
    return;
  }

  isRunning = true;
  logger.info('Scheduled sync cycle starting');

  try {
    const results = await syncAllRealms();
    
    const summary = Array.from(results.entries()).map(([realmId, realmResults]) => ({
      realmId,
      success: realmResults.every(r => r.success),
      totalRecords: realmResults.reduce((sum, r) => sum + r.recordsProcessed, 0),
    }));

    logger.info({ summary }, 'Scheduled sync cycle completed');
  } catch (error) {
    logger.error({ error: String(error) }, 'Scheduled sync cycle failed');
  } finally {
    isRunning = false;
  }
}

// Start the cron scheduler
export function startScheduler(): void {
  const intervalMinutes = config.sync.intervalMinutes;
  const cronExpression = `*/${intervalMinutes} * * * *`;
  
  logger.info({ intervalMinutes, cronExpression }, 'Starting scheduler');

  scheduledTask = cron.schedule(cronExpression, () => {
    runSyncCycle().catch(error => {
      logger.error({ error: String(error) }, 'Unexpected error in sync cycle');
    });
  });

  logger.info('Scheduler started successfully');
  
  logger.info('Running initial sync on startup...');
  runSyncCycle().catch(error => {
    logger.error({ error: String(error) }, 'Initial sync failed');
  });
}

// Stop the scheduler
export function stopScheduler(): void {
  if (scheduledTask) {
    scheduledTask.stop();
    scheduledTask = null;
    logger.info('Scheduler stopped');
  }
}

// Check if scheduler is running
export function isSchedulerRunning(): boolean {
  return scheduledTask !== null;
}
