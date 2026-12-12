export type HealthStatus = 'Operational' | 'Degraded' | 'Down' | 'Unknown';
export type HttpMethod = 'GET' | 'HEAD' | 'POST' | 'PUT' | 'PATCH' | 'DELETE' | 'OPTIONS';
export interface EndpointInput {
  name: string;
  url: string;
  method: HttpMethod;
  expectedStatus: number;
  intervalSeconds: number;
  timeoutMs: number;
  degradedAfterMs: number;
  enabled: boolean;
}
export interface Endpoint extends EndpointInput {
  id: string;
  createdAt: string;
  updatedAt: string;
  revision: number;
  nextCheckAt: number;
}
export interface CheckResult {
  id: string;
  endpointId: string;
  endpointName: string;
  url: string;
  method: HttpMethod;
  expectedStatus: number;
  revision: number;
  status: Exclude<HealthStatus, 'Unknown'>;
  responseTimeMs: number;
  statusCode: number | null;
  success: boolean;
  error: string | null;
  checkedAt: string;
}
export interface EndpointView extends Endpoint {
  status: HealthStatus;
  latest: CheckResult | null;
  uptime: number | null;
  totalChecks: number;
}
export interface HistoryFilter {
  endpointId?: string;
  from?: string;
  to?: string;
  failuresOnly?: boolean;
  limit: number;
  offset: number;
}
export interface HistoryPage {
  results: CheckResult[];
  total: number;
  limit: number;
  offset: number;
}
export interface Statistics {
  totalEndpoints: number;
  monitoredEndpoints: number;
  operational: number;
  degraded: number;
  down: number;
  unknown: number;
  totalChecks: number;
  successfulChecks: number;
  uptime: number | null;
  averageResponseTimeMs: number | null;
  recentFailures: CheckResult[];
}
