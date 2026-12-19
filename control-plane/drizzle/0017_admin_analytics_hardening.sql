-- Prevent 32-bit integer overflow on hourly bandwidth and latency totals.
ALTER TABLE "tunnel_bandwidth"
  ALTER COLUMN "bytes_in" TYPE bigint,
  ALTER COLUMN "bytes_out" TYPE bigint,
  ALTER COLUMN "total_duration_ms" TYPE bigint;--> statement-breakpoint
-- Remove non-unique indexes confirmed unused in production (idx_scan = 0).
DROP INDEX IF EXISTS "tunnel_events_country_idx";--> statement-breakpoint
DROP INDEX IF EXISTS "tunnel_bandwidth_user_id_idx";--> statement-breakpoint
DROP INDEX IF EXISTS "tunnels_last_connected_at_idx";--> statement-breakpoint
DROP INDEX IF EXISTS "active_tunnel_sessions_user_id_idx";
