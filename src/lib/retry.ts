/**
 * Retry logic for network operations.
 * Handles transient failures with exponential backoff.
 * Includes rate-limit awareness for Monad's 25 rps limit.
 * @module lib/retry
 */

/**
 * Options for retry behavior.
 */
export interface RetryOptions {
  /** Maximum number of retry attempts (default: 3) */
  retries?: number;
  /** Initial delay in milliseconds (default: 1000) */
  delayMs?: number;
  /** Backoff multiplier (default: 2) */
  backoff?: number;
  /** Maximum delay in milliseconds (default: 30000) */
  maxDelayMs?: number;
  /** Optional callback on each retry */
  onRetry?: (error: Error, attempt: number) => void;
}

/**
 * Execute a function with retry logic.
 * Uses exponential backoff for transient failures.
 * Respects NonRetryableError for immediate failures.
 *
 * @param fn - Async function to execute
 * @param options - Retry configuration
 * @returns Result of the function
 *
 * @example
 * const result = await withRetry(
 *   () => fetchData(),
 *   { retries: 3, onRetry: (e, n) => console.log(`Retry ${n}`) }
 * );
 */
export async function withRetry<T>(
  fn: () => Promise<T>,
  options: RetryOptions = {}
): Promise<T> {
  const {
    retries = 3,
    delayMs = 1000,
    backoff = 2,
    maxDelayMs = 30000,
    onRetry,
  } = options;

  let lastError: Error = new Error('No attempts made');

  for (let attempt = 1; attempt <= retries + 1; attempt++) {
    try {
      return await fn();
    } catch (error) {
      lastError = error instanceof Error ? error : new Error(String(error));

      // Don't retry NonRetryableErrors
      if (lastError.name === 'NonRetryableError') {
        throw lastError;
      }

      // Check for rate limit errors (429)
      const isRateLimited =
        lastError.message.includes('429') ||
        lastError.message.toLowerCase().includes('rate limit');

      if (attempt > retries) {
        break;
      }

      // Calculate delay with exponential backoff
      // Extra delay for rate limits
      let delay = Math.min(delayMs * Math.pow(backoff, attempt - 1), maxDelayMs);
      if (isRateLimited) {
        delay = Math.max(delay, 2000); // At least 2s for rate limits
      }

      if (onRetry) {
        onRetry(lastError, attempt);
      }

      await sleep(delay);
    }
  }

  throw lastError;
}

/**
 * Execute a fetch request with retry logic.
 * Automatically retries on 5xx errors and network failures.
 * Does NOT retry 4xx client errors.
 *
 * @param url - URL to fetch
 * @param options - Fetch options
 * @param retryOptions - Retry configuration
 * @returns Parsed JSON response
 */
export async function fetchWithRetry<T>(
  url: string,
  options: RequestInit = {},
  retryOptions: RetryOptions = {}
): Promise<T> {
  return withRetry(
    async () => {
      const response = await fetch(url, options);

      if (!response.ok) {
        const text = await response.text();

        // Only retry on server errors (5xx) and rate limits (429)
        if (response.status >= 500 || response.status === 429) {
          throw new Error(`Server error ${response.status}: ${text}`);
        }

        // Don't retry client errors (4xx except 429)
        throw new NonRetryableError(`HTTP ${response.status}: ${text}`);
      }

      return response.json() as Promise<T>;
    },
    {
      ...retryOptions,
      onRetry: (error, attempt) => {
        console.log(`Retry ${attempt}: ${error.message}`);
        retryOptions.onRetry?.(error, attempt);
      },
    }
  );
}

/**
 * Non-retryable error class.
 * Use for client errors (4xx), validation errors, etc.
 * The retry logic will NOT retry these errors.
 */
export class NonRetryableError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'NonRetryableError';
  }
}

/**
 * Recoverable error class.
 * Errors that should be caught and logged, but not crash the app.
 * Used in the autonomy loop for graceful degradation.
 */
export class RecoverableError extends Error {
  constructor(message: string, public readonly cause?: Error) {
    super(message);
    this.name = 'RecoverableError';
  }
}

/**
 * Check if an error is recoverable (should continue operation).
 */
export function isRecoverable(error: unknown): error is RecoverableError {
  return error instanceof RecoverableError;
}

/**
 * Check if an error should not be retried.
 */
export function isNonRetryable(error: unknown): error is NonRetryableError {
  return error instanceof NonRetryableError;
}

/**
 * Sleep for a given number of milliseconds.
 */
export function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * Rate limiter for respecting Monad's 25 rps limit.
 * Uses a simple token bucket algorithm.
 */
export class RateLimiter {
  private tokens: number;
  private lastRefill: number;

  constructor(
    private readonly maxTokens: number = 25,
    private readonly refillRateMs: number = 1000
  ) {
    this.tokens = maxTokens;
    this.lastRefill = Date.now();
  }

  /**
   * Wait until a request can be made.
   * Returns immediately if under rate limit.
   */
  async acquire(): Promise<void> {
    this.refill();

    if (this.tokens > 0) {
      this.tokens--;
      return;
    }

    // Wait for next refill
    const waitTime = this.refillRateMs - (Date.now() - this.lastRefill);
    if (waitTime > 0) {
      await sleep(waitTime);
    }

    this.refill();
    this.tokens--;
  }

  private refill(): void {
    const now = Date.now();
    const elapsed = now - this.lastRefill;
    const tokensToAdd = Math.floor(elapsed / this.refillRateMs) * this.maxTokens;

    if (tokensToAdd > 0) {
      this.tokens = Math.min(this.maxTokens, this.tokens + tokensToAdd);
      this.lastRefill = now;
    }
  }
}

/** Global rate limiter for Monad RPC calls */
export const monadRateLimiter = new RateLimiter(20, 1000); // 20 rps with buffer
