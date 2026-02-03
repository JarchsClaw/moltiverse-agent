/**
 * Prometheus-compatible metrics for monitoring.
 * Tracks agent performance, transactions, and health.
 * @module lib/metrics
 */

import { createLogger } from './logger.js';

const log = createLogger('metrics');

// ============================================================================
// METRIC TYPES
// ============================================================================

interface Counter {
  name: string;
  help: string;
  value: number;
  labels: Record<string, string>;
}

interface Gauge {
  name: string;
  help: string;
  value: number;
  labels: Record<string, string>;
}

interface Histogram {
  name: string;
  help: string;
  buckets: number[];
  values: number[];
  sum: number;
  count: number;
  labels: Record<string, string>;
}

// ============================================================================
// METRIC STORAGE
// ============================================================================

const counters: Map<string, Counter> = new Map();
const gauges: Map<string, Gauge> = new Map();
const histograms: Map<string, Histogram> = new Map();

// ============================================================================
// MOLT AGENT METRICS
// ============================================================================

// Counters
const METRIC_CYCLES_TOTAL = 'molt_cycles_total';
const METRIC_CYCLES_FAILED = 'molt_cycles_failed_total';
const METRIC_FEES_CLAIMED_TOTAL = 'molt_fees_claimed_total';
const METRIC_DISTRIBUTIONS_TOTAL = 'molt_distributions_total';
const METRIC_SWAPS_TOTAL = 'molt_swaps_total';
const METRIC_TASKS_COMPLETED = 'molt_tasks_completed_total';
const METRIC_TASKS_FAILED = 'molt_tasks_failed_total';

// Gauges
const METRIC_MON_BALANCE = 'molt_mon_balance';
const METRIC_TOKEN_BALANCE = 'molt_token_balance';
const METRIC_HOLDERS_COUNT = 'molt_holders_count';
const METRIC_ENGAGEMENT_SCORE = 'molt_engagement_score';

// Histograms
const METRIC_CYCLE_DURATION = 'molt_cycle_duration_seconds';
const METRIC_TX_DURATION = 'molt_tx_duration_seconds';

// Initialize counters
function initCounter(name: string, help: string): void {
  if (!counters.has(name)) {
    counters.set(name, { name, help, value: 0, labels: {} });
  }
}

// Initialize gauges
function initGauge(name: string, help: string): void {
  if (!gauges.has(name)) {
    gauges.set(name, { name, help, value: 0, labels: {} });
  }
}

// Initialize histograms
function initHistogram(name: string, help: string, buckets: number[]): void {
  if (!histograms.has(name)) {
    histograms.set(name, {
      name,
      help,
      buckets,
      values: new Array(buckets.length).fill(0),
      sum: 0,
      count: 0,
      labels: {},
    });
  }
}

// Initialize all metrics
function initMetrics(): void {
  initCounter(METRIC_CYCLES_TOTAL, 'Total number of autonomy cycles run');
  initCounter(METRIC_CYCLES_FAILED, 'Total number of failed cycles');
  initCounter(METRIC_FEES_CLAIMED_TOTAL, 'Total fees claimed in MON');
  initCounter(METRIC_DISTRIBUTIONS_TOTAL, 'Total distributions to holders');
  initCounter(METRIC_SWAPS_TOTAL, 'Total swaps executed');
  initCounter(METRIC_TASKS_COMPLETED, 'Total tasks completed');
  initCounter(METRIC_TASKS_FAILED, 'Total tasks failed');

  initGauge(METRIC_MON_BALANCE, 'Current MON balance');
  initGauge(METRIC_TOKEN_BALANCE, 'Current token balance');
  initGauge(METRIC_HOLDERS_COUNT, 'Current number of token holders');
  initGauge(METRIC_ENGAGEMENT_SCORE, 'Current community engagement score');

  initHistogram(
    METRIC_CYCLE_DURATION,
    'Duration of autonomy cycles in seconds',
    [0.1, 0.5, 1, 2, 5, 10, 30, 60]
  );
  initHistogram(
    METRIC_TX_DURATION,
    'Duration of transactions in seconds',
    [0.5, 1, 2, 5, 10, 30]
  );
}

// Initialize on load
initMetrics();

// ============================================================================
// METRIC HELPERS
// ============================================================================

/**
 * Increment a counter.
 */
function incCounter(name: string, value = 1): void {
  const counter = counters.get(name);
  if (counter) {
    counter.value += value;
  }
}

