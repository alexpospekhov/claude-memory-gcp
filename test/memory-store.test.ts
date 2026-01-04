import { describe, it, expect } from 'vitest';
import { memoryStoreSchema } from '../src/tools/memory-store.js';

describe('memory_store schema', () => {
  it('validates minimal input', () => {
    const result = memoryStoreSchema.safeParse({
      content: 'Test memory content',
    });
    expect(result.success).toBe(true);
  });

  it('validates full input', () => {
    const result = memoryStoreSchema.safeParse({
      content: 'Test memory content',
      type: 'decision',
      project: 'my-project',
      importance: 8,
      expiresIn: '30d',
    });
    expect(result.success).toBe(true);
  });

  it('rejects empty content', () => {
    const result = memoryStoreSchema.safeParse({
      content: '',
    });
    expect(result.success).toBe(false);
  });

  it('rejects invalid importance', () => {
    const result = memoryStoreSchema.safeParse({
      content: 'Test',
      importance: 15,
    });
    expect(result.success).toBe(false);
  });

  it('rejects invalid type', () => {
    const result = memoryStoreSchema.safeParse({
      content: 'Test',
      type: 'invalid-type',
    });
    expect(result.success).toBe(false);
  });

  it('applies default values', () => {
    const result = memoryStoreSchema.parse({
      content: 'Test memory',
    });
    expect(result.type).toBe('general');
    expect(result.project).toBe('default');
    expect(result.importance).toBe(5);
  });
});
