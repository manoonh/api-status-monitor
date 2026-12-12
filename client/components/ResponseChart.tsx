import type { CheckResult } from '../types';
import { milliseconds } from '../utils/format';
const colors = ['#62dbc9', '#9faafa', '#efbd70', '#e88a99', '#76b9ed', '#bf92d9'];
export function ResponseChart({ results }: { results: CheckResult[] }) {
  const points = results
    .filter((result) => result.statusCode !== null)
    .slice()
    .sort((a, b) => a.checkedAt.localeCompare(b.checkedAt));
  if (!points.length)
    return (
      <div className="chart-empty">
        <span className="empty-icon">⌁</span>
        <strong>No response samples yet</strong>
        <span>Charts appear after endpoints return HTTP responses.</span>
      </div>
    );
  const width = 740,
    height = 220,
    left = 54,
    right = 18,
    top = 18,
    bottom = 34;
  const start = Date.parse(points[0].checkedAt),
    end = Math.max(start + 1000, Date.parse(points[points.length - 1].checkedAt));
  const max = Math.max(
    50,
    Math.ceil(Math.max(...points.map((point) => point.responseTimeMs)) / 50) * 50,
  );
  const x = (point: CheckResult) =>
    left + ((Date.parse(point.checkedAt) - start) / (end - start)) * (width - left - right);
  const y = (point: CheckResult) =>
    top + (1 - point.responseTimeMs / max) * (height - top - bottom);
  const groups = new Map<string, { name: string; points: CheckResult[] }>();
  for (const point of points) {
    const group = groups.get(point.endpointId) ?? { name: point.endpointName, points: [] };
    group.points.push(point);
    groups.set(point.endpointId, group);
  }
  return (
    <div className="chart">
      <svg
        viewBox={`0 0 ${width} ${height}`}
        role="img"
        aria-label={`Response times for ${points.length} HTTP checks, maximum ${milliseconds(max)}`}
      >
        {[0, 0.25, 0.5, 0.75, 1].map((ratio) => (
          <g key={ratio}>
            <line
              x1={left}
              x2={width - right}
              y1={top + ratio * (height - top - bottom)}
              y2={top + ratio * (height - top - bottom)}
              className="chart-grid"
            />
            <text
              x={left - 10}
              y={top + ratio * (height - top - bottom) + 4}
              textAnchor="end"
              className="chart-label"
            >
              {Math.round(max * (1 - ratio))}
            </text>
          </g>
        ))}
        {[...groups].map(([id, group], index) => (
          <g key={id}>
            <polyline
              points={group.points.map((point) => `${x(point)},${y(point)}`).join(' ')}
              fill="none"
              stroke={colors[index % colors.length]}
              strokeWidth="2"
            />
            {group.points.map((point) => (
              <circle
                key={point.id}
                cx={x(point)}
                cy={y(point)}
                r={group.points.length === 1 ? 4 : 2.7}
                fill={point.success ? colors[index % colors.length] : '#ee8798'}
              >
                <title>
                  {group.name}: {milliseconds(point.responseTimeMs)} · HTTP {point.statusCode} ·{' '}
                  {new Date(point.checkedAt).toLocaleString()}
                </title>
              </circle>
            ))}
          </g>
        ))}
        <text x={left} y={height - 8} className="chart-label">
          {new Date(start).toLocaleTimeString()}
        </text>
        <text x={width - right} y={height - 8} textAnchor="end" className="chart-label">
          {new Date(end).toLocaleTimeString()}
        </text>
        <text x={12} y={12} className="chart-label">
          ms
        </text>
      </svg>
      <div className="chart-legend">
        {[...groups].map(([id, group], index) => (
          <span key={id}>
            <i style={{ background: colors[index % colors.length] }} />
            {group.name}
          </span>
        ))}
      </div>
    </div>
  );
}
