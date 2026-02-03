/**
 * check-balance.ts
 *
 * Check MON and token balances for the agent wallet.
 * Part of the autonomy stack - know your resources before acting.
 *
 * Usage:
 *   npx tsx src/scripts/check-balance.ts
 *   npx tsx src/scripts/check-balance.ts --wallet 0x...
 *   npx tsx src/scripts/check-balance.ts --token 0x...
 *
 * @module scripts/check-balance
 */

import 'dotenv/config';
import { formatEther, type Address } from 'viem';
import {
  getPublicClient,
  getAccount,
  getMoltTokenAddress,
  ERC20_ABI,
  WMON,
  validateAddress,
  withRetry,
  getMonPrice,
  parseArgs,
  wantsHelp,
  printHelp,
  log,
  logSeparator,
  type CliConfig,
} from '../lib/index.js';

/**
 * Balance information for the wallet.
 */
export interface BalanceInfo {
  /** Wallet address */
  wallet: Address;
  /** Native MON balance in wei */
  monBalance: bigint;
  /** Formatted MON balance */
  monBalanceFormatted: string;
  /** MON balance in USD */
  monBalanceUsd: number;
  /** WMON balance in wei */
  wmonBalance: bigint;
  /** Formatted WMON balance */
  wmonBalanceFormatted: string;
  /** Token balance in wei (if token specified) */
  tokenBalance?: bigint;
  /** Formatted token balance */
  tokenBalanceFormatted?: string;
  /** Token symbol */
  tokenSymbol?: string;
  /** Timestamp */
  timestamp: number;
}

/**
 * Check balances for a wallet.
 *
 * @param wallet - Wallet address to check (defaults to agent wallet)
 * @param tokenAddress - Optional token address to check
 * @returns Balance information
 *
 * @example
 * const info = await checkBalance();
 * console.log(`MON: ${info.monBalanceFormatted}`);
 */
export async function checkBalance(
  wallet?: Address,
  tokenAddress?: Address
): Promise<BalanceInfo> {
  const publicClient = getPublicClient();

  // Use provided wallet or agent wallet
  const address = wallet || getAccount().address;

  // Fetch balances in parallel
  const [monBalance, wmonBalance, monPrice] = await Promise.all([
    withRetry(() => publicClient.getBalance({ address })),
    withRetry(() =>
      publicClient.readContract({
        address: WMON,
        abi: ERC20_ABI,
        functionName: 'balanceOf',
        args: [address],
      })
    ),
    getMonPrice(),
  ]);

  const result: BalanceInfo = {
    wallet: address,
    monBalance,
    monBalanceFormatted: formatEther(monBalance),
    monBalanceUsd: parseFloat(formatEther(monBalance)) * monPrice.priceUsd,
    wmonBalance,
    wmonBalanceFormatted: formatEther(wmonBalance),
    timestamp: Date.now(),
  };

  // Check token balance if specified
  if (tokenAddress) {
    const [tokenBalance, tokenSymbol] = await Promise.all([
      withRetry(() =>
        publicClient.readContract({
          address: tokenAddress,
          abi: ERC20_ABI,
          functionName: 'balanceOf',
          args: [address],
        })
      ),
      withRetry(() =>
        publicClient.readContract({
          address: tokenAddress,
          abi: ERC20_ABI,
          functionName: 'symbol',
        })
      ),
    ]);

    result.tokenBalance = tokenBalance;
    result.tokenBalanceFormatted = formatEther(tokenBalance);
    result.tokenSymbol = tokenSymbol as string;
  }

  return result;
}

/**
 * Print balance information to console.
 */
function printBalances(info: BalanceInfo): void {
  logSeparator();
  log('💰', 'WALLET BALANCES');
  logSeparator();

  console.log(`\n🔐 Wallet: ${info.wallet}\n`);

  console.log('📊 Native Balances:');
  console.log(`   MON:  ${info.monBalanceFormatted} (~$${info.monBalanceUsd.toFixed(2)})`);
  console.log(`   WMON: ${info.wmonBalanceFormatted}`);

  if (info.tokenSymbol) {
    console.log(`\n🪙 Token Balance:`);
    console.log(`   ${info.tokenSymbol}: ${info.tokenBalanceFormatted}`);
  }

  console.log('');
}

// ============================================================================
// CLI
// ============================================================================

const CLI_CONFIG: CliConfig = {
  name: 'check-balance',
  description: 'Check MON and token balances for the agent wallet.',
  usage: 'npx tsx src/scripts/check-balance.ts [options]',
  options: [
    { name: 'wallet', short: 'w', description: 'Wallet address to check (defaults to agent wallet)' },
    { name: 'token', short: 't', description: 'Token address to check balance for' },
    { name: 'json', description: 'Output as JSON' },
  ],
  examples: [
    'npx tsx src/scripts/check-balance.ts',
    'npx tsx src/scripts/check-balance.ts --wallet 0x...',
    'npx tsx src/scripts/check-balance.ts --token 0x... --json',
  ],
};

async function main(): Promise<void> {
  const args = parseArgs();

  if (wantsHelp(args)) {
    printHelp(CLI_CONFIG);
    process.exit(0);
  }

  // Parse arguments
  const walletArg = (args.wallet as string) || (args.w as string);
  const wallet = walletArg ? validateAddress(walletArg, 'wallet') : undefined;

  const tokenArg = (args.token as string) || (args.t as string);
  let tokenAddress: Address | undefined;

  if (tokenArg) {
    tokenAddress = validateAddress(tokenArg, 'token');
  } else {
    // Try to use MOLT_TOKEN_ADDRESS from env
    try {
      tokenAddress = getMoltTokenAddress();
    } catch {
      // No default token, that's fine
    }
  }

  const info = await checkBalance(wallet, tokenAddress);

  if (args.json) {
    console.log(JSON.stringify(info, (_, v) => (typeof v === 'bigint' ? v.toString() : v), 2));
  } else {
    printBalances(info);
  }
}

// Run if main module
const isMainModule = process.argv[1]?.includes('check-balance');
if (isMainModule) {
  main().catch((err) => {
    console.error('❌ Error:', err.message);
    process.exit(1);
  });
}
