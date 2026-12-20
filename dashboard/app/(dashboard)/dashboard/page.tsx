"use client";

import SshKeysSection from "@/components/portal/ssh-keys-section";
import { useSshKeysQuery } from "@/hooks/use-ssh-keys";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { PageHeader } from "@/components/portal/page-header";
import { TunnelPasswordDialog, tunnelHasPassword } from "@/components/tunnel-password-dialog";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useCustomDomainsQuery } from "@/hooks/use-custom-domains";
import {
  useCreateTunnelMutation,
  useDeleteTunnelMutation,
  useTunnelSessionsQuery,
  useTunnelsQuery,
} from "@/hooks/use-tunnels";
import { ApiClientError } from "@/lib/api-client";
import { useAuth } from "@/lib/auth-context";
import { inspectAnalyticsHref, inspectRequestsHref } from "@/lib/inspect-routes";
import { SSH_HOST, SSH_PORT } from "@/lib/ssh-host";
import type { CustomDomain, Tunnel, TunnelSession } from "@/lib/types";
import { cn } from "@/lib/utils";
import { zodResolver } from "@hookform/resolvers/zod";
import { formatDistanceToNow } from "date-fns";
import {
  BarChart3,
  Check,
  Copy,
  ExternalLink,
  Activity,
  ArrowRight,
  Globe,
  Lock,
  MoreHorizontal,
  Plus,
  Terminal,
  Trash2,
} from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { useForm, useWatch } from "react-hook-form";
import { toast } from "sonner";
import * as z from "zod";

const tunnelSchema = z.object({
  subdomain: z
    .string()
    .min(1, "Subdomain is required")
    .min(3, "Subdomain must be at least 3 characters")
    .max(63, "Subdomain must be at most 63 characters")
    .regex(/^[a-z0-9-]+$/, "Only lowercase letters, numbers, and hyphens are allowed"),
});

type TunnelFormValues = z.infer<typeof tunnelSchema>;

/* -------------------------------------------------------------------------- */
/*                                   Pieces                                   */
/* -------------------------------------------------------------------------- */

function useCopy() {
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const copy = async (text: string, id: string, message = "Copied to clipboard") => {
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      toast.error("Clipboard unavailable. Select and copy the text manually.");
      return;
    }
    toast.success(message);
    setCopiedId(id);
    setTimeout(() => setCopiedId((current) => (current === id ? null : current)), 1800);
  };
  return { copiedId, copy };
}

function TunnelArt() {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 250 150"
      fill="none"
      stroke="currentColor"
      className="text-primary pointer-events-none absolute -top-1 right-0 -z-10 w-[30%] max-w-72 opacity-70 max-sm:top-2 max-sm:w-[27%]"
    >
      <defs>
        <pattern id="tunnel-dots" width="13" height="13" patternUnits="userSpaceOnUse">
          <circle cx="6" cy="6" r=".7" fill="currentColor" stroke="none" opacity=".32" />
        </pattern>
      </defs>
      <rect width="250" height="150" fill="url(#tunnel-dots)" stroke="none" />
      {Array.from({ length: 14 }, (_, i) => (
        <rect
          key={i}
          transform={`translate(${45 + i * 11} 75) scale(.68 1) rotate(45)`}
          x="-42"
          y="-42"
          width="84"
          height="84"
          rx="12"
          opacity={0.13 + i * 0.065}
          strokeWidth={i % 6 ? 1 : 2}
        />
      ))}
      <path d="M10 75h224" strokeDasharray="3 5" />
      <circle cx="188" cy="75" r="4" fill="currentColor" />
    </svg>
  );
}

function connectionSummary(
  tunnel: Tunnel,
  sessions: TunnelSession[],
  sessionsLoading: boolean,
): string {
  if (sessions.length) {
    const oldest = sessions.reduce((a, b) =>
      new Date(a.connectedAt).getTime() <= new Date(b.connectedAt).getTime() ? a : b,
    );
    const since = formatDistanceToNow(new Date(oldest.connectedAt));
    return sessions.length > 1 ? `${sessions.length} sessions` : `Connected for ${since}`;
  }
  if (sessionsLoading) return "Checking…";
  if (tunnel.lastConnectedAt) {
    return `Last online ${formatDistanceToNow(new Date(tunnel.lastConnectedAt), { addSuffix: true })}`;
  }
  return "Never connected";
}

