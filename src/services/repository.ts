import type { DatabaseSync, SQLInputValue } from 'node:sqlite';
import { randomUUID } from 'node:crypto';
import type {
  Endpoint,
  EndpointInput,
  CheckResult,
  HistoryFilter,
  HistoryPage,
} from '../types/monitor.types.js';
type Row = Record<string, unknown>;
function endpoint(row: Row): Endpoint {
  return {
    id: String(row.id),
    name: String(row.name),
    url: String(row.url),
    method: row.method as Endpoint['method'],
    expectedStatus: Number(row.expected_status),
    intervalSeconds: Number(row.interval_seconds),
    timeoutMs: Number(row.timeout_ms),
    degradedAfterMs: Number(row.degraded_after_ms),
    enabled: Boolean(row.enabled),
    revision: Number(row.revision),
    nextCheckAt: Number(row.next_check_at),
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at),
  };
}
function check(row: Row): CheckResult {
  return {
    id: String(row.id),
    endpointId: String(row.endpoint_id),
    endpointName: String(row.endpoint_name),
    url: String(row.url),
    method: row.method as CheckResult['method'],
    expectedStatus: Number(row.expected_status),
    revision: Number(row.revision),
    status: row.status as CheckResult['status'],
    responseTimeMs: Number(row.response_time_ms),
    statusCode: row.status_code === null ? null : Number(row.status_code),
    success: Boolean(row.success),
    error: row.error === null ? null : String(row.error),
    checkedAt: String(row.checked_at),
  };
}
export class Repository {
  constructor(private db: DatabaseSync) {}
  list(): Endpoint[] {
    return this.db.prepare('SELECT * FROM endpoints ORDER BY created_at, id').all().map(endpoint);
  }
  get(id: string): Endpoint | null {
    const row = this.db.prepare('SELECT * FROM endpoints WHERE id=?').get(id);
    return row ? endpoint(row) : null;
  }
  create(input: EndpointInput): Endpoint {
    const id = randomUUID(),
      now = new Date().toISOString();
    this.db
      .prepare(
        'INSERT INTO endpoints (id,name,url,method,expected_status,interval_seconds,timeout_ms,degraded_after_ms,enabled,next_check_at,created_at,updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)',
      )
      .run(
        id,
        input.name,
        input.url,
        input.method,
        input.expectedStatus,
        input.intervalSeconds,
        input.timeoutMs,
        input.degradedAfterMs,
        Number(input.enabled),
        Date.now(),
        now,
        now,
      );
    return this.get(id)!;
  }
  update(id: string, input: EndpointInput): Endpoint {
    this.db
      .prepare(
        'UPDATE endpoints SET name=?,url=?,method=?,expected_status=?,interval_seconds=?,timeout_ms=?,degraded_after_ms=?,enabled=?,revision=revision+1,next_check_at=?,updated_at=? WHERE id=?',
      )
      .run(
        input.name,
        input.url,
        input.method,
        input.expectedStatus,
        input.intervalSeconds,
        input.timeoutMs,
        input.degradedAfterMs,
        Number(input.enabled),
        Date.now(),
        new Date().toISOString(),
        id,
      );
    return this.get(id)!;
  }
  delete(id: string): void {
    this.db.prepare('DELETE FROM endpoints WHERE id=?').run(id);
  }
  due(now: number): Endpoint[] {
    return this.db
      .prepare(
        'SELECT * FROM endpoints WHERE enabled=1 AND next_check_at<=? ORDER BY next_check_at',
      )
      .all(now)
      .map(endpoint);
  }
  defer(id: string, next: number): void {
    this.db.prepare('UPDATE endpoints SET next_check_at=? WHERE id=?').run(next, id);
  }
  save(result: CheckResult): void {
    this.db
      .prepare(
        'INSERT INTO checks (id,endpoint_id,endpoint_name,url,method,expected_status,revision,status,response_time_ms,status_code,success,error,checked_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)',
      )
      .run(
        result.id,
        result.endpointId,
        result.endpointName,
        result.url,
        result.method,
        result.expectedStatus,
        result.revision,
        result.status,
        result.responseTimeMs,
        result.statusCode,
        Number(result.success),
        result.error,
        result.checkedAt,
      );
  }
  latest(id: string, revision: number): CheckResult | null {
    const row = this.db
      .prepare(
        'SELECT * FROM checks WHERE endpoint_id=? AND revision=? ORDER BY checked_at DESC, rowid DESC LIMIT 1',
      )
      .get(id, revision);
    return row ? check(row) : null;
  }
  private filter(filter: HistoryFilter): { sql: string; args: SQLInputValue[] } {
    const clauses: string[] = [],
      args: SQLInputValue[] = [];
    if (filter.endpointId) {
      clauses.push('endpoint_id=?');
      args.push(filter.endpointId);
    }
    if (filter.from) {
      clauses.push('checked_at>=?');
      args.push(new Date(filter.from).toISOString());
    }
    if (filter.to) {
      clauses.push('checked_at<=?');
      args.push(new Date(filter.to).toISOString());
    }
    if (filter.failuresOnly) clauses.push('success=0');
    return { sql: clauses.length ? ' WHERE ' + clauses.join(' AND ') : '', args };
  }
  history(filter: HistoryFilter): HistoryPage {
    const { sql, args } = this.filter(filter);
    const total = Number(
      this.db.prepare('SELECT COUNT(*) count FROM checks' + sql).get(...args)!.count,
    );
    const results = this.db
      .prepare(
        'SELECT * FROM checks' + sql + ' ORDER BY checked_at DESC, rowid DESC LIMIT ? OFFSET ?',
      )
      .all(...args, filter.limit, filter.offset)
      .map(check);
    return { results, total, limit: filter.limit, offset: filter.offset };
  }
  aggregate(filter: HistoryFilter): {
    totalChecks: number;
    successfulChecks: number;
    uptime: number | null;
    averageResponseTimeMs: number | null;
  } {
    const { sql, args } = this.filter(filter);
    const row = this.db
      .prepare(
        'SELECT COUNT(*) total, COALESCE(SUM(success),0) successes, AVG(CASE WHEN status_code IS NOT NULL THEN response_time_ms END) average FROM checks' +
          sql,
      )
      .get(...args)!;
    const totalChecks = Number(row.total),
      successfulChecks = Number(row.successes);
    return {
      totalChecks,
      successfulChecks,
      uptime: totalChecks ? Math.round((successfulChecks / totalChecks) * 10000) / 100 : null,
      averageResponseTimeMs:
        row.average === null ? null : Math.round(Number(row.average) * 100) / 100,
    };
  }
}
