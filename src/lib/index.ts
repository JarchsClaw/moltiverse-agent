/**
 * Library barrel export.
 * Import everything from here for convenience.
 * @module lib
 */

// Clients
export {
  monad,
  RPC_URL,
  EXPLORER_URL,
  getPublicClient,
  getAccount,
  getWalletClient,
  getTxUrl,
  getAddressUrl,
  resetClients,
} from './clients.js';

// Contracts
export {
  WMON,
  NAD_BONDING_CURVE,
  NAD_FEE_COLLECTOR,
  NAD_ROUTER,
  ERC20_ABI,
  NAD_BONDING_CURVE_ABI,
  NAD_FEE_COLLECTOR_ABI,
  WMON_ABI,
  getMoltTokenAddress,
} from './contracts.js';

// Retry & Error Handling
export {
  withRetry,
  fetchWithRetry,
  NonRetryableError,
  RecoverableError,
  isRecoverable,
  isNonRetryable,
  sleep,
  RateLimiter,
  monadRateLimiter,
  type RetryOptions,
} from './retry.js';

// Validation
export {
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

// Schemas
export {
  AddressSchema,
  Bytes32Schema,
  TxHashSchema,
  AmountStringSchema,
  PercentageSchema,
  TokenSymbolSchema,
  TreasuryStrategySchema,
  TreasuryConfigSchema,
  AgentCapabilitySchema,
  PrioritySchema,
  TaskStatusSchema,
  AgentInfoSchema,
  TaskRequestSchema,
  TaskResponseSchema,
  CommunityMetricsSchema,
  EngagementScoreSchema,
  safeParse,
  parseOrThrow,
  type TreasuryStrategy,
  type TreasuryConfig,
  type AgentCapability,
  type Priority,
  type TaskStatus,
  type AgentInfo,
  type TaskRequest,
  type TaskResponse,
  type CommunityMetrics,
  type EngagementScore,
} from './schemas.js';

// Logger
export { logger, createLogger, log, logSeparator, logSection } from './logger.js';

// CLI
export {
  parseArgs,
  wantsHelp,
  printHelp,
  getRequiredArg,
  getOptionalArg,
  hasFlag,
  type CliOption,
  type CliConfig,
  type ParsedArgs,
} from './cli.js';

// Price
export {
  getMonPrice,
  getTokenPrice,
  getBuyQuote,
  getSellQuote,
  formatMonWithUsd,
  applySlippage,
  type TokenPrice,
  type MonPrice,
} from './price.js';

// Metrics
export {
  metricCycleStarted,
  metricCycleCompleted,
  metricCycleFailed,
  metricFeesClaimed,
  metricDistribution,
  metricSwap,
  metricTaskCompleted,
  metricTaskFailed,
  metricSetMonBalance,
  metricSetTokenBalance,
  metricSetHoldersCount,
  metricSetEngagementScore,
  metricTxDuration,
  getMetricsOutput,
  resetMetrics,
} from './metrics.js';

// Health
export {
  setHealthDataProvider,
  startHealthServer,
  stopHealthServer,
  isHealthServerRunning,
} from './health.js';
