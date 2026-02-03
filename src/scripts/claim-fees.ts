/**
 * claim-fees.ts
 *
 * Claim accumulated trading fees from nad.fun tokens.
 * Part of the agent autonomy loop - converting trading activity into funds.
 *
 * Usage:
 *   npx tsx src/scripts/claim-fees.ts
 *   npx tsx src/scripts/claim-fees.ts --dry-run
 *   npx tsx src/scripts/claim-fees.ts --token 0x...
 *
 * @module scripts/claim-fees
 */

import 'dotenv/config';
import { formatEther, type Address } from 'viem';
import {
  getPublicClient,
  getWalletClient,
  getAccount,
  getMoltTokenAddress,
  NAD_FEE_COLLECTOR,
  NAD_FEE_COLLECTOR_ABI,
  WMON,
  validateAddress,
  withRetry,
  getTxUrl,
  getEnvNumber,
  parseArgs,
  wantsHelp,
  printHelp,
  log,
  logSeparator,
  metricFeesClaimed,
  type CliConfig,
} from '../lib/index.js';

/**
 * Fee information for a token.
 */
export interface FeeInfo {
  /** Token address */
  tokenAddress: Address;
  /** Claimable MON fees (native) */
  monFees: bigint;
  /** Formatted MON fees */
  monFeesFormatted: string;
  /** Claimable WMON fees */
  wmonFees: bigint;
  /** Formatted WMON fees */
  wmonFeesFormatted: string;
  /** Claimable token fees */
  tokenFees: bigint;
  /** Formatted token fees */
  tokenFeesFormatted: string;
  /** Whether any fees are claimable */
  hasClaimable: boolean;
}

/**
 * Result of claiming fees.
 */
export interface ClaimResult {
  /** Token address */
  tokenAddress: Address;
  /** MON claimed */
  monClaimed: bigint;
  /** WMON claimed */
  wmonClaimed: bigint;
  /** Token claimed */
  tokenClaimed: bigint;
  /** Transaction hash for MON/WMON claim */
  claimTxHash?: string;
  /** Transaction hash for token claim */
  tokenClaimTxHash?: string;
}

/**
 * Check claimable fees for a token.
 *
 * @param recipient - Address to check fees for
 * @param tokenAddress - Token to check fees for
 * @returns Fee information
 */
export async function checkFees(recipient: Address, tokenAddress: Address): Promise<FeeInfo> {
  const publicClient = getPublicClient();

  // Check claimable fees for WMON and token
  const [wmonFees, tokenFees] = await Promise.all([
    withRetry(() =>
      publicClient.readContract({
        address: NAD_FEE_COLLECTOR,
        abi: NAD_FEE_COLLECTOR_ABI,
        functionName: 'claimableFees',
        args: [recipient, WMON],
      })
    ),
    withRetry(() =>
      publicClient.readContract({
        address: NAD_FEE_COLLECTOR,
        abi: NAD_FEE_COLLECTOR_ABI,
        functionName: 'claimableFees',
        args: [recipient, tokenAddress],
      })
    ),
  ]);

  return {
    tokenAddress,
    monFees: 0n, // nad.fun may use WMON instead of native MON
    monFeesFormatted: '0',
    wmonFees,
    wmonFeesFormatted: formatEther(wmonFees),
    tokenFees,
    tokenFeesFormatted: formatEther(tokenFees),
    hasClaimable: wmonFees > 0n || tokenFees > 0n,
  };
}

/**
 * Claim accumulated trading fees.
 *
 * @param tokenAddress - Token to claim fees for
 * @param options.claimToken - Also claim token fees (not just WMON)
 * @param options.dryRun - Simulate without executing
 * @returns Claim result
 *
 * @example
 * const result = await claimFees('0x...', { dryRun: true });
 * console.log(`Would claim ${result.wmonClaimed} WMON`);
 */
