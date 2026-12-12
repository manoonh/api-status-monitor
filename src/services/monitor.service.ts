import { Repository } from './repository.js';
import { EndpointService } from './endpoint.service.js';
import { HealthCheckService } from './health-check.service.js';
import { ApiError } from '../utils/errors.js';
import type { CheckResult, HistoryFilter, Statistics } from '../types/monitor.types.js';
export class MonitorService {
  private inFlight = new Map<string, Promise<CheckResult>>();
  private stopping = false;
  constructor(
    private repository: Repository,
    private endpoints: EndpointService,
    private health: HealthCheckService,
  ) {}
  check(id: string): Promise<CheckResult> {
    if (this.stopping) return Promise.reject(new ApiError(503, 'Monitoring is shutting down.'));
    const existing = this.inFlight.get(id);
    if (existing) return existing;
    const endpoint = this.endpoints.get(id);
    this.repository.defer(id, Date.now() + endpoint.intervalSeconds * 1000);
    const promise = this.health
      .check(endpoint)
      .then((result) => {
        this.endpoints.get(id);
        this.repository.save(result);
        return result;
      })
      .finally(() => {
        this.inFlight.delete(id);
      });
    this.inFlight.set(id, promise);
    return promise;
  }
  history(filter: HistoryFilter) {
    if (filter.endpointId) this.endpoints.get(filter.endpointId);
    return this.repository.history(filter);
  }
  stats(filter: HistoryFilter): Statistics {
    if (filter.endpointId) this.endpoints.get(filter.endpointId);
    const all = this.endpoints.list();
    const enabled = all.filter(
      (value) => value.enabled && (!filter.endpointId || value.id === filter.endpointId),
    );
    return {
      totalEndpoints: filter.endpointId ? 1 : all.length,
      monitoredEndpoints: enabled.length,
      operational: enabled.filter((value) => value.status === 'Operational').length,
      degraded: enabled.filter((value) => value.status === 'Degraded').length,
      down: enabled.filter((value) => value.status === 'Down').length,
      unknown: enabled.filter((value) => value.status === 'Unknown').length,
      ...this.repository.aggregate({ ...filter, failuresOnly: undefined }),
      recentFailures: this.repository.history({
        ...filter,
        failuresOnly: true,
        limit: 5,
        offset: 0,
      }).results,
    };
  }
  async stop(): Promise<void> {
    this.stopping = true;
    this.health.abortAll();
    await Promise.allSettled(this.inFlight.values());
  }
}
