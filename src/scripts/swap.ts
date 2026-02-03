/**
 * swap.ts
 *
 * Execute swaps on Monad DEX via nad.fun bonding curve.
 * Supports buying and selling tokens with slippage protection.
 *
 * Usage:
 *   npx tsx src/scripts/swap.ts --action buy --token 0x... --amount 0.1
 *   npx tsx src/scripts/swap.ts --action sell --token 0x... --amount 100
 *   npx tsx src/scripts/swap.ts --action quote --token 0x... --amount 0.1
 *
 * @module scripts/swap
 */

import 'dotenv/config';
import { formatEther, parseEther, type Address } from 'viem';
import {
  getPublicClient,
  getWalletClient,
  getAccount,
  getMoltTokenAddress,
  NAD_BONDING_CURVE,
  NAD_BONDING_CURVE_ABI,
  ERC20_ABI,
  validateAddress,
  validateAmount,
  withRetry,
  getBuyQuote,
  getSellQuote,
  applySlippage,
  getTxUrl,
  parseArgs,
  wantsHelp,
  printHelp,
  log,
  logSeparator,
  metricSwap,
  type CliConfig,
} from '../lib/index.js';

type SwapAction = 'buy' | 'sell' | 'quote';

/**
 * Quote result for a swap.
 */
export interface SwapQuote {
  /** Action type */
  action: 'buy' | 'sell';
  /** Token address */
  tokenAddress: Address;
  /** Input amount (MON for buy, tokens for sell) */
  inputAmount: bigint;
  /** Formatted input */
  inputFormatted: string;
  /** Output amount (tokens for buy, MON for sell) */
  outputAmount: bigint;
  /** Formatted output */
  outputFormatted: string;
  /** Minimum output after slippage */
  minOutput: bigint;
  /** Formatted minimum output */
  minOutputFormatted: string;
  /** Slippage in basis points */
  slippageBps: number;
}

/**
 * Result of executing a swap.
 */
export interface SwapResult extends SwapQuote {
  /** Transaction hash */
  txHash: string;
  /** Actual output received */
  actualOutput?: bigint;
  /** Gas used */
  gasUsed?: bigint;
}

/**
 * Get a quote for buying tokens with MON.
 *
 * @param tokenAddress - Token to buy
 * @param monAmount - Amount of MON to spend
 * @param slippageBps - Slippage tolerance (100 = 1%)
 * @returns Quote with expected output
 */
export async function getSwapQuote(
  action: 'buy' | 'sell',
  tokenAddress: Address,
  amount: bigint,
  slippageBps = 100
): Promise<SwapQuote> {
  const outputAmount =
    action === 'buy'
      ? await getBuyQuote(tokenAddress, amount)
      : await getSellQuote(tokenAddress, amount);

  const minOutput = applySlippage(outputAmount, slippageBps);

  return {
    action,
    tokenAddress,
    inputAmount: amount,
    inputFormatted: formatEther(amount),
    outputAmount,
    outputFormatted: formatEther(outputAmount),
    minOutput,
    minOutputFormatted: formatEther(minOutput),
    slippageBps,
  };
}

/**
 * Execute a buy order - spend MON to get tokens.
 *
 * @param tokenAddress - Token to buy
 * @param monAmount - Amount of MON to spend
 * @param slippageBps - Slippage tolerance (100 = 1%)
 * @param dryRun - If true, only simulate
 * @returns Swap result
 */
