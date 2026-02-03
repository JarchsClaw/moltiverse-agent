/**
 * autonomy-loop.ts
 *
 * THE MOLT AGENT AUTONOMY STACK
 *
 * ┌─────────────────────────────────────────────────────────────────┐
 * │                    MOLT AUTONOMY LOOP                           │
 * ├─────────────────────────────────────────────────────────────────┤
 * │                                                                 │
 * │  1. EARN: Token trading generates fees on nad.fun               │
 * │     └── $MOLT trades on bonding curve → fees to creator         │
 * │                                                                 │
 * │  2. CLAIM: Collect accumulated WMON fees                        │
 * │     └── Call nad.fun FeeCollector.claim()                       │
 * │                                                                 │
 * │  3. MANAGE: Execute treasury strategy                           │
 * │     └── Accumulate / Distribute / Burn / Balanced               │
 * │                                                                 │
 * │  4. TRACK: Monitor community traction                           │
 * │     └── Holders, volume, engagement scores                      │
 * │                                                                 │
 * │  5. COORDINATE: Multi-agent task routing                        │
 * │     └── Token holdings = compute access                         │
 * │                                                                 │
 * │  6. REPEAT: Monitor and auto-replenish                          │
 * │                                                                 │
 * └─────────────────────────────────────────────────────────────────┘
 *
 * Usage:
 *   npx tsx src/daemon/autonomy-loop.ts           # Single cycle
 *   npx tsx src/daemon/autonomy-loop.ts --daemon  # Run continuously
 *
 * @module daemon/autonomy-loop
 */

import 'dotenv/config';
import { formatEther } from 'viem';
import {
  getAccount,
  getMoltTokenAddress,
  requireEnv,
  getEnvNumber,
  getEnv,
  RecoverableError,
  isRecoverable,
  parseArgs,
  wantsHelp,
  printHelp,
  log,
  logSeparator,
  logSection,
  createLogger,
  metricCycleStarted,
  metricCycleCompleted,
  metricCycleFailed,
  metricSetMonBalance,
  metricSetTokenBalance,
  startHealthServer,
  stopHealthServer,
  setHealthDataProvider,
  type TreasuryStrategy,
  type CliConfig,
} from '../lib/index.js';
import { checkBalance } from '../scripts/check-balance.js';
import { checkFees, claimFees } from '../scripts/claim-fees.js';
import { executeTreasuryStrategy } from '../scripts/treasury-autopilot.js';
import { generateTractionReport } from '../scripts/traction-metrics.js';

// Structured logger
const structuredLog = createLogger('autonomy-loop');

// ============================================================================
// CONFIGURATION
// ============================================================================

const CONFIG = {
  // Token
  get moltToken() {
    return getMoltTokenAddress();
  },
  // Treasury
  treasuryStrategy: getEnv('TREASURY_STRATEGY', 'balanced') as TreasuryStrategy,
  distributionPct: getEnvNumber('DISTRIBUTION_PCT', 50),
  // Thresholds
  minGasReserve: getEnvNumber('MIN_GAS_RESERVE', 0.01),
  feeClaimThreshold: getEnvNumber('FEE_CLAIM_THRESHOLD', 0.001),
  // Timing
  checkIntervalMs: getEnvNumber('CHECK_INTERVAL_MS', 300000), // 5 minutes
  // Features
  enableMetrics: getEnv('ENABLE_METRICS', 'false') === 'true',
  enableHealthServer: getEnv('ENABLE_HEALTH_SERVER', 'false') === 'true',
} as const;

// ============================================================================
// LOOP STATE
// ============================================================================

interface LoopState {
  cycleCount: number;
  lastCycleTime: Date | null;
  totalFeesClaimed: bigint;
  totalDistributed: bigint;
  lastTractionScore: number;
  consecutiveFailures: number;
}

const state: LoopState = {
  cycleCount: 0,
  lastCycleTime: null,
  totalFeesClaimed: 0n,
  totalDistributed: 0n,
  lastTractionScore: 0,
  consecutiveFailures: 0,
};

const MAX_CONSECUTIVE_FAILURES = 5;

// ============================================================================
// AUTONOMY CYCLE
// ============================================================================

/**
 * Run a single autonomy cycle.
 * Performs all maintenance tasks: check, claim, manage, track.
 */
