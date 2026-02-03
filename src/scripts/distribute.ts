/**
 * distribute.ts
 *
 * Distribute rewards to top token holders.
 * Key differentiator: automated community reward distribution.
 *
 * Usage:
 *   npx tsx src/scripts/distribute.ts --amount 0.1
 *   npx tsx src/scripts/distribute.ts --amount 0.5 --top 20
 *   npx tsx src/scripts/distribute.ts --dry-run
 *
 * @module scripts/distribute
 */

import 'dotenv/config';
import { formatEther, parseEther, type Address } from 'viem';
import {
  getPublicClient,
  getWalletClient,
  getAccount,
  getMoltTokenAddress,
  WMON,
  WMON_ABI,
  validateAddress,
  validateAmount,
  parseArgs,
  wantsHelp,
  printHelp,
  log,
  logSeparator,
  metricDistribution,
  type CliConfig,
} from '../lib/index.js';

/**
 * Holder information with balance.
 */
export interface HolderInfo {
  address: Address;
  balance: bigint;
  balanceFormatted: string;
  percentage: number;
}

/**
 * Distribution plan.
 */
export interface DistributionPlan {
  totalAmount: bigint;
  totalAmountFormatted: string;
  holders: Array<{
    address: Address;
    balance: bigint;
    share: number;
    reward: bigint;
    rewardFormatted: string;
  }>;
}

/**
 * Distribution result.
 */
export interface DistributionResult {
  plan: DistributionPlan;
  txHashes: string[];
  totalDistributed: bigint;
  totalGasUsed: bigint;
}

/**
 * Get top token holders.
 * NOTE: In production, this would query an indexer or subgraph.
 * For now, we simulate with placeholder logic.
 *
 * @param tokenAddress - Token to get holders for
 * @param count - Number of top holders to return
 * @returns Array of holder info
 */
export async function getTopHolders(
  _tokenAddress: Address,
  _count: number
): Promise<HolderInfo[]> {
  // In production, this would query an indexer/subgraph for actual holders
  // e.g., query subgraph for token holders sorted by balance

  // TODO: In production, query an indexer/subgraph for actual holders
  // For MVP, we'll need to implement holder tracking via Transfer events
  // or integrate with an existing indexer

  log('⚠️', 'Note: Holder discovery requires indexer integration');
  log('ℹ️', 'Returning placeholder data for demonstration');

  // Placeholder: return empty array (real impl would query indexer)
  const holders: HolderInfo[] = [];

  // In production:
  // 1. Query subgraph: `query { token(id: "${tokenAddress}") { holders(first: ${count}, orderBy: balance, orderDirection: desc) { id balance } } }`
  // 2. Or query indexer API
  // 3. Or scan Transfer events (expensive but works)

  return holders;
}

/**
 * Create a distribution plan based on holder balances.
 * Rewards are proportional to token holdings.
 *
 * @param holders - Array of holder info
 * @param totalAmount - Total amount to distribute
 * @returns Distribution plan
 */
export function createDistributionPlan(
  holders: HolderInfo[],
  totalAmount: bigint
): DistributionPlan {
  // Calculate total balance of all holders in the distribution
  const totalBalance = holders.reduce((sum, h) => sum + h.balance, 0n);

  if (totalBalance === 0n) {
    return {
      totalAmount,
      totalAmountFormatted: formatEther(totalAmount),
      holders: [],
    };
  }

  // Calculate proportional rewards
  const holdersWithRewards = holders.map((h) => {
    const share = Number(h.balance) / Number(totalBalance);
    const reward = (totalAmount * h.balance) / totalBalance;

    return {
      address: h.address,
      balance: h.balance,
      share,
      reward,
      rewardFormatted: formatEther(reward),
    };
  });

  return {
    totalAmount,
    totalAmountFormatted: formatEther(totalAmount),
    holders: holdersWithRewards,
  };
}

/**
 * Execute distribution to holders.
 *
 * @param plan - Distribution plan to execute
 * @param useWmon - Send as WMON instead of native MON
 * @param dryRun - If true, only simulate
 * @returns Distribution result
 */