export async function buyTokens(
  tokenAddress: Address,
  monAmount: bigint,
  slippageBps = 100,
  dryRun = false
): Promise<SwapResult> {
  const account = getAccount();
  const publicClient = getPublicClient();
  const walletClient = getWalletClient();

  // Get quote
  const quote = await getSwapQuote('buy', tokenAddress, monAmount, slippageBps);

  log('📊', 'Buy Quote:');
  console.log(`   Input:  ${quote.inputFormatted} MON`);
  console.log(`   Output: ${quote.outputFormatted} tokens`);
  console.log(`   Min:    ${quote.minOutputFormatted} tokens (${slippageBps / 100}% slippage)\n`);

  if (dryRun) {
    log('🔍', 'DRY RUN - Would execute buy');
    return { ...quote, txHash: '0x' + '0'.repeat(64) };
  }

  // Check MON balance
  const balance = await publicClient.getBalance({ address: account.address });
  const gasPrice = await publicClient.getGasPrice();
  const estimatedGas = 200000n;
  const gasCost = estimatedGas * gasPrice;

  if (balance < monAmount + gasCost) {
    throw new Error(
      `Insufficient MON. Need ${formatEther(monAmount + gasCost)} MON (${formatEther(monAmount)} + gas), have ${formatEther(balance)} MON`
    );
  }

  log('📤', 'Executing buy...');

  const txHash = await withRetry(
    async () => {
      const { request } = await publicClient.simulateContract({
        address: NAD_BONDING_CURVE,
        abi: NAD_BONDING_CURVE_ABI,
        functionName: 'buy',
        args: [tokenAddress, quote.minOutput],
        value: monAmount,
        account: account.address,
      });

      return walletClient.writeContract(request);
    },
    { retries: 2 }
  );

  console.log(`   TX: ${getTxUrl(txHash)}`);

  const receipt = await publicClient.waitForTransactionReceipt({
    hash: txHash,
    confirmations: 1,
  });

  log('✅', `Buy complete! Gas used: ${receipt.gasUsed}`);
  metricSwap();

  return {
    ...quote,
    txHash,
    gasUsed: receipt.gasUsed,
  };
}

/**
 * Execute a sell order - spend tokens to get MON.
 *
 * @param tokenAddress - Token to sell
 * @param tokenAmount - Amount of tokens to sell
 * @param slippageBps - Slippage tolerance (100 = 1%)
 * @param dryRun - If true, only simulate
 * @returns Swap result
 */
export async function sellTokens(
  tokenAddress: Address,
  tokenAmount: bigint,
  slippageBps = 100,
  dryRun = false
): Promise<SwapResult> {
  const account = getAccount();
  const publicClient = getPublicClient();
  const walletClient = getWalletClient();

  // Get quote
  const quote = await getSwapQuote('sell', tokenAddress, tokenAmount, slippageBps);

  log('📊', 'Sell Quote:');
  console.log(`   Input:  ${quote.inputFormatted} tokens`);
  console.log(`   Output: ${quote.outputFormatted} MON`);
  console.log(`   Min:    ${quote.minOutputFormatted} MON (${slippageBps / 100}% slippage)\n`);

  if (dryRun) {
    log('🔍', 'DRY RUN - Would execute sell');
    return { ...quote, txHash: '0x' + '0'.repeat(64) };
  }

  // Check token balance
  const tokenBalance = await publicClient.readContract({
    address: tokenAddress,
    abi: ERC20_ABI,
    functionName: 'balanceOf',
    args: [account.address],
  });

  if (tokenBalance < tokenAmount) {
    throw new Error(
      `Insufficient tokens. Need ${formatEther(tokenAmount)}, have ${formatEther(tokenBalance)}`
    );
  }

  // Check and set approval if needed
  const allowance = await publicClient.readContract({
    address: tokenAddress,
    abi: ERC20_ABI,
    functionName: 'allowance',
    args: [account.address, NAD_BONDING_CURVE],
  });

  if (allowance < tokenAmount) {
    log('📤', 'Approving tokens...');

    const approveTx = await withRetry(async () => {
      const { request } = await publicClient.simulateContract({
        address: tokenAddress,
        abi: ERC20_ABI,
        functionName: 'approve',
        args: [NAD_BONDING_CURVE, tokenAmount],
        account: account.address,
      });

      return walletClient.writeContract(request);
    });

    await publicClient.waitForTransactionReceipt({ hash: approveTx });
    log('✅', 'Approved');
  }

  log('📤', 'Executing sell...');

  const txHash = await withRetry(
    async () => {
      const { request } = await publicClient.simulateContract({
        address: NAD_BONDING_CURVE,
        abi: NAD_BONDING_CURVE_ABI,
        functionName: 'sell',
        args: [tokenAddress, tokenAmount, quote.minOutput],
        account: account.address,
      });

      return walletClient.writeContract(request);
    },
    { retries: 2 }
  );

  console.log(`   TX: ${getTxUrl(txHash)}`);

  const receipt = await publicClient.waitForTransactionReceipt({
    hash: txHash,
    confirmations: 1,
  });

  log('✅', `Sell complete! Gas used: ${receipt.gasUsed}`);
  metricSwap();

  return {
    ...quote,
    txHash,
    gasUsed: receipt.gasUsed,
  };
}

