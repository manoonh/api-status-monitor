import { useEffect, useState } from 'react';
import { api } from './services/api';
import { useDashboard } from './hooks/useDashboard';
import { StatusBadge } from './components/StatusBadge';
import { EndpointForm } from './components/EndpointForm';
import { ResponseChart } from './components/ResponseChart';
import { dateTime, milliseconds, percentage } from './utils/format';
import type { CheckResult, EndpointInput, EndpointView, Filters, HealthStatus } from './types';
function PulseIcon() {
  return (
    <svg viewBox="0 0 32 32" aria-hidden="true">
      <path
        d="M3 16h6l4-10 6 20 4-10h6"
        fill="none"
        stroke="currentColor"
        strokeWidth="2.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}
export function App() {
  const [filters, setFilters] = useState<Filters>({
    endpointId: '',
    range: '24h',
    from: '',
    to: '',
    failuresOnly: false,
    offset: 0,
  });
  const { data, error, loading, updatedAt, refresh } = useDashboard(filters);
  const [form, setForm] = useState<{ endpoint: EndpointView | null } | null>(null),
    [message, setMessage] = useState(''),
    [actionError, setActionError] = useState(''),
    [checking, setChecking] = useState<string[]>([]),
    [demoBusy, setDemoBusy] = useState(false),
    [search, setSearch] = useState(''),
    [statusFilter, setStatusFilter] = useState('all');
  const [theme, setTheme] = useState<'dark' | 'light'>(() => {
    try {
      return localStorage.getItem('pulsewatch-theme') === 'light' ? 'light' : 'dark';
    } catch {
      return 'dark';
    }
  });
  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    try {
      localStorage.setItem('pulsewatch-theme', theme);
    } catch {
      /* Theme still works when browser storage is disabled. */
    }
  }, [theme]);
  useEffect(() => {
    if (!message) return;
    const timer = setTimeout(() => setMessage(''), 4000);
    return () => clearTimeout(timer);
  }, [message]);
  const reportError = (error: unknown) =>
    setActionError(error instanceof Error ? error.message : 'The action could not be completed.');
  const mutate = async (endpoint: EndpointView, input: EndpointInput) => {
    await api(`/endpoints/${endpoint.id}`, { method: 'PUT', body: JSON.stringify(input) });
    await refresh();
  };
  const endpointInput = (endpoint: EndpointView): EndpointInput => ({
    name: endpoint.name,
    url: endpoint.url,
    method: endpoint.method,
    expectedStatus: endpoint.expectedStatus,
    intervalSeconds: endpoint.intervalSeconds,
    timeoutMs: endpoint.timeoutMs,
    degradedAfterMs: endpoint.degradedAfterMs,
    enabled: endpoint.enabled,
  });
  const check = async (endpoint: EndpointView) => {
    setChecking((current) => [...current, endpoint.id]);
    setActionError('');
    try {
      await api<CheckResult>(`/endpoints/${endpoint.id}/check`, { method: 'POST' });
      await refresh();
      setMessage(`${endpoint.name} checked.`);
    } catch (error) {
      reportError(error);
    } finally {
      setChecking((current) => current.filter((id) => id !== endpoint.id));
    }
  };
  const loadDemo = async () => {
    setDemoBusy(true);
    setActionError('');
    try {
      const definitions =
        await api<{ name: string; url: string; degradedAfterMs: number }[]>('/demo/config');
      for (const definition of definitions) {
        if (data?.endpoints.some((endpoint) => endpoint.url === definition.url)) continue;
        const endpoint = await api<EndpointView>('/endpoints', {
          method: 'POST',
          body: JSON.stringify({ ...definition, intervalSeconds: 10, timeoutMs: 2000 }),
        });
        await api(`/endpoints/${endpoint.id}/check`, { method: 'POST' });
      }
      await refresh();
      setMessage('Local demo endpoints added. All results come from real HTTP checks.');
    } catch (error) {
      reportError(error);
    } finally {
      setDemoBusy(false);
    }
  };
  const endpoints =
    data?.endpoints.filter(
      (endpoint) =>
        (!filters.endpointId || endpoint.id === filters.endpointId) &&
        (statusFilter === 'all' ||
          (statusFilter === 'Paused'
            ? !endpoint.enabled
            : endpoint.enabled && endpoint.status === statusFilter)) &&
        (endpoint.name + endpoint.url).toLowerCase().includes(search.toLowerCase()),
    ) ?? [];
  const stats = data?.stats;
  const currentSummary = !stats?.monitoredEndpoints
    ? 'No active monitors'
    : stats.down
      ? `${stats.down} ${stats.down === 1 ? 'endpoint needs' : 'endpoints need'} attention`
      : stats.degraded
        ? 'Some endpoints are degraded'
        : stats.unknown
          ? 'Waiting for initial checks'
          : 'All monitored endpoints operational';
  return (
    <div className="app-shell">
      <aside className="sidebar">
        <a className="brand" href="/">
          <span className="brand-icon">
            <PulseIcon />
          </span>
          PulseWatch
        </a>
        <p className="sidebar-label">WORKSPACE</p>
        <nav aria-label="Main navigation">
          <a className="nav-link active" href="#overview">
            <span>▦</span>Overview
          </a>
          <a className="nav-link" href="#endpoints">
            <span>⌁</span>API endpoints
            <span className="nav-count">{data?.endpoints.length ?? '—'}</span>
          </a>
          <a className="nav-link" href="#history">
            <span>◷</span>Check history
          </a>
        </nav>
        <div className="sidebar-note">
          <span className="small-label">YOUR MONITORING ENGINE</span>
          <p>
            Real requests.
            <br />
            Persistent results.
          </p>
          <span className="muted">SQLite-backed · checks run on the server</span>
        </div>
        <button
          className="theme-toggle"
          onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')}
        >
          {theme === 'dark' ? '☼ Light theme' : '◐ Dark theme'}
        </button>
        <div className="sidebar-footer">
          <span className="live-dot" />
          Local workspace
        </div>
      </aside>
      <div className="main-shell">
        <header className="topbar">
          <span className="breadcrumb">
            Workspace <span>/</span> API Status Monitor
          </span>
          <span className="live-indicator">
            <i />
            Live · refreshes every 5s
          </span>
        </header>
        <main id="overview">
          <section className="page-heading">
            <div>
              <p className="eyebrow">AVAILABILITY & PERFORMANCE</p>
              <h1>Every endpoint. In sight.</h1>
              <p className="subtitle">
                Know what’s responding, what’s slowing down, and what needs attention.
              </p>
            </div>
            <button className="button primary" onClick={() => setForm({ endpoint: null })}>
              + Add endpoint
            </button>
          </section>
          {(error || actionError) && (
            <div className="error-banner" role="alert">
              <span>{actionError || error}</span>
              <button
                className="text-button"
                onClick={() => {
                  setActionError('');
                  void refresh();
                }}
              >
                Retry / dismiss
              </button>
            </div>
          )}
          <section className="overview-strip">
            <div
              className={`overview-signal ${stats?.down ? 'has-errors' : stats?.degraded ? 'has-degraded' : ''}`}
            >
              <span className="signal-icon">
                <PulseIcon />
              </span>
              <div>
                <strong>{currentSummary}</strong>
                <span>
                  {stats
                    ? `${stats.monitoredEndpoints} active · ${stats.degraded} degraded · ${stats.unknown} awaiting checks`
                    : 'Connecting to the monitoring server…'}
                </span>
              </div>
            </div>
            <div className="overview-updated">
              <span className="muted">Last refreshed</span>
              <span>{dateTime(updatedAt)}</span>
              <button
                className="icon-button"
                aria-label="Refresh dashboard"
                disabled={loading}
                onClick={() => {
                  void refresh();
                }}
              >
                ↻
              </button>
            </div>
          </section>
          <section className="summary-grid" aria-label="Monitoring statistics">
            {[
              {
                label: 'Monitored APIs',
                value: stats?.monitoredEndpoints ?? '—',
                note: stats
                  ? `${stats.totalEndpoints} registered in this selection`
                  : 'Loading monitors',
                className: '',
              },
              {
                label: 'Operational',
                value: stats?.operational ?? '—',
                note: 'Current expected responses',
                className: 'accent-green',
              },
              {
                label: 'Down',
                value: stats?.down ?? '—',
                note: 'Current failed checks',
                className: 'accent-red',
              },
              {
                label: 'Average response',
                value: milliseconds(stats?.averageResponseTimeMs),
                note: 'HTTP responses in selected period',
                className: '',
              },
              {
                label: 'Overall uptime',
                value: percentage(stats?.uptime),
                note: stats
                  ? `${stats.successfulChecks} / ${stats.totalChecks} checks matched`
                  : 'No samples yet',
                className: 'accent-teal',
              },
            ].map((metric) => (
              <article className="metric-card" key={metric.label}>
                <span>{metric.label}</span>
                <strong className={metric.className}>{metric.value}</strong>
                <small>{metric.note}</small>
              </article>
            ))}
          </section>
          <section className="report-filters" aria-label="Report filters">
            <span className="small-label">REPORT SCOPE</span>
            <select
              aria-label="Filter by endpoint"
              value={filters.endpointId}
              onChange={(event) =>
                setFilters({ ...filters, endpointId: event.target.value, offset: 0 })
              }
            >
              <option value="">All endpoints</option>
              {data?.endpoints.map((endpoint) => (
                <option key={endpoint.id} value={endpoint.id}>
                  {endpoint.name}
                </option>
              ))}
            </select>
            <select
              aria-label="Report period"
              value={filters.range}
              onChange={(event) =>
                setFilters({ ...filters, range: event.target.value as Filters['range'], offset: 0 })
              }
            >
              <option value="24h">Last 24 hours</option>
              <option value="7d">Last 7 days</option>
              <option value="all">All time</option>
              <option value="custom">Custom dates (UTC)</option>
            </select>
            {filters.range === 'custom' && (
              <>
                <label>
                  From
                  <input
                    type="date"
                    aria-label="Start date UTC"
                    value={filters.from}
                    onChange={(event) =>
                      setFilters({ ...filters, from: event.target.value, offset: 0 })
                    }
                  />
                </label>
                <label>
                  To
                  <input
                    type="date"
                    aria-label="End date UTC"
                    value={filters.to}
                    onChange={(event) =>
                      setFilters({ ...filters, to: event.target.value, offset: 0 })
                    }
                  />
                </label>
              </>
            )}
          </section>
          <section className="reports-grid">
            <article className="panel">
              <div className="panel-heading">
                <div>
                  <h2>Response time</h2>
                  <p>Latest 300 checks in the selected period · HTTP responses only</p>
                </div>
                <span className="small-label">MILLISECONDS</span>
              </div>
              <ResponseChart results={data?.chart ?? []} />
            </article>
            <article className="panel failures-panel">
              <div className="panel-heading">
                <div>
                  <h2>Recent failures</h2>
                  <p>Latest checks that missed the expected status</p>
                </div>
                <span className="count-pill">{stats?.recentFailures.length ?? 0}</span>
              </div>
              <div className="failure-list">
                {stats?.recentFailures.length ? (
                  stats.recentFailures.map((result) => (
                    <div key={result.id} className="failure-item">
                      <span className="failure-dot" />
                      <div>
                        <strong>{result.endpointName}</strong>
                        <p>{result.error}</p>
                        <span>{dateTime(result.checkedAt)}</span>
                      </div>
                      <span className="code-label">{result.statusCode ?? 'ERR'}</span>
                    </div>
                  ))
                ) : (
                  <div className="small-empty">
                    <strong>No failures recorded</strong>
                    <span>Failures will appear here after an unsuccessful check.</span>
                  </div>
                )}
              </div>
            </article>
          </section>
          <section id="endpoints" className="endpoints-section">
            <div className="section-heading">
              <div>
                <h2>
                  API endpoints <span className="count-pill">{endpoints.length}</span>
                </h2>
                <p>Current health, backed by the latest stored check.</p>
              </div>
              <div className="endpoint-controls">
                <input
                  aria-label="Search endpoints"
                  placeholder="Search endpoints…"
                  value={search}
                  onChange={(event) => setSearch(event.target.value)}
                />
                <select
                  aria-label="Filter by current status"
                  value={statusFilter}
                  onChange={(event) => setStatusFilter(event.target.value)}
                >
                  {['all', 'Operational', 'Degraded', 'Down', 'Unknown', 'Paused'].map((status) => (
                    <option key={status} value={status}>
                      {status === 'all' ? 'All statuses' : status}
                    </option>
                  ))}
                </select>
              </div>
            </div>
            {loading && !data ? (
              <div className="empty-panel">Loading your monitors…</div>
            ) : !data?.endpoints.length ? (
              <div className="empty-panel">
                <PulseIcon />
                <h3>Your first monitor starts here.</h3>
                <p>Add a real API endpoint, or try local demo endpoints that respond over HTTP.</p>
                <button
                  className="button"
                  disabled={demoBusy}
                  onClick={() => {
                    void loadDemo();
                  }}
                >
                  {demoBusy ? 'Checking demo endpoints…' : 'Try local demo endpoints'}
                </button>
              </div>
            ) : !endpoints.length ? (
              <div className="empty-panel">No endpoints match these filters.</div>
            ) : (
              <div className="endpoint-grid">
                {endpoints.map((endpoint) => (
                  <article className="endpoint-card" key={endpoint.id} data-testid="endpoint-card">
                    <div className="endpoint-card-heading">
                      <span className="endpoint-icon">
                        <PulseIcon />
                      </span>
                      <h3>{endpoint.name}</h3>
                      <StatusBadge status={endpoint.status} paused={!endpoint.enabled} />
                    </div>
                    <div className="endpoint-url">
                      <span className="method-tag">{endpoint.method}</span>
                      <span title={endpoint.url}>{endpoint.url}</span>
                    </div>
                    <div className="endpoint-metrics">
                      <div>
                        <span>Response time</span>
                        <strong>{milliseconds(endpoint.latest?.responseTimeMs)}</strong>
                      </div>
                      <div>
                        <span>Lifetime uptime</span>
                        <strong>{percentage(endpoint.uptime)}</strong>
                      </div>
                      <div>
                        <span>HTTP status</span>
                        <strong>{endpoint.latest?.statusCode ?? '—'}</strong>
                      </div>
                    </div>
                    <div
                      className={`endpoint-result ${endpoint.latest?.error ? 'result-warning' : ''}`}
                    >
                      <span>
                        {endpoint.latest?.error ||
                          (endpoint.latest
                            ? 'Expected response received.'
                            : 'Waiting for the first check.')}
                      </span>
                    </div>
                    <div className="endpoint-check-meta">
                      <span>Checked {dateTime(endpoint.latest?.checkedAt)}</span>
                      <span>Every {endpoint.intervalSeconds}s</span>
                    </div>
                    <div className="endpoint-card-footer">
                      <button
                        className="text-button"
                        disabled={checking.includes(endpoint.id)}
                        onClick={() => {
                          void check(endpoint);
                        }}
                      >
                        {checking.includes(endpoint.id) ? 'Checking…' : '↻ Check now'}
                      </button>
                      <div>
                        <button className="text-button" onClick={() => setForm({ endpoint })}>
                          Edit
                        </button>
                        <button
                          className="text-button"
                          onClick={() => {
                            setActionError('');
                            void mutate(endpoint, {
                              ...endpointInput(endpoint),
                              enabled: !endpoint.enabled,
                            }).catch(reportError);
                          }}
                        >
                          {endpoint.enabled ? 'Pause' : 'Enable'}
                        </button>
                        <button
                          className="text-button delete-button"
                          onClick={() => {
                            if (!confirm(`Delete ${endpoint.name} and all its monitoring history?`))
                              return;
                            setActionError('');
                            void api(`/endpoints/${endpoint.id}`, { method: 'DELETE' })
                              .then(async () => {
                                if (filters.endpointId === endpoint.id)
                                  setFilters({ ...filters, endpointId: '', offset: 0 });
                                await refresh();
                                setMessage('Endpoint deleted.');
                              })
                              .catch(reportError);
                          }}
                        >
                          Delete
                        </button>
                      </div>
                    </div>
                  </article>
                ))}
              </div>
            )}
          </section>
          <section id="history" className="panel history-panel">
            <div className="panel-heading">
              <div>
                <h2>Monitoring history</h2>
                <p>Recorded checks · timestamps shown in your local time</p>
              </div>
              <label className="checkbox-label">
                <input
                  type="checkbox"
                  checked={filters.failuresOnly}
                  onChange={(event) =>
                    setFilters({ ...filters, failuresOnly: event.target.checked, offset: 0 })
                  }
                />
                Failures only
              </label>
            </div>
            <div className="table-container">
              <table>
                <thead>
                  <tr>
                    <th>Endpoint</th>
                    <th>Status</th>
                    <th>Response time</th>
                    <th>HTTP</th>
                    <th>Checked at</th>
                    <th>Detail</th>
                  </tr>
                </thead>
                <tbody>
                  {data?.history.results.length ? (
                    data.history.results.map((result) => (
                      <tr key={result.id}>
                        <td>
                          <strong>{result.endpointName}</strong>
                          <span className="table-method">{result.method}</span>
                        </td>
                        <td>
                          <StatusBadge status={result.status as HealthStatus} />
                        </td>
                        <td className="mono">{milliseconds(result.responseTimeMs)}</td>
                        <td className="mono">{result.statusCode ?? '—'}</td>
                        <td className="table-time">{dateTime(result.checkedAt)}</td>
                        <td className="table-error">
                          {result.error ?? 'Expected response received'}
                        </td>
                      </tr>
                    ))
                  ) : (
                    <tr>
                      <td colSpan={6} className="empty-table">
                        {loading ? 'Loading history…' : 'No checks match this report scope.'}
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
            <div className="table-footer">
              <span>
                {data
                  ? `${data.history.total ? filters.offset + 1 : 0}–${Math.min(filters.offset + 15, data.history.total)} of ${data.history.total} checks`
                  : 'No history loaded'}
              </span>
              <div>
                <button
                  className="button small"
                  disabled={!filters.offset || loading}
                  onClick={() =>
                    setFilters({ ...filters, offset: Math.max(0, filters.offset - 15) })
                  }
                >
                  Previous
                </button>
                <button
                  className="button small"
                  disabled={!data || filters.offset + 15 >= data.history.total || loading}
                  onClick={() => setFilters({ ...filters, offset: filters.offset + 15 })}
                >
                  Next
                </button>
              </div>
            </div>
          </section>
          <footer className="page-footer">
            <span>
              PulseWatch <span className="muted">/ API Status Monitor</span>
            </span>
            <span>
              Uptime = expected responses ÷ completed checks. Slow expected responses remain
              available.
            </span>
          </footer>
        </main>
      </div>
      {form && (
        <EndpointForm
          endpoint={form.endpoint}
          onClose={() => setForm(null)}
          onSave={async (input) => {
            await api(form.endpoint ? `/endpoints/${form.endpoint.id}` : '/endpoints', {
              method: form.endpoint ? 'PUT' : 'POST',
              body: JSON.stringify(input),
            });
            setForm(null);
            await refresh();
            setMessage(
              form.endpoint
                ? 'Endpoint updated.'
                : 'Monitor created. Automatic checks will start shortly.',
            );
          }}
        />
      )}{' '}
      {message && (
        <div className="toast" role="status">
          {message}
        </div>
      )}
    </div>
  );
}
