-- Full schema for claude-memory-gcp
-- This file is for reference only. Actual migrations run via schema.ts

-- Enable required extensions
CREATE EXTENSION IF NOT EXISTS vector;
CREATE EXTENSION IF NOT EXISTS pg_trgm;
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";

-- Core memories table
CREATE TABLE IF NOT EXISTS memories (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    content TEXT NOT NULL,
    summary TEXT,
    type VARCHAR(50) DEFAULT 'general',
    project VARCHAR(255) DEFAULT 'default',
    importance INTEGER DEFAULT 5 CHECK (importance >= 1 AND importance <= 10),
    embedding vector(768),
    metadata JSONB DEFAULT '{}',
    fts_vector TSVECTOR GENERATED ALWAYS AS (
        setweight(to_tsvector('simple', COALESCE(summary, '')), 'A') ||
        setweight(to_tsvector('simple', content), 'B')
    ) STORED,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    last_accessed TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    access_count INTEGER DEFAULT 0,
    expires_at TIMESTAMPTZ,
    is_deleted BOOLEAN DEFAULT FALSE,
    deleted_at TIMESTAMPTZ
);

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
CREATE INDEX IF NOT EXISTS idx_memories_project ON memories(project) WHERE NOT is_deleted;
CREATE INDEX IF NOT EXISTS idx_memories_importance ON memories(importance DESC) WHERE NOT is_deleted;
CREATE INDEX IF NOT EXISTS idx_memories_last_accessed ON memories(last_accessed DESC) WHERE NOT is_deleted;
CREATE INDEX IF NOT EXISTS idx_memories_expires_at ON memories(expires_at) WHERE expires_at IS NOT NULL AND NOT is_deleted;
CREATE INDEX IF NOT EXISTS idx_memories_created_at ON memories(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_entities_name ON entities(name);
CREATE INDEX IF NOT EXISTS idx_entities_type ON entities(type);
CREATE INDEX IF NOT EXISTS idx_provenance_memory ON provenance(memory_id);
CREATE INDEX IF NOT EXISTS idx_provenance_created ON provenance(created_at DESC);

-- GIN indexes
CREATE INDEX IF NOT EXISTS idx_memories_fts ON memories USING GIN(fts_vector);
CREATE INDEX IF NOT EXISTS idx_memories_metadata ON memories USING GIN(metadata);

-- Vector index (HNSW for approximate nearest neighbor)
CREATE INDEX IF NOT EXISTS idx_memories_embedding ON memories
USING hnsw (embedding vector_cosine_ops)
WITH (m = 16, ef_construction = 64);

-- Hybrid rank function for search scoring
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
    recency_score := CASE
        WHEN recency_hours < 1 THEN 1.0
        WHEN recency_hours < 6 THEN 0.9
        WHEN recency_hours < 24 THEN 0.7
        WHEN recency_hours < 168 THEN 0.5
        WHEN recency_hours < 720 THEN 0.3
        ELSE 0.1
    END;
    access_score := LEAST(1.0, LN(access_count + 1) / 5);
    normalized_vector := 1.0 - (COALESCE(vector_distance, 2) / 2.0);
    RETURN (
        COALESCE(fts_rank, 0) * 0.25 +
        normalized_vector * 0.35 +
        (importance / 10.0) * 0.20 +
        recency_score * 0.15 +
        access_score * 0.05
    );
END;
$$ LANGUAGE plpgsql IMMUTABLE;

-- Record schema version
INSERT INTO schema_version (version, name) VALUES (6, 'full_schema')
ON CONFLICT (version) DO NOTHING;
