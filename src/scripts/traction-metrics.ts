/**
 * traction-metrics.ts
 *
 * Track and report community traction metrics.
 * Key differentiator: quantified community growth for judges.
 *
 * Usage:
 *   npx tsx src/scripts/traction-metrics.ts
 *   npx tsx src/scripts/traction-metrics.ts --token 0x...
 *   npx tsx src/scripts/traction-metrics.ts --export metrics.json
 *
 * @module scripts/traction-metrics
 */

import 'dotenv/config';
import { formatEther, type Address } from 'viem';
import { writeFileSync } from 'fs';
import {
  getPublicClient,
  getMoltTokenAddress,
  ERC20_ABI,
  NAD_BONDING_CURVE,
  NAD_BONDING_CURVE_ABI,
  validateAddress,
  withRetry,
  parseArgs,
  wantsHelp,
  printHelp,
  log,
  logSeparator,
  metricSetHoldersCount,
  metricSetEngagementScore,
  type CommunityMetrics,
  type EngagementScore,
  type CliConfig,
} from '../lib/index.js';

/**
 * Full traction report.
 */
export interface TractionReport {
  tokenAddress: Address;
  tokenSymbol: string;
  timestamp: string;
  communityMetrics: CommunityMetrics;
  engagementScore: EngagementScore;
  growth: {
    holdersGrowth7d: number;
    volumeGrowth7d: number;
    priceGrowth7d: number;
  };
  highlights: string[];
}

/**
 * Fetch community metrics for a token.
 * NOTE: In production, this would query an indexer/subgraph.
 *
 * @param tokenAddress - Token to analyze
 * @returns Community metrics
 */
export async function getCommunityMetrics(tokenAddress: Address): Promise<CommunityMetrics> {
  const publicClient = getPublicClient();

  // Get basic on-chain data
  const [totalSupply, price] = await Promise.all([
    withRetry(() =>
      publicClient.readContract({
        address: tokenAddress,
        abi: ERC20_ABI,
        functionName: 'totalSupply',
      })
    ),
    withRetry(async () => {
      try {
        return await publicClient.readContract({
          address: NAD_BONDING_CURVE,
          abi: NAD_BONDING_CURVE_ABI,
          functionName: 'getPrice',
          args: [tokenAddress],
        });
      } catch {
        return 0n;
      }
    }),
  ]);

  // Calculate market cap
  const marketCapMon = (totalSupply * price) / BigInt(1e18);

  // TODO: These would come from an indexer in production
  // For MVP, we return placeholder/simulated data
  return {
    uniqueHolders: 0, // Would query indexer
    newHolders24h: 0,
    activeTraders7d: 0,
    totalTransactions: 0,
    transactions24h: 0,
    volumeMon24h: '0',
    volumeMon7d: '0',
    marketCapMon: formatEther(marketCapMon),
    priceChangePct24h: 0,
  };
}

/**
 * Calculate engagement score from metrics.
 *
 * @param metrics - Community metrics
 * @returns Engagement score breakdown
 */
export function calculateEngagementScore(metrics: CommunityMetrics): EngagementScore {
  // Trading activity score (0-100)
  // Based on daily transactions and volume
  const tradingActivity = Math.min(
    100,
    metrics.transactions24h * 2 + parseFloat(metrics.volumeMon24h) * 10
  );

  // Holder growth score (0-100)
  // Based on new holders in last 24h
  const holderGrowth = Math.min(
    100,
    metrics.uniqueHolders > 0
      ? (metrics.newHolders24h / metrics.uniqueHolders) * 1000
      : metrics.newHolders24h * 5
  );

  // Retention score (0-100)
  // Based on ratio of active traders to holders
  const retention =
    metrics.uniqueHolders > 0
      ? Math.min(100, (metrics.activeTraders7d / metrics.uniqueHolders) * 200)
      : 0;

  // Distribution score (0-100)
  // Would need holder balance data to calculate Gini coefficient
  // For now, use holder count as proxy
  const distribution = Math.min(100, metrics.uniqueHolders * 2);

  // Overall score (weighted average)
  const overall = Math.round(
    tradingActivity * 0.3 +
      holderGrowth * 0.25 +
      retention * 0.25 +
      distribution * 0.2
  );

  return {
    overall,
    tradingActivity: Math.round(tradingActivity),
    holderGrowth: Math.round(holderGrowth),
    retention: Math.round(retention),
    distribution: Math.round(distribution),
  };
}

/**
 * Generate highlights/talking points for the report.
 *
 * @param metrics - Community metrics
 * @param score - Engagement score
 * @returns Array of highlight strings
 */
function generateHighlights(
  metrics: CommunityMetrics,
  score: EngagementScore
): string[] {
  const highlights: string[] = [];

  if (metrics.uniqueHolders > 100) {
    highlights.push(`🎉 ${metrics.uniqueHolders} unique holders`);
  }

  if (metrics.newHolders24h > 10) {
    highlights.push(`📈 ${metrics.newHolders24h} new holders in 24h`);
  }

  if (parseFloat(metrics.volumeMon24h) > 1) {
    highlights.push(`💰 ${metrics.volumeMon24h} MON volume (24h)`);
  }

  if (score.overall >= 70) {
    highlights.push(`⭐ High engagement score: ${score.overall}/100`);
  } else if (score.overall >= 50) {
    highlights.push(`📊 Moderate engagement: ${score.overall}/100`);
  }

  if (metrics.priceChangePct24h > 10) {
    highlights.push(`🚀 Price up ${metrics.priceChangePct24h.toFixed(1)}% (24h)`);
  }

  if (highlights.length === 0) {
    highlights.push('📋 Building community momentum...');
  }

  return highlights;
}