async function runAutonomyCycle(): Promise<void> {
  state.cycleCount++;
  state.lastCycleTime = new Date();

  const account = getAccount();

  logSeparator('═');
  log('🔄', `AUTONOMY CYCLE ${state.cycleCount}`);
  logSeparator('═');

  // ──────────────────────────────────────────────────────────────────────────
  // Step 1: Gather Status
  // ──────────────────────────────────────────────────────────────────────────
  logSection('Step 1: Gather Status');

  const [balanceInfo, feeInfo] = await Promise.all([
    checkBalance(account.address, CONFIG.moltToken),
    checkFees(account.address, CONFIG.moltToken),
  ]);

  log('📊', `MON Balance: ${balanceInfo.monBalanceFormatted} MON`);
  log('📊', `WMON Balance: ${balanceInfo.wmonBalanceFormatted} WMON`);
  log('📊', `Token Balance: ${balanceInfo.tokenBalanceFormatted} ${balanceInfo.tokenSymbol}`);
  log('📊', `Claimable Fees: ${feeInfo.wmonFeesFormatted} WMON`);

  // Update metrics
  metricSetMonBalance(parseFloat(balanceInfo.monBalanceFormatted));
  metricSetTokenBalance(parseFloat(balanceInfo.tokenBalanceFormatted || '0'));

  // Check gas reserve
  const monBalance = parseFloat(balanceInfo.monBalanceFormatted);
  if (monBalance < CONFIG.minGasReserve) {
    throw new RecoverableError(
      `Low gas reserve: ${monBalance} MON < ${CONFIG.minGasReserve} MON minimum`
    );
  }

  // ──────────────────────────────────────────────────────────────────────────
  // Step 2: Claim Fees
  // ──────────────────────────────────────────────────────────────────────────
  logSection('Step 2: Fee Management');

  const wmonFeesFloat = parseFloat(feeInfo.wmonFeesFormatted);

  if (feeInfo.hasClaimable && wmonFeesFloat >= CONFIG.feeClaimThreshold) {
    log('💰', 'Claiming fees...');
    try {
      const claimResult = await claimFees(CONFIG.moltToken, { claimToken: false });
      state.totalFeesClaimed += claimResult.wmonClaimed;
      log('✅', `Claimed ${formatEther(claimResult.wmonClaimed)} WMON`);
    } catch (error) {
      if (isRecoverable(error)) {
        log('⚠️', `Fee claim skipped: ${error.message}`);
      } else {
        throw error;
      }
    }
  } else {
    log('ℹ️', `No fees to claim (threshold: ${CONFIG.feeClaimThreshold} WMON)`);
  }

  // ──────────────────────────────────────────────────────────────────────────
  // Step 3: Treasury Management
  // ──────────────────────────────────────────────────────────────────────────
  logSection('Step 3: Treasury Management');

  // Check if we have WMON to manage
  const updatedBalance = await checkBalance(account.address, CONFIG.moltToken);
  const wmonBalance = parseFloat(updatedBalance.wmonBalanceFormatted);

  if (wmonBalance > CONFIG.feeClaimThreshold) {
    log('🏦', `Executing ${CONFIG.treasuryStrategy} strategy...`);
    try {
      await executeTreasuryStrategy(
        CONFIG.treasuryStrategy,
        CONFIG.distributionPct,
        false // Not a dry run
      );
    } catch (error) {
      if (isRecoverable(error)) {
        log('⚠️', `Treasury management skipped: ${error.message}`);
      } else {
        throw error;
      }
    }
  } else {
    log('ℹ️', 'No treasury action needed');
  }

  // ──────────────────────────────────────────────────────────────────────────
  // Step 4: Traction Metrics
  // ──────────────────────────────────────────────────────────────────────────
  logSection('Step 4: Traction Metrics');

  try {
    const report = await generateTractionReport(CONFIG.moltToken);
    state.lastTractionScore = report.engagementScore.overall;

    log('📈', `Engagement Score: ${report.engagementScore.overall}/100`);
    log('👥', `Holders: ${report.communityMetrics.uniqueHolders}`);
    log('💎', `Market Cap: ${report.communityMetrics.marketCapMon} MON`);

    // Log highlights
    for (const highlight of report.highlights.slice(0, 3)) {
      console.log(`   ${highlight}`);
    }
  } catch (error) {
    log('⚠️', `Traction metrics skipped: ${error instanceof Error ? error.message : 'Unknown'}`);
  }

  // ──────────────────────────────────────────────────────────────────────────
  // Summary
  // ──────────────────────────────────────────────────────────────────────────
  console.log('\n' + '─'.repeat(60));
  log('📋', 'CYCLE SUMMARY');
  console.log(`   Cycles completed: ${state.cycleCount}`);
  console.log(`   Total fees claimed: ${formatEther(state.totalFeesClaimed)} WMON`);
  console.log(`   Traction score: ${state.lastTractionScore}/100`);
  console.log('─'.repeat(60));
}

// ============================================================================
// DAEMON MODE
// ============================================================================

let running = true;

// Graceful shutdown
process.on('SIGINT', () => {
  log('🛑', 'Received SIGINT, shutting down...');
  running = false;
});

