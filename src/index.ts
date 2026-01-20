import { createLogger } from './utils/logger';
import { startServer } from './server';
import { startScheduler, stopScheduler } from './scheduler';

const logger = createLogger('main');

async function main(): Promise<void> {
  logger.info('========================================');
  logger.info('QuickBooks Sync Service Starting');
  logger.info('========================================');

  startServer();
  startScheduler();

  logger.info('Service is ready');
}

function shutdown(signal: string): void {
  logger.info({ signal }, 'Shutdown signal received');
  stopScheduler();
  logger.info('Shutdown complete');
  process.exit(0);
}

process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));

process.on('uncaughtException', (error) => {
  logger.error({ error: error.message, stack: error.stack }, 'Uncaught exception');
  process.exit(1);
});

process.on('unhandledRejection', (reason) => {
  logger.error({ reason: String(reason) }, 'Unhandled rejection');
  process.exit(1);
});

main().catch((error) => {
  logger.error({ error: error.message }, 'Failed to start service');
  process.exit(1);
});
