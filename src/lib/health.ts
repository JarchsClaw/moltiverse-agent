/**
 * Health check HTTP server for container orchestration.
 * Provides /health and /ready endpoints.
 * @module lib/health
 */

import { createServer, type Server, type IncomingMessage, type ServerResponse } from 'http';
import { getMetricsOutput } from './metrics.js';
import { createLogger } from './logger.js';

const log = createLogger('health');

let server: Server | null = null;
let healthDataProvider: (() => Record<string, unknown>) | null = null;

/**
 * Set a function to provide custom health data.
 *
 * @param provider - Function returning health data object
 *
 * @example
 * setHealthDataProvider(() => ({
 *   cycleCount: state.cycleCount,
 *   lastCheck: state.lastCheck?.toISOString(),
 * }));
 */
export function setHealthDataProvider(provider: () => Record<string, unknown>): void {
  healthDataProvider = provider;
}

/**
 * Start the health check HTTP server.
 * Listens on HEALTH_PORT (default: 8080).
 *
 * Endpoints:
 * - GET /health - Returns 200 if running
 * - GET /ready - Returns 200 if ready to accept work
 * - GET /metrics - Returns Prometheus metrics
 */
export function startHealthServer(): void {
  if (server) {
    log.warn('Health server already running');
    return;
  }

  const port = parseInt(process.env.HEALTH_PORT || '8080', 10);

  server = createServer((req: IncomingMessage, res: ServerResponse) => {
    const url = req.url || '/';

    if (url === '/health' || url === '/healthz') {
      // Basic liveness check
      const data = healthDataProvider ? healthDataProvider() : {};

      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(
        JSON.stringify({
          status: 'healthy',
          timestamp: new Date().toISOString(),
          ...data,
        })
      );
    } else if (url === '/ready' || url === '/readyz') {
      // Readiness check - more detailed
      const data = healthDataProvider ? healthDataProvider() : {};

      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(
        JSON.stringify({
          status: 'ready',
          timestamp: new Date().toISOString(),
          ...data,
        })
      );
    } else if (url === '/metrics') {
      // Prometheus metrics
      res.writeHead(200, { 'Content-Type': 'text/plain' });
      res.end(getMetricsOutput());
    } else {
      res.writeHead(404, { 'Content-Type': 'text/plain' });
      res.end('Not Found');
    }
  });

  server.listen(port, () => {
    log.info({ port }, 'Health server started');
  });

  server.on('error', (err) => {
    log.error({ err }, 'Health server error');
  });
}

/**
 * Stop the health check server.
 */
export async function stopHealthServer(): Promise<void> {
  if (!server) {
    return;
  }

  return new Promise((resolve, reject) => {
    server!.close((err) => {
      if (err) {
        log.error({ err }, 'Error stopping health server');
        reject(err);
      } else {
        log.info('Health server stopped');
        server = null;
        resolve();
      }
    });
  });
}

/**
 * Check if health server is running.
 */
export function isHealthServerRunning(): boolean {
  return server !== null;
}
