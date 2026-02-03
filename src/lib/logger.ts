/**
 * Structured logging with Pino.
 * Provides consistent, JSON-formatted logs for production.
 * @module lib/logger
 */

import pino from 'pino';

const LOG_LEVEL = process.env.LOG_LEVEL || 'info';

/**
 * Base logger configuration.
 * Uses pino-pretty in development, JSON in production.
 */
const transport =
  process.env.NODE_ENV !== 'production'
    ? {
        target: 'pino-pretty',
        options: {
          colorize: true,
          ignore: 'pid,hostname',
          translateTime: 'HH:MM:ss',
        },
      }
    : undefined;

/**
 * Root logger instance.
 */
export const logger = pino({
  level: LOG_LEVEL,
  transport,
  base: {
    app: 'molt-agent',
  },
});

/**
 * Create a child logger with a specific module name.
 * @param module - Module or component name
 * @returns Child logger instance
 *
 * @example
 * const log = createLogger('autonomy-loop');
 * log.info({ cycle: 1 }, 'Starting cycle');
 */
export function createLogger(module: string) {
  return logger.child({ module });
}

/**
 * Simple console logging with emoji prefixes.
 * Use for CLI scripts where structured logging is overkill.
 *
 * @param emoji - Emoji prefix
 * @param message - Log message
 */
export function log(emoji: string, message: string): void {
  const timestamp = new Date().toISOString().split('T')[1].split('.')[0];
  console.log(`[${timestamp}] ${emoji} ${message}`);
}

/**
 * Log a separator line for CLI output.
 * @param char - Character to repeat (default: '═')
 * @param length - Line length (default: 60)
 */
export function logSeparator(char = '═', length = 60): void {
  console.log(char.repeat(length));
}

/**
 * Log a section header for CLI output.
 * @param title - Section title
 */
export function logSection(title: string): void {
  console.log(`\n📌 ${title}`);
}
