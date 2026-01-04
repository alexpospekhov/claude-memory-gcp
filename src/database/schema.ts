// Database schema and migrations for claude-memory-gcp

import type { PostgresDriver } from './pg-driver.js';

const MIGRATIONS: { version: number; name: string; sql: string }[] = [
  {
    version: 1,
    name: 'initial_schema',
    sql: `
      -- Core memories table
      CREATE TABLE IF NOT EXISTS memories (
        id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
        content TEXT NOT NULL,
        summary TEXT,
        type VARCHAR(50) DEFAULT 'general',
        project VARCHAR(255) DEFAULT 'default',
        importance INTEGER DEFAULT 5 CHECK (importance >= 1 AND importance <= 10),

        -- Timestamps
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        last_accessed TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        expires_at TIMESTAMPTZ,

        -- Access tracking
        access_count INTEGER DEFAULT 0,

        -- Soft delete
        is_deleted BOOLEAN DEFAULT FALSE,
        deleted_at TIMESTAMPTZ,

        -- Metadata (JSONB for flexibility)
        metadata JSONB DEFAULT '{}'
      );

      -- Index for project filtering
      CREATE INDEX IF NOT EXISTS idx_memories_project ON memories(project) WHERE NOT is_deleted;

      -- Entities table
      CREATE TABLE IF NOT EXISTS entities (
        id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
        name VARCHAR(255) NOT NULL UNIQUE,
        type VARCHAR(50) NOT NULL,
        metadata JSONB DEFAULT '{}',
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );

      -- Junction table for memories <-> entities
      CREATE TABLE IF NOT EXISTS memory_entities (
        memory_id UUID NOT NULL REFERENCES memories(id) ON DELETE CASCADE,
        entity_id UUID NOT NULL REFERENCES entities(id) ON DELETE CASCADE,
        relevance REAL DEFAULT 1.0,
        PRIMARY KEY (memory_id, entity_id)
      );

      -- Provenance/audit table
      CREATE TABLE IF NOT EXISTS provenance (
        id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
        memory_id UUID NOT NULL REFERENCES memories(id) ON DELETE CASCADE,
        operation VARCHAR(20) NOT NULL,
        source VARCHAR(100),
        context TEXT,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );

      -- Schema version tracking
      CREATE TABLE IF NOT EXISTS schema_version (
        version INTEGER PRIMARY KEY,
        name VARCHAR(255) NOT NULL,
        applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );

      -- Indexes
      CREATE INDEX IF NOT EXISTS idx_memories_type ON memories(type) WHERE NOT is_deleted;
      CREATE INDEX IF NOT EXISTS idx_memories_importance ON memories(importance DESC) WHERE NOT is_deleted;
      CREATE INDEX IF NOT EXISTS idx_memories_last_accessed ON memories(last_accessed DESC) WHERE NOT is_deleted;
      CREATE INDEX IF NOT EXISTS idx_memories_expires_at ON memories(expires_at) WHERE expires_at IS NOT NULL AND NOT is_deleted;
      CREATE INDEX IF NOT EXISTS idx_memories_created_at ON memories(created_at DESC);
      CREATE INDEX IF NOT EXISTS idx_entities_name ON entities(name);
      CREATE INDEX IF NOT EXISTS idx_entities_type ON entities(type);
      CREATE INDEX IF NOT EXISTS idx_provenance_memory ON provenance(memory_id);
      CREATE INDEX IF NOT EXISTS idx_provenance_created ON provenance(created_at DESC);
    `,
  },
  {
    version: 2,
    name: 'add_pgvector',
    sql: `
      -- Add embedding column (768 dimensions for text-multilingual-embedding-002)
      ALTER TABLE memories ADD COLUMN IF NOT EXISTS embedding vector(768);

      -- HNSW index for approximate nearest neighbor search
      CREATE INDEX IF NOT EXISTS idx_memories_embedding ON memories
      USING hnsw (embedding vector_cosine_ops)
      WITH (m = 16, ef_construction = 64);
    `,
  },
  {
    version: 3,
    name: 'add_fts',
    sql: `
      -- Add full-text search vector column
      ALTER TABLE memories ADD COLUMN IF NOT EXISTS fts_vector TSVECTOR
        GENERATED ALWAYS AS (
          setweight(to_tsvector('english', COALESCE(summary, '')), 'A') ||
          setweight(to_tsvector('english', content), 'B')
        ) STORED;

      -- GIN index for full-text search
      CREATE INDEX IF NOT EXISTS idx_memories_fts ON memories USING GIN(fts_vector);

      -- JSONB index for metadata queries
      CREATE INDEX IF NOT EXISTS idx_memories_metadata ON memories USING GIN(metadata);
    `,
  },
  {
    version: 4,
    name: 'add_hybrid_rank_function',
    sql: `
      -- Function for hybrid search ranking
      CREATE OR REPLACE FUNCTION hybrid_rank(
        fts_rank REAL,
        vector_distance REAL,
        importance INTEGER,
        recency_hours REAL,
        access_count INTEGER
      ) RETURNS REAL AS $$
      DECLARE
        recency_score REAL;
        access_score REAL;
        normalized_vector REAL;
      BEGIN
        -- Recency score (exponential decay)
        recency_score := CASE
          WHEN recency_hours < 1 THEN 1.0
          WHEN recency_hours < 6 THEN 0.9
          WHEN recency_hours < 24 THEN 0.7
          WHEN recency_hours < 168 THEN 0.5
          WHEN recency_hours < 720 THEN 0.3
          ELSE 0.1
        END;

        -- Access score (logarithmic)
        access_score := LEAST(1.0, LN(access_count + 1) / 5);

        -- Normalize vector distance (cosine: 0 = identical, 2 = opposite)
        normalized_vector := 1.0 - (COALESCE(vector_distance, 2) / 2.0);

        -- Weighted combination
        RETURN (
          COALESCE(fts_rank, 0) * 0.25 +
          normalized_vector * 0.35 +
          (importance / 10.0) * 0.20 +
          recency_score * 0.15 +
          access_score * 0.05
        );
      END;
      $$ LANGUAGE plpgsql IMMUTABLE;
    `,
  },
  {
    version: 5,
    name: 'fix_fts_multilingual',
    sql: `
      -- Fix FTS for multilingual support (Latin, Cyrillic, etc.)
      -- Drop the old english-only generated column
      ALTER TABLE memories DROP COLUMN IF EXISTS fts_vector;

      -- Recreate with 'simple' config for universal language support
      ALTER TABLE memories ADD COLUMN fts_vector TSVECTOR
        GENERATED ALWAYS AS (
          setweight(to_tsvector('simple', COALESCE(summary, '')), 'A') ||
          setweight(to_tsvector('simple', content), 'B')
        ) STORED;

      -- Recreate GIN index
      DROP INDEX IF EXISTS idx_memories_fts;
      CREATE INDEX idx_memories_fts ON memories USING GIN(fts_vector);
    `,
  },
  {
    version: 6,
    name: 'add_project_column',
    sql: `
      -- Add project column for existing databases
      ALTER TABLE memories ADD COLUMN IF NOT EXISTS project VARCHAR(255) DEFAULT 'default';

      -- Index for project filtering
      CREATE INDEX IF NOT EXISTS idx_memories_project ON memories(project) WHERE NOT is_deleted;
    `,
  },
];

export async function runMigrations(db: PostgresDriver): Promise<void> {
  // Ensure schema_version table exists
  await db.execute(`
    CREATE TABLE IF NOT EXISTS schema_version (
      version INTEGER PRIMARY KEY,
      name VARCHAR(255) NOT NULL,
      applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  `);

  // Get current version
  const currentVersion = await db.queryOne<{ version: number }>(
    'SELECT MAX(version) as version FROM schema_version'
  );
  const version = currentVersion?.version || 0;

  // Run pending migrations
  for (const migration of MIGRATIONS) {
    if (migration.version > version) {
      console.error(`[claude-memory-gcp] Running migration ${migration.version}: ${migration.name}`);

      await db.transaction(async (client) => {
        await client.query(migration.sql);
        await client.query(
          'INSERT INTO schema_version (version, name) VALUES ($1, $2)',
          [migration.version, migration.name]
        );
      });

      console.error(`[claude-memory-gcp] Migration ${migration.version} complete`);
    }
  }
}

export async function getCurrentVersion(db: PostgresDriver): Promise<number> {
  const result = await db.queryOne<{ version: number }>(
    'SELECT MAX(version) as version FROM schema_version'
  );
  return result?.version || 0;
}
