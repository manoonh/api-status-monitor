export type {
  EndpointView,
  EndpointInput,
  CheckResult,
  Statistics,
  HistoryPage,
  HealthStatus,
} from '../src/types/monitor.types';
export interface Filters {
  endpointId: string;
  range: '24h' | '7d' | 'all' | 'custom';
  from: string;
  to: string;
  failuresOnly: boolean;
  offset: number;
}
