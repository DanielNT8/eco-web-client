import { describe, it, expect, vi, afterEach } from 'vitest';
import {
  createIdempotencyManager,
  generateIdempotencyKey,
} from '../idempotency';

const UUID_V4_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

describe('idempotency utility', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('generates valid UUID v4 keys', () => {
    const key = generateIdempotencyKey();
    expect(key).toMatch(UUID_V4_REGEX);
  });

  it('reuses the identical UUID key across retries/double-clicks for same (amount, description)', () => {
    const manager = createIdempotencyManager();

    const firstKey = manager.getKey({ amount: 50000, description: 'Ung ho du an' });
    const retryKey = manager.getKey({ amount: 50000, description: 'Ung ho du an' });
    const reorderedKey = manager.getKey({ description: 'Ung ho du an', amount: 50000 });

    expect(firstKey).toMatch(UUID_V4_REGEX);
    expect(retryKey).toBe(firstKey);
    expect(reorderedKey).toBe(firstKey);
    expect(manager.getCurrentKey()).toBe(firstKey);
  });

  it('generates a new UUID when amount or description changes', () => {
    const manager = createIdempotencyManager();

    const initialKey = manager.getKey({ amount: 50000, description: 'Ung ho A' });
    const changedAmountKey = manager.getKey({ amount: 100000, description: 'Ung ho A' });
    const changedDescriptionKey = manager.getKey({
      amount: 100000,
      description: 'Ung ho B',
    });

    expect(changedAmountKey).toMatch(UUID_V4_REGEX);
    expect(changedDescriptionKey).toMatch(UUID_V4_REGEX);
    expect(changedAmountKey).not.toBe(initialKey);
    expect(changedDescriptionKey).not.toBe(changedAmountKey);
    expect(changedDescriptionKey).not.toBe(initialKey);
  });

  it('rotates the key after explicit reset()', () => {
    const manager = createIdempotencyManager();

    const firstKey = manager.getKey({ amount: 50000, description: 'Ung ho' });
    expect(manager.getCurrentKey()).toBe(firstKey);

    manager.reset();
    expect(manager.getCurrentKey()).toBeNull();

    const rotatedKey = manager.getKey({ amount: 50000, description: 'Ung ho' });
    expect(rotatedKey).toMatch(UUID_V4_REGEX);
    expect(rotatedKey).not.toBe(firstKey);
  });
});
