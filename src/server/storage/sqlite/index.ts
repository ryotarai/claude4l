import Database from 'better-sqlite3';
import { eq } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/better-sqlite3';
import { Installation, Storage } from '../types.js';
import { installations } from './schema.js';

export class SQLiteStorage implements Storage {
  private db;

  constructor(dbPath: string = 'sqlite.db') {
    const sqlite = new Database(dbPath);
    this.db = drizzle(sqlite);
    // Auto-migrate on startup for simplicity in this task
    // implementation_plan mentioned running migrations manually but doing it here ensures it's ready.
    // However, migrate needs 'drizzle' folder. We might need to generate it first. 
    // Let's rely on drizzle-kit push or similar for schema management, or just use `sqlite.exec` for quick table creation if we want to avoid migration complexity in dev. 
    // But since the request specified Drizzle ORM, let's try to stick to standard practices.
    // For now, let's keep it simple: we'll assume migrations are run or we'll run a simple create table if not exists command here for robust dev.

    // Actually, drizzle-kit push is the modern way for dev. I'll rely on the user or a command running `drizzle-kit push`.
    // But to make it immediately work without extra commands, I can manually create the table if it's missing.
    const createTableStmt = `
      CREATE TABLE IF NOT EXISTS installations (
        linear_organization_id TEXT PRIMARY KEY,
        access_token TEXT NOT NULL,
        refresh_token TEXT,
        expires_at INTEGER,
        created_at INTEGER DEFAULT (unixepoch()) NOT NULL,
        updated_at INTEGER DEFAULT (unixepoch()) NOT NULL
      )
    `;
    sqlite.exec(createTableStmt);
  }

  async saveInstallation(installation: Installation): Promise<void> {
    await this.db.insert(installations).values({
      linearOrganizationId: installation.linearOrganizationId,
      accessToken: installation.accessToken,
      refreshToken: installation.refreshToken,
      expiresAt: installation.expiresAt,
      // updatedAt defaults to now on create, but we should handle upsert
    }).onConflictDoUpdate({
      target: installations.linearOrganizationId,
      set: {
        accessToken: installation.accessToken,
        refreshToken: installation.refreshToken,
        expiresAt: installation.expiresAt,
        updatedAt: new Date() // handled by mode: timestamp? No, need to pass Date object or number depending on config. schema says mode: timestamp
      }
    }).run();
  }

  async getInstallation(linearOrganizationId: string): Promise<Installation | null> {
    const result = await this.db.select().from(installations).where(eq(installations.linearOrganizationId, linearOrganizationId)).get();
    if (!result) return null;
    return {
      linearOrganizationId: result.linearOrganizationId,
      accessToken: result.accessToken,
      refreshToken: result.refreshToken || undefined,
      expiresAt: result.expiresAt || undefined
    };
  }

  async updateInstallation(linearOrganizationId: string, data: Partial<Installation>): Promise<void> {
    await this.db.update(installations).set({
      ...data,
      updatedAt: new Date()
    }).where(eq(installations.linearOrganizationId, linearOrganizationId)).run();
  }
}
