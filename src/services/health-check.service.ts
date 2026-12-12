import { randomUUID } from 'node:crypto';
import { elapsedMilliseconds } from '../utils/response-time.js';
import type { CheckResult, Endpoint } from '../types/monitor.types.js';
type Fetcher = (input: string, init?: RequestInit) => Promise<Response>;
export class HealthCheckService {
  private controllers = new Set<AbortController>();
  constructor(private fetcher: Fetcher = fetch) {}
  async check(endpoint: Endpoint): Promise<CheckResult> {
    const controller = new AbortController();
    this.controllers.add(controller);
    let timedOut = false;
    const timer = setTimeout(() => {
      timedOut = true;
      controller.abort();
    }, endpoint.timeoutMs);
    const start = performance.now();
    const result: CheckResult = {
      id: randomUUID(),
      endpointId: endpoint.id,
      endpointName: endpoint.name,
      url: endpoint.url,
      method: endpoint.method,
      expectedStatus: endpoint.expectedStatus,
      revision: endpoint.revision,
      status: 'Down',
      responseTimeMs: 0,
      statusCode: null,
      success: false,
      error: null,
      checkedAt: new Date().toISOString(),
    };
    try {
      const response = await this.fetcher(endpoint.url, {
        method: endpoint.method,
        signal: controller.signal,
        redirect: 'manual',
        headers: { 'User-Agent': 'API-Status-Monitor/1.0', Accept: 'application/json, */*' },
      });
      result.responseTimeMs = elapsedMilliseconds(start);
      result.statusCode = response.status;
      result.success = response.status === endpoint.expectedStatus;
      if (result.success) {
        result.status =
          result.responseTimeMs > endpoint.degradedAfterMs ? 'Degraded' : 'Operational';
        if (result.status === 'Degraded')
          result.error = `Response exceeded the ${endpoint.degradedAfterMs} ms latency threshold.`;
      } else {
        result.status = response.status >= 400 ? 'Down' : 'Degraded';
        result.error = `Expected HTTP ${endpoint.expectedStatus}, received HTTP ${response.status}.`;
      }
      // Only headers are needed. Avoid retaining or downloading unbounded response bodies.
      await response.body?.cancel().catch(() => undefined);
    } catch (error) {
      result.responseTimeMs = elapsedMilliseconds(start);
      const code =
        error instanceof Error &&
        error.cause &&
        typeof error.cause === 'object' &&
        'code' in error.cause
          ? String(error.cause.code)
          : '';
      result.error = timedOut
        ? `Request timed out after ${endpoint.timeoutMs} ms.`
        : controller.signal.aborted
          ? 'Check cancelled during shutdown.'
          : ['ENOTFOUND', 'EAI_AGAIN'].includes(code)
            ? 'DNS resolution failed.'
            : code === 'ECONNREFUSED'
              ? 'Connection refused.'
              : error instanceof Error
                ? `Connection failed: ${error.message}${code ? ` (${code})` : ''}`
                : 'An unexpected request error occurred.';
    } finally {
      clearTimeout(timer);
      this.controllers.delete(controller);
    }
    return result;
  }
  abortAll(): void {
    for (const controller of this.controllers) controller.abort();
  }
}
