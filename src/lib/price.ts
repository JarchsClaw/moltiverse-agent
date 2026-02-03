/**
 * Price feed utilities for Monad ecosystem.
 * Fetches MON and token prices for calculations.
 * @module lib/price
 */

import { formatEther, type Address } from 'viem';
import { getPublicClient } from './clients.js';
import { NAD_BONDING_CURVE, NAD_BONDING_CURVE_ABI, ERC20_ABI } from './contracts.js';
import { withRetry } from './retry.js';
import { createLogger } from './logger.js';

const log = createLogger('price');

/**
 * Price data for a token.
 */
export interface TokenPrice {
  /** Token address */
  address: Address;
  /** Token symbol */
  symbol: string;
  /** Price in MON */
  priceInMon: bigint;
  /** Formatted price in MON (human readable) */
  priceInMonFormatted: string;
  /** Price in USD (if available) */
  priceInUsd?: number;
  /** Timestamp of price fetch */
  timestamp: number;
}

/**
 * MON price data.
 */
export interface MonPrice {
  /** Price in USD */
  priceUsd: number;
  /** 24h change percentage */
  change24h: number;
  /** Timestamp */
  timestamp: number;
}

// Cache for MON price (refresh every 5 minutes)
let _monPriceCache: MonPrice | null = null;
let _monPriceCacheTime = 0;
const MON_PRICE_CACHE_TTL = 5 * 60 * 1000; // 5 minutes

/**
 * Get current MON price in USD.
 * Fetches from CoinGecko or similar API.
 * Caches result for 5 minutes.
 *
 * @returns MON price data
 *
 * @example
 * const { priceUsd } = await getMonPrice();
 * console.log(`MON: $${priceUsd}`);
 */
export async function getMonPrice(): Promise<MonPrice> {
  const now = Date.now();

  // Return cached if fresh
  if (_monPriceCache && now - _monPriceCacheTime < MON_PRICE_CACHE_TTL) {
    return _monPriceCache;
  }

  try {
    // TODO: Replace with actual API once Monad is listed
    // For now, use a placeholder price
    const priceData: MonPrice = {
      priceUsd: 1.0, // Placeholder
      change24h: 0,
      timestamp: now,
    };

    _monPriceCache = priceData;
    _monPriceCacheTime = now;

    return priceData;
  } catch (error) {
    log.warn({ error }, 'Failed to fetch MON price, using cached or default');

    if (_monPriceCache) {
      return _monPriceCache;
    }

    // Return default if no cache
    return {
      priceUsd: 1.0,
      change24h: 0,
      timestamp: now,
    };
  }
}

/**
 * Get token price from nad.fun bonding curve.
 *
 * @param tokenAddress - Token address
 * @returns Token price data
 *
 * @example
 * const price = await getTokenPrice('0x...');
 * console.log(`Price: ${price.priceInMonFormatted} MON`);
 */
export async function getTokenPrice(tokenAddress: Address): Promise<TokenPrice> {
  const publicClient = getPublicClient();

  // Get token symbol
  const symbol = await withRetry(async () => {
    return publicClient.readContract({
      address: tokenAddress,
      abi: ERC20_ABI,
      functionName: 'symbol',
    });
  });

  // Get price from bonding curve
  const priceInMon = await withRetry(async () => {
    return publicClient.readContract({
      address: NAD_BONDING_CURVE,
      abi: NAD_BONDING_CURVE_ABI,
      functionName: 'getPrice',
      args: [tokenAddress],
    });
  });

  // Get MON price for USD conversion
  const monPrice = await getMonPrice();

  return {
    address: tokenAddress,
    symbol: symbol as string,
    priceInMon,
    priceInMonFormatted: formatEther(priceInMon),
    priceInUsd: parseFloat(formatEther(priceInMon)) * monPrice.priceUsd,
    timestamp: Date.now(),
  };
}

/**
 * Get a quote for buying tokens with MON.
 *
 * @param tokenAddress - Token to buy
 * @param monAmount - Amount of MON to spend
 * @returns Amount of tokens you would receive
 */
export async function getBuyQuote(tokenAddress: Address, monAmount: bigint): Promise<bigint> {
  const publicClient = getPublicClient();

  return withRetry(async () => {
    return publicClient.readContract({
      address: NAD_BONDING_CURVE,
      abi: NAD_BONDING_CURVE_ABI,
      functionName: 'getBuyQuote',
      args: [tokenAddress, monAmount],
    });
  });
}

/**
 * Get a quote for selling tokens for MON.
 *
 * @param tokenAddress - Token to sell
 * @param tokenAmount - Amount of tokens to sell
 * @returns Amount of MON you would receive
 */
export async function getSellQuote(tokenAddress: Address, tokenAmount: bigint): Promise<bigint> {
  const publicClient = getPublicClient();

  return withRetry(async () => {
    return publicClient.readContract({
      address: NAD_BONDING_CURVE,
      abi: NAD_BONDING_CURVE_ABI,
      functionName: 'getSellQuote',
      args: [tokenAddress, tokenAmount],
    });
  });
}

/**
 * Format a MON amount with USD value.
 *
 * @param monAmount - Amount in wei
 * @returns Formatted string like "1.5 MON (~$1.50)"
 */
export async function formatMonWithUsd(monAmount: bigint): Promise<string> {
  const monFormatted = formatEther(monAmount);
  const monPrice = await getMonPrice();
  const usdValue = parseFloat(monFormatted) * monPrice.priceUsd;

  return `${monFormatted} MON (~$${usdValue.toFixed(2)})`;
}

/**
 * Calculate slippage-adjusted minimum output.
 *
 * @param expectedOutput - Expected output amount
 * @param slippageBps - Slippage tolerance in basis points (100 = 1%)
 * @returns Minimum output after slippage
 */
export function applySlippage(expectedOutput: bigint, slippageBps: number): bigint {
  return (expectedOutput * BigInt(10000 - slippageBps)) / 10000n;
}
