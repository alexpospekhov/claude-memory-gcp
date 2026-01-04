# Changelog

All notable changes to this project will be documented in this file.

## [0.5.0-beta] - 2025-01-04

### Added
- Initial public release
- MCP server with 4 tools: `memory_store`, `memory_recall`, `memory_status`, `memory_forget`
- Hybrid search: Full-Text Search + Vector similarity with RRF fusion
- PostgreSQL backend with pgvector extension
- Vertex AI embeddings (text-multilingual-embedding-002)
- Multilingual support (Latin + Cyrillic scripts)
- 5-factor relevance scoring
- Project-based memory organization
- Entity extraction

### Technical
- Lazy loading for Vertex AI SDK (fast startup ~5s)
- Configurable via environment variables
- Cloud SQL + Cloud SQL Proxy support
