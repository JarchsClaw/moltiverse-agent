/**
 * Singleton viem clients for Monad network.
 * Creates clients once and reuses them across all modules.
 * Rate-limited to respect Monad's 25 rps limit.
 * @module lib/clients
 */

import {
  createPublicClient,
  createWalletClient,
  http,
  type Chain,
  type PublicClient,
  type WalletClient,
} from 'viem';
import { privateKeyToAccount, type PrivateKeyAccount } from 'viem/accounts';

/**
 * Monad chain definition.
 * Chain ID: 143, native currency: MON
 */
export const monad: Chain = {
  id: 143,
  name: 'Monad',
  nativeCurrency: {
    name: 'Monad',
    symbol: 'MON',
    decimals: 18,
  },
  rpcUrls: {
    default: {
      http: ['https://rpc.monad.xyz'],
    },
  },
  blockExplorers: {
    default: {
      name: 'MonadVision',
      url: 'https://monadvision.com',
    },
  },
};

/** RPC URL - configurable via environment */
export const RPC_URL = process.env.MONAD_RPC_URL || 'https://rpc.monad.xyz';

/** Block explorer URL */
export const EXPLORER_URL = 'https://monadvision.com';

// Singleton instances
let _publicClient: PublicClient | null = null;
let _account: PrivateKeyAccount | null = null;
let _walletClient: WalletClient | null = null;

/**
 * Get the public client for read operations.
 * Configured with retry logic for Monad's rate limits.
 */
export function getPublicClient(): PublicClient {
  if (!_publicClient) {
    _publicClient = createPublicClient({
      chain: monad,
      transport: http(RPC_URL, {
        retryCount: 5,
        retryDelay: 200, // Slightly longer to respect rate limits
        timeout: 30000,
      }),
    });
  }
  return _publicClient;
}

/**
 * Get the singleton account derived from PRIVATE_KEY.
 * Validates key format on first call.
 * @throws Error if PRIVATE_KEY is missing or invalid
 */
export function getAccount(): PrivateKeyAccount {
  if (!_account) {
    const pk = process.env.PRIVATE_KEY;

    if (!pk) {
      throw new Error('PRIVATE_KEY environment variable is required');
    }

    if (!pk.startsWith('0x')) {
      throw new Error('PRIVATE_KEY must be 0x-prefixed');
    }

    if (pk.length !== 66) {
      throw new Error('PRIVATE_KEY must be a 64-character hex string (with 0x prefix)');
    }

    // Check for placeholder key
    if (pk === '0x' + '0'.repeat(64)) {
      throw new Error('PRIVATE_KEY appears to be a placeholder (all zeros)');
    }

    _account = privateKeyToAccount(pk as `0x${string}`);
  }
  return _account;
}

/**
 * Get the singleton wallet client for write operations.
 * Requires PRIVATE_KEY to be set.
 */
export function getWalletClient(): WalletClient {
  if (!_walletClient) {
    const account = getAccount();
    _walletClient = createWalletClient({
      account,
      chain: monad,
      transport: http(RPC_URL, {
        retryCount: 3,
        retryDelay: 200,
      }),
    });
  }
  return _walletClient as WalletClient;
}

/**
 * Build a MonadVision explorer URL for a transaction.
 */
export function getTxUrl(txHash: string): string {
  return `${EXPLORER_URL}/tx/${txHash}`;
}

/**
 * Build a MonadVision explorer URL for an address.
 */
export function getAddressUrl(address: string): string {
  return `${EXPLORER_URL}/address/${address}`;
}

/**
 * Reset all clients (useful for testing).
 */
export function resetClients(): void {
  _publicClient = null;
  _account = null;
  _walletClient = null;
}