function TunnelRow({
  tunnel,
  sessions,
  sessionsLoading,
  linkedDomain,
  onConnect,
  copiedId,
  onCopy,
  onPassword,
  onRevoke,
}: {
  tunnel: Tunnel;
  sessions: TunnelSession[];
  sessionsLoading: boolean;
  linkedDomain?: CustomDomain;
  onConnect: () => void;
  copiedId: string | null;
  onCopy: (text: string, id: string, message?: string) => void;
  onPassword: () => void;
  onRevoke: () => void;
}) {
  const host = `${tunnel.subdomain}.tunl.online`;
  const url = `https://${host}`;
  const isLive = sessions.length > 0;
  const isProtected = tunnelHasPassword(tunnel);
  const copied = copiedId === `url-${tunnel.id}`;
  return (
    <li className="flex flex-col gap-3 p-3.5 sm:flex-row sm:items-center sm:px-5 sm:py-4">
      <div className="flex min-w-0 flex-1 items-center gap-2.5">
        <span
          className={cn(
            "hidden size-9 shrink-0 items-center justify-center rounded-lg min-[380px]:flex",
            isLive ? "bg-primary/10 text-primary" : "bg-muted text-muted-foreground",
          )}
        >
          <Globe className="size-4" />
        </span>
        <div className="min-w-0 flex-1">
          <div className="flex min-w-0 items-center gap-1.5">
            <a
              href={url}
              target="_blank"
              rel="noopener noreferrer"
              className="text-foreground hover:text-primary text-sm font-semibold wrap-anywhere sm:text-[15px]"
              title={`Open ${host}`}
            >
              {tunnel.subdomain}
              <span className="text-muted-foreground font-normal">.tunl.online</span>
            </a>
            {isProtected && (
              <Lock
                className="h-3.5 w-3.5 shrink-0 text-amber-600 dark:text-amber-400"
                aria-label="Password protected"
              />
            )}
          </div>
          <p className="text-muted-foreground mt-0.5 text-xs wrap-anywhere">
            {connectionSummary(tunnel, sessions, sessionsLoading)}
            {linkedDomain && (
              <>
                {" "}
                · {linkedDomain.domain}
                {linkedDomain.status !== "verified" && ` (${linkedDomain.status})`}
              </>
            )}
          </p>
        </div>
        {!sessionsLoading && (
          <span
            className={cn(
              "flex shrink-0 items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium",
              isLive
                ? "bg-emerald-500/10 text-emerald-700 dark:text-emerald-400"
                : "bg-muted text-muted-foreground",
            )}
          >
            <span className="size-1.5 rounded-full bg-current" />
            {isLive ? "Online" : "Offline"}
          </span>
        )}
      </div>
      <div className="flex shrink-0 items-center gap-1.5">
        <Button
          variant="outline"
          size="sm"
          className="h-10 max-sm:flex-1 sm:h-9"
          onClick={isLive ? () => onCopy(url, `url-${tunnel.id}`, "Copied public URL") : onConnect}
        >
          {isLive ? (
            <>
              {copied ? <Check /> : <Copy />}
              {copied ? "Copied" : "Copy URL"}
            </>
          ) : (
            <>
              <Terminal />
              Connect
            </>
          )}
        </Button>
        <Button
          nativeButton={false}
          render={<Link href={inspectRequestsHref(tunnel.subdomain)} />}
          variant="outline"
          size="sm"
          className="h-10 max-sm:flex-1 sm:h-9"
        >
          <Activity /> Requests
        </Button>
        <DropdownMenu>
          <DropdownMenuTrigger
            render={
              <Button
                variant="ghost"
                size="icon-sm"
                aria-label={`More actions for ${host}`}
                className="shrink-0 max-sm:size-10"
              >
                <MoreHorizontal />
              </Button>
            }
          />
          <DropdownMenuContent align="end" className="w-52">
            <DropdownMenuItem render={<Link href={inspectAnalyticsHref(tunnel.subdomain)} />}>
              <BarChart3 /> Analytics
            </DropdownMenuItem>
            {isLive ? (
              <DropdownMenuItem onClick={onConnect}>
                <Terminal />
                SSH command
              </DropdownMenuItem>
            ) : (
              <DropdownMenuItem
                onClick={() => onCopy(url, `url-${tunnel.id}`, "Copied public URL")}
              >
                <Copy /> Copy public URL
              </DropdownMenuItem>
            )}
            <DropdownMenuItem onClick={() => window.open(url, "_blank", "noopener,noreferrer")}>
              <ExternalLink /> Open in new tab
            </DropdownMenuItem>
            <DropdownMenuItem onClick={onPassword}>
              <Lock /> {isProtected ? "Change password" : "Add password"}
            </DropdownMenuItem>
            <DropdownMenuSeparator />
            <DropdownMenuItem variant="destructive" onClick={onRevoke}>
              <Trash2 /> Revoke subdomain
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
    </li>
  );
}

