import type { HealthStatus } from '../types';
export function StatusBadge({
  status,
  paused = false,
}: {
  status: HealthStatus;
  paused?: boolean;
}) {
  return (
    <span className={`status-badge status-${paused ? 'Unknown' : status}`}>
      <i />
      {paused ? 'Paused' : status}
    </span>
  );
}
