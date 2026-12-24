import { afterEach, describe, expect, it, vi } from "vitest";
import { fetchLiveTunnelCounts, parseTunnelMetrics } from "./live-tunnels.js";

const SAMPLE_METRICS = `# HELP tunnels_active_total Currently registered tunnels (anonymous + reserved).
# TYPE tunnels_active_total gauge
tunnels_active_total 41
# HELP tunnels_anonymous_total Currently registered anonymous tunnels.
# TYPE tunnels_anonymous_total gauge
tunnels_anonymous_total 13
# HELP tunnels_reserved_total Currently registered reserved (authenticated) tunnels.
# TYPE tunnels_reserved_total gauge
tunnels_reserved_total 28
`;

describe("parseTunnelMetrics", () => {
  it("parses active, reserved, and anonymous tunnel gauges", () => {
    expect(parseTunnelMetrics(SAMPLE_METRICS)).toEqual({
      total: 41,
      reserved: 28,
      anonymous: 13,
    });
  });

  it("handles labels, scientific notation, and unrelated metrics", () => {
    const body = [
      "http_requests_total 1234",
      'tunnels_active_total{instance="a"} 1.2e+01',
      'tunnels_reserved_total{instance="a"} 7',
      'tunnels_anonymous_total{instance="a"} 5.0',
    ].join("\n");
    expect(parseTunnelMetrics(body)).toEqual({
      total: 12,
      reserved: 7,
      anonymous: 5,
    });
  });

  it("returns null when any required gauge is missing or invalid", () => {
    expect(parseTunnelMetrics("tunnels_active_total 10\ntunnels_reserved_total 6\n")).toBeNull();
    expect(
      parseTunnelMetrics(
        "tunnels_active_total NaN\ntunnels_reserved_total 6\ntunnels_anonymous_total 4\n",
      ),
    ).toBeNull();
    expect(
      parseTunnelMetrics(
        "tunnels_active_total -1\ntunnels_reserved_total 6\ntunnels_anonymous_total 4\n",
      ),
    ).toBeNull();
  });
});

describe("fetchLiveTunnelCounts", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("returns null when metricsUrl is not set", async () => {
    await expect(fetchLiveTunnelCounts(undefined)).resolves.toBeNull();
  });

  it("returns parsed counts on HTTP 200", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(new Response(SAMPLE_METRICS, { status: 200 })),
    );
    await expect(fetchLiveTunnelCounts("http://127.0.0.1:9090/metrics")).resolves.toEqual({
      total: 41,
      reserved: 28,
      anonymous: 13,
    });
  });

  it("returns null on HTTP errors or network failures", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response("err", { status: 503 })));
    await expect(fetchLiveTunnelCounts("http://127.0.0.1:9090/metrics")).resolves.toBeNull();

    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("ECONNREFUSED")));
    await expect(fetchLiveTunnelCounts("http://127.0.0.1:9090/metrics")).resolves.toBeNull();
  });
});
