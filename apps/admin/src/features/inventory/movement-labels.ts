/** A stock change with its sign: "+10", or "−1" with a real minus. */
export function formatChange(change: number): string {
  return change < 0 ? `−${-change}` : `+${change}`;
}
