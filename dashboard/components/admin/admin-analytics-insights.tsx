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
import { Card } from "@/components/ui/card";
import { countryFlagUrl, countryName } from "@/lib/utils";
import Image from "next/image";
import type { UseQueryResult } from "@tanstack/react-query";
import type { AdminGeoAnalytics, AdminGrowthAnalytics, AdminSessionAnalytics } from "@/lib/types";
import { AlertTriangle } from "lucide-react";

function formatDuration(ms: number | null | undefined) {
  if (ms == null) return "—";
  const seconds = Math.round(ms / 1000);
  if (seconds < 60) return `${seconds}s`;
  if (seconds < 3600) return `${Math.floor(seconds / 60)}m ${seconds % 60}s`;
  return `${Math.floor(seconds / 3600)}h ${Math.floor((seconds % 3600) / 60)}m`;
}

type TrendMode = "connects" | "actors" | "signups";

export function AdminAnalyticsInsights({
  growth,
  geo,
  geoPeriod,
  onGeoPeriodChange,
  sessions,
}: {
  growth: UseQueryResult<AdminGrowthAnalytics>;
  geo: UseQueryResult<AdminGeoAnalytics>;
  geoPeriod: "24h" | "7d" | "30d";
  onGeoPeriodChange: (period: "24h" | "7d" | "30d") => void;
  sessions: UseQueryResult<AdminSessionAnalytics>;
}) {
  const [trendMode, setTrendMode] = useState<TrendMode>("connects");
  const countries = geo.data?.countries.slice(0, 10) ?? [];
  const maxDevices = Math.max(1, countries[0]?.uniqueDevices ?? 1);
  const activityDays = growth.data?.activityDays ?? [];
  const signupDays = growth.data?.days ?? [];

  const totalTrendHeadline =
    trendMode === "signups"
      ? {
          value: signupDays.reduce((t, d) => t + d.signups, 0).toLocaleString(),
          label: "new signups · 30d UTC",
        }
      : trendMode === "actors"
        ? {
            value: (activityDays.at(-1)?.authUsers ?? 0).toLocaleString(),
            label: `auth users today · ${activityDays.at(-1)?.anonDevices ?? 0} anon devices`,
          }
        : {
            value: activityDays
              .reduce((t, d) => t + d.authConnects + d.anonConnects, 0)
              .toLocaleString(),
            label: `${activityDays.reduce((t, d) => t + d.anonConnects, 0).toLocaleString()} anonymous connects · 30d`,
          };

  const tooltipStyle = {
    background: "var(--card)",
    borderColor: "var(--border)",
    color: "var(--foreground)",
    fontSize: 12,
    borderRadius: 8,
  };

  return (
    <div className="grid min-w-0 gap-6 lg:grid-cols-2">
      {/* Left: 30-day Growth & Activity + Session Health */}
      <Card className="min-w-0 gap-4 p-4 sm:p-5">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div className="min-w-0">
            <h3 className="text-sm font-semibold">Activity & growth · 30 days</h3>
            <p className="text-muted-foreground text-xs">UTC calendar days</p>
          </div>

          <div className="border-border/60 bg-muted/40 flex shrink-0 items-center rounded-lg border p-0.5 text-[11px] font-medium">
            {(
              [
                ["connects", "Connects"],
                ["actors", "Actors"],
                ["signups", "Signups"],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => setTrendMode(key)}
                className={`rounded-md px-2.5 py-1 transition-all ${
                  trendMode === key
                    ? "bg-card text-foreground font-semibold shadow-2xs"
                    : "text-muted-foreground hover:text-foreground"
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        {growth.isPending ? (
          <p className="text-muted-foreground py-12 text-center text-xs">
            Loading 30-day trends...
          </p>
        ) : growth.isError ? (
          <p role="alert" className="text-destructive text-sm">
            Unable to load activity trend.
          </p>
        ) : (
          <>
            <p className="text-2xl font-semibold tabular-nums">
              {totalTrendHeadline.value}{" "}
              <span className="text-muted-foreground text-xs font-normal">
                {totalTrendHeadline.label}
              </span>
            </p>
            <div className="h-44 w-full min-w-0">
              <ResponsiveContainer width="100%" height="100%">
                {trendMode === "signups" ? (
                  <AreaChart
                    data={signupDays}
                    margin={{ top: 5, right: 5, bottom: 0, left: -24 }}
                    accessibilityLayer
                  >
                    <CartesianGrid vertical={false} stroke="var(--border)" />
                    <XAxis
                      dataKey="day"
                      tickFormatter={(day: string) => day.slice(5)}
                      minTickGap={32}
                      tick={{ fontSize: 10 }}
                    />
                    <YAxis allowDecimals={false} tick={{ fontSize: 10 }} />
                    <Tooltip contentStyle={tooltipStyle} />
                    <Area
                      type="monotone"
                      dataKey="signups"
                      name="Signups"
                      stroke="var(--primary)"
                      fill="var(--primary)"
                      fillOpacity={0.18}
                    />
                  </AreaChart>
                ) : trendMode === "actors" ? (
                  <BarChart
                    data={activityDays}
                    margin={{ top: 5, right: 5, bottom: 0, left: -24 }}
                    accessibilityLayer
                  >
                    <CartesianGrid vertical={false} stroke="var(--border)" />
                    <XAxis
                      dataKey="day"
                      tickFormatter={(day: string) => day.slice(5)}
                      minTickGap={32}
                      tick={{ fontSize: 10 }}
                    />
                    <YAxis allowDecimals={false} tick={{ fontSize: 10 }} />
                    <Tooltip contentStyle={tooltipStyle} />
                    <Bar
                      dataKey="authUsers"
                      stackId="a"
                      name="Auth users"
                      fill="#3b82f6"
                      radius={[0, 0, 0, 0]}
                    />
                    <Bar
                      dataKey="anonDevices"
                      stackId="a"
                      name="Anon devices"
                      fill="#10b981"
                      radius={[3, 3, 0, 0]}
                    />
                  </BarChart>
                ) : (
                  <BarChart
                    data={activityDays}
                    margin={{ top: 5, right: 5, bottom: 0, left: -20 }}
                    accessibilityLayer
                  >
                    <CartesianGrid vertical={false} stroke="var(--border)" />
                    <XAxis
                      dataKey="day"
                      tickFormatter={(day: string) => day.slice(5)}
                      minTickGap={32}
                      tick={{ fontSize: 10 }}
                    />
                    <YAxis allowDecimals={false} tick={{ fontSize: 10 }} />
                    <Tooltip contentStyle={tooltipStyle} />
                    <Bar
                      dataKey="authConnects"
                      stackId="c"
                      name="Auth connects"
                      fill="#3b82f6"
                      radius={[0, 0, 0, 0]}
                    />
                    <Bar
                      dataKey="anonConnects"
                      stackId="c"
                      name="Anon connects"
                      fill="#10b981"
                      radius={[3, 3, 0, 0]}
                    />
                  </BarChart>
                )}
              </ResponsiveContainer>
            </div>
            {trendMode !== "signups" && (
              <div className="text-muted-foreground flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px]">
                <span className="flex items-center gap-1.5">
                  <span className="h-2 w-2 rounded-[2px] bg-blue-500" />
                  {trendMode === "actors" ? "Authenticated users" : "Authenticated connects"}
                </span>
                <span className="flex items-center gap-1.5">
                  <span className="h-2 w-2 rounded-[2px] bg-emerald-500" />
                  {trendMode === "actors" ? "Anonymous devices" : "Anonymous connects"}
                </span>
              </div>
            )}
          </>
        )}

        {/* Session duration & health strip */}
        <div className="border-border/60 border-t pt-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h4 className="text-xs font-semibold">Session duration & health · 24h</h4>
            {(sessions.data?.reconnectLoopCount ?? 0) > 0 && (
              <span className="inline-flex items-center gap-1 rounded-full border border-amber-500/30 bg-amber-500/10 px-2 py-0.5 text-[10px] font-medium text-amber-400">
                <AlertTriangle className="h-2.5 w-2.5" />
                {sessions.data?.reconnectLoopCount?.toLocaleString()} at ~10m cutoff
              </span>
            )}
          </div>

          {sessions.isError ? (
            <p role="alert" className="text-destructive mt-2 text-xs">
              Unable to load session insights.
            </p>
          ) : (
            <>
              <dl className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-4">
                <div>
                  <dt className="text-muted-foreground text-[11px]">Median</dt>
                  <dd className="mt-0.5 font-mono text-base font-semibold">
                    {formatDuration(sessions.data?.medianSessionDurationMs)}
                  </dd>
                </div>
                <div>
                  <dt className="text-muted-foreground text-[11px]">p95</dt>
                  <dd className="mt-0.5 font-mono text-base font-semibold">
                    {formatDuration(sessions.data?.p95SessionDurationMs)}
                  </dd>
                </div>
                <div>
                  <dt className="text-muted-foreground text-[11px]">Average</dt>
                  <dd className="mt-0.5 font-mono text-base font-semibold">
                    {formatDuration(sessions.data?.avgSessionDurationMs)}
                  </dd>
                </div>
                <div>
                  <dt className="text-muted-foreground text-[11px]">Anon &lt;30s drop</dt>
                  <dd
                    className={`mt-0.5 font-mono text-base font-semibold ${
                      (sessions.data?.shortAnonDisconnectPct ?? 0) >= 25
                        ? "text-amber-400"
                        : "text-foreground"
                    }`}
                  >
                    {sessions.data?.shortAnonDisconnectPct != null
                      ? `${sessions.data.shortAnonDisconnectPct}%`
                      : "—"}
                  </dd>
                </div>
              </dl>

              <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-[11px]">
                <span className="text-muted-foreground">
                  {sessions.isPending
                    ? "Loading completed sessions..."
                    : `${sessions.data?.completedSessions.toLocaleString() ?? 0} completed · ${sessions.data?.shortAnonDisconnects ?? 0}/${sessions.data?.totalAnonDisconnects ?? 0} anon <30s`}
                </span>
                {(sessions.data?.disconnectReasons?.length ?? 0) > 0 && (
                  <div className="flex flex-wrap items-center gap-1.5">
                    {sessions.data?.disconnectReasons?.slice(0, 3).map((item) => (
                      <span
                        key={item.reason}
                        className="border-border/60 bg-muted/40 text-muted-foreground max-w-full rounded border px-1.5 py-0.5 font-mono text-[10px] break-all"
                      >
                        {item.reason}: {item.count.toLocaleString()}
                      </span>
                    ))}
                  </div>
                )}
              </div>
            </>
          )}
        </div>
      </Card>

      {/* Right: Geographic activity ranked by unique identities */}
      <Card className="min-w-0 gap-4 p-4 sm:p-5">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div className="min-w-0">
            <h3 className="text-sm font-semibold">Geographic activity · {geoPeriod}</h3>
            <p className="text-muted-foreground text-xs">
              {geo.data
                ? `${(geo.data.uniqueIps ?? geo.data.uniqueIpsLast24h).toLocaleString()} unique IPs · ranked by unique identities`
                : "Ranked by unique identities"}
            </p>
          </div>
          <div className="border-border/60 bg-muted/40 flex shrink-0 items-center rounded-lg border p-0.5 text-[11px] font-medium">
            {(["24h", "7d", "30d"] as const).map((p) => (
              <button
                key={p}
                type="button"
                onClick={() => onGeoPeriodChange(p)}
                className={`rounded-md px-2.5 py-1 font-mono transition-all ${
                  geoPeriod === p
                    ? "bg-card text-foreground font-semibold shadow-2xs"
                    : "text-muted-foreground hover:text-foreground"
                }`}
              >
                {p}
              </button>
            ))}
          </div>
        </div>

        {geo.isPending ? (
          <p className="text-muted-foreground py-12 text-center text-xs">
            Loading geographic activity...
          </p>
        ) : geo.isError ? (
          <p role="alert" className="text-destructive text-sm">
            Unable to load geographic activity.
          </p>
        ) : countries.length === 0 ? (
          <p className="text-muted-foreground py-12 text-center text-xs">
            No geolocated connections in this window.
          </p>
        ) : (
          <ol className="space-y-3">
            {countries.map((country, index) => (
              <li key={country.country}>
                <div className="mb-1.5 flex min-w-0 flex-wrap items-baseline justify-between gap-x-2 gap-y-0.5 text-xs">
                  <span className="flex min-w-0 items-center gap-2">
                    <span className="text-muted-foreground w-4 shrink-0 tabular-nums">
                      {index + 1}
                    </span>
                    {countryFlagUrl(country.country) && (
                      <Image
                        unoptimized
                        width={16}
                        height={12}
                        src={countryFlagUrl(country.country, 16)!}
                        alt=""
                        className="h-3 w-4 shrink-0 rounded-[1px]"
                      />
                    )}
                    <span className="min-w-0 truncate">
                      {countryName(country.country) ?? country.country}
                    </span>
                  </span>
                  <span className="shrink-0 font-mono whitespace-nowrap tabular-nums">
                    <span className="text-foreground font-semibold">
                      {country.uniqueDevices.toLocaleString()}
                    </span>{" "}
                    <span className="text-muted-foreground">
                      identities · {country.sessionCount.toLocaleString()} conn
                    </span>
                  </span>
                </div>
                <div className="bg-muted h-1.5 rounded-full">
                  <div
                    className="bg-primary/80 h-full rounded-full transition-all"
                    style={{
                      width: `${Math.max(2, (country.uniqueDevices / maxDevices) * 100)}%`,
                    }}
                  />
                </div>
              </li>
            ))}
          </ol>
        )}
      </Card>
    </div>
  );
}