/**
 * Generate full traction report.
 *
 * @param tokenAddress - Token to analyze
 * @returns Traction report
 */
export async function generateTractionReport(tokenAddress: Address): Promise<TractionReport> {
  const publicClient = getPublicClient();

  // Get token info
  const [symbol] = await Promise.all([
    withRetry(() =>
      publicClient.readContract({
        address: tokenAddress,
        abi: ERC20_ABI,
        functionName: 'symbol',
      })
    ),
  ]);

  // Get metrics
  const communityMetrics = await getCommunityMetrics(tokenAddress);

  // Calculate scores
  const engagementScore = calculateEngagementScore(communityMetrics);

  // Generate highlights
  const highlights = generateHighlights(communityMetrics, engagementScore);

  // Update Prometheus metrics
  metricSetHoldersCount(communityMetrics.uniqueHolders);
  metricSetEngagementScore(engagementScore.overall);

  return {
    tokenAddress,
    tokenSymbol: symbol as string,
    timestamp: new Date().toISOString(),
    communityMetrics,
    engagementScore,
    growth: {
      holdersGrowth7d: 0, // Would calculate from historical data
      volumeGrowth7d: 0,
      priceGrowth7d: 0,
    },
    highlights,
  };
}

/**
 * Print traction report to console.
 */
function printReport(report: TractionReport): void {
  logSeparator();
  log('📊', `TRACTION REPORT - $${report.tokenSymbol}`);
  logSeparator();

  console.log(`\n🪙 Token: ${report.tokenAddress}`);
  console.log(`📅 Generated: ${report.timestamp}\n`);

  console.log('📈 COMMUNITY METRICS:');
  console.log(`   Unique Holders:     ${report.communityMetrics.uniqueHolders}`);
  console.log(`   New Holders (24h):  ${report.communityMetrics.newHolders24h}`);
  console.log(`   Active Traders (7d): ${report.communityMetrics.activeTraders7d}`);
  console.log(`   Transactions (24h): ${report.communityMetrics.transactions24h}`);
  console.log(`   Volume (24h):       ${report.communityMetrics.volumeMon24h} MON`);
  console.log(`   Market Cap:         ${report.communityMetrics.marketCapMon} MON`);
  console.log(`   Price Change (24h): ${report.communityMetrics.priceChangePct24h.toFixed(2)}%`);

  console.log('\n⭐ ENGAGEMENT SCORE:');
  console.log(`   Overall:         ${report.engagementScore.overall}/100`);
  console.log(`   Trading Activity: ${report.engagementScore.tradingActivity}/100`);
  console.log(`   Holder Growth:    ${report.engagementScore.holderGrowth}/100`);
  console.log(`   Retention:        ${report.engagementScore.retention}/100`);
  console.log(`   Distribution:     ${report.engagementScore.distribution}/100`);

  console.log('\n✨ HIGHLIGHTS:');
  for (const highlight of report.highlights) {
    console.log(`   ${highlight}`);
  }

  console.log('');
}

// ============================================================================
// CLI
// ============================================================================

const CLI_CONFIG: CliConfig = {
  name: 'traction-metrics',
  description: 'Track and report community traction metrics.',
  usage: 'npx tsx src/scripts/traction-metrics.ts [options]',
  options: [
    { name: 'token', short: 't', description: 'Token address (defaults to MOLT_TOKEN_ADDRESS)' },
    { name: 'export', short: 'e', description: 'Export report to JSON file' },
    { name: 'json', description: 'Output as JSON to stdout' },
  ],
  examples: [
    'npx tsx src/scripts/traction-metrics.ts',
    'npx tsx src/scripts/traction-metrics.ts --export report.json',
    'npx tsx src/scripts/traction-metrics.ts --json',
  ],
};

async function main(): Promise<void> {
  const args = parseArgs();

  if (wantsHelp(args)) {
    printHelp(CLI_CONFIG);
    process.exit(0);
  }

  // Get token address
  const tokenArg = (args.token as string) || (args.t as string);
  const tokenAddress = tokenArg
    ? validateAddress(tokenArg, 'token')
    : getMoltTokenAddress();

  const report = await generateTractionReport(tokenAddress);

  // Export to file if requested
  const exportPath = (args.export as string) || (args.e as string);
  if (exportPath) {
    writeFileSync(exportPath, JSON.stringify(report, null, 2));
    log('✅', `Report exported to ${exportPath}`);
  }

  // Output
  if (args.json) {
    console.log(JSON.stringify(report, null, 2));
  } else {
    printReport(report);
  }
}

// Run if main module
const isMainModule = process.argv[1]?.includes('traction-metrics');
if (isMainModule) {
  main().catch((err) => {
    console.error('❌ Error:', err.message);
    process.exit(1);
  });
}
