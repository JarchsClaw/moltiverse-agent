/**
 * Contract addresses and ABIs for Monad/nad.fun ecosystem.
 * All addresses are checksummed and validated.
 * @module lib/contracts
 */

import type { Address, Abi } from 'viem';

// ============================================================================
// CONTRACT ADDRESSES
// ============================================================================

/**
 * Wrapped MON (WMON) token address on Monad.
 * Used for fee collection and DEX operations.
 */
export const WMON: Address = '0x3bd359C1119dA7Da1D913D1C4D2B7c461115433A';

/**
 * nad.fun BondingCurve contract address.
 * Handles token creation and bonding curve mechanics.
 * NOTE: Replace with actual address once deployed
 */
export const NAD_BONDING_CURVE: Address = '0x0000000000000000000000000000000000000001';

/**
 * nad.fun FeeCollector contract address.
 * Accumulates trading fees for token creators/holders.
 * NOTE: Replace with actual address once deployed
 */
export const NAD_FEE_COLLECTOR: Address = '0x0000000000000000000000000000000000000002';

/**
 * nad.fun Router contract address.
 * Handles swaps and liquidity operations.
 * NOTE: Replace with actual address once deployed
 */
export const NAD_ROUTER: Address = '0x0000000000000000000000000000000000000003';

// ============================================================================
// ABIs
// ============================================================================

/**
 * Standard ERC20 ABI for token operations.
 */
export const ERC20_ABI = [
  {
    type: 'function',
    name: 'name',
    inputs: [],
    outputs: [{ type: 'string' }],
    stateMutability: 'view',
  },
  {
    type: 'function',
    name: 'symbol',
    inputs: [],
    outputs: [{ type: 'string' }],
    stateMutability: 'view',
  },
  {
    type: 'function',
    name: 'decimals',
    inputs: [],
    outputs: [{ type: 'uint8' }],
    stateMutability: 'view',
  },
  {
    type: 'function',
    name: 'totalSupply',
    inputs: [],
    outputs: [{ type: 'uint256' }],
    stateMutability: 'view',
  },
  {
    type: 'function',
    name: 'balanceOf',
    inputs: [{ name: 'account', type: 'address' }],
    outputs: [{ type: 'uint256' }],
    stateMutability: 'view',
  },
  {
    type: 'function',
    name: 'transfer',
    inputs: [
      { name: 'to', type: 'address' },
      { name: 'amount', type: 'uint256' },
    ],
    outputs: [{ type: 'bool' }],
    stateMutability: 'nonpayable',
  },
  {
    type: 'function',
    name: 'approve',
    inputs: [
      { name: 'spender', type: 'address' },
      { name: 'amount', type: 'uint256' },
    ],
    outputs: [{ type: 'bool' }],
    stateMutability: 'nonpayable',
  },
  {
    type: 'function',
    name: 'allowance',
    inputs: [
      { name: 'owner', type: 'address' },
      { name: 'spender', type: 'address' },
    ],
    outputs: [{ type: 'uint256' }],
    stateMutability: 'view',
  },
  {
    type: 'function',
    name: 'transferFrom',
    inputs: [
      { name: 'from', type: 'address' },
      { name: 'to', type: 'address' },
      { name: 'amount', type: 'uint256' },
    ],
    outputs: [{ type: 'bool' }],
    stateMutability: 'nonpayable',
  },
  {
    type: 'event',
    name: 'Transfer',
    inputs: [
      { name: 'from', type: 'address', indexed: true },
      { name: 'to', type: 'address', indexed: true },
      { name: 'value', type: 'uint256', indexed: false },
    ],
  },
  {
    type: 'event',
    name: 'Approval',
    inputs: [
      { name: 'owner', type: 'address', indexed: true },
      { name: 'spender', type: 'address', indexed: true },
      { name: 'value', type: 'uint256', indexed: false },
    ],
  },
] as const satisfies Abi;

/**
 * nad.fun BondingCurve ABI.
 * Handles token creation and price curve mechanics.
 * NOTE: This is a placeholder - update with actual nad.fun ABI
 */
