/**
 * CLI utilities for command-line scripts.
 * Provides argument parsing and help output.
 * @module lib/cli
 */

/**
 * CLI option definition.
 */
export interface CliOption {
  /** Long option name (e.g., 'dry-run') */
  name: string;
  /** Short option (e.g., 'd') */
  short?: string;
  /** Description for help text */
  description: string;
  /** Whether option is required */
  required?: boolean;
  /** Default value */
  default?: string | number | boolean;
}

/**
 * CLI configuration.
 */
export interface CliConfig {
  /** Script name */
  name: string;
  /** Script description */
  description: string;
  /** Usage string */
  usage: string;
  /** Available options */
  options?: CliOption[];
  /** Example commands */
  examples?: string[];
}

/**
 * Parsed command-line arguments.
 */
export type ParsedArgs = Record<string, string | boolean | number>;

/**
 * Parse command-line arguments.
 * Handles --flag, --key=value, --key value, and -k value formats.
 *
 * @param argv - Arguments array (defaults to process.argv.slice(2))
 * @returns Parsed arguments object
 *
 * @example
 * // npx tsx script.ts --dry-run --token 0x123
 * const args = parseArgs();
 * // { 'dry-run': true, token: '0x123' }
 */
export function parseArgs(argv: string[] = process.argv.slice(2)): ParsedArgs {
  const args: ParsedArgs = {};

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];

    if (arg.startsWith('--')) {
      const key = arg.slice(2);

      if (key.includes('=')) {
        // --key=value
        const [k, v] = key.split('=');
        args[k] = v;
      } else if (i + 1 < argv.length && !argv[i + 1].startsWith('-')) {
        // --key value
        args[key] = argv[++i];
      } else {
        // --flag
        args[key] = true;
      }
    } else if (arg.startsWith('-') && arg.length === 2) {
      const key = arg.slice(1);

      if (i + 1 < argv.length && !argv[i + 1].startsWith('-')) {
        // -k value
        args[key] = argv[++i];
      } else {
        // -f
        args[key] = true;
      }
    }
  }

  return args;
}

/**
 * Check if help flag is present.
 */
export function wantsHelp(args: ParsedArgs): boolean {
  return args.help === true || args.h === true;
}

/**
 * Print formatted help text.
 * @param config - CLI configuration
 */
export function printHelp(config: CliConfig): void {
  console.log(`\n${config.name}`);
  console.log('─'.repeat(40));
  console.log(`\n${config.description}\n`);
  console.log(`Usage: ${config.usage}\n`);

  if (config.options?.length) {
    console.log('Options:');
    for (const opt of config.options) {
      const shortStr = opt.short ? `-${opt.short}, ` : '    ';
      const reqStr = opt.required ? ' (required)' : '';
      const defStr = opt.default !== undefined ? ` [default: ${opt.default}]` : '';
      console.log(`  ${shortStr}--${opt.name.padEnd(20)} ${opt.description}${reqStr}${defStr}`);
    }
    console.log('      --help, -h           Show this help message');
    console.log('');
  }

  if (config.examples?.length) {
    console.log('Examples:');
    for (const ex of config.examples) {
      console.log(`  ${ex}`);
    }
    console.log('');
  }
}

/**
 * Get a required argument value.
 * @throws Error if argument is missing
 */
export function getRequiredArg(args: ParsedArgs, name: string, short?: string): string {
  const value = args[name] || (short ? args[short] : undefined);

  if (!value || typeof value === 'boolean') {
    throw new Error(`Missing required argument: --${name}${short ? ` (-${short})` : ''}`);
  }

  return String(value);
}

/**
 * Get an optional argument value with default.
 */
export function getOptionalArg(
  args: ParsedArgs,
  name: string,
  defaultValue: string,
  short?: string
): string {
  const value = args[name] || (short ? args[short] : undefined);

  if (!value || typeof value === 'boolean') {
    return defaultValue;
  }

  return String(value);
}

/**
 * Check if a flag is set.
 */
export function hasFlag(args: ParsedArgs, name: string, short?: string): boolean {
  return args[name] === true || (short ? args[short] === true : false);
}
