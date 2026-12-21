"use client";

import {
  useDomainAvailability,
  useChangeDomainAvailability,
} from "@/hooks/use-domain-availability";
import { Button } from "@/components/ui/button";
import { toast } from "sonner";

export function DomainAvailability() {
  const status = useDomainAvailability();
  const change = useChangeDomainAvailability();
  const enabled = status.data?.enabled;
  const action = enabled ? "Pause" : "Resume";

  function toggle() {
    if (
      !window.confirm(
        `${action} custom domain registrations and DNS verification for everyone?${enabled ? "" : " Confirm HTTPS works across providers before resuming."}`,
      )
    )
      return;
    change.mutate(!enabled, {
      onSuccess: (result) =>
        toast.success(result.enabled ? "Custom domains resumed" : "Custom domains paused"),
      onError: () => toast.error("Could not update custom domain availability."),
    });
  }

  return (
    <section className="surface-card bg-card flex flex-wrap items-center justify-between gap-4 rounded-xl border p-4">
      <div className="min-w-0 flex-1 basis-64">
        <h3 className="flex flex-wrap items-center gap-2 text-sm font-semibold">
          Custom domains
          <span className="bg-muted rounded-md px-2 py-1 text-xs">
            {status.isError
              ? "Status unavailable"
              : enabled === undefined
                ? "Checking…"
                : enabled
                  ? "Enabled"
                  : "Paused"}
          </span>
        </h3>
        <p className="text-muted-foreground mt-1 text-xs">
          Controls new registrations, DNS verification and the public notice across all plans.
          Existing mappings stay in place.
        </p>
      </div>
      {status.isError ? (
        <Button variant="outline" onClick={() => status.refetch()}>
          Retry
        </Button>
      ) : (
        <Button
          variant="outline"
          disabled={enabled === undefined || change.isPending}
          onClick={toggle}
        >
          {change.isPending ? "Saving…" : action + " custom domains"}
        </Button>
      )}
    </section>
  );
}
