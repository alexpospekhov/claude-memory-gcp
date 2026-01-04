#!/usr/bin/env tsx
// Migration runner for claude-memory-gcp

import { initDb } from './pg-driver.js';
import { runMigrations, getCurrentVersion } from './schema.js';

async function main() {
  console.error('[claude-memory-gcp] Starting migration...');

  const db = await initDb();

  try {
    const beforeVersion = await getCurrentVersion(db);
    console.error(`[claude-memory-gcp] Current schema version: ${beforeVersion}`);

    await runMigrations(db);

    const afterVersion = await getCurrentVersion(db);
    console.error(`[claude-memory-gcp] Schema version after migration: ${afterVersion}`);

    if (afterVersion > beforeVersion) {
      console.error(`[claude-memory-gcp] Applied ${afterVersion - beforeVersion} migration(s)`);
    } else {
      console.error('[claude-memory-gcp] No migrations needed');
    }
  } finally {
    await db.close();
  }
}

main().catch((error) => {
  console.error('[claude-memory-gcp] Migration failed:', error);
  process.exit(1);
});
