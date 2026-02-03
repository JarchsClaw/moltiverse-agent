/**
 * Zod schemas for input validation.
 * Provides runtime type safety for external inputs.
 * @module lib/schemas
 */

import { z } from 'zod';

// ============================================================================
// PRIMITIVE SCHEMAS
// ============================================================================

/**
 * Ethereum address schema.
 * Validates 0x-prefixed 40-character hex string.
 */
export const AddressSchema = z
  .string()
  .regex(/^0x[a-fA-F0-9]{40}$/, 'Invalid Ethereum address format')
  .transform((val) => val as `0x${string}`);

/**
 * Hex bytes schema (32 bytes).
 */
export const Bytes32Schema = z
  .string()
  .regex(/^0x[a-fA-F0-9]{64}$/, 'Invalid bytes32 format');

/**
 * Transaction hash schema.
 */
export const TxHashSchema = Bytes32Schema;

/**
 * Positive decimal number as string.
 */
export const AmountStringSchema = z
  .string()
  .regex(/^\d+\.?\d*$/, 'Amount must be a positive decimal number')
  .refine((val) => parseFloat(val) > 0, 'Amount must be greater than 0');

/**
 * Percentage (0-100).
 */
export const PercentageSchema = z.number().min(0).max(100);

/**
 * Token symbol schema (1-10 uppercase letters/numbers).
 */
export const TokenSymbolSchema = z
  .string()
  .min(1)
  .max(10)
  .regex(/^[A-Z0-9]+$/, 'Token symbol must be uppercase alphanumeric');

// ============================================================================
// TREASURY SCHEMAS
// ============================================================================

/**
 * Treasury strategy options.
 */
export const TreasuryStrategySchema = z.enum([
  'accumulate',  // Hold all fees
  'distribute',  // Distribute all fees to holders
  'burn',        // Burn fees by sending to dead address
  'balanced',    // Mix of accumulate + distribute
]);

export type TreasuryStrategy = z.infer<typeof TreasuryStrategySchema>;

/**
 * Treasury configuration schema.
 */
export const TreasuryConfigSchema = z.object({
  strategy: TreasuryStrategySchema.default('balanced'),
  distributionPct: PercentageSchema.default(50),
  minClaimThreshold: AmountStringSchema.default('0.001'),
  topHoldersCount: z.number().int().min(1).max(100).default(10),
});

export type TreasuryConfig = z.infer<typeof TreasuryConfigSchema>;

// ============================================================================
// AGENT COORDINATION SCHEMAS
// ============================================================================

/**
 * Agent capability types.
 */
export const AgentCapabilitySchema = z.enum([
  'trade',           // Can execute trades
  'analyze',         // Can analyze data/trends
  'content',         // Can create content
  'moderate',        // Can moderate community
  'develop',         // Can write code
  'research',        // Can research topics
]);

export type AgentCapability = z.infer<typeof AgentCapabilitySchema>;

/**
 * Task priority levels.
 */
export const PrioritySchema = z.enum(['low', 'normal', 'high', 'critical']).default('normal');

export type Priority = z.infer<typeof PrioritySchema>;

/**
 * Task status.
 */
export const TaskStatusSchema = z.enum([
  'pending',
  'assigned',
  'in_progress',
  'completed',
  'failed',
  'cancelled',
]);

export type TaskStatus = z.infer<typeof TaskStatusSchema>;

/**
 * Agent info schema (for coordination).
 */
export const AgentInfoSchema = z.object({
  address: AddressSchema,
  name: z.string().min(1).max(100),
  capabilities: z.array(AgentCapabilitySchema),
  tokenBalance: z.string(), // BigInt as string
  reputationScore: z.number().min(0).max(100),
  availableCapacity: z.number().min(0).max(100), // Percentage of capacity available
});

export type AgentInfo = z.infer<typeof AgentInfoSchema>;

/**
 * Task request schema.
 */
export const TaskRequestSchema = z.object({
  id: z.string().uuid().optional(),
  requesterAddress: AddressSchema,
  capability: AgentCapabilitySchema,
  description: z.string().min(1).max(1000),
  params: z.record(z.string(), z.unknown()),
  priority: PrioritySchema,
  rewardMon: AmountStringSchema.optional(),
  deadline: z.string().datetime().optional(),
});

export type TaskRequest = z.infer<typeof TaskRequestSchema>;

/**
 * Task response schema.
 */
export const TaskResponseSchema = z.object({
  taskId: z.string().uuid(),
  assignedAgent: AddressSchema.optional(),
  status: TaskStatusSchema,
  result: z.unknown().optional(),
  error: z.string().optional(),
  completedAt: z.string().datetime().optional(),
});

export type TaskResponse = z.infer<typeof TaskResponseSchema>;

// ============================================================================
// TRACTION METRICS SCHEMAS
// ============================================================================

/**
 * Community growth metrics.
 */
export const CommunityMetricsSchema = z.object({
  uniqueHolders: z.number().int().min(0),
  newHolders24h: z.number().int(),
  activeTraders7d: z.number().int().min(0),
  totalTransactions: z.number().int().min(0),
  transactions24h: z.number().int().min(0),
  volumeMon24h: z.string(),
  volumeMon7d: z.string(),
  marketCapMon: z.string(),
  priceChangePct24h: z.number(),
});

export type CommunityMetrics = z.infer<typeof CommunityMetricsSchema>;

/**
 * Engagement score breakdown.
 */
export const EngagementScoreSchema = z.object({
  overall: z.number().min(0).max(100),
  tradingActivity: z.number().min(0).max(100),
  holderGrowth: z.number().min(0).max(100),
  retention: z.number().min(0).max(100),
  distribution: z.number().min(0).max(100), // How well distributed among holders
});

export type EngagementScore = z.infer<typeof EngagementScoreSchema>;

// ============================================================================
// VALIDATION HELPERS
// ============================================================================

/**
 * Validate and parse with helpful error messages.
 */
export function safeParse<T>(
  schema: z.ZodSchema<T>,
  data: unknown,
  context: string
): { success: true; data: T } | { success: false; error: string } {
  const result = schema.safeParse(data);

  if (result.success) {
    return { success: true, data: result.data };
  }

  // Format Zod v4 errors
  const errors = result.error.issues
    .map((issue) => `${issue.path.join('.')}: ${issue.message}`)
    .join(', ');

  return { success: false, error: `${context}: ${errors}` };
}

/**
 * Parse or throw with helpful error message.
 */
export function parseOrThrow<T>(schema: z.ZodSchema<T>, data: unknown, context: string): T {
  const result = safeParse(schema, data, context);
  if (!result.success) {
    throw new Error(result.error);
  }
  return result.data;
}
