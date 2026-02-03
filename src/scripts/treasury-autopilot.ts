/**
 * treasury-autopilot.ts
 *
 * Automated treasury management with configurable strategies.
 * Key differentiator: agents managing funds autonomously.
 *
 * Strategies:
 * - accumulate: Hold all fees in treasury
 * - distribute: Distribute all fees to holders
 * - burn: Burn fees by sending to dead address
 * - balanced: Mix of accumulate + distribute
 *
 * Usage:
 *   npx tsx src/scripts/treasury-autopilot.ts --strategy balanced
 *   npx tsx src/scripts/treasury-autopilot.ts --strategy distribute --pct 75
 *   npx tsx src/scripts/treasury-autopilot.ts --status
 *
 * @module scripts/treasury-autopilot
 */

import 'dotenv/config';
import { formatEther, type Address } from 'viem';
import {
  getPublicClient,
  getWalletClient,
  getAccount,
  getMoltTokenAddress,
  WMON,
  WMON_ABI,
  ERC20_ABI,
  validatePercentage,
  withRetry,
  getEnv,
  getEnvNumber,
  getTxUrl,
  parseArgs,
  wantsHelp,
  printHelp,
  log,
  logSeparator,
  TreasuryConfigSchema,
  type TreasuryStrategy,
  type TreasuryConfig,
  type CliConfig,
} from '../lib/index.js';
import { checkFees, claimFees } from './claim-fees.js';
import { distributeRewards } from './distribute.js';

// Dead address for burns
const DEAD_ADDRESS: Address = '0x000000000000000000000000000000000000dEaD';

/**
 * Treasury status.
 */
export interface TreasuryStatus {
  walletAddress: Address;
  monBalance: bigint;
  monBalanceFormatted: string;
  wmonBalance: bigint;
  wmonBalanceFormatted: string;
  tokenBalance: bigint;
  tokenBalanceFormatted: string;
  claimableFees: {
    wmon: bigint;
    wmonFormatted: string;
    token: bigint;
    tokenFormatted: string;
  };
  config: TreasuryConfig;
}

/**
 * Get treasury status.
 *
 * @returns Treasury status
 */
export async function getTreasuryStatus(): Promise<TreasuryStatus> {
  const account = getAccount();
  const publicClient = getPublicClient();
  const tokenAddress = getMoltTokenAddress();

  // Fetch balances in parallel
  const [monBalance, wmonBalance, tokenBalance, feeInfo] = await Promise.all([
    withRetry(() => publicClient.getBalance({ address: account.address })),
    withRetry(() =>
      publicClient.readContract({
        address: WMON,
        abi: WMON_ABI,
        functionName: 'balanceOf',
        args: [account.address],
      })
    ),
    withRetry(() =>
      publicClient.readContract({
        address: tokenAddress,
        abi: ERC20_ABI,
        functionName: 'balanceOf',
        args: [account.address],
      })
    ),
    checkFees(account.address, tokenAddress),
  ]);

  // Load config from environment
  const config = TreasuryConfigSchema.parse({
    strategy: getEnv('TREASURY_STRATEGY', 'balanced'),
    distributionPct: getEnvNumber('DISTRIBUTION_PCT', 50),
    minClaimThreshold: getEnv('FEE_CLAIM_THRESHOLD', '0.001'),
    topHoldersCount: getEnvNumber('TOP_HOLDERS_COUNT', 10),
  });

  return {
    walletAddress: account.address,
    monBalance,
    monBalanceFormatted: formatEther(monBalance),
    wmonBalance,
    wmonBalanceFormatted: formatEther(wmonBalance),
    tokenBalance,
    tokenBalanceFormatted: formatEther(tokenBalance),
    claimableFees: {
      wmon: feeInfo.wmonFees,
      wmonFormatted: feeInfo.wmonFeesFormatted,
      token: feeInfo.tokenFees,
      tokenFormatted: feeInfo.tokenFeesFormatted,
    },
    config,
  };
}

