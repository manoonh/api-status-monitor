export function milliseconds(value: number | null | undefined): string {
  return value == null ? '—' : `${value.toFixed(value < 10 ? 1 : 0)} ms`;
}
export function percentage(value: number | null | undefined): string {
  return value == null ? '—' : `${value.toFixed(2)}%`;
}
export function dateTime(value: string | undefined): string {
  return value
    ? new Date(value).toLocaleString(undefined, {
        month: 'short',
        day: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
      })
    : 'Never checked';
}
