/**
 * Tests for retry utilities.
 * @module lib/retry.test
 */

import { describe, it, expect, vi } from 'vitest';
import {
  withRetry,
  NonRetryableError,
  RecoverableError,
  isRecoverable,
  isNonRetryable,
  RateLimiter,
  sleep,
} from './retry.js';

describe('withRetry', () => {
  it('returns result on first success', async () => {
    const fn = vi.fn().mockResolvedValue('success');
    const result = await withRetry(fn, { retries: 3 });
    expect(result).toBe('success');
    expect(fn).toHaveBeenCalledTimes(1);
  });

  it('retries on failure and succeeds', async () => {
    const fn = vi
      .fn()
      .mockRejectedValueOnce(new Error('fail 1'))
      .mockRejectedValueOnce(new Error('fail 2'))
      .mockResolvedValue('success');

    const result = await withRetry(fn, { retries: 3, delayMs: 10 });
    expect(result).toBe('success');
    expect(fn).toHaveBeenCalledTimes(3);
  });

  it('throws after max retries', async () => {
    const fn = vi.fn().mockRejectedValue(new Error('always fails'));

    await expect(withRetry(fn, { retries: 2, delayMs: 10 })).rejects.toThrow('always fails');
    expect(fn).toHaveBeenCalledTimes(3); // Initial + 2 retries
  });

  it('does not retry NonRetryableError', async () => {
    const fn = vi.fn().mockRejectedValue(new NonRetryableError('no retry'));

    await expect(withRetry(fn, { retries: 3, delayMs: 10 })).rejects.toThrow('no retry');
    expect(fn).toHaveBeenCalledTimes(1);
  });

  it('calls onRetry callback', async () => {
    const fn = vi.fn().mockRejectedValueOnce(new Error('fail')).mockResolvedValue('success');
    const onRetry = vi.fn();

    await withRetry(fn, { retries: 3, delayMs: 10, onRetry });
    expect(onRetry).toHaveBeenCalledTimes(1);
    expect(onRetry).toHaveBeenCalledWith(expect.any(Error), 1);
  });

  it('respects exponential backoff', async () => {
    const fn = vi
      .fn()
      .mockRejectedValueOnce(new Error('fail'))
      .mockRejectedValueOnce(new Error('fail'))
      .mockResolvedValue('success');

    const start = Date.now();
    await withRetry(fn, { retries: 3, delayMs: 50, backoff: 2 });
    const elapsed = Date.now() - start;

    // Should have waited ~50ms + ~100ms = ~150ms
    expect(elapsed).toBeGreaterThanOrEqual(100);
  });
});

describe('NonRetryableError', () => {
  it('has correct name', () => {
    const error = new NonRetryableError('test');
    expect(error.name).toBe('NonRetryableError');
    expect(error.message).toBe('test');
  });

  it('is identified by isNonRetryable', () => {
    const error = new NonRetryableError('test');
    expect(isNonRetryable(error)).toBe(true);
    expect(isNonRetryable(new Error('regular'))).toBe(false);
  });
});

describe('RecoverableError', () => {
  it('has correct name and cause', () => {
    const cause = new Error('original');
    const error = new RecoverableError('recoverable', cause);
    expect(error.name).toBe('RecoverableError');
    expect(error.message).toBe('recoverable');
    expect(error.cause).toBe(cause);
  });

  it('is identified by isRecoverable', () => {
    const error = new RecoverableError('test');
    expect(isRecoverable(error)).toBe(true);
    expect(isRecoverable(new Error('regular'))).toBe(false);
  });
});

describe('RateLimiter', () => {
  it('allows requests under limit', async () => {
    const limiter = new RateLimiter(5, 100);
    const start = Date.now();

    for (let i = 0; i < 5; i++) {
      await limiter.acquire();
    }

    const elapsed = Date.now() - start;
    expect(elapsed).toBeLessThan(50); // Should be nearly instant
  });

  it('delays when limit exceeded', async () => {
    const limiter = new RateLimiter(2, 100);

    // Use up tokens
    await limiter.acquire();
    await limiter.acquire();

    const start = Date.now();
    await limiter.acquire(); // Should wait for refill
    const elapsed = Date.now() - start;

    expect(elapsed).toBeGreaterThanOrEqual(50);
  });
});

describe('sleep', () => {
  it('waits for specified duration', async () => {
    const start = Date.now();
    await sleep(50);
    const elapsed = Date.now() - start;
    expect(elapsed).toBeGreaterThanOrEqual(45);
  });
});
