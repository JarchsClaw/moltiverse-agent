/**
 * Input validation utilities.
 * Validates addresses, amounts, and other inputs before use.
 * @module lib/validation
 */

import { isAddress, type Address } from 'viem';

/**
 * Validate an Ethereum address.
 * @param input - The address string to validate
 * @param name - Name of the field (for error messages)
 * @returns Validated address
 * @throws Error if address is invalid
 *
 * @example
 * const addr = validateAddress('0x123...', 'recipient');
 */
export function validateAddress(input: string | undefined, name: string): Address {
  if (!input) {
    throw new Error(`${name} is required`);
  }

  if (!isAddress(input)) {
    throw new Error(
      `Invalid ${name}: "${input}". Must be a valid Ethereum address (0x + 40 hex chars).`
    );
  }

  return input as Address;
}

/**
 * Validate a required environment variable.
 * @param key - Environment variable name
 * @returns Value of the environment variable
 * @throws Error if not set
 *
 * @example
 * const pk = requireEnv('PRIVATE_KEY');
 */
export function requireEnv(key: string): string {
  const value = process.env[key];
  if (!value) {
    throw new Error(`Missing required environment variable: ${key}`);
  }
  return value;
}

/**
 * Get an optional environment variable with a default value.
 * @param key - Environment variable name
 * @param defaultValue - Default value if not set
 * @returns Value or default
 */
export function getEnv(key: string, defaultValue: string): string {
  return process.env[key] || defaultValue;
}

/**
 * Get an optional numeric environment variable with a default value.
 * @param key - Environment variable name
 * @param defaultValue - Default numeric value if not set
 * @returns Parsed number or default
 */
export function getEnvNumber(key: string, defaultValue: number): number {
  const value = process.env[key];
  if (!value) return defaultValue;
  const parsed = parseFloat(value);
  return isNaN(parsed) ? defaultValue : parsed;
}

/**
 * Validate a positive number amount.
 * @param input - The amount to validate
 * @param name - Name of the field (for error messages)
 * @returns Validated number
 * @throws Error if amount is invalid or non-positive
 */
export function validateAmount(input: string | number | undefined, name: string): number {
  if (input === undefined || input === '') {
    throw new Error(`${name} is required`);
  }

  const amount = typeof input === 'string' ? parseFloat(input) : input;

  if (isNaN(amount)) {
    throw new Error(`Invalid ${name}: "${input}". Must be a valid number.`);
  }

  if (amount <= 0) {
    throw new Error(`${name} must be positive, got: ${amount}`);
  }

  return amount;
}

/**
 * Validate a bigint amount is positive.
 * @param amount - The bigint to validate
 * @param name - Name of the field (for error messages)
 * @returns Validated bigint
 * @throws Error if amount is non-positive
 */
export function validateBigIntAmount(amount: bigint, name: string): bigint {
  if (amount <= 0n) {
    throw new Error(`${name} must be positive, got: ${amount}`);
  }
  return amount;
}

/**
 * Validate a percentage value (0-100).
 * @param input - The percentage to validate
 * @param name - Name of the field (for error messages)
 * @returns Validated percentage
 * @throws Error if not in range 0-100
 */
export function validatePercentage(input: number, name: string): number {
  if (input < 0 || input > 100) {
    throw new Error(`${name} must be between 0 and 100, got: ${input}`);
  }
  return input;
}

/**
 * Validate that a value is one of the allowed options.
 * @param input - The value to validate
 * @param options - Allowed values
 * @param name - Name of the field (for error messages)
 * @returns Validated value
 * @throws Error if value is not in options
 */
export function validateOption<T>(
  input: T,
  options: readonly T[],
  name: string
): T {
  if (!options.includes(input)) {
    throw new Error(`Invalid ${name}: "${input}". Must be one of: ${options.join(', ')}`);
  }
  return input;
}

/**
 * Validate a private key format.
 * @param pk - The private key to validate
 * @returns Validated private key
 * @throws Error if format is invalid
 */
export function validatePrivateKey(pk: string): `0x${string}` {
  if (!pk.startsWith('0x')) {
    throw new Error('Private key must be 0x-prefixed');
  }

  if (pk.length !== 66) {
    throw new Error('Private key must be a 64-character hex string (with 0x prefix)');
  }

  if (pk === '0x' + '0'.repeat(64)) {
    throw new Error('Private key appears to be a placeholder (all zeros)');
  }

  return pk as `0x${string}`;
}
