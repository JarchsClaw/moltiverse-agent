/**
 * Tests for validation utilities.
 * @module lib/validation.test
 */

import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import {
  validateAddress,
  requireEnv,
  getEnv,
  getEnvNumber,
  validateAmount,
  validateBigIntAmount,
  validatePercentage,
  validateOption,
  validatePrivateKey,
} from './validation.js';

describe('validateAddress', () => {
  it('accepts valid checksummed address', () => {
    const addr = validateAddress('0x1234567890123456789012345678901234567890', 'test');
    expect(addr).toBe('0x1234567890123456789012345678901234567890');
  });

  it('throws for missing address', () => {
    expect(() => validateAddress(undefined, 'test')).toThrow('test is required');
  });

  it('throws for invalid format', () => {
    expect(() => validateAddress('invalid', 'test')).toThrow('Invalid test');
  });

  it('throws for wrong length', () => {
    expect(() => validateAddress('0x1234', 'test')).toThrow('Invalid test');
  });
});

describe('requireEnv', () => {
  const originalEnv = process.env;

  beforeEach(() => {
    process.env = { ...originalEnv };
  });

  afterEach(() => {
    process.env = originalEnv;
  });

  it('returns value when set', () => {
    process.env.TEST_VAR = 'test-value';
    expect(requireEnv('TEST_VAR')).toBe('test-value');
  });

  it('throws when not set', () => {
    delete process.env.TEST_VAR;
    expect(() => requireEnv('TEST_VAR')).toThrow('Missing required environment variable');
  });
});

describe('getEnv', () => {
  const originalEnv = process.env;

  beforeEach(() => {
    process.env = { ...originalEnv };
  });

  afterEach(() => {
    process.env = originalEnv;
  });

  it('returns value when set', () => {
    process.env.TEST_VAR = 'test-value';
    expect(getEnv('TEST_VAR', 'default')).toBe('test-value');
  });

  it('returns default when not set', () => {
    delete process.env.TEST_VAR;
    expect(getEnv('TEST_VAR', 'default')).toBe('default');
  });
});

describe('getEnvNumber', () => {
  const originalEnv = process.env;

  beforeEach(() => {
    process.env = { ...originalEnv };
  });

  afterEach(() => {
    process.env = originalEnv;
  });

  it('returns parsed number when set', () => {
    process.env.TEST_NUM = '42';
    expect(getEnvNumber('TEST_NUM', 0)).toBe(42);
  });

  it('returns default when not set', () => {
    delete process.env.TEST_NUM;
    expect(getEnvNumber('TEST_NUM', 10)).toBe(10);
  });

  it('returns default for invalid number', () => {
    process.env.TEST_NUM = 'not-a-number';
    expect(getEnvNumber('TEST_NUM', 10)).toBe(10);
  });

  it('parses floats', () => {
    process.env.TEST_NUM = '3.14';
    expect(getEnvNumber('TEST_NUM', 0)).toBeCloseTo(3.14);
  });
});

describe('validateAmount', () => {
  it('accepts positive numbers', () => {
    expect(validateAmount(5, 'amount')).toBe(5);
    expect(validateAmount('10.5', 'amount')).toBe(10.5);
  });

  it('throws for undefined', () => {
    expect(() => validateAmount(undefined, 'amount')).toThrow('amount is required');
  });

  it('throws for non-positive', () => {
    expect(() => validateAmount(0, 'amount')).toThrow('must be positive');
    expect(() => validateAmount(-5, 'amount')).toThrow('must be positive');
  });

  it('throws for invalid string', () => {
    expect(() => validateAmount('abc', 'amount')).toThrow('Must be a valid number');
  });
});

describe('validateBigIntAmount', () => {
  it('accepts positive bigint', () => {
    expect(validateBigIntAmount(100n, 'amount')).toBe(100n);
  });

  it('throws for zero', () => {
    expect(() => validateBigIntAmount(0n, 'amount')).toThrow('must be positive');
  });

  it('throws for negative', () => {
    expect(() => validateBigIntAmount(-1n, 'amount')).toThrow('must be positive');
  });
});

describe('validatePercentage', () => {
  it('accepts valid percentages', () => {
    expect(validatePercentage(0, 'pct')).toBe(0);
    expect(validatePercentage(50, 'pct')).toBe(50);
    expect(validatePercentage(100, 'pct')).toBe(100);
  });

  it('throws for out of range', () => {
    expect(() => validatePercentage(-1, 'pct')).toThrow('between 0 and 100');
    expect(() => validatePercentage(101, 'pct')).toThrow('between 0 and 100');
  });
});

describe('validateOption', () => {
  it('accepts valid options', () => {
    const options = ['a', 'b', 'c'] as const;
    expect(validateOption('a', options, 'choice')).toBe('a');
    expect(validateOption('c', options, 'choice')).toBe('c');
  });

  it('throws for invalid option', () => {
    const options = ['a', 'b', 'c'] as const;
    expect(() => validateOption('d', options, 'choice')).toThrow('Must be one of');
  });
});

describe('validatePrivateKey', () => {
  it('accepts valid private key', () => {
    const pk = '0x' + 'a'.repeat(64);
    expect(validatePrivateKey(pk)).toBe(pk);
  });

  it('throws for missing 0x prefix', () => {
    const pk = 'a'.repeat(64);
    expect(() => validatePrivateKey(pk)).toThrow('0x-prefixed');
  });

  it('throws for wrong length', () => {
    const pk = '0x' + 'a'.repeat(32);
    expect(() => validatePrivateKey(pk)).toThrow('64-character');
  });

  it('throws for all zeros', () => {
    const pk = '0x' + '0'.repeat(64);
    expect(() => validatePrivateKey(pk)).toThrow('placeholder');
  });
});
