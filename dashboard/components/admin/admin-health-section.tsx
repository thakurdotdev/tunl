"use client";

import { Card } from "@/components/ui/card";
import { useAdminPrivacy } from "@/lib/admin-privacy-context";
import type {
  AdminEngagementAnalytics,
  AdminOverviewAnalytics,
  AdminSessionAnalytics,
} from "@/lib/types";
import { AlertTriangle, CheckCircle2, Flame, Lock, ShieldCheck, UserCheck } from "lucide-react";

export function AdminHealthSection({
  overview,
  engagement,
  sessions,
}: {
  overview: AdminOverviewAnalytics | undefined;
  engagement: AdminEngagementAnalytics | undefined;
  sessions: AdminSessionAnalytics | undefined;
}) {
  const { maskEmail, maskId } = useAdminPrivacy();
  const funnel = engagement?.activationFunnel;
  const topActors = sessions?.topActors ?? [];
  const domains = overview?.customDomainBreakdown;
  const security = overview?.securityAdoption;
  const quota = overview?.quotaPressure;
  const totalUsers = Math.max(1, funnel?.totalUsers ?? overview?.totalUsers ?? 1);

  const funnelSteps = funnel
    ? [
        { label: "Registered", count: funnel.totalUsers, tone: "bg-primary/70" },
        { label: "Added SSH key", count: funnel.withSshKey, tone: "bg-blue-500/80" },
        {
          label: "Reserved subdomain",
          count: funnel.withReservedSubdomain,
          tone: "bg-cyan-500/80",
        },
        { label: "Ever connected", count: funnel.everConnected, tone: "bg-emerald-500/80" },
        { label: "Returned 2+ days", count: funnel.returned2PlusDays, tone: "bg-emerald-400/80" },
        { label: "Power (7+ days)", count: funnel.power7PlusDays, tone: "bg-violet-500/80" },
      ]
    : [];

  return (
    <div className="grid min-w-0 gap-6 lg:grid-cols-3">
      {/* Activation Funnel */}
      <Card className="min-w-0 gap-4 p-4 sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex min-w-0 items-center gap-2">
            <div className="bg-secondary border-border/60 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border">
              <UserCheck className="text-foreground h-4 w-4" />
            </div>
            <div className="min-w-0">
              <h3 className="text-sm font-semibold">Activation funnel</h3>
              <p className="text-muted-foreground text-[11px]">All-time user progression</p>
            </div>
          </div>
          {funnel && funnel.neverActivated > 0 && (
            <span className="border-border/60 bg-muted/40 text-muted-foreground shrink-0 rounded-full border px-2 py-0.5 text-[10px] font-medium whitespace-nowrap">
              {funnel.neverActivated} inactive
            </span>
          )}
        </div>

        {!funnel ? (
          <p className="text-muted-foreground py-8 text-center text-xs">Loading funnel...</p>
        ) : (
          <div className="space-y-3">
            {funnelSteps.map((step) => {
              const pct = Math.round((step.count / totalUsers) * 100);
              return (
                <div key={step.label}>
                  <div className="mb-1 flex items-center justify-between text-xs">
                    <span className="text-muted-foreground">{step.label}</span>
                    <span className="font-mono tabular-nums">
                      <span className="text-foreground font-semibold">{step.count}</span>{" "}
                      <span className="text-muted-foreground text-[10px]">({pct}%)</span>
                    </span>
                  </div>
                  <div className="bg-muted h-1.5 rounded-full">
                    <div
                      className={`h-full rounded-full ${step.tone}`}
                      style={{ width: `${Math.max(step.count > 0 ? 2 : 0, pct)}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </Card>

      {/* Top Actors (7d) - spotlights reconnect loops */}
      <Card className="min-w-0 gap-4 p-4 sm:p-5">
        <div className="flex items-center gap-2">
          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-amber-500/20 bg-amber-500/10 text-amber-400">
            <Flame className="h-4 w-4" />
          </div>
          <div className="min-w-0">
            <h3 className="text-sm font-semibold">Top actors · 7 days</h3>
            <p className="text-muted-foreground text-[11px]">
              Highest connection volume & ~10m loop detection
            </p>
          </div>
        </div>

        {topActors.length === 0 ? (
          <p className="text-muted-foreground py-8 text-center text-xs">
            No connection activity in the last 7 days.
          </p>
        ) : (
          <ul className="divide-border/60 divide-y">
            {topActors.map((actor, idx) => {
              const label = actor.isAnon
                ? `Anon · ${maskId(actor.anonymousId)}`
                : maskEmail(actor.userEmail);
              const isLooping = actor.loopCount >= 10;
              return (
                <li
                  key={`${actor.isAnon ? "a" : "u"}-${idx}-${actor.userEmail ?? actor.anonymousId}`}
                  className="flex items-center justify-between gap-3 py-2.5 text-xs"
                >
                  <div className="min-w-0 flex-1">
                    <p className="text-foreground truncate font-medium" title={label}>
                      {label}
                    </p>
                    <div className="text-muted-foreground mt-0.5 flex flex-wrap items-center gap-1.5 text-[10px]">
                      <span className="capitalize">{actor.plan ?? "anonymous"}</span>
                      {isLooping && (
                        <span className="inline-flex items-center gap-0.5 rounded border border-amber-500/30 bg-amber-500/10 px-1.5 py-px font-medium text-amber-400">
                          <AlertTriangle className="h-2.5 w-2.5" />
                          {actor.loopCount.toLocaleString()} × 10m
                        </span>
                      )}
                    </div>
                  </div>
                  <span className="text-foreground shrink-0 font-mono text-xs font-semibold tabular-nums">
                    {actor.connects.toLocaleString()}
                    <span className="text-muted-foreground ml-1 text-[10px] font-normal">conn</span>
                  </span>
                </li>
              );
            })}
          </ul>
        )}
      </Card>

      {/* Platform Health, Quotas & Security Adoption */}
      <Card className="min-w-0 gap-4 p-4 sm:p-5">
        <div className="flex items-center gap-2">
          <div className="bg-secondary border-border/60 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border">
            <ShieldCheck className="text-foreground h-4 w-4" />
          </div>
          <div className="min-w-0">
            <h3 className="text-sm font-semibold">Health & adoption</h3>
            <p className="text-muted-foreground text-[11px]">
              Domains, quota caps, and security features
            </p>
          </div>
        </div>

        <div className="space-y-3 text-xs">
          {/* Custom Domains */}
          <div className="border-border/60 bg-muted/20 rounded-lg border p-3">
            <div className="mb-2 flex items-center justify-between">
              <span className="text-muted-foreground text-[11px] font-medium">Custom domains</span>
              <span className="font-mono font-semibold">{overview?.totalCustomDomains ?? "—"}</span>
            </div>
            <div className="flex flex-wrap items-center gap-2 font-mono text-[10px]">
              <span className="inline-flex items-center gap-1 rounded border border-emerald-500/25 bg-emerald-500/10 px-2 py-0.5 text-emerald-400">
                <CheckCircle2 className="h-2.5 w-2.5" />
                {domains?.verified ?? 0} verified
              </span>
              <span className="inline-flex items-center gap-1 rounded border border-amber-500/25 bg-amber-500/10 px-2 py-0.5 text-amber-400">
                {domains?.pending ?? 0} pending
              </span>
              <span className="inline-flex items-center gap-1 rounded border border-rose-500/25 bg-rose-500/10 px-2 py-0.5 text-rose-400">
                {domains?.failed ?? 0} failed
              </span>
            </div>
          </div>

          {/* Quota Pressure */}
          <div className="border-border/60 bg-muted/20 rounded-lg border p-3">
            <span className="text-muted-foreground mb-2 block text-[11px] font-medium">
              Users at plan cap
            </span>
            <div className="grid grid-cols-2 gap-3 font-mono">
              <div>
                <p className="text-foreground text-base font-semibold tabular-nums">
                  {quota?.atSubdomainCap ?? "—"}
                </p>
                <p className="text-muted-foreground font-sans text-[10px]">At subdomain cap</p>
              </div>
              <div>
                <p className="text-foreground text-base font-semibold tabular-nums">
                  {quota?.atDomainCap ?? "—"}
                </p>
                <p className="text-muted-foreground font-sans text-[10px]">At domain cap</p>
              </div>
            </div>
          </div>

          {/* Security Adoption */}
          <div className="border-border/60 bg-muted/20 rounded-lg border p-3">
            <span className="text-muted-foreground mb-2 flex items-center gap-1.5 text-[11px] font-medium">
              <Lock className="h-3 w-3" /> Security feature adoption
            </span>
            <div className="grid grid-cols-2 gap-x-4 gap-y-1.5 font-mono text-[11px]">
              <div className="flex min-w-0 items-baseline justify-between gap-2">
                <span className="text-muted-foreground truncate font-sans">2FA</span>
                <span className="text-foreground shrink-0 font-semibold">
                  {security?.twoFactorEnabled ?? 0}
                </span>
              </div>
              <div className="flex min-w-0 items-baseline justify-between gap-2">
                <span className="text-muted-foreground truncate font-sans">Passkeys</span>
                <span className="text-foreground shrink-0 font-semibold">
                  {security?.passkeyUsers ?? 0}
                </span>
              </div>
              <div className="flex min-w-0 items-baseline justify-between gap-2">
                <span className="text-muted-foreground truncate font-sans">IP allowlist</span>
                <span className="text-foreground shrink-0 font-semibold">
                  {security?.ipWhitelistEnabled ?? 0}
                </span>
              </div>
              <div className="flex min-w-0 items-baseline justify-between gap-2">
                <span className="text-muted-foreground truncate font-sans">Tunnel pwd</span>
                <span className="text-foreground shrink-0 font-semibold">
                  {security?.passwordProtectedTunnels ?? 0}
                </span>
              </div>
            </div>
          </div>
        </div>
      </Card>
    </div>
  );
}