process.on('SIGTERM', () => {
  log('🛑', 'Received SIGTERM, shutting down...');
  running = false;
});

/**
 * Run the autonomy daemon continuously.
 */
async function runDaemon(): Promise<void> {
  console.log('\n' + '═'.repeat(60));
  console.log('  MOLT AGENT - AUTONOMY DAEMON');
  console.log('  Self-Sustaining Community Growth Engine');
  console.log('═'.repeat(60));

  console.log(`\n🪙 Token: ${CONFIG.moltToken}`);
  console.log(`🏦 Strategy: ${CONFIG.treasuryStrategy}`);
  console.log(`⏰ Interval: ${CONFIG.checkIntervalMs / 1000}s`);
  console.log('\nPress Ctrl+C to stop\n');

  // Start health server if enabled
  if (CONFIG.enableHealthServer) {
    setHealthDataProvider(() => ({
      cycleCount: state.cycleCount,
      lastCycleTime: state.lastCycleTime?.toISOString() ?? null,
      totalFeesClaimed: formatEther(state.totalFeesClaimed),
      tractionScore: state.lastTractionScore,
      consecutiveFailures: state.consecutiveFailures,
    }));
    startHealthServer();
  }

  while (running) {
    const cycleStart = Date.now();
    metricCycleStarted();

    try {
      await runAutonomyCycle();
      const duration = Date.now() - cycleStart;
      metricCycleCompleted(duration);
      state.consecutiveFailures = 0;
    } catch (error) {
      metricCycleFailed(error instanceof Error ? error.message : 'Unknown');
      state.consecutiveFailures++;

      if (isRecoverable(error)) {
        log('⚠️', `Recoverable error: ${error.message}`);
      } else {
        log('❌', `Cycle error (${state.consecutiveFailures}/${MAX_CONSECUTIVE_FAILURES}): ${error}`);
      }

      if (state.consecutiveFailures >= MAX_CONSECUTIVE_FAILURES) {
        log('🛑', 'Too many consecutive failures, stopping daemon');
        process.exit(1);
      }
    }

    if (!running) break;

    // Wait for next cycle
    const cycleDuration = Date.now() - cycleStart;
    const remainingWait = Math.max(0, CONFIG.checkIntervalMs - cycleDuration);

    if (remainingWait > 0) {
      log('⏰', `Next cycle in ${(remainingWait / 1000).toFixed(0)}s...`);
      await new Promise((resolve) => setTimeout(resolve, remainingWait));
    }
  }

  // Cleanup
  await stopHealthServer();
  log('👋', 'Daemon stopped gracefully');
}

/**
 * Run a single cycle (non-daemon mode).
 */
async function runOnce(): Promise<void> {
  console.log('\n' + '═'.repeat(60));
  console.log('  MOLT AGENT - SINGLE CYCLE');
  console.log('═'.repeat(60));

  await runAutonomyCycle();

  console.log('\n✅ Single cycle complete');
  console.log('   Run with --daemon for continuous operation');
}

// ============================================================================
// CLI
// ============================================================================

const CLI_CONFIG: CliConfig = {
  name: 'autonomy-loop',
  description: 'The Molt Agent autonomy stack - earn, claim, manage, track, repeat.',
  usage: 'npx tsx src/daemon/autonomy-loop.ts [options]',
  options: [
    { name: 'daemon', short: 'd', description: 'Run continuously with automatic cycles' },
    { name: 'interval', short: 'i', description: 'Cycle interval in seconds (daemon mode)' },
    { name: 'strategy', short: 's', description: 'Treasury strategy override' },
  ],
  examples: [
    'npx tsx src/daemon/autonomy-loop.ts           # Single cycle',
    'npx tsx src/daemon/autonomy-loop.ts --daemon  # Continuous operation',
    'npx tsx src/daemon/autonomy-loop.ts -d -i 60  # Daemon with 60s intervals',
  ],
};

async function main(): Promise<void> {
  const args = parseArgs();

  if (wantsHelp(args)) {
    printHelp(CLI_CONFIG);
    process.exit(0);
  }

  // Validate environment
  requireEnv('PRIVATE_KEY');

  const daemonMode = args.daemon === true || args.d === true;

  // Override interval if provided
  if (args.interval || args.i) {
    const seconds = parseInt(String(args.interval || args.i), 10);
    if (!isNaN(seconds) && seconds > 0) {
      (CONFIG as { checkIntervalMs: number }).checkIntervalMs = seconds * 1000;
    }
  }

  if (daemonMode) {
    await runDaemon();
  } else {
    await runOnce();
  }
}

main().catch((error) => {
  log('❌', `Fatal error: ${error.message}`);
  structuredLog.error({ error }, 'Fatal error');
  process.exit(1);
});

export { runAutonomyCycle, state as loopState, CONFIG };
