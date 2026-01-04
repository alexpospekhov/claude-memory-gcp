// Secret Manager integration for claude-memory-gcp

import { SecretManagerServiceClient } from '@google-cloud/secret-manager';

const PROJECT_ID = process.env.GOOGLE_CLOUD_PROJECT || '';

let client: SecretManagerServiceClient | null = null;

function getClient(): SecretManagerServiceClient {
  if (!client) {
    client = new SecretManagerServiceClient();
  }
  return client;
}

/**
 * Fetch a secret from Google Secret Manager
 */
export async function getSecret(secretName: string): Promise<string> {
  // Check environment variable first (for local dev)
  const envKey = secretName.toUpperCase().replace(/-/g, '_');
  if (process.env[envKey]) {
    return process.env[envKey]!;
  }

  try {
    const secretClient = getClient();
    const name = `projects/${PROJECT_ID}/secrets/${secretName}/versions/latest`;

    const [version] = await secretClient.accessSecretVersion({ name });
    const payload = version.payload?.data;

    if (!payload) {
      throw new Error(`Secret ${secretName} has no payload`);
    }

    return typeof payload === 'string'
      ? payload
      : Buffer.from(payload).toString('utf8');
  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : String(error);
    throw new Error(`Failed to fetch secret ${secretName}: ${errorMessage}`);
  }
}

/**
 * Get database connection URL from Secret Manager
 */
export async function getDatabaseUrl(): Promise<string> {
  return getSecret('claude-memory-db-url');
}