/**
 * Set a gauge value.
 */
function setGauge(name: string, value: number): void {
  const gauge = gauges.get(name);
  if (gauge) {
    gauge.value = value;
  }
}

/**
 * Observe a histogram value.
 */
function observeHistogram(name: string, value: number): void {
  const histogram = histograms.get(name);
  if (histogram) {
    histogram.sum += value;
    histogram.count++;
    for (let i = 0; i < histogram.buckets.length; i++) {
      if (value <= histogram.buckets[i]) {
        histogram.values[i]++;
      }
    }
  }
}

// ============================================================================
// PUBLIC API
// ============================================================================

/**
 * Record that a cycle started.
 */
export function metricCycleStarted(): void {
  incCounter(METRIC_CYCLES_TOTAL);
}

/**
 * Record a completed cycle with duration.
 */
export function metricCycleCompleted(durationMs: number): void {
  observeHistogram(METRIC_CYCLE_DURATION, durationMs / 1000);
}

/**
 * Record a failed cycle.
 */
export function metricCycleFailed(reason: string): void {
  incCounter(METRIC_CYCLES_FAILED);
  log.warn({ reason }, 'Cycle failed');
}

/**
 * Record fees claimed.
 */
export function metricFeesClaimed(amountMon: number): void {
  incCounter(METRIC_FEES_CLAIMED_TOTAL, amountMon);
}

/**
 * Record a distribution.
 */
export function metricDistribution(): void {
  incCounter(METRIC_DISTRIBUTIONS_TOTAL);
}

/**
 * Record a swap.
 */
export function metricSwap(): void {
  incCounter(METRIC_SWAPS_TOTAL);
}

/**
 * Record a completed task.
 */
export function metricTaskCompleted(): void {
  incCounter(METRIC_TASKS_COMPLETED);
}

/**
 * Record a failed task.
 */
export function metricTaskFailed(): void {
  incCounter(METRIC_TASKS_FAILED);
}

/**
 * Update MON balance gauge.
 */
export function metricSetMonBalance(balance: number): void {
  setGauge(METRIC_MON_BALANCE, balance);
}

/**
 * Update token balance gauge.
 */
export function metricSetTokenBalance(balance: number): void {
  setGauge(METRIC_TOKEN_BALANCE, balance);
}

/**
 * Update holders count gauge.
 */
export function metricSetHoldersCount(count: number): void {
  setGauge(METRIC_HOLDERS_COUNT, count);
}

/**
 * Update engagement score gauge.
 */
export function metricSetEngagementScore(score: number): void {
  setGauge(METRIC_ENGAGEMENT_SCORE, score);
}

/**
 * Record transaction duration.
 */
export function metricTxDuration(durationMs: number): void {
  observeHistogram(METRIC_TX_DURATION, durationMs / 1000);
}

/**
 * Generate Prometheus-compatible metrics output.
 */
export function getMetricsOutput(): string {
  const lines: string[] = [];

  // Counters
  for (const counter of counters.values()) {
    lines.push(`# HELP ${counter.name} ${counter.help}`);
    lines.push(`# TYPE ${counter.name} counter`);
    lines.push(`${counter.name} ${counter.value}`);
  }

  // Gauges
  for (const gauge of gauges.values()) {
    lines.push(`# HELP ${gauge.name} ${gauge.help}`);
    lines.push(`# TYPE ${gauge.name} gauge`);
    lines.push(`${gauge.name} ${gauge.value}`);
  }

  // Histograms
  for (const histogram of histograms.values()) {
    lines.push(`# HELP ${histogram.name} ${histogram.help}`);
    lines.push(`# TYPE ${histogram.name} histogram`);

    let cumulative = 0;
    for (let i = 0; i < histogram.buckets.length; i++) {
      cumulative += histogram.values[i];
      lines.push(`${histogram.name}_bucket{le="${histogram.buckets[i]}"} ${cumulative}`);
    }
    lines.push(`${histogram.name}_bucket{le="+Inf"} ${histogram.count}`);
    lines.push(`${histogram.name}_sum ${histogram.sum}`);
    lines.push(`${histogram.name}_count ${histogram.count}`);
  }

  return lines.join('\n');
}

/**
 * Reset all metrics (for testing).
 */
export function resetMetrics(): void {
  counters.clear();
  gauges.clear();
  histograms.clear();
  initMetrics();
}