export async function claimFees(
  tokenAddress: Address,
  options: {
    claimToken?: boolean;
    dryRun?: boolean;
  } = {}
): Promise<ClaimResult> {
  const { claimToken = false, dryRun = false } = options;

  const account = getAccount();
  const publicClient = getPublicClient();
  const walletClient = getWalletClient();

  logSeparator();
  log('💰', 'NAD.FUN FEE CLAIMER');
  logSeparator();

  console.log(`\n🔐 Wallet: ${account.address}`);
  console.log(`🪙 Token:  ${tokenAddress}\n`);

  // Check current fees
  const feeInfo = await checkFees(account.address, tokenAddress);

  console.log('📊 Fees Available:');
  console.log(`   WMON:  ${feeInfo.wmonFeesFormatted} WMON`);
  console.log(`   Token: ${feeInfo.tokenFeesFormatted} tokens\n`);

  const result: ClaimResult = {
    tokenAddress,
    monClaimed: 0n,
    wmonClaimed: 0n,
    tokenClaimed: 0n,
  };

  if (!feeInfo.hasClaimable) {
    log('ℹ️', 'No fees to claim');
    return result;
  }

  // Check minimum threshold
  const minThreshold = getEnvNumber('FEE_CLAIM_THRESHOLD', 0.001);
  const wmonFeesFloat = parseFloat(feeInfo.wmonFeesFormatted);

  if (wmonFeesFloat < minThreshold && !claimToken) {
    log('ℹ️', `Fees below threshold (${minThreshold} WMON), skipping`);
    return result;
  }

  if (dryRun) {
    log('🔍', 'DRY RUN - Would claim:');
    if (feeInfo.wmonFees > 0n) {
      console.log(`   ✓ ${feeInfo.wmonFeesFormatted} WMON`);
    }
    if (claimToken && feeInfo.tokenFees > 0n) {
      console.log(`   ✓ ${feeInfo.tokenFeesFormatted} tokens`);
    }
    return result;
  }

  // Check gas balance
  const balance = await publicClient.getBalance({ address: account.address });
  const gasPrice = await publicClient.getGasPrice();
  const estimatedGas = 100000n; // Conservative estimate
  const estimatedCost = estimatedGas * gasPrice;

  if (balance < estimatedCost * 2n) {
    throw new Error(
      `Insufficient MON for gas. Need ~${formatEther(estimatedCost * 2n)} MON, have ${formatEther(balance)} MON`
    );
  }

  // Claim WMON fees
  if (feeInfo.wmonFees > 0n) {
    log('📤', 'Claiming WMON fees...');

    const txHash = await withRetry(
      async () => {
        const { request } = await publicClient.simulateContract({
          address: NAD_FEE_COLLECTOR,
          abi: NAD_FEE_COLLECTOR_ABI,
          functionName: 'claim',
          args: [account.address, WMON],
          account: account.address,
        });

        return walletClient.writeContract(request);
      },
      {
        retries: 2,
        onRetry: (err, attempt) => console.log(`   Retry ${attempt}: ${err.message}`),
      }
    );

    console.log(`   TX: ${getTxUrl(txHash)}`);

    await publicClient.waitForTransactionReceipt({
      hash: txHash,
      confirmations: 1,
      pollingInterval: 2000,
    });

    log('✅', `Claimed ${feeInfo.wmonFeesFormatted} WMON!`);

    result.wmonClaimed = feeInfo.wmonFees;
    result.claimTxHash = txHash;

    // Track metric
    metricFeesClaimed(parseFloat(feeInfo.wmonFeesFormatted));
  }

  // Optionally claim token fees
  if (claimToken && feeInfo.tokenFees > 0n) {
    log('📤', 'Claiming token fees...');

    const txHash = await withRetry(
      async () => {
        const { request } = await publicClient.simulateContract({
          address: NAD_FEE_COLLECTOR,
          abi: NAD_FEE_COLLECTOR_ABI,
          functionName: 'claim',
          args: [account.address, tokenAddress],
          account: account.address,
        });

        return walletClient.writeContract(request);
      },
      { retries: 2 }
    );

    console.log(`   TX: ${getTxUrl(txHash)}`);

    await publicClient.waitForTransactionReceipt({ hash: txHash });
    log('✅', `Claimed ${feeInfo.tokenFeesFormatted} tokens!`);

    result.tokenClaimed = feeInfo.tokenFees;
    result.tokenClaimTxHash = txHash;
  }

  console.log('\n🎉 Fee claiming complete!');
  console.log('   WMON now available for:');
  console.log('   - Gas for transactions');
  console.log('   - Swapping to other assets');
  console.log('   - Distributing to holders');

  return result;
}

// ============================================================================
// CLI
// ============================================================================

const CLI_CONFIG: CliConfig = {
  name: 'claim-fees',
  description: 'Claim accumulated trading fees from nad.fun tokens.',
  usage: 'npx tsx src/scripts/claim-fees.ts [options]',
  options: [
    { name: 'token', short: 't', description: 'Token address (defaults to MOLT_TOKEN_ADDRESS)' },
    { name: 'claim-token', description: 'Also claim token fees (not just WMON)' },
    { name: 'dry-run', description: 'Simulate without executing transactions' },
    { name: 'json', description: 'Output as JSON' },
  ],
  examples: [
    'npx tsx src/scripts/claim-fees.ts',
    'npx tsx src/scripts/claim-fees.ts --dry-run',
    'npx tsx src/scripts/claim-fees.ts --token 0x... --claim-token',
  ],
};

async function main(): Promise<void> {
  const args = parseArgs();

  if (wantsHelp(args)) {
    printHelp(CLI_CONFIG);
    process.exit(0);
  }

  // Get token address
  const tokenArg = (args.token as string) || (args.t as string);
  const tokenAddress = tokenArg
    ? validateAddress(tokenArg, 'token')
    : getMoltTokenAddress();

  const claimToken = args['claim-token'] === true;
  const dryRun = args['dry-run'] === true;

  const result = await claimFees(tokenAddress, { claimToken, dryRun });

  if (args.json) {
    console.log(
      JSON.stringify(result, (_, v) => (typeof v === 'bigint' ? v.toString() : v), 2)
    );
  }
}

// Run if main module
const isMainModule = process.argv[1]?.includes('claim-fees');
if (isMainModule) {
  main().catch((err) => {
    console.error('❌ Error:', err.message);
    process.exit(1);
  });
}
