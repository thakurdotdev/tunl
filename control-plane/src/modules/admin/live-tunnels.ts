export interface LiveTunnelCounts {
  total: number;
  reserved: number;
  anonymous: number;
}

const METRIC_LINE_RE = /^([a-zA-Z_:][a-zA-Z0-9_:]*)(?:\{[^}]*\})?\s+([+-]?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?)$/;

function parseMetricValue(raw: string): number | null {
  const n = Number(raw);
  if (!Number.isFinite(n) || n < 0) return null;
  return Math.round(n);
}

/**
 * Parses Prometheus text exposition metrics exposed by tunneld's /metrics endpoint.
 * Returns null if any of the three required tunnel gauges is missing or invalid.
 */
export function parseTunnelMetrics(body: string): LiveTunnelCounts | null {
  let total: number | null = null;
  let reserved: number | null = null;
  let anonymous: number | null = null;

  for (const line of body.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const match = METRIC_LINE_RE.exec(trimmed);
    if (!match) continue;
    const [, name, rawValue] = match;
    const value = parseMetricValue(rawValue);
    if (value == null) continue;
    if (name === "tunnels_active_total") total = value;
    else if (name === "tunnels_reserved_total") reserved = value;
    else if (name === "tunnels_anonymous_total") anonymous = value;
  }

  if (total == null || reserved == null || anonymous == null) return null;
  return { total, reserved, anonymous };
}

export async function fetchLiveTunnelCounts(
  metricsUrl?: string,
  timeoutMs = 1500,
): Promise<LiveTunnelCounts | null> {
  if (!metricsUrl) return null;
  try {
    const res = await fetch(metricsUrl, {
      signal: AbortSignal.timeout(timeoutMs),
      headers: { Accept: "text/plain" },
    });
    if (!res.ok) return null;
    const text = await res.text();
    return parseTunnelMetrics(text);
  } catch {
    return null;
  }
}
