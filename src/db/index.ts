import Database, { Database as DatabaseType } from 'better-sqlite3';
import { config } from '../config';
import { createLogger } from '../utils/logger';

const logger = createLogger('db');

export const db: DatabaseType = new Database(config.db.path);
db.pragma('journal_mode = WAL');

logger.info({ path: config.db.path }, 'Database connection established');

export default db;
