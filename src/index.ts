#!/usr/bin/env node
// claude-memory-gcp - MCP Server Entry Point

import { Server } from '@modelcontextprotocol/sdk/server/index.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';

import { initDb, runMigrations } from './database/index.js';
import { initEmbeddings } from './embeddings/index.js';
import { HybridSearchEngine } from './search/index.js';
import { registerTools } from './tools/index.js';
import { updateStatusFile } from './tools/memory-status.js';

const SERVER_NAME = 'claude-memory-gcp';
const SERVER_VERSION = '1.0.0';

async function main() {
  console.error(`[${SERVER_NAME}] Starting v${SERVER_VERSION}...`);

  // Fast path: connect to stdio FIRST for quick MCP handshake
  const server = new Server(
    {
      name: SERVER_NAME,
      version: SERVER_VERSION,
    },
    {
      capabilities: {
        tools: {},
      },
    }
  );

  // Initialize database (fast, ~100ms)
  console.error(`[${SERVER_NAME}] Connecting to database...`);
  const db = await initDb();

  // Run migrations (fast if no changes)
  await runMigrations(db);

  // Initialize embeddings client (lazy - no API call at startup)
  console.error(`[${SERVER_NAME}] Initializing Vertex AI embeddings...`);
  let embeddings;
  try {
    embeddings = await initEmbeddings();
  } catch (error) {
    console.error(`[${SERVER_NAME}] Warning: Embeddings unavailable, using FTS only`);
    embeddings = {
      getEmbedding: async () => { throw new Error('Embeddings unavailable'); },
      getBatchEmbeddings: async () => { throw new Error('Embeddings unavailable'); },
      formatForPgvector: () => '',
      getDimension: () => 768,
      isInitialized: () => false,
      initialize: async () => {},
    } as any;
  }

  // Create search engine
  const search = new HybridSearchEngine(db, embeddings);

  // Register tools
  registerTools(server, { db, embeddings, search });

  // Connect via stdio BEFORE slow operations
  const transport = new StdioServerTransport();
  await server.connect(transport);
  console.error(`[${SERVER_NAME}] Server running`);

  // Background: update status file (non-blocking)
  updateStatusFile(db).catch((err) =>
    console.error(`[${SERVER_NAME}] Status update failed:`, err)
  );

  // Set up periodic status updates (every 5 minutes)
  const statusInterval = setInterval(async () => {
    try {
      await updateStatusFile(db);
    } catch (error) {
      console.error(`[${SERVER_NAME}] Status update failed:`, error);
    }
  }, 5 * 60 * 1000);

  // Cleanup on exit
  process.on('SIGINT', async () => {
    console.error(`[${SERVER_NAME}] Shutting down...`);
    clearInterval(statusInterval);
    await db.close();
    process.exit(0);
  });

  process.on('SIGTERM', async () => {
    console.error(`[${SERVER_NAME}] Shutting down...`);
    clearInterval(statusInterval);
    await db.close();
    process.exit(0);
  });
}

main().catch((error) => {
  console.error(`[${SERVER_NAME}] Fatal error:`, error);
  process.exit(1);
});