/**
 * Execute treasury strategy.
 *
 * @param strategy - Strategy to execute
 * @param distributionPct - Percentage to distribute (for balanced strategy)
 * @param dryRun - If true, only simulate
 */
export async function executeTreasuryStrategy(
  strategy: TreasuryStrategy,
  distributionPct = 50,
  dryRun = false
): Promise<void> {
  const account = getAccount();
  const publicClient = getPublicClient();
  const walletClient = getWalletClient();
  const tokenAddress = getMoltTokenAddress();

  logSeparator();
  log('🏦', `TREASURY AUTOPILOT - ${strategy.toUpperCase()}`);
  logSeparator();

  console.log(`\n🔐 Wallet: ${account.address}`);
  console.log(`📋 Strategy: ${strategy}`);
  if (strategy === 'balanced' || strategy === 'distribute') {
    console.log(`📊 Distribution: ${distributionPct}%`);
  }
  console.log('');

  // Step 1: Claim any available fees
  log('📌', 'Step 1: Claim Fees');
  const feeInfo = await checkFees(account.address, tokenAddress);

  if (!feeInfo.hasClaimable) {
    log('ℹ️', 'No fees to claim');
  } else if (dryRun) {
    log('🔍', `DRY RUN - Would claim ${feeInfo.wmonFeesFormatted} WMON`);
  } else {
    await claimFees(tokenAddress, { claimToken: true });
  }

  // Get current WMON balance after claiming
  const wmonBalance = await publicClient.readContract({
    address: WMON,
    abi: WMON_ABI,
    functionName: 'balanceOf',
    args: [account.address],
  });

  if (wmonBalance === 0n) {
    log('ℹ️', 'No WMON in treasury to manage');
    return;
  }

  console.log(`\n💰 Treasury WMON: ${formatEther(wmonBalance)}\n`);

  // Step 2: Execute strategy
  log('📌', 'Step 2: Execute Strategy');

  switch (strategy) {
    case 'accumulate':
      log('✅', 'Holding all funds in treasury');
      console.log(`   Current balance: ${formatEther(wmonBalance)} WMON`);
      break;

    case 'distribute': {
      // Distribute all WMON to holders
      log('📤', 'Distributing all WMON to holders...');
      
      // Unwrap WMON to MON for distribution
      if (!dryRun) {
        const unwrapTx = await withRetry(async () => {
          const { request } = await publicClient.simulateContract({
            address: WMON,
            abi: WMON_ABI,
            functionName: 'withdraw',
            args: [wmonBalance],
            account: account.address,
          });
          return walletClient.writeContract(request);
        });
        await publicClient.waitForTransactionReceipt({ hash: unwrapTx });
        log('✅', 'Unwrapped WMON to MON');
      }

      await distributeRewards(tokenAddress, wmonBalance, 10, dryRun);
      break;
    }

    case 'burn': {
      // Send WMON to dead address
      log('🔥', 'Burning WMON...');

      if (dryRun) {
        log('🔍', `DRY RUN - Would burn ${formatEther(wmonBalance)} WMON`);
      } else {
        const burnTx = await withRetry(async () => {
          const { request } = await publicClient.simulateContract({
            address: WMON,
            abi: WMON_ABI,
            functionName: 'transfer',
            args: [DEAD_ADDRESS, wmonBalance],
            account: account.address,
          });
          return walletClient.writeContract(request);
        });

        console.log(`   TX: ${getTxUrl(burnTx)}`);
        await publicClient.waitForTransactionReceipt({ hash: burnTx });
        log('✅', `Burned ${formatEther(wmonBalance)} WMON`);
      }
      break;
    }

    case 'balanced': {
      // Split between accumulate and distribute
      const distributeAmount = (wmonBalance * BigInt(distributionPct)) / 100n;
      const accumulateAmount = wmonBalance - distributeAmount;

      log('📊', 'Balanced strategy:');
      console.log(`   Accumulate: ${formatEther(accumulateAmount)} WMON (${100 - distributionPct}%)`);
      console.log(`   Distribute: ${formatEther(distributeAmount)} WMON (${distributionPct}%)`);

      if (distributeAmount > 0n) {
        console.log('');
        
        // Unwrap distribution portion
        if (!dryRun) {
          const unwrapTx = await withRetry(async () => {
            const { request } = await publicClient.simulateContract({
              address: WMON,
              abi: WMON_ABI,
              functionName: 'withdraw',
              args: [distributeAmount],
              account: account.address,
            });
            return walletClient.writeContract(request);
          });
          await publicClient.waitForTransactionReceipt({ hash: unwrapTx });
        }

        await distributeRewards(tokenAddress, distributeAmount, 10, dryRun);
      }
      break;
    }
  }

  console.log('\n🎉 Treasury management complete!');
}

