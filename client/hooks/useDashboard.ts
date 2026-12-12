import { useCallback, useEffect, useRef, useState } from 'react';
import { api } from '../services/api';
import type { CheckResult, EndpointView, Filters, HistoryPage, Statistics } from '../types';
interface Dashboard {
  endpoints: EndpointView[];
  stats: Statistics;
  history: HistoryPage;
  chart: CheckResult[];
}
export function queryFor(filters: Filters): URLSearchParams {
  const query = new URLSearchParams();
  if (filters.endpointId) query.set('endpointId', filters.endpointId);
  if (filters.range === '24h' || filters.range === '7d')
    query.set(
      'from',
      new Date(Date.now() - (filters.range === '24h' ? 1 : 7) * 86400000).toISOString(),
    );
  if (filters.range === 'custom') {
    if (filters.from) query.set('from', new Date(`${filters.from}T00:00:00.000Z`).toISOString());
    if (filters.to) query.set('to', new Date(`${filters.to}T23:59:59.999Z`).toISOString());
  }
  return query;
}
export function useDashboard(filters: Filters) {
  const [data, setData] = useState<Dashboard | null>(null),
    [error, setError] = useState(''),
    [loading, setLoading] = useState(true),
    [updatedAt, setUpdatedAt] = useState<string>();
  const controller = useRef<AbortController | null>(null),
    sequence = useRef(0);
  const refresh = useCallback(async () => {
    controller.current?.abort();
    const current = ++sequence.current,
      abort = new AbortController();
    controller.current = abort;
    setLoading(true);
    try {
      const query = queryFor(filters),
        historyQuery = new URLSearchParams(query),
        chartQuery = new URLSearchParams(query);
      historyQuery.set('limit', '15');
      historyQuery.set('offset', String(filters.offset));
      if (filters.failuresOnly) historyQuery.set('failuresOnly', 'true');
      chartQuery.set('limit', '300');
      const options = { signal: abort.signal };
      const [endpoints, stats, history, chart] = await Promise.all([
        api<EndpointView[]>('/endpoints', options),
        api<Statistics>('/monitoring/stats?' + query, options),
        api<HistoryPage>('/monitoring/history?' + historyQuery, options),
        api<HistoryPage>('/monitoring/history?' + chartQuery, options),
      ]);
      if (current !== sequence.current) return;
      setData({ endpoints, stats, history, chart: chart.results });
      setError('');
      setUpdatedAt(new Date().toISOString());
    } catch (error) {
      if (!abort.signal.aborted && current === sequence.current)
        setError(error instanceof Error ? error.message : 'Could not load dashboard.');
    } finally {
      if (current === sequence.current) setLoading(false);
    }
  }, [filters]);
  useEffect(() => {
    void refresh();
    const timer = setInterval(() => {
      void refresh();
    }, 5000);
    return () => {
      clearInterval(timer);
      sequence.current++;
      controller.current?.abort();
    };
  }, [refresh]);
  return { data, error, loading, updatedAt, refresh };
}
