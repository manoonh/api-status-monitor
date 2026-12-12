export function elapsedMilliseconds(start: number, now = performance.now()): number {
  return Math.round(Math.max(0, now - start) * 100) / 100;
}