export async function executeDistribution(
  plan: DistributionPlan,
  useWmon = false,
  dryRun = false
): Promise<DistributionResult> {
  const account = getAccount();
  const publicClient = getPublicClient();
  const walletClient = getWalletClient();

  const result: DistributionResult = {
    plan,
    txHashes: [],
    totalDistributed: 0n,
    totalGasUsed: 0n,
  };

  if (plan.holders.length === 0) {
    log('ℹ️', 'No holders to distribute to');
    return result;
  }

  // Check balance
  const balance = await publicClient.getBalance({ address: account.address });
  const gasPrice = await publicClient.getGasPrice();
  const estimatedGasPerTx = 21000n;
  const totalGasNeeded = estimatedGasPerTx * BigInt(plan.holders.length) * gasPrice;

  if (balance < plan.totalAmount + totalGasNeeded) {
    throw new Error(
      `Insufficient balance. Need ${formatEther(plan.totalAmount + totalGasNeeded)} MON, have ${formatEther(balance)} MON`
    );
  }

  log('📋', `Distribution Plan (${plan.holders.length} recipients):`);
  for (const holder of plan.holders) {
    console.log(
      `   ${holder.address.slice(0, 10)}... → ${holder.rewardFormatted} MON (${(holder.share * 100).toFixed(2)}%)`
    );
  }
  console.log('');

  if (dryRun) {
    log('🔍', 'DRY RUN - Would distribute:');
    console.log(`   Total: ${plan.totalAmountFormatted} MON to ${plan.holders.length} holders`);
    return result;
  }

  log('📤', 'Executing distribution...');

  // Send to each holder
  for (const holder of plan.holders) {
    if (holder.reward === 0n) continue;

    try {
      let txHash: `0x${string}`;

      if (useWmon) {
        // Send WMON
        const { request } = await publicClient.simulateContract({
          address: WMON,
          abi: WMON_ABI,
          functionName: 'transfer',
          args: [holder.address, holder.reward],
          account: account.address,
        });
        txHash = await walletClient.writeContract(request);
      } else {
        // Send native MON
        txHash = await walletClient.sendTransaction({
          to: holder.address,
          value: holder.reward,
          account: account,
          chain: null,
        });
      }

      const receipt = await publicClient.waitForTransactionReceipt({ hash: txHash });

      result.txHashes.push(txHash);
      result.totalDistributed += holder.reward;
      result.totalGasUsed += receipt.gasUsed;

      console.log(`   ✅ ${holder.address.slice(0, 10)}... → ${holder.rewardFormatted} MON`);
    } catch (error) {
      console.log(
        `   ❌ ${holder.address.slice(0, 10)}... failed: ${error instanceof Error ? error.message : 'Unknown'}`
      );
    }
  }

  log('✅', `Distribution complete!`);
  console.log(`   Distributed: ${formatEther(result.totalDistributed)} MON`);
  console.log(`   Gas used: ${result.totalGasUsed}`);

  metricDistribution();

  return result;
}

/**
 * Full distribution flow: get holders, create plan, execute.
 *
 * @param tokenAddress - Token to distribute rewards for
 * @param amount - Amount of MON to distribute
 * @param topCount - Number of top holders to include
 * @param dryRun - If true, only simulate
 * @returns Distribution result
 */
export async function distributeRewards(
  tokenAddress: Address,
  amount: bigint,
  topCount = 10,
  dryRun = false
): Promise<DistributionResult> {
  logSeparator();
  log('🎁', 'REWARD DISTRIBUTION');
  logSeparator();

  console.log(`\n🪙 Token: ${tokenAddress}`);
  console.log(`💰 Amount: ${formatEther(amount)} MON`);
  console.log(`👥 Top ${topCount} holders\n`);

  // Get top holders
  log('🔍', 'Fetching top holders...');
  const holders = await getTopHolders(tokenAddress, topCount);

  if (holders.length === 0) {
    log('⚠️', 'No holders found. Implement indexer integration for production.');
    return {
      plan: {
        totalAmount: amount,
        totalAmountFormatted: formatEther(amount),
        holders: [],
      },
      txHashes: [],
      totalDistributed: 0n,
      totalGasUsed: 0n,
    };
  }

  // Create plan
  const plan = createDistributionPlan(holders, amount);

  // Execute
  return executeDistribution(plan, false, dryRun);
}

// ============================================================================
// CLI
// ============================================================================

const CLI_CONFIG: CliConfig = {
  name: 'distribute',
  description: 'Distribute rewards to top token holders.',
  usage: 'npx tsx src/scripts/distribute.ts --amount <mon> [options]',
  options: [
    { name: 'token', short: 't', description: 'Token address (defaults to MOLT_TOKEN_ADDRESS)' },
    { name: 'amount', short: 'a', description: 'Amount of MON to distribute', required: true },
    { name: 'top', description: 'Number of top holders to include', default: '10' },
    { name: 'wmon', description: 'Send as WMON instead of native MON' },
    { name: 'dry-run', description: 'Simulate without executing' },
    { name: 'json', description: 'Output as JSON' },
  ],
  examples: [
    'npx tsx src/scripts/distribute.ts --amount 0.1',
    'npx tsx src/scripts/distribute.ts --amount 1 --top 20',
    'npx tsx src/scripts/distribute.ts --amount 0.5 --dry-run',
  ],
};

async function main(): Promise<void> {
  const args = parseArgs();

  if (wantsHelp(args)) {
    printHelp(CLI_CONFIG);
    process.exit(0);
  }

  // Parse arguments
  const tokenArg = (args.token as string) || (args.t as string);
  const tokenAddress = tokenArg
    ? validateAddress(tokenArg, 'token')
    : getMoltTokenAddress();

  const amountStr = (args.amount as string) || (args.a as string);
  const amount = validateAmount(amountStr, 'amount');
  const amountWei = parseEther(amount.toString());

  const topCount = parseInt((args.top as string) || '10', 10);
  const dryRun = args['dry-run'] === true;

  const result = await distributeRewards(tokenAddress, amountWei, topCount, dryRun);

  if (args.json) {
    console.log(
      JSON.stringify(
        result,
        (_, v) => (typeof v === 'bigint' ? v.toString() : v),
        2
      )
    );
  }
}

// Run if main module
const isMainModule = process.argv[1]?.includes('distribute');
if (isMainModule) {
  main().catch((err) => {
    console.error('❌ Error:', err.message);
    process.exit(1);
  });
}
