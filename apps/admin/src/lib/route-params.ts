/** Parses a positive integer route segment (rejects "abc", "0", "-1", "1.5"). */
export function parsePositiveIntId(raw: string): number {
  return /^[1-9]\d*$/.test(raw) ? Number(raw) : Number.NaN;
}