/* -------------------------------------------------------------------------- */
/*                                    Page                                    */
/* -------------------------------------------------------------------------- */

export default function TunnelsPage() {
  const { user } = useAuth();
  const { data: tunnels = [], isLoading } = useTunnelsQuery();
  const { data: activeSessions = [], isLoading: isSessionsLoading } = useTunnelSessionsQuery();
  const { data: customDomains = [] } = useCustomDomainsQuery();
  const createMutation = useCreateTunnelMutation();
  const deleteMutation = useDeleteTunnelMutation();

  const [revokeTunnel, setRevokeTunnel] = useState<Tunnel | null>(null);
  const [passwordTunnel, setPasswordTunnel] = useState<Tunnel | null>(null);
  const [reserveOpen, setReserveOpen] = useState(false);
  const [selected, setSelected] = useState("");
  const { data: keys } = useSshKeysQuery();
  function connect(name: string) {
    setSelected(name);
    const portInput = document.querySelector<HTMLInputElement>("#quickPort");
    portInput?.focus({ preventScroll: true });
    portInput?.select();
    document.getElementById("quick-connect")?.scrollIntoView({ block: "nearest" });
  }
  const [port, setPort] = useState("3000");
  const { copiedId, copy } = useCopy();

  const {
    register,
    handleSubmit,
    reset,
    control,
    formState: { errors },
  } = useForm<TunnelFormValues>({
    resolver: zodResolver(tunnelSchema),
    defaultValues: { subdomain: "" },
  });

  const onSubmit = (values: TunnelFormValues) => {
    createMutation.mutate(values.subdomain, {
      onSuccess: (created) => {
        setReserveOpen(false);
        connect(created.subdomain);
        toast.success(`${values.subdomain}.tunl.online is yours`);
        reset();
      },
      onError: (err) => {
        toast.error(err instanceof ApiClientError ? err.message : "Failed to reserve subdomain.");
      },
    });
  };

  const handleRevokeConfirm = () => {
    if (!revokeTunnel) return;
    deleteMutation.mutate(revokeTunnel.id, {
      onSuccess: () => {
        if (selected === revokeTunnel.subdomain) setSelected("");
        toast.success(`Revoked ${revokeTunnel.subdomain}.tunl.online`);
      },
      onError: (err) =>
        toast.error(err instanceof ApiClientError ? err.message : "Failed to revoke subdomain."),
      onSettled: () => setRevokeTunnel(null),
    });
  };

  const maxTunnels = user?.plan?.maxReservedSubdomains ?? 1;
  const limitReached = tunnels.length >= maxTunnels;
  const typed = useWatch({ control, name: "subdomain" })?.trim();
  const target = tunnels.find((t) => t.subdomain === selected)?.subdomain;
  const validPort = Number(port) > 0 && Number(port) <= 65535;
  const quickCommand = `ssh ${target ? "" : "-t "}-R 80:localhost:${port} -p ${SSH_PORT} ${target ? target + "@" : ""}${SSH_HOST}`;
  const firstVisit = !isLoading && !tunnels.length;
  const needsKey = target && keys?.length === 0;

  // Live tunnels first, then most recently connected.
  const sortedTunnels = [...tunnels].sort((a, b) => {
    const liveA = activeSessions.some((s) => s.subdomain === a.subdomain) ? 1 : 0;
    const liveB = activeSessions.some((s) => s.subdomain === b.subdomain) ? 1 : 0;
    if (liveA !== liveB) return liveB - liveA;
    return new Date(b.lastConnectedAt ?? 0).getTime() - new Date(a.lastConnectedAt ?? 0).getTime();
  });

  return (
    <div className="flex min-w-0 flex-col gap-6 sm:gap-7">
      <PageHeader
        title="Tunnels"
        className="flex-row items-center justify-between sm:items-center max-sm:[&_p]:hidden"
        description="Share a local service over HTTPS."
        actions={
          <Button
            className="h-10"
            disabled={limitReached || isLoading}
            onClick={() => setReserveOpen(true)}
          >
            <Plus />
            New tunnel
          </Button>
        }
      />
      <section
        id="quick-connect"
        className="border-primary/25 from-primary/5 to-primary/10 relative isolate scroll-mt-20 overflow-hidden rounded-2xl border bg-linear-to-br p-4 sm:p-6"
      >
        <TunnelArt />
        <h2 className="flex items-center gap-2 text-lg font-semibold tracking-tight sm:text-xl">
          <Terminal className="text-primary size-5" />
          {firstVisit ? "Your first tunnel" : "Quick connect"}
        </h2>
        <p className="text-muted-foreground mt-1 max-w-[72%] text-[13px] leading-relaxed">
          {needsKey ? (
            <>
              <a className="text-foreground underline underline-offset-2" href="#ssh-keys">
                Add an SSH key
              </a>{" "}
              before using this address, or choose a random URL.
            </>
          ) : target ? (
            "Set the local port and run the command in your terminal. Keep the session open."
          ) : (
            "Set your app’s port. Run the command in your terminal for a temporary HTTPS URL."
          )}
        </p>
        <div className="mt-5 mb-3 flex items-center gap-2 max-[380px]:flex-wrap sm:gap-3">
          <select
            aria-label="Public address"
            value={target ?? ""}
            onChange={(e) => setSelected(e.target.value)}
            className="bg-background h-10 min-w-0 flex-1 truncate rounded-lg border px-2 text-sm max-[380px]:basis-full sm:max-w-60"
          >
            <option value="">Random URL</option>
            {tunnels.map((t) => (
              <option key={t.id} value={t.subdomain}>
                {t.subdomain}.tunl.online
              </option>
            ))}
          </select>
          <ArrowRight className="text-muted-foreground size-4 shrink-0 max-[380px]:hidden" />
          <Label
            htmlFor="quickPort"
            className="text-muted-foreground shrink-0 text-xs max-[380px]:mr-auto sm:text-sm"
          >
            Local port
          </Label>
          <Input
            id="quickPort"
            inputMode="numeric"
            value={port}
            onChange={(e) => setPort(e.target.value.replace(/\D/g, "").slice(0, 5))}
            aria-invalid={!validPort}
            aria-describedby={!validPort ? "port-error" : undefined}
            className="bg-background h-10 w-19 px-1 text-center font-mono text-base sm:w-22 sm:text-sm"
          />
        </div>
        <div className="bg-background/90 border-primary/20 flex min-w-0 flex-col gap-3 rounded-xl border p-3 sm:flex-row sm:items-center sm:justify-between sm:pl-4">
          {validPort ? (
            <code className="min-w-0 text-[13px] leading-relaxed wrap-anywhere select-all">
              <span className="text-primary select-none">$ </span>
              {quickCommand}
            </code>
          ) : (
            <p id="port-error" role="alert" className="text-destructive text-sm">
              Enter a port from 1 to 65535.
            </p>
          )}
          <Button
            variant="outline"
            className="border-primary/25 bg-primary/10 h-10 shrink-0 text-emerald-800 dark:text-emerald-300"
            disabled={!validPort}
            onClick={() => copy(quickCommand, quickCommand, "Copied SSH command")}
          >
            {copiedId === quickCommand ? (
              <>
                <Check />
                Copied
              </>
            ) : (
              <>
                <Copy />
                Copy command
              </>
            )}
          </Button>
        </div>
      </section>
      <section className="min-w-0">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <h2 className="flex items-center gap-2 text-base font-semibold tracking-tight sm:text-lg">
            Reserved subdomains
            {!isLoading && (
              <span className="text-muted-foreground rounded-md border px-2 py-0.5 text-xs font-medium tabular-nums">
                {tunnels.length} / {maxTunnels}
              </span>
            )}
          </h2>
          {!isLoading && (
            <span className="text-muted-foreground text-xs">
              {limitReached ? "Limit reached" : `${maxTunnels - tunnels.length} available`}
            </span>
          )}
        </div>
        <div className="surface-card bg-card overflow-hidden rounded-xl border">
          {isLoading ? (
            <div className="space-y-3 p-5">
              {[0, 1].map((i) => (
                <div key={i} className="flex gap-3">
                  <div className="flex-1 space-y-2">
                    <div className="bg-muted h-4 w-1/2 animate-pulse rounded" />
                    <div className="bg-muted/70 h-3 w-1/4 animate-pulse rounded" />
                  </div>
                </div>
              ))}
            </div>
          ) : tunnels.length === 0 ? (
            <div className="flex flex-wrap items-center justify-between gap-3 p-5">
              <p className="text-muted-foreground text-sm">
                Reserve a name to keep the same URL between sessions.
              </p>
              <Button
                variant="outline"
                disabled={limitReached}
                onClick={() => setReserveOpen(true)}
              >
                <Plus />
                Reserve a subdomain
              </Button>
            </div>
          ) : (
            <ul className="divide-y divide-[var(--hairline)]">
              {sortedTunnels.map((tunnel) => (
                <TunnelRow
                  key={tunnel.id}
                  tunnel={tunnel}
                  sessions={activeSessions.filter((s) => s.subdomain === tunnel.subdomain)}
                  sessionsLoading={isSessionsLoading}
                  linkedDomain={customDomains.find((d) => d.tunnelId === tunnel.id)}
                  onConnect={() => connect(tunnel.subdomain)}
                  copiedId={copiedId}
                  onCopy={copy}
                  onPassword={() => setPasswordTunnel(tunnel)}
                  onRevoke={() => setRevokeTunnel(tunnel)}
                />
              ))}
            </ul>
          )}
        </div>
      </section>
      <Dialog
        open={reserveOpen}
        onOpenChange={(open) => {
          if (!createMutation.isPending) setReserveOpen(open);
        }}
      >
        <DialogContent className="font-sans">
          <DialogHeader>
            <DialogTitle>Reserve a subdomain</DialogTitle>
            <DialogDescription>
              Keep the same public URL each time you connect. You’ll need an SSH key to use it.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleSubmit(onSubmit)} className="flex flex-col gap-2.5">
            <Label htmlFor="subdomain" className="text-sm">
              Subdomain name
            </Label>
            <div className="relative flex items-center">
              <Input
                id="subdomain"
                placeholder="my-app"
                autoComplete="off"
                spellCheck={false}
                disabled={createMutation.isPending}
                className="h-10 scroll-mt-24 pr-24 font-mono text-sm"
                {...register("subdomain")}
                aria-invalid={!!errors.subdomain}
                aria-describedby={errors.subdomain || typed ? "subdomain-help" : undefined}
              />
              <span className="text-muted-foreground pointer-events-none absolute right-3 font-mono text-xs select-none">
                .tunl.online
              </span>
            </div>
            {(errors.subdomain || typed) && (
              <p
                id="subdomain-help"
                className={cn(
                  "truncate text-xs",
                  errors.subdomain ? "text-destructive" : "text-muted-foreground",
                )}
              >
                {errors.subdomain?.message ?? `https://${typed}.tunl.online`}
              </p>
            )}
            <Button type="submit" disabled={createMutation.isPending} className="h-10">
              {createMutation.isPending ? "Reserving…" : "Reserve and continue"}
            </Button>
          </form>
        </DialogContent>
      </Dialog>
      <SshKeysSection />

      <AlertDialog open={!!revokeTunnel}>
        <AlertDialogContent className="font-sans">
          <AlertDialogHeader>
            <AlertDialogTitle>Revoke {revokeTunnel?.subdomain}.tunl.online?</AlertDialogTitle>
            <AlertDialogDescription className="text-muted-foreground text-xs">
              Anyone can claim the name after this, and active connections drop now.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel onClick={() => setRevokeTunnel(null)}>Cancel</AlertDialogCancel>
            <AlertDialogAction
              onClick={handleRevokeConfirm}
              variant="danger"
              disabled={deleteMutation.isPending}
            >
              {deleteMutation.isPending ? "Revoking…" : "Revoke subdomain"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <TunnelPasswordDialog tunnel={passwordTunnel} onClose={() => setPasswordTunnel(null)} />
    </div>
  );
}
