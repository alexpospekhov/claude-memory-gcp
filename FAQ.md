# FAQ

## Why Google Cloud?

| | Google Cloud | OpenAI + Local | Self-hosted |
|---|---|---|---|
| **Embeddings** | Vertex AI (free tier, no API key) | OpenAI API ($$$, needs key) | Local models (slow, large) |
| **Database** | Cloud SQL (managed, backups) | SQLite (local file) | PostgreSQL (you manage) |
| **Auth** | Service Account (automatic) | API keys (manual) | Manual |
| **Multilingual** | 100+ languages native | English-focused | Depends on model |
| **Setup** | ~10 min with Claude | Manual | Manual |
| **Cost** | ~$7/month | ~$10+/month API calls | $0 but your time |

### Why Vertex AI Embeddings?

- **No API key needed** — Service Account handles authentication automatically
- **Multilingual** — `text-multilingual-embedding-002` supports 100+ languages natively
- **Data privacy** — your data stays in your GCP project, not sent to third parties
- **Fast** — 768 dimensions, optimized for similarity search
- **Cheap** — ~$0.0001 per 1K characters

### Why Cloud SQL?

- **Managed** — automatic backups, updates, scaling
- **pgvector** — native vector search in PostgreSQL
- **Hybrid search** — combine FTS + vector in one query
- **Familiar** — standard PostgreSQL, use any tools you know

## Can I use a different database?

Yes! Any PostgreSQL 15+ with pgvector extension works:
- Cloud SQL (recommended for simplicity)
- AlloyDB (for higher performance)
- Self-hosted PostgreSQL
- Supabase, Neon, or other managed PostgreSQL

Just update `CLAUDE_MEMORY_DB_URL` to point to your database.

## Can I use a different embedding provider?

The code currently uses Vertex AI Embeddings. To use a different provider (OpenAI, Cohere, local models), you would need to modify `src/embeddings/vertex.ts`.

## Is this the same as Gemini?

No. This uses **Vertex AI Embeddings** (`text-multilingual-embedding-002`), which is a specialized embedding model. Gemini is a generative AI model. They are different products.

## How much does it cost?

For a small deployment (~100 memories/month):

| Resource | Cost/month |
|----------|------------|
| Cloud SQL (db-f1-micro) | ~$7 |
| Vertex AI embeddings | ~$0.01 |
| VM (e2-micro, optional) | ~$6 |
| **Total** | **~$7-13** |

## Is my data safe?

- All data stored in your own Cloud SQL instance
- Embeddings generated via Vertex AI (processed but not stored by Google)
- No data leaves your GCP project
- Cloud SQL encrypted at rest by default
