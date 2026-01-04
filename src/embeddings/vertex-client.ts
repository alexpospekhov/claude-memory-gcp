// Vertex AI Embeddings client for claude-memory-gcp
// Uses dynamic import to avoid slow SDK loading at startup

const PROJECT_ID = process.env.GOOGLE_CLOUD_PROJECT;
if (!PROJECT_ID) {
  throw new Error('GOOGLE_CLOUD_PROJECT environment variable is required');
}
const LOCATION = process.env.VERTEX_AI_LOCATION || 'us-central1';
const MODEL_ID = 'text-multilingual-embedding-002';
const EMBEDDING_DIMENSION = 768;

type TaskType = 'RETRIEVAL_DOCUMENT' | 'RETRIEVAL_QUERY' | 'SEMANTIC_SIMILARITY' | 'CLASSIFICATION';

// Lazy-loaded client
let _client: any = null;

async function getClient() {
  if (!_client) {
    const { PredictionServiceClient } = await import('@google-cloud/aiplatform');
    _client = new PredictionServiceClient({
      apiEndpoint: `${LOCATION}-aiplatform.googleapis.com`,
    });
  }
  return _client;
}

export class VertexEmbeddingsClient {
  private endpoint: string;
  private initialized = false;

  constructor() {
    this.endpoint = `projects/${PROJECT_ID}/locations/${LOCATION}/publishers/google/models/${MODEL_ID}`;
  }

  async initialize(): Promise<void> {
    if (this.initialized) return;
    // Lazy init - client loaded on first use
    this.initialized = true;
    console.error('[claude-memory-gcp] Vertex AI Embeddings ready (lazy init)');
  }

  /**
   * Generate embedding for a single text
   */
  async getEmbedding(text: string, taskType: TaskType = 'RETRIEVAL_DOCUMENT'): Promise<number[]> {
    // Truncate text if too long (max ~10000 tokens for multilingual model)
    const truncatedText = text.length > 20000 ? text.slice(0, 20000) : text;

    const instances = [
      {
        structValue: {
          fields: {
            content: { stringValue: truncatedText },
            task_type: { stringValue: taskType },
          },
        },
      },
    ];

    try {
      const client = await getClient();
      const [response] = await client.predict({
        endpoint: this.endpoint,
        instances: instances,
      });

      const predictions = response.predictions;
      if (!predictions || predictions.length === 0) {
        throw new Error('No embeddings returned from Vertex AI');
      }

      // Extract the embedding vector from the response structure
      const prediction = predictions[0];
      const embeddings = prediction.structValue?.fields?.embeddings;
      const values = embeddings?.structValue?.fields?.values?.listValue?.values;

      if (!values || values.length === 0) {
        throw new Error('Invalid embedding response structure');
      }

      return values.map((v: any) => v.numberValue ?? 0);
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : String(error);
      console.error('[claude-memory-gcp] Embedding error:', errorMessage);
      throw new Error(`Failed to generate embedding: ${errorMessage}`);
    }
  }

  /**
   * Generate embeddings for multiple texts in batch
   */
  async getBatchEmbeddings(
    texts: string[],
    taskType: TaskType = 'RETRIEVAL_DOCUMENT'
  ): Promise<number[][]> {
    // Process in batches of 50 (Vertex AI limit)
    const BATCH_SIZE = 50;
    const results: number[][] = [];

    for (let i = 0; i < texts.length; i += BATCH_SIZE) {
      const batch = texts.slice(i, i + BATCH_SIZE);

      // Process batch in parallel with some concurrency control
      const embeddings = await Promise.all(
        batch.map((text) => this.getEmbedding(text, taskType))
      );

      results.push(...embeddings);
    }

    return results;
  }

  /**
   * Format embedding array for PostgreSQL pgvector
   */
  formatForPgvector(embedding: number[]): string {
    return `[${embedding.join(',')}]`;
  }

  /**
   * Get the embedding dimension
   */
  getDimension(): number {
    return EMBEDDING_DIMENSION;
  }

  isInitialized(): boolean {
    return this.initialized;
  }
}

// Singleton instance
let embeddingsInstance: VertexEmbeddingsClient | null = null;

export function getEmbeddings(): VertexEmbeddingsClient {
  if (!embeddingsInstance) {
    embeddingsInstance = new VertexEmbeddingsClient();
  }
  return embeddingsInstance;
}

export async function initEmbeddings(): Promise<VertexEmbeddingsClient> {
  const client = getEmbeddings();
  await client.initialize();
  return client;
}
