import path from 'path';
import { SQLiteStorage } from './sqlite/index.js';
import { Storage } from './types.js';

let storageInstance: Storage | null = null;

export function getStorage(): Storage {
  if (!storageInstance) {
    // Determine storage type from env or detail. Default to SQLite for now.
    // Ensure the DB is in a persistent location, e.g., root or a specific data dir.
    // process.cwd() is usually project root.
    storageInstance = new SQLiteStorage(path.join(process.cwd(), 'claude4linear.db'));
  }
  return storageInstance;
}
