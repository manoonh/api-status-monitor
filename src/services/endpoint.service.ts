import { Repository } from './repository.js';
import { ApiError } from '../utils/errors.js';
import type { Endpoint, EndpointInput, EndpointView } from '../types/monitor.types.js';
export class EndpointService {
  constructor(
    private repository: Repository,
    private maxEndpoints = 100,
  ) {}
  get(id: string): Endpoint {
    const value = this.repository.get(id);
    if (!value) throw new ApiError(404, 'Endpoint not found.');
    return value;
  }
  view(value: Endpoint): EndpointView {
    const latest = this.repository.latest(value.id, value.revision);
    const aggregate = this.repository.aggregate({ endpointId: value.id, limit: 1, offset: 0 });
    return {
      ...value,
      latest,
      status: value.enabled ? (latest?.status ?? 'Unknown') : 'Unknown',
      uptime: aggregate.uptime,
      totalChecks: aggregate.totalChecks,
    };
  }
  list(): EndpointView[] {
    return this.repository.list().map((value) => this.view(value));
  }
  create(input: EndpointInput): EndpointView {
    if (this.repository.list().length >= this.maxEndpoints)
      throw new ApiError(409, `At most ${this.maxEndpoints} endpoints can be registered.`);
    return this.view(this.repository.create(input));
  }
  update(id: string, input: EndpointInput): EndpointView {
    this.get(id);
    return this.view(this.repository.update(id, input));
  }
  delete(id: string): void {
    this.get(id);
    this.repository.delete(id);
  }
}