export const NAD_BONDING_CURVE_ABI = [
  {
    type: 'function',
    name: 'buy',
    inputs: [
      { name: 'token', type: 'address' },
      { name: 'minOut', type: 'uint256' },
    ],
    outputs: [{ name: 'amountOut', type: 'uint256' }],
    stateMutability: 'payable',
  },
  {
    type: 'function',
    name: 'sell',
    inputs: [
      { name: 'token', type: 'address' },
      { name: 'amount', type: 'uint256' },
      { name: 'minOut', type: 'uint256' },
    ],
    outputs: [{ name: 'amountOut', type: 'uint256' }],
    stateMutability: 'nonpayable',
  },
  {
    type: 'function',
    name: 'getPrice',
    inputs: [{ name: 'token', type: 'address' }],
    outputs: [{ name: 'price', type: 'uint256' }],
    stateMutability: 'view',
  },
  {
    type: 'function',
    name: 'getBuyQuote',
    inputs: [
      { name: 'token', type: 'address' },
      { name: 'monAmount', type: 'uint256' },
    ],
    outputs: [{ name: 'tokenAmount', type: 'uint256' }],
    stateMutability: 'view',
  },
  {
    type: 'function',
    name: 'getSellQuote',
    inputs: [
      { name: 'token', type: 'address' },
      { name: 'tokenAmount', type: 'uint256' },
    ],
    outputs: [{ name: 'monAmount', type: 'uint256' }],
    stateMutability: 'view',
  },
  {
    type: 'event',
    name: 'TokenBought',
    inputs: [
      { name: 'buyer', type: 'address', indexed: true },
      { name: 'token', type: 'address', indexed: true },
      { name: 'monIn', type: 'uint256', indexed: false },
      { name: 'tokensOut', type: 'uint256', indexed: false },
    ],
  },
  {
    type: 'event',
    name: 'TokenSold',
    inputs: [
      { name: 'seller', type: 'address', indexed: true },
      { name: 'token', type: 'address', indexed: true },
      { name: 'tokensIn', type: 'uint256', indexed: false },
      { name: 'monOut', type: 'uint256', indexed: false },
    ],
  },
] as const satisfies Abi;

/**
 * nad.fun FeeCollector ABI.
 * Handles fee accumulation and claiming for token creators.
 * NOTE: This is a placeholder - update with actual nad.fun ABI
 */
export const NAD_FEE_COLLECTOR_ABI = [
  {
    type: 'function',
    name: 'claimableFees',
    inputs: [
      { name: 'recipient', type: 'address' },
      { name: 'token', type: 'address' },
    ],
    outputs: [{ name: 'amount', type: 'uint256' }],
    stateMutability: 'view',
  },
  {
    type: 'function',
    name: 'claim',
    inputs: [
      { name: 'recipient', type: 'address' },
      { name: 'token', type: 'address' },
    ],
    outputs: [{ name: 'claimed', type: 'uint256' }],
    stateMutability: 'nonpayable',
  },
  {
    type: 'function',
    name: 'claimAll',
    inputs: [{ name: 'recipient', type: 'address' }],
    outputs: [
      { name: 'monClaimed', type: 'uint256' },
      { name: 'tokensClaimed', type: 'uint256' },
    ],
    stateMutability: 'nonpayable',
  },
  {
    type: 'function',
    name: 'totalFeesCollected',
    inputs: [{ name: 'token', type: 'address' }],
    outputs: [{ name: 'total', type: 'uint256' }],
    stateMutability: 'view',
  },
  {
    type: 'event',
    name: 'FeesClaimed',
    inputs: [
      { name: 'recipient', type: 'address', indexed: true },
      { name: 'token', type: 'address', indexed: true },
      { name: 'amount', type: 'uint256', indexed: false },
    ],
  },
] as const satisfies Abi;

/**
 * WMON (Wrapped MON) ABI - extends ERC20 with deposit/withdraw.
 */
export const WMON_ABI = [
  ...ERC20_ABI,
  {
    type: 'function',
    name: 'deposit',
    inputs: [],
    outputs: [],
    stateMutability: 'payable',
  },
  {
    type: 'function',
    name: 'withdraw',
    inputs: [{ name: 'amount', type: 'uint256' }],
    outputs: [],
    stateMutability: 'nonpayable',
  },
] as const satisfies Abi;

// ============================================================================
// TOKEN CONFIG
// ============================================================================

/**
 * Get the MOLT token address from environment or throw.
 * Set after deploying on nad.fun.
 */
export function getMoltTokenAddress(): Address {
  const addr = process.env.MOLT_TOKEN_ADDRESS;
  if (!addr) {
    throw new Error('MOLT_TOKEN_ADDRESS environment variable is required');
  }
  return addr as Address;
}
