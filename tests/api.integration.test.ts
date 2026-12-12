import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { once } from 'node:events';
import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { openDatabase } from '../src/config/database.js';
import { createApp } from '../src/app.js';
import { HealthCheckService } from '../src/services/health-check.service.js';
import { MonitoringJob } from '../src/jobs/monitoring.job.js';
import type { EndpointView, CheckResult } from '../src/types/monitor.types.js';
let database: ReturnType<typeof openDatabase>,
  services: ReturnType<typeof createApp>,
  server: Server,
  base: string;
const mockFetch = vi.fn(async () => new Response(null, { status: 200 }));
beforeEach(async () => {
  mockFetch.mockReset();
  mockFetch.mockImplementation(async () => new Response(null, { status: 200 }));
  database = openDatabase(':memory:');
  services = createApp(database, { health: new HealthCheckService(mockFetch), enableDemo: true });
  server = services.app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
afterEach(async () => {
  await services.monitor.stop();
  await new Promise<void>((resolve) => server.close(() => resolve()));
  database.close();
});
async function request(path: string, method = 'GET', body?: unknown) {
  const response = await fetch(base + path, {
    method,
    headers: { 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  return { response, body: response.status === 204 ? null : await response.json() };
}
async function create(name = 'Test', extras: Record<string, unknown> = {}): Promise<EndpointView> {
  const { body } = await request('/api/endpoints', 'POST', {
    name,
    url: 'https://example.test/health',
    ...extras,
  });
  return body.data;
}

describe('endpoint REST API', () => {
  it('creates, reads, updates and deletes endpoints', async () => {
    const { response, body } = await request('/api/endpoints', 'POST', {
      name: 'Original',
      url: 'https://example.test',
    });
    expect(response.status).toBe(201);
    const id = body.data.id;
    expect((await request('/api/endpoints')).body.data).toHaveLength(1);
    expect((await request(`/api/endpoints/${id}`)).body.data.status).toBe('Unknown');
    const updated = await request(`/api/endpoints/${id}`, 'PUT', {
      name: 'Updated',
      url: 'https://example.test/new',
      enabled: false,
    });
    expect(updated.body.data).toMatchObject({ name: 'Updated', enabled: false, revision: 2 });
    expect((await request(`/api/endpoints/${id}`, 'DELETE')).response.status).toBe(204);
    expect((await request(`/api/endpoints/${id}`)).response.status).toBe(404);
  });
  it('returns structured validation errors and validates IDs', async () => {
    const result = await request('/api/endpoints', 'POST', { name: '', url: 'bad' });
    expect(result.response.status).toBe(400);
    expect(result.body.error.details.length).toBeGreaterThan(0);
    expect((await request('/api/endpoints/not-an-id')).response.status).toBe(400);
    expect(
      (await request('/api/endpoints/00000000-0000-4000-8000-000000000001')).response.status,
    ).toBe(404);
  });
  it('handles malformed JSON and unknown API routes centrally', async () => {
    const response = await fetch(base + '/api/endpoints', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: '{bad',
    });
    expect(response.status).toBe(400);
    expect((await response.json()).error.message).toContain('not valid JSON');
    expect((await request('/api/missing')).response.status).toBe(404);
  });
  it('stores manual checks and calculates statistics from all matching records', async () => {
    const endpoint = await create();
    mockFetch
      .mockImplementationOnce(async () => new Response(null, { status: 200 }))
      .mockImplementationOnce(async () => new Response(null, { status: 503 }));
    await request(`/api/endpoints/${endpoint.id}/check`, 'POST');
    await request(`/api/endpoints/${endpoint.id}/check`, 'POST');
    const stats = (await request('/api/monitoring/stats')).body.data;
    expect(stats).toMatchObject({ totalChecks: 2, successfulChecks: 1, uptime: 50, down: 1 });
    expect(stats.averageResponseTimeMs).toBeGreaterThanOrEqual(0);
    expect(stats.recentFailures).toHaveLength(1);
    const history = (await request(`/api/monitoring/history?endpointId=${endpoint.id}&limit=1`))
      .body.data;
    expect(history).toMatchObject({ total: 2, limit: 1, offset: 0 });
    expect(history.results).toHaveLength(1);
    expect((await request(`/api/endpoints/${endpoint.id}`)).body.data).toMatchObject({
      status: 'Down',
      uptime: 50,
      totalChecks: 2,
    });
  });
  it('returns null percentages before checks and excludes disabled endpoints from live counts', async () => {
    await create('Paused', { enabled: false });
    const stats = (await request('/api/monitoring/stats')).body.data;
    expect(stats).toMatchObject({
      monitoredEndpoints: 0,
      totalEndpoints: 1,
      totalChecks: 0,
      uptime: null,
      averageResponseTimeMs: null,
    });
  });
  it('filters by UTC time, endpoint and failures; validates pagination and reversed dates', async () => {
    const first = await create('First'),
      second = await create('Second');
    await services.monitor.check(first.id);
    await services.monitor.check(second.id);
    expect((await request(`/api/monitoring/history?endpointId=${first.id}`)).body.data.total).toBe(
      1,
    );
    expect(
      (await request('/api/monitoring/history?from=2099-01-01T00:00:00Z')).body.data.total,
    ).toBe(0);
    expect((await request('/api/monitoring/history?failuresOnly=true')).body.data.total).toBe(0);
    expect((await request('/api/monitoring/history?limit=501')).response.status).toBe(400);
    expect(
      (await request('/api/monitoring/history?from=2026-12-12T00:00:00Z&to=2026-12-11T00:00:00Z'))
        .response.status,
    ).toBe(400);
  });
  it('removes associated history when an endpoint is deleted', async () => {
    const endpoint = await create();
    await services.monitor.check(endpoint.id);
    await request(`/api/endpoints/${endpoint.id}`, 'DELETE');
    expect((await request('/api/monitoring/history')).body.data.total).toBe(0);
  });
});

describe('scheduler and concurrency', () => {
  it('coalesces overlapping manual and scheduled checks', async () => {
    const endpoint = await create();
    mockFetch.mockImplementation(async () => {
      await new Promise((resolve) => setTimeout(resolve, 30));
      return new Response(null);
    });
    const first = services.monitor.check(endpoint.id),
      second = services.monitor.check(endpoint.id);
    expect(first).toBe(second);
    const job = new MonitoringJob(services.repository, services.monitor, 2);
    await Promise.all([first, second, job.tick()]);
    expect(mockFetch).toHaveBeenCalledTimes(1);
    expect(services.repository.history({ limit: 10, offset: 0 }).total).toBe(1);
  });
  it('keeps checking other endpoints after a network failure', async () => {
    await create('First');
    await create('Second');
    mockFetch.mockRejectedValueOnce(new TypeError('network unavailable'));
    await new MonitoringJob(services.repository, services.monitor, 2).tick();
    const history = services.repository.history({ limit: 10, offset: 0 });
    expect(history.total).toBe(2);
    expect(history.results.filter((result) => result.success)).toHaveLength(1);
  });
  it('skips disabled endpoints and does not repeat checks before their interval', async () => {
    await create('Paused', { enabled: false });
    await create('Active');
    const job = new MonitoringJob(services.repository, services.monitor);
    await job.tick();
    await job.tick();
    expect(mockFetch).toHaveBeenCalledTimes(1);
  });
  it('limits scheduled concurrent requests', async () => {
    let active = 0,
      peak = 0;
    for (let index = 0; index < 5; index++) await create(`Endpoint ${index}`);
    mockFetch.mockImplementation(async () => {
      active++;
      peak = Math.max(peak, active);
      await new Promise((resolve) => setTimeout(resolve, 10));
      active--;
      return new Response(null);
    });
    await new MonitoringJob(services.repository, services.monitor, 2).tick();
    expect(peak).toBe(2);
    expect(mockFetch).toHaveBeenCalledTimes(5);
  });
  it('keeps old-config history without presenting it as current after an edit', async () => {
    const endpoint = await create();
    mockFetch.mockImplementation(async () => {
      await new Promise((resolve) => setTimeout(resolve, 30));
      return new Response(null);
    });
    const checking = services.monitor.check(endpoint.id);
    services.endpoints.update(endpoint.id, {
      ...endpoint,
      name: 'Changed',
      url: 'https://example.test/new',
    });
    await checking;
    expect(services.endpoints.view(services.endpoints.get(endpoint.id)).status).toBe('Unknown');
    expect(services.repository.history({ limit: 10, offset: 0 }).results[0].url).toBe(
      'https://example.test/health',
    );
  });
  it('does not resurrect an endpoint deleted during an in-flight check', async () => {
    const endpoint = await create();
    mockFetch.mockImplementation(async () => {
      await new Promise((resolve) => setTimeout(resolve, 20));
      return new Response(null);
    });
    const checking = services.monitor.check(endpoint.id);
    services.endpoints.delete(endpoint.id);
    await expect(checking).rejects.toMatchObject({ status: 404 });
    expect(services.repository.list()).toHaveLength(0);
  });
  it('persists endpoints and checks across reopening a SQLite file', async () => {
    const { mkdtemp, rm } = await import('node:fs/promises');
    const { tmpdir } = await import('node:os');
    const { join } = await import('node:path');
    const folder = await mkdtemp(join(tmpdir(), 'api-monitor-test-'));
    try {
      const path = join(folder, 'monitor.sqlite');
      let db = openDatabase(path);
      const first = createApp(db);
      const endpoint = first.endpoints.create({
        name: 'Persistent',
        url: 'https://example.test',
        method: 'GET',
        expectedStatus: 200,
        intervalSeconds: 30,
        timeoutMs: 100,
        degradedAfterMs: 1000,
        enabled: true,
      });
      const record: CheckResult = {
        id: 'saved-result',
        endpointId: endpoint.id,
        endpointName: endpoint.name,
        url: endpoint.url,
        method: 'GET',
        expectedStatus: 200,
        revision: 1,
        status: 'Operational',
        responseTimeMs: 12,
        statusCode: 200,
        success: true,
        error: null,
        checkedAt: new Date().toISOString(),
      };
      first.repository.save(record);
      db.close();
      db = openDatabase(path);
      const second = createApp(db);
      expect(second.endpoints.list()[0].latest?.responseTimeMs).toBe(12);
      db.close();
    } finally {
      const { dirname, basename, resolve } = await import('node:path');
      if (
        resolve(dirname(folder)) !== resolve(tmpdir()) ||
        !basename(folder).startsWith('api-monitor-test-')
      )
        throw new Error('Unexpected temporary directory.');
      await rm(folder, { recursive: true, force: true });
    }
  });
});