/**
 * Print treasury status.
 */
function printStatus(status: TreasuryStatus): void {
  logSeparator();
  log('🏦', 'TREASURY STATUS');
  logSeparator();

  console.log(`\n🔐 Wallet: ${status.walletAddress}\n`);

  console.log('💰 BALANCES:');
  console.log(`   MON:   ${status.monBalanceFormatted}`);
  console.log(`   WMON:  ${status.wmonBalanceFormatted}`);
  console.log(`   Token: ${status.tokenBalanceFormatted}`);

  console.log('\n📊 CLAIMABLE FEES:');
  console.log(`   WMON:  ${status.claimableFees.wmonFormatted}`);
  console.log(`   Token: ${status.claimableFees.tokenFormatted}`);

  console.log('\n⚙️ CONFIG:');
  console.log(`   Strategy:      ${status.config.strategy}`);
  console.log(`   Distribution:  ${status.config.distributionPct}%`);
  console.log(`   Top Holders:   ${status.config.topHoldersCount}`);
  console.log(`   Min Threshold: ${status.config.minClaimThreshold} WMON`);

  console.log('');
}

// ============================================================================
// CLI
// ============================================================================

const CLI_CONFIG: CliConfig = {
  name: 'treasury-autopilot',
  description: 'Automated treasury management with configurable strategies.',
  usage: 'npx tsx src/scripts/treasury-autopilot.ts [options]',
  options: [
    { name: 'status', description: 'Show treasury status' },
    {
      name: 'strategy',
      short: 's',
      description: 'Strategy: accumulate, distribute, burn, balanced',
      default: 'balanced',
    },
    { name: 'pct', short: 'p', description: 'Distribution percentage (for balanced)', default: '50' },
    { name: 'dry-run', description: 'Simulate without executing' },
    { name: 'json', description: 'Output as JSON' },
  ],
  examples: [
    'npx tsx src/scripts/treasury-autopilot.ts --status',
    'npx tsx src/scripts/treasury-autopilot.ts --strategy balanced',
    'npx tsx src/scripts/treasury-autopilot.ts --strategy distribute --pct 75',
    'npx tsx src/scripts/treasury-autopilot.ts --dry-run',
  ],
};

async function main(): Promise<void> {
  const args = parseArgs();

  if (wantsHelp(args)) {
    printHelp(CLI_CONFIG);
    process.exit(0);
  }

  // Status mode
  if (args.status) {
    const status = await getTreasuryStatus();
    if (args.json) {
      console.log(
        JSON.stringify(
          status,
          (_, v) => (typeof v === 'bigint' ? v.toString() : v),
          2
        )
      );
    } else {
      printStatus(status);
    }
    return;
  }

  // Strategy mode
  const strategyStr = (args.strategy as string) || (args.s as string) || 'balanced';
  const strategy = strategyStr as TreasuryStrategy;

  const pctStr = (args.pct as string) || (args.p as string) || '50';
  const distributionPct = validatePercentage(parseInt(pctStr, 10), 'distribution percentage');

  const dryRun = args['dry-run'] === true;

  await executeTreasuryStrategy(strategy, distributionPct, dryRun);
}

// Run if main module
const isMainModule = process.argv[1]?.includes('treasury-autopilot');
if (isMainModule) {
  main().catch((err) => {
    console.error('❌ Error:', err.message);
    process.exit(1);
  });
}
