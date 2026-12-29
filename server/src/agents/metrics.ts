type Sample = {
  latencyMs?: number | null;
  tokens?: number | null;
  costUsd?: number | null;
  fallbackUsed?: boolean | null;
};
export function metrics(rows: Sample[]) {
  const latency = rows.map((r) => r.latencyMs ?? 0).sort((a, b) => a - b);
  const percentile = (q: number) =>
    latency[Math.ceil(q * latency.length) - 1] ?? 0;
  const fallbacks = rows.filter((r) => r.fallbackUsed).length;
  return {
    decisions: rows.length,
    p50: percentile(0.5),
    p95: percentile(0.95),
    fallbacks,
    fallbackRate: rows.length ? fallbacks / rows.length : 0,
    tokens: rows.reduce((n, r) => n + (r.tokens ?? 0), 0),
    costUsd: rows.reduce((n, r) => n + (r.costUsd ?? 0), 0),
  };
}
