// MCP Tools registration for claude-memory-gcp

import { Server } from '@modelcontextprotocol/sdk/server/index.js';
import {
  CallToolRequestSchema,
  ListToolsRequestSchema,
} from '@modelcontextprotocol/sdk/types.js';
import type { PostgresDriver } from '../database/pg-driver.js';
import type { VertexEmbeddingsClient } from '../embeddings/vertex-client.js';
import type { HybridSearchEngine } from '../search/hybrid-search.js';

import { memoryStore, memoryStoreSchema } from './memory-store.js';
import { memoryRecall, memoryRecallSchema } from './memory-recall.js';
import { memoryForget, memoryForgetSchema } from './memory-forget.js';
import { memoryStatus, memoryStatusSchema, updateStatusFile } from './memory-status.js';

export interface ToolDependencies {
  db: PostgresDriver;
  embeddings: VertexEmbeddingsClient;
  search: HybridSearchEngine;
}

export function registerTools(server: Server, deps: ToolDependencies): void {
  const { db, embeddings, search } = deps;

  // List available tools
  server.setRequestHandler(ListToolsRequestSchema, async () => ({
    tools: [
      {
        name: 'memory_store',
        description: 'Store a new memory or update existing one. Use this to save important context, decisions, code snippets, or any information worth remembering.',
        inputSchema: {
          type: 'object',
          properties: {
            content: {
              type: 'string',
              description: 'The memory content to store',
            },
            type: {
              type: 'string',
              enum: ['general', 'code', 'decision', 'context', 'error', 'task'],
              default: 'general',
              description: 'Memory type for categorization',
            },
            importance: {
              type: 'number',
              minimum: 1,
              maximum: 10,
              default: 5,
              description: 'Importance level (1=low, 10=critical)',
            },
            expiresIn: {
              type: 'string',
              description: 'When to expire (e.g., "7d", "30d", "never")',
            },
            metadata: {
              type: 'object',
              description: 'Additional metadata',
            },
            project: {
              type: 'string',
              description: 'Project name (e.g., "discord-agent-hub", "website")',
            },
          },
          required: ['content'],
        },
      },
      {
        name: 'memory_recall',
        description: 'Search and recall memories using hybrid search (keyword + semantic). Use this to find relevant context from previous sessions.',
        inputSchema: {
          type: 'object',
          properties: {
            query: {
              type: 'string',
              description: 'Search query',
            },
            limit: {
              type: 'number',
              minimum: 1,
              maximum: 50,
              default: 10,
              description: 'Maximum results',
            },
            type: {
              type: 'string',
              enum: ['general', 'code', 'decision', 'context', 'error', 'task'],
              description: 'Filter by type',
            },
            minImportance: {
              type: 'number',
              minimum: 1,
              maximum: 10,
              default: 1,
              description: 'Minimum importance level',
            },
            searchMode: {
              type: 'string',
              enum: ['hybrid', 'fts', 'vector'],
              default: 'hybrid',
              description: 'Search mode',
            },
            project: {
              type: 'string',
              description: 'Filter by project (e.g., "discord-agent-hub", "website")',
            },
          },
          required: ['query'],
        },
      },
      {
        name: 'memory_forget',
        description: 'Delete memories by ID, query, age, or type. Use confirm=true for bulk deletions.',
        inputSchema: {
          type: 'object',
          properties: {
            id: {
              type: 'string',
              format: 'uuid',
              description: 'Specific memory ID to delete',
            },
            query: {
              type: 'string',
              description: 'Search query to find memories to delete',
            },
            olderThan: {
              type: 'string',
              description: 'Delete older than duration (e.g., "30d")',
            },
            type: {
              type: 'string',
              enum: ['general', 'code', 'decision', 'context', 'error', 'task'],
              description: 'Delete only this type',
            },
            confirm: {
              type: 'boolean',
              default: false,
              description: 'Confirm bulk deletion',
            },
          },
        },
      },
      {
        name: 'memory_status',
        description: 'Get memory system status including counts, top entities, and recent activity.',
        inputSchema: {
          type: 'object',
          properties: {
            writeToFile: {
              type: 'boolean',
              default: true,
              description: 'Write status to file for HUD',
            },
          },
        },
      },
    ],
  }));

  // Handle tool calls
  server.setRequestHandler(CallToolRequestSchema, async (request) => {
    const { name, arguments: args } = request.params;

    try {
      switch (name) {
        case 'memory_store': {
          const input = memoryStoreSchema.parse(args);
          const result = await memoryStore(input, db, embeddings);
          // Update status file after storing
          await updateStatusFile(db);
          return {
            content: [
              {
                type: 'text',
                text: JSON.stringify(result, null, 2),
              },
            ],
          };
        }

        case 'memory_recall': {
          const input = memoryRecallSchema.parse(args);
          const result = await memoryRecall(input, search);
          return {
            content: [
              {
                type: 'text',
                text: JSON.stringify(result, null, 2),
              },
            ],
          };
        }

        case 'memory_forget': {
          const input = memoryForgetSchema.parse(args);
          const result = await memoryForget(input, db);
          // Update status file after forgetting
          await updateStatusFile(db);
          return {
            content: [
              {
                type: 'text',
                text: JSON.stringify(result, null, 2),
              },
            ],
          };
        }

        case 'memory_status': {
          const input = memoryStatusSchema.parse(args);
          const result = await memoryStatus(input, db);
          return {
            content: [
              {
                type: 'text',
                text: JSON.stringify(result, null, 2),
              },
            ],
          };
        }

        default:
          throw new Error(`Unknown tool: ${name}`);
      }
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      return {
        content: [
          {
            type: 'text',
            text: `Error: ${message}`,
          },
        ],
        isError: true,
      };
    }
  });
}