// ============================================================================
// CLI
// ============================================================================

const CLI_CONFIG: CliConfig = {
  name: 'swap',
  description: 'Execute swaps on Monad DEX via nad.fun bonding curve.',
  usage: 'npx tsx src/scripts/swap.ts --action <buy|sell|quote> --amount <amount> [options]',
  options: [
    { name: 'action', short: 'a', description: 'Action: buy, sell, or quote', required: true },
    { name: 'token', short: 't', description: 'Token address (defaults to MOLT_TOKEN_ADDRESS)' },
    { name: 'amount', description: 'Amount (MON for buy, tokens for sell)', required: true },
    { name: 'slippage', short: 's', description: 'Slippage tolerance in % (default: 1)', default: '1' },
    { name: 'dry-run', description: 'Simulate without executing' },
    { name: 'json', description: 'Output as JSON' },
  ],
  examples: [
    'npx tsx src/scripts/swap.ts --action buy --amount 0.1',
    'npx tsx src/scripts/swap.ts --action sell --amount 100 --slippage 2',
    'npx tsx src/scripts/swap.ts --action quote --amount 0.5',
  ],
};

async function main(): Promise<void> {
  const args = parseArgs();

  if (wantsHelp(args)) {
    printHelp(CLI_CONFIG);
    process.exit(0);
  }

  // Parse arguments
  const actionStr = (args.action as string) || (args.a as string);
  if (!actionStr || !['buy', 'sell', 'quote'].includes(actionStr)) {
    throw new Error('--action must be buy, sell, or quote');
  }
  const action = actionStr as SwapAction;

  const tokenArg = (args.token as string) || (args.t as string);
  const tokenAddress = tokenArg
    ? validateAddress(tokenArg, 'token')
    : getMoltTokenAddress();

  const amountStr = args.amount as string;
  const amount = validateAmount(amountStr, 'amount');
  const amountWei = parseEther(amount.toString());

  const slippageStr = (args.slippage as string) || (args.s as string) || '1';
  const slippageBps = Math.round(parseFloat(slippageStr) * 100);

  const dryRun = args['dry-run'] === true;

  logSeparator();
  log('🔄', `SWAP - ${action.toUpperCase()}`);
  logSeparator();

  console.log(`\n🪙 Token: ${tokenAddress}\n`);

  let result: SwapQuote | SwapResult;

  if (action === 'quote') {
    // Default to buy quote
    result = await getSwapQuote('buy', tokenAddress, amountWei, slippageBps);
    console.log('📊 Quote:');
    console.log(`   Input:  ${result.inputFormatted} MON`);
    console.log(`   Output: ${result.outputFormatted} tokens`);
    console.log(`   Min:    ${result.minOutputFormatted} tokens\n`);
  } else if (action === 'buy') {
    result = await buyTokens(tokenAddress, amountWei, slippageBps, dryRun);
  } else {
    result = await sellTokens(tokenAddress, amountWei, slippageBps, dryRun);
  }

  if (args.json) {
    console.log(
      JSON.stringify(result, (_, v) => (typeof v === 'bigint' ? v.toString() : v), 2)
    );
  }
}

// Run if main module
const isMainModule = process.argv[1]?.includes('swap');
if (isMainModule) {
  main().catch((err) => {
    console.error('❌ Error:', err.message);
    process.exit(1);
  });
}
