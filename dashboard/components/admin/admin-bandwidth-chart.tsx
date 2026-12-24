"use client";

import { useState } from "react";
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import type { BandwidthTimeSeriesBucket } from "@/lib/types";
import { formatBytes } from "@/lib/utils";

function formatBucketLabel(iso: string, period: "24h" | "7d" | "30d") {
  const date = new Date(iso);
  if (period === "24h") {
    return date.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", hour12: false });
  }
  return date.toLocaleDateString([], { month: "short", day: "numeric" });
}

export function AdminBandwidthChart({
  timeSeries,
  period,
  isLoading,
}: {
  timeSeries: BandwidthTimeSeriesBucket[];
  period: "24h" | "7d" | "30d";
  isLoading: boolean;
}) {
  const [mode, setMode] = useState<"bytes" | "requests">("bytes");

  if (isLoading) {
    return (
      <div className="text-muted-foreground border-border/40 bg-muted/10 flex h-52 items-center justify-center rounded-lg border font-mono text-xs">
        Loading traffic timeline...
      </div>
    );
  }

  if (timeSeries.length === 0) {
    return (
      <div className="text-muted-foreground border-border/40 bg-muted/10 flex h-40 items-center justify-center rounded-lg border font-mono text-xs">
        No time-series data in the selected window ({period}).
      </div>
    );
  }

  const chartData = timeSeries.map((bucket) => ({
    label: formatBucketLabel(bucket.bucketStart, period),
    bytesIn: bucket.bytesIn,
    bytesOut: bucket.bytesOut,
    okRequests: Math.max(0, bucket.requestCount - bucket.errorCount),
    errorCount: bucket.errorCount,
    errorRate: bucket.errorRate,
  }));

  const tooltipStyle = {
    background: "var(--card)",
    borderColor: "var(--border)",
    color: "var(--foreground)",
    fontSize: 12,
    borderRadius: 8,
  };

  return (
    <div className="border-border/60 bg-muted/10 min-w-0 rounded-lg border p-3 sm:p-4">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div className="text-muted-foreground flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px]">
          {mode === "bytes" ? (
            <>
              <span className="flex items-center gap-1.5">
                <span className="h-2 w-2 rounded-[2px] bg-emerald-500" /> Ingress
              </span>
              <span className="flex items-center gap-1.5">
                <span className="h-2 w-2 rounded-[2px] bg-cyan-500" /> Egress
              </span>
            </>
          ) : (
            <>
              <span className="flex items-center gap-1.5">
                <span className="h-2 w-2 rounded-[2px] bg-blue-500" /> 2xx/3xx OK
              </span>
              <span className="flex items-center gap-1.5">
                <span className="h-2 w-2 rounded-[2px] bg-amber-500" /> 4xx/5xx Errors
              </span>
            </>
          )}
        </div>

        <div className="border-border/60 bg-muted/40 flex items-center rounded-md border p-0.5 text-[11px] font-medium">
          <button
            type="button"
            onClick={() => setMode("bytes")}
            className={`rounded px-2.5 py-0.5 transition-all ${
              mode === "bytes"
                ? "bg-card text-foreground font-semibold shadow-2xs"
                : "text-muted-foreground hover:text-foreground"
            }`}
          >
            Bytes
          </button>
          <button
            type="button"
            onClick={() => setMode("requests")}
            className={`rounded px-2.5 py-0.5 transition-all ${
              mode === "requests"
                ? "bg-card text-foreground font-semibold shadow-2xs"
                : "text-muted-foreground hover:text-foreground"
            }`}
          >
            Requests
          </button>
        </div>
      </div>

      <div className="h-48 w-full min-w-0">
        <ResponsiveContainer width="100%" height="100%">
          {mode === "bytes" ? (
            <AreaChart
              data={chartData}
              margin={{ top: 4, right: 8, bottom: 0, left: 0 }}
              accessibilityLayer
            >
              <CartesianGrid vertical={false} stroke="var(--border)" />
              <XAxis dataKey="label" minTickGap={30} tick={{ fontSize: 10 }} />
              <YAxis
                width={54}
                tickFormatter={(v: number) => formatBytes(v)}
                tick={{ fontSize: 10 }}
              />
              <Tooltip
                contentStyle={tooltipStyle}
                formatter={(value: unknown, name: unknown) => [
                  formatBytes(Number(value ?? 0)),
                  String(name ?? ""),
                ]}
              />
              <Area
                type="monotone"
                dataKey="bytesOut"
                name="Egress"
                stackId="b"
                stroke="#06b6d4"
                fill="#06b6d4"
                fillOpacity={0.22}
              />
              <Area
                type="monotone"
                dataKey="bytesIn"
                name="Ingress"
                stackId="b"
                stroke="#10b981"
                fill="#10b981"
                fillOpacity={0.25}
              />
            </AreaChart>
          ) : (
            <BarChart
              data={chartData}
              margin={{ top: 4, right: 8, bottom: 0, left: 0 }}
              accessibilityLayer
            >
              <CartesianGrid vertical={false} stroke="var(--border)" />
              <XAxis dataKey="label" minTickGap={30} tick={{ fontSize: 10 }} />
              <YAxis width={44} allowDecimals={false} tick={{ fontSize: 10 }} />
              <Tooltip
                contentStyle={tooltipStyle}
                formatter={(value: unknown, name: unknown) => [
                  Number(value ?? 0).toLocaleString(),
                  String(name ?? ""),
                ]}
              />
              <Bar dataKey="okRequests" name="2xx/3xx OK" stackId="r" fill="#3b82f6" />
              <Bar
                dataKey="errorCount"
                name="4xx/5xx Errors"
                stackId="r"
                fill="#f59e0b"
                radius={[2, 2, 0, 0]}
              />
            </BarChart>
          )}
        </ResponsiveContainer>
      </div>
    </div>
  );
}
