/**
 * Tests for Zod schemas.
 * @module lib/schemas.test
 */

import { describe, it, expect } from 'vitest';
import {
  AddressSchema,
  AmountStringSchema,
  TreasuryStrategySchema,
  TreasuryConfigSchema,
  AgentCapabilitySchema,
  TaskRequestSchema,
  CommunityMetricsSchema,
  safeParse,
  parseOrThrow,
} from './schemas.js';

describe('AddressSchema', () => {
  it('accepts valid Ethereum addresses', () => {
    const validAddress = '0x1234567890123456789012345678901234567890';
    const result = AddressSchema.safeParse(validAddress);
    expect(result.success).toBe(true);
  });

  it('rejects addresses without 0x prefix', () => {
    const invalidAddress = '1234567890123456789012345678901234567890';
    const result = AddressSchema.safeParse(invalidAddress);
    expect(result.success).toBe(false);
  });

  it('rejects addresses with wrong length', () => {
    const shortAddress = '0x12345678901234567890';
    const result = AddressSchema.safeParse(shortAddress);
    expect(result.success).toBe(false);
  });

  it('rejects addresses with invalid characters', () => {
    const invalidAddress = '0x123456789012345678901234567890123456789G';
    const result = AddressSchema.safeParse(invalidAddress);
    expect(result.success).toBe(false);
  });
});

describe('AmountStringSchema', () => {
  it('accepts positive decimal numbers', () => {
    expect(AmountStringSchema.safeParse('1.5').success).toBe(true);
    expect(AmountStringSchema.safeParse('100').success).toBe(true);
    expect(AmountStringSchema.safeParse('0.001').success).toBe(true);
  });

  it('rejects zero', () => {
    expect(AmountStringSchema.safeParse('0').success).toBe(false);
  });

  it('rejects negative numbers', () => {
    expect(AmountStringSchema.safeParse('-1').success).toBe(false);
  });

  it('rejects non-numeric strings', () => {
    expect(AmountStringSchema.safeParse('abc').success).toBe(false);
  });
});

describe('TreasuryStrategySchema', () => {
  it('accepts valid strategies', () => {
    expect(TreasuryStrategySchema.safeParse('accumulate').success).toBe(true);
    expect(TreasuryStrategySchema.safeParse('distribute').success).toBe(true);
    expect(TreasuryStrategySchema.safeParse('burn').success).toBe(true);
    expect(TreasuryStrategySchema.safeParse('balanced').success).toBe(true);
  });

  it('rejects invalid strategies', () => {
    expect(TreasuryStrategySchema.safeParse('invalid').success).toBe(false);
  });
});

describe('TreasuryConfigSchema', () => {
  it('provides defaults for missing fields', () => {
    const result = TreasuryConfigSchema.parse({});
    expect(result.strategy).toBe('balanced');
    expect(result.distributionPct).toBe(50);
    expect(result.topHoldersCount).toBe(10);
  });

  it('validates percentage range', () => {
    expect(TreasuryConfigSchema.safeParse({ distributionPct: 101 }).success).toBe(false);
    expect(TreasuryConfigSchema.safeParse({ distributionPct: -1 }).success).toBe(false);
    expect(TreasuryConfigSchema.safeParse({ distributionPct: 75 }).success).toBe(true);
  });
});

describe('AgentCapabilitySchema', () => {
  it('accepts valid capabilities', () => {
    const capabilities = ['trade', 'analyze', 'content', 'moderate', 'develop', 'research'];
    for (const cap of capabilities) {
      expect(AgentCapabilitySchema.safeParse(cap).success).toBe(true);
    }
  });
});

describe('TaskRequestSchema', () => {
  it('validates complete task requests', () => {
    const task = {
      requesterAddress: '0x1234567890123456789012345678901234567890',
      capability: 'trade',
      description: 'Execute a swap',
      params: { tokenAddress: '0x...' },
      priority: 'high',
    };
    expect(TaskRequestSchema.safeParse(task).success).toBe(true);
  });

  it('rejects invalid capability', () => {
    const task = {
      requesterAddress: '0x1234567890123456789012345678901234567890',
      capability: 'invalid',
      description: 'Test',
      params: {},
    };
    expect(TaskRequestSchema.safeParse(task).success).toBe(false);
  });
});

describe('CommunityMetricsSchema', () => {
  it('validates complete metrics', () => {
    const metrics = {
      uniqueHolders: 100,
      newHolders24h: 10,
      activeTraders7d: 50,
      totalTransactions: 1000,
      transactions24h: 25,
      volumeMon24h: '100.5',
      volumeMon7d: '500.25',
      marketCapMon: '10000',
      priceChangePct24h: 5.5,
    };
    expect(CommunityMetricsSchema.safeParse(metrics).success).toBe(true);
  });
});

describe('safeParse helper', () => {
  it('returns success with data for valid input', () => {
    const result = safeParse(AddressSchema, '0x1234567890123456789012345678901234567890', 'address');
    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data).toBe('0x1234567890123456789012345678901234567890');
    }
  });

  it('returns error message for invalid input', () => {
    const result = safeParse(AddressSchema, 'invalid', 'address');
    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.error).toContain('address');
    }
  });
});

describe('parseOrThrow helper', () => {
  it('returns data for valid input', () => {
    const result = parseOrThrow(
      AddressSchema,
      '0x1234567890123456789012345678901234567890',
      'address'
    );
    expect(result).toBe('0x1234567890123456789012345678901234567890');
  });

  it('throws for invalid input', () => {
    expect(() => parseOrThrow(AddressSchema, 'invalid', 'address')).toThrow();
  });
});
