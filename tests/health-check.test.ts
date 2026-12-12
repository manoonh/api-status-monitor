import { describe, it, expect, vi } from 'vitest';
import { HealthCheckService } from '../src/services/health-check.service.js';
import { elapsedMilliseconds } from '../src/utils/response-time.js';
import { endpointSchema, parse } from '../src/middleware/validation.middleware.js';
import type { Endpoint } from '../src/types/monitor.types.js';
const endpoint: Endpoint = {
  id: '00000000-0000-4000-8000-000000000001',
  name: 'Test',
  url: 'https://example.test/health',
  method: 'GET',
  expectedStatus: 200,
  intervalSeconds: 30,
  timeoutMs: 100,
  degradedAfterMs: 1000,
  enabled: true,
  revision: 1,
  nextCheckAt: 0,
  createdAt: new Date().toISOString(),
  updatedAt: new Date().toISOString(),
};
describe('HTTP checks', () => {
  it('records successful response status and nonnegative duration', async () => {
    const fetcher = vi.fn(async () => new Response('{}', { status: 200 }));
    const result = await new HealthCheckService(fetcher).check(endpoint);
    expect(result).toMatchObject({
      status: 'Operational',
      statusCode: 200,
      success: true,
      error: null,
    });
    expect(result.responseTimeMs).toBeGreaterThanOrEqual(0);
    expect(fetcher.mock.calls).toHaveLength(1);
  });
  it.each([400, 404, 429, 500, 503])('marks unexpected HTTP %s down', async (status) => {
    const result = await new HealthCheckService(async () => new Response(null, { status })).check(
      endpoint,
    );
    expect(result.status).toBe('Down');
    expect(result.success).toBe(false);
    expect(result.error).toContain(`received HTTP ${status}`);
  });
  it('marks unexpected successful status degraded', async () => {
    const result = await new HealthCheckService(
      async () => new Response(null, { status: 201 }),
    ).check(endpoint);
    expect(result.status).toBe('Degraded');
    expect(result.success).toBe(false);
  });
  it('uses the explicitly configured expected status', async () => {
    const result = await new HealthCheckService(
      async () => new Response(null, { status: 404 }),
    ).check({ ...endpoint, expectedStatus: 404 });
    expect(result.status).toBe('Operational');
    expect(result.success).toBe(true);
  });
  it('measures real elapsed latency and marks a slow response degraded', async () => {
    const result = await new HealthCheckService(async () => {
      await new Promise((resolve) => setTimeout(resolve, 30));
      return new Response(null);
    }).check({ ...endpoint, degradedAfterMs: 5 });
    expect(result.responseTimeMs).toBeGreaterThanOrEqual(20);
    expect(result.status).toBe('Degraded');
    expect(result.success).toBe(true);
  });
  it('aborts timed-out requests and records a result', async () => {
    const result = await new HealthCheckService(
      (_url, init) =>
        new Promise((_resolve, reject) =>
          init?.signal?.addEventListener(
            'abort',
            () => reject(new DOMException('aborted', 'AbortError')),
            { once: true },
          ),
        ),
    ).check(endpoint);
    expect(result.status).toBe('Down');
    expect(result.statusCode).toBeNull();
    expect(result.error).toContain('timed out');
    expect(result.responseTimeMs).toBeGreaterThanOrEqual(90);
  });
  it.each([
    ['ENOTFOUND', 'DNS resolution failed'],
    ['EAI_AGAIN', 'DNS resolution failed'],
    ['ECONNREFUSED', 'Connection refused'],
    ['ECONNRESET', 'Connection failed'],
  ])('classifies %s', async (code, message) => {
    const result = await new HealthCheckService(async () => {
      throw new TypeError('fetch failed', { cause: { code } });
    }).check(endpoint);
    expect(result.error).toContain(message);
    expect(result.success).toBe(false);
  });
  it('handles unexpected thrown values', async () => {
    const result = await new HealthCheckService(async () => {
      throw 'failure';
    }).check(endpoint);
    expect(result.error).toContain('unexpected');
  });
  it('does not follow redirects silently', async () => {
    const fetcher = vi.fn(async (_url: string, init?: RequestInit) => {
      expect(init?.redirect).toBe('manual');
      return new Response(null, { status: 302 });
    });
    expect((await new HealthCheckService(fetcher).check(endpoint)).status).toBe('Degraded');
  });
  it('supports cancellation during shutdown', async () => {
    const health = new HealthCheckService(
      (_url, init) =>
        new Promise((_resolve, reject) =>
          init?.signal?.addEventListener('abort', () =>
            reject(new DOMException('aborted', 'AbortError')),
          ),
        ),
    );
    const checking = health.check(endpoint);
    health.abortAll();
    expect((await checking).error).toContain('shutdown');
  });
});
describe('validation and timing', () => {
  it.each([
    'not a url',
    'ftp://example.com',
    'javascript:alert(1)',
    'https://user:pass@example.com',
    'https://example.com/#fragment',
  ])('rejects invalid monitor URL %s', (url) => {
    expect(() => parse(endpointSchema, { name: 'test', url })).toThrow();
  });
  it('applies defaults and rejects unsafe intervals and unknown fields', () => {
    expect(parse(endpointSchema, { name: ' Test ', url: endpoint.url })).toMatchObject({
      name: 'Test',
      method: 'GET',
      intervalSeconds: 30,
    });
    expect(() =>
      parse(endpointSchema, { name: 'Test', url: endpoint.url, intervalSeconds: 1 }),
    ).toThrow();
    expect(() => parse(endpointSchema, { name: 'Test', url: endpoint.url, extra: 1 })).toThrow();
  });
  it('measures and rounds milliseconds without negative durations', () => {
    expect(elapsedMilliseconds(10, 15.1234)).toBe(5.12);
    expect(elapsedMilliseconds(10, 5)).toBe(0);
  });
});
