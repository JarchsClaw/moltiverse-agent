/**
 * Tests for CLI utilities.
 * @module lib/cli.test
 */

import { describe, it, expect } from 'vitest';
import {
  parseArgs,
  wantsHelp,
  getRequiredArg,
  getOptionalArg,
  hasFlag,
} from './cli.js';

describe('parseArgs', () => {
  it('parses --flag as boolean true', () => {
    const args = parseArgs(['--dry-run']);
    expect(args['dry-run']).toBe(true);
  });

  it('parses --key value format', () => {
    const args = parseArgs(['--token', '0x123']);
    expect(args.token).toBe('0x123');
  });

  it('parses --key=value format', () => {
    const args = parseArgs(['--token=0x123']);
    expect(args.token).toBe('0x123');
  });

  it('parses -k value format', () => {
    const args = parseArgs(['-t', '0x123']);
    expect(args.t).toBe('0x123');
  });

  it('parses -f as boolean true', () => {
    const args = parseArgs(['-d']);
    expect(args.d).toBe(true);
  });

  it('handles multiple arguments', () => {
    const args = parseArgs(['--token', '0x123', '--dry-run', '-v', 'high']);
    expect(args.token).toBe('0x123');
    expect(args['dry-run']).toBe(true);
    expect(args.v).toBe('high');
  });

  it('returns empty object for no arguments', () => {
    const args = parseArgs([]);
    expect(args).toEqual({});
  });
});

describe('wantsHelp', () => {
  it('detects --help', () => {
    expect(wantsHelp({ help: true })).toBe(true);
  });

  it('detects -h', () => {
    expect(wantsHelp({ h: true })).toBe(true);
  });

  it('returns false when no help flag', () => {
    expect(wantsHelp({ token: '0x123' })).toBe(false);
  });
});

describe('getRequiredArg', () => {
  it('returns value for long option', () => {
    const value = getRequiredArg({ token: '0x123' }, 'token');
    expect(value).toBe('0x123');
  });

  it('returns value for short option', () => {
    const value = getRequiredArg({ t: '0x123' }, 'token', 't');
    expect(value).toBe('0x123');
  });

  it('throws for missing argument', () => {
    expect(() => getRequiredArg({}, 'token')).toThrow();
  });

  it('throws for boolean value', () => {
    expect(() => getRequiredArg({ token: true }, 'token')).toThrow();
  });
});

describe('getOptionalArg', () => {
  it('returns value when present', () => {
    const value = getOptionalArg({ token: '0x123' }, 'token', 'default');
    expect(value).toBe('0x123');
  });

  it('returns default when missing', () => {
    const value = getOptionalArg({}, 'token', 'default');
    expect(value).toBe('default');
  });

  it('returns default for boolean value', () => {
    const value = getOptionalArg({ token: true }, 'token', 'default');
    expect(value).toBe('default');
  });
});

describe('hasFlag', () => {
  it('returns true for long flag', () => {
    expect(hasFlag({ 'dry-run': true }, 'dry-run')).toBe(true);
  });

  it('returns true for short flag', () => {
    expect(hasFlag({ d: true }, 'daemon', 'd')).toBe(true);
  });

  it('returns false when not set', () => {
    expect(hasFlag({}, 'dry-run')).toBe(false);
  });

  it('returns false for non-boolean value', () => {
    expect(hasFlag({ 'dry-run': 'yes' }, 'dry-run')).toBe(false);
  });
});
