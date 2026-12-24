import { and, asc, count, desc, eq, gte, ilike, inArray, isNotNull, or, sql } from "drizzle-orm";
import type { Database } from "../../db/client.js";
import {
  activeTunnelSessions,
  customDomains,
  identityLinks,
  plans,
  sshKeys,
  tunnelBandwidth,
  tunnelEvents,
  tunnels,
  user,
} from "../../db/schema.js";
import { badRequest, conflict, notFound } from "../../platform/errors.js";
import { cachedAnalytics } from "./analytics-cache.js";
import { fetchLiveTunnelCounts } from "./live-tunnels.js";

export type AnalyticsPeriod = "24h" | "7d" | "30d";

function periodToHours(period: AnalyticsPeriod): number {
  return period === "30d" ? 30 * 24 : period === "7d" ? 7 * 24 : 24;
}

export async function getAdminAnalytics(db: Database, metricsUrl?: string) {
  const [overview, engagement, sessions] = await Promise.all([
    getAdminOverviewAnalytics(db, metricsUrl),
    getAdminUserAnalytics(db),
    getAdminSessionAnalytics(db, metricsUrl),
  ]);
  return {
    ...overview,
    ...engagement,
    ...sessions,
    liveTunnels: sessions.liveTunnels ?? overview.liveTunnels,
    totalLinkedIdentities: engagement.totalLinkedIdentities,
  };
}

export async function getAdminOverviewAnalytics(db: Database, metricsUrl?: string) {
  const [data, liveTunnels] = await Promise.all([
    cachedAnalytics(db, "overview", 30_000, async () => {
    const [[totals], planDistribution] = await Promise.all([
      db.execute(sql`SELECT
        (SELECT count(*)::int FROM "user") AS "totalUsers",
        (SELECT count(*)::int FROM active_tunnel_sessions) AS "totalActiveSessions",
        t.total_tunnels AS "totalTunnels",
        t.active_tunnels_30d AS "activeTunnelsLast30d",
        t.password_protected AS "passwordProtectedTunnels",
        cd.total_domains AS "totalCustomDomains",
        cd.verified_domains AS "verifiedCustomDomains",
        cd.pending_domains AS "pendingCustomDomains",
        cd.failed_domains AS "failedCustomDomains",
        sec.two_factor_enabled AS "twoFactorEnabled",
        sec.ip_whitelist_enabled AS "ipWhitelistEnabled",
        (SELECT count(DISTINCT user_id)::int FROM passkey) AS "passkeyUsers",
        q.at_subdomain_cap AS "atSubdomainCap",
        q.at_domain_cap AS "atDomainCap",
        (SELECT count(*)::int FROM tunnel_events) AS "totalEvents"
      FROM (
        SELECT
          count(*)::int AS total_tunnels,
          count(*) FILTER (WHERE last_connected_at >= now() - interval '30 days')::int AS active_tunnels_30d,
          count(*) FILTER (WHERE password IS NOT NULL AND password <> '')::int AS password_protected
        FROM tunnels
      ) t,
      (
        SELECT
          count(*)::int AS total_domains,
          count(*) FILTER (WHERE status = 'verified')::int AS verified_domains,
          count(*) FILTER (WHERE status = 'pending')::int AS pending_domains,
          count(*) FILTER (WHERE status = 'failed')::int AS failed_domains
        FROM custom_domains
      ) cd,
      (
        SELECT
          count(*) FILTER (WHERE two_factor_enabled)::int AS two_factor_enabled,
          count(*) FILTER (WHERE ip_whitelist_enabled)::int AS ip_whitelist_enabled
        FROM "user"
      ) sec,
      (
        SELECT
          count(*) FILTER (WHERE reserved_cnt >= max_reserved_subdomains)::int AS at_subdomain_cap,
          count(*) FILTER (WHERE max_custom_domains > 0 AND domain_cnt >= max_custom_domains)::int AS at_domain_cap
        FROM (
          SELECT
            COALESCE(p.max_reserved_subdomains, 1) AS max_reserved_subdomains,
            COALESCE(p.max_custom_domains, 0) AS max_custom_domains,
            (SELECT count(*) FROM tunnels tu WHERE tu.user_id = u.id) AS reserved_cnt,
            (SELECT count(*) FROM custom_domains dm WHERE dm.user_id = u.id) AS domain_cnt
          FROM "user" u
          LEFT JOIN plans p ON p.id = u.plan_id
        ) caps
      ) q`),
      db
        .select({
          planName: plans.name,
          userCount: count(user.id),
          maxSubdomains: plans.maxReservedSubdomains,
          maxActiveTunnels: plans.maxActiveTunnels,
          maxCustomDomains: plans.maxCustomDomains,
        })
        .from(plans)
        .leftJoin(user, eq(user.planId, plans.id))
        .groupBy(
          plans.id,
          plans.name,
          plans.maxReservedSubdomains,
          plans.maxActiveTunnels,
          plans.maxCustomDomains,
        ),
    ]);
    return {
      totalUsers: Number(totals.totalUsers),
      totalActiveSessions: Number(totals.totalActiveSessions),
      totalTunnels: Number(totals.totalTunnels),
      activeTunnelsLast30d: Number(totals.activeTunnelsLast30d ?? 0),
      totalCustomDomains: Number(totals.totalCustomDomains),
      totalEvents: Number(totals.totalEvents),
      customDomainBreakdown: {
        verified: Number(totals.verifiedCustomDomains ?? 0),
        pending: Number(totals.pendingCustomDomains ?? 0),
        failed: Number(totals.failedCustomDomains ?? 0),
      },
      securityAdoption: {
        twoFactorEnabled: Number(totals.twoFactorEnabled ?? 0),
        passkeyUsers: Number(totals.passkeyUsers ?? 0),
        ipWhitelistEnabled: Number(totals.ipWhitelistEnabled ?? 0),
        passwordProtectedTunnels: Number(totals.passwordProtectedTunnels ?? 0),
      },
      quotaPressure: {
        atSubdomainCap: Number(totals.atSubdomainCap ?? 0),
        atDomainCap: Number(totals.atDomainCap ?? 0),
      },
      planDistribution,
    };
  }),
    fetchLiveTunnelCounts(metricsUrl),
  ]);
  return { ...data, liveTunnels };
}

export function getAdminUserAnalytics(db: Database) {
  return cachedAnalytics(db, "engagement", 60_000, async () => {
    const [[signups], [activity], [conversion], recentConversions, [funnel]] = await Promise.all([
      db.execute(sql`SELECT
        count(*) FILTER (WHERE created_at >= now() - interval '24 hours')::int AS "newUsersLast24h",
        count(*) FILTER (WHERE created_at >= now() - interval '7 days')::int AS "newUsersLast7d",
        count(*)::int AS "newUsersLast30d"
        FROM "user" WHERE created_at >= now() - interval '30 days' AND created_at <= now()`),
      db.execute(sql`SELECT
        count(DISTINCT user_id) FILTER (WHERE occurred_at >= now() - interval '24 hours')::int AS "dauCount",
        count(DISTINCT user_id) FILTER (WHERE occurred_at >= now() - interval '7 days')::int AS "wauCount",
        count(DISTINCT user_id)::int AS "mauCount"
        FROM tunnel_events WHERE user_id IS NOT NULL
          AND occurred_at >= now() - interval '30 days' AND occurred_at <= now()`),
      db.execute(sql`WITH devices AS (
        SELECT DISTINCT anonymous_id,
          CASE WHEN anonymous_id LIKE 'SHA256:%' THEN 'fingerprint' ELSE 'ip' END AS id_format
        FROM tunnel_events
        WHERE user_id IS NULL AND anonymous_id IS NOT NULL AND anonymous_id <> ''
          AND event_type = 'tunnel.connected' AND occurred_at <= now()
      ) SELECT
        (SELECT count(DISTINCT user_id)::int FROM identity_links) AS "totalConversions",
        (SELECT count(*)::int FROM identity_links) AS "totalLinkedIdentities",
        count(*)::int AS "uniqueAnonymousDevices",
        count(identity_links.anonymous_id)::int AS "convertedAnonymousDevices",
        count(*) FILTER (WHERE devices.id_format = 'fingerprint')::int AS "fingerprintDevices",
        count(identity_links.anonymous_id) FILTER (WHERE devices.id_format = 'fingerprint')::int AS "fingerprintConverted",
        count(*) FILTER (WHERE devices.id_format = 'ip')::int AS "ipDevices",
        count(identity_links.anonymous_id) FILTER (WHERE devices.id_format = 'ip')::int AS "ipConverted"
        FROM devices LEFT JOIN identity_links USING (anonymous_id)`),
      db
        .select({
          anonymousId: identityLinks.anonymousId,
          userId: identityLinks.userId,
          userEmail: user.email,
          linkedAt: identityLinks.linkedAt,
        })
        .from(identityLinks)
        .innerJoin(user, eq(identityLinks.userId, user.id))
        .orderBy(desc(identityLinks.linkedAt))
        .limit(5),
      db.execute(sql`WITH user_stats AS (
        SELECT
          u.id,
          EXISTS (SELECT 1 FROM ssh_keys k WHERE k.user_id = u.id) AS has_key,
          EXISTS (SELECT 1 FROM tunnels t WHERE t.user_id = u.id) AS has_tunnel,
          COALESCE(ev.active_days, 0) AS active_days
        FROM "user" u
        LEFT JOIN (
          SELECT user_id, count(DISTINCT (occurred_at AT TIME ZONE 'UTC')::date)::int AS active_days
          FROM tunnel_events
          WHERE user_id IS NOT NULL AND event_type = 'tunnel.connected'
          GROUP BY user_id
        ) ev ON ev.user_id = u.id
      ) SELECT
        count(*)::int AS "totalUsers",
        count(*) FILTER (WHERE has_key)::int AS "withSshKey",
        count(*) FILTER (WHERE has_tunnel)::int AS "withReservedSubdomain",
        count(*) FILTER (WHERE active_days >= 1)::int AS "everConnected",
        count(*) FILTER (WHERE active_days >= 2)::int AS "returned2PlusDays",
        count(*) FILTER (WHERE active_days >= 7)::int AS "power7PlusDays",
        count(*) FILTER (WHERE NOT has_key AND active_days = 0)::int AS "neverActivated"
      FROM user_stats`),
    ]);

    const pct = (num: number, den: number) =>
      den > 0 ? Number(((num / den) * 100).toFixed(1)) : 0;
    const uniqueAnonymousDevices = Number(conversion.uniqueAnonymousDevices);
    const fingerprintDevices = Number(conversion.fingerprintDevices ?? 0);
    const fingerprintConverted = Number(conversion.fingerprintConverted ?? 0);
    const ipDevices = Number(conversion.ipDevices ?? 0);
    const ipConverted = Number(conversion.ipConverted ?? 0);

    return {
      newUsersLast24h: Number(signups.newUsersLast24h),
      newUsersLast7d: Number(signups.newUsersLast7d),
      newUsersLast30d: Number(signups.newUsersLast30d),
      dauCount: Number(activity.dauCount),
      wauCount: Number(activity.wauCount),
      mauCount: Number(activity.mauCount),
      totalConversions: Number(conversion.totalConversions),
      totalLinkedIdentities: Number(conversion.totalLinkedIdentities),
      uniqueAnonymousDevices,
      conversionRate: pct(Number(conversion.convertedAnonymousDevices), uniqueAnonymousDevices),
      conversionByFormat: {
        fingerprint: {
          unique: fingerprintDevices,
          converted: fingerprintConverted,
          rate: pct(fingerprintConverted, fingerprintDevices),
        },
        ip: {
          unique: ipDevices,
          converted: ipConverted,
          rate: pct(ipConverted, ipDevices),
        },
      },
      activationFunnel: {
        totalUsers: Number(funnel.totalUsers ?? 0),
        withSshKey: Number(funnel.withSshKey ?? 0),
        withReservedSubdomain: Number(funnel.withReservedSubdomain ?? 0),
        everConnected: Number(funnel.everConnected ?? 0),
        returned2PlusDays: Number(funnel.returned2PlusDays ?? 0),
        power7PlusDays: Number(funnel.power7PlusDays ?? 0),
        neverActivated: Number(funnel.neverActivated ?? 0),
      },
      recentConversions,
    };
  });
}

export function getAdminGrowthAnalytics(db: Database) {
  return cachedAnalytics(db, "growth", 300_000, async () => {
    const [days, activityDays] = await Promise.all([
      db.execute(sql`WITH days AS (
        SELECT generate_series((now() AT TIME ZONE 'UTC')::date - 29,
          (now() AT TIME ZONE 'UTC')::date, interval '1 day') AS day
      ), signups AS (
        SELECT (created_at AT TIME ZONE 'UTC')::date AS day, count(*)::int AS signups
        FROM "user" WHERE created_at >= (((now() AT TIME ZONE 'UTC')::date - 29) AT TIME ZONE 'UTC')
          AND created_at <= now() GROUP BY 1
      ) SELECT to_char(days.day, 'YYYY-MM-DD') AS day, COALESCE(signups.signups, 0)::int AS signups
        FROM days LEFT JOIN signups ON days.day = signups.day ORDER BY days.day`),
      db.execute(sql`WITH days AS (
        SELECT generate_series((now() AT TIME ZONE 'UTC')::date - 29,
          (now() AT TIME ZONE 'UTC')::date, interval '1 day') AS day
      ), activity AS (
        SELECT (occurred_at AT TIME ZONE 'UTC')::date AS day,
          count(*) FILTER (WHERE user_id IS NOT NULL)::int AS auth_connects,
          count(*) FILTER (WHERE user_id IS NULL)::int AS anon_connects,
          count(DISTINCT user_id) FILTER (WHERE user_id IS NOT NULL)::int AS auth_users,
          count(DISTINCT anonymous_id) FILTER (WHERE user_id IS NULL)::int AS anon_devices
        FROM tunnel_events
        WHERE event_type = 'tunnel.connected'
          AND occurred_at >= (((now() AT TIME ZONE 'UTC')::date - 29) AT TIME ZONE 'UTC')
          AND occurred_at <= now()
        GROUP BY 1
      ) SELECT
          to_char(days.day, 'YYYY-MM-DD') AS day,
          COALESCE(activity.auth_connects, 0)::int AS "authConnects",
          COALESCE(activity.anon_connects, 0)::int AS "anonConnects",
          COALESCE(activity.auth_users, 0)::int AS "authUsers",
          COALESCE(activity.anon_devices, 0)::int AS "anonDevices"
        FROM days LEFT JOIN activity ON days.day = activity.day ORDER BY days.day`),
    ]);
    return {
      days: days.map((row) => ({ day: String(row.day), signups: Number(row.signups) })),
      activityDays: activityDays.map((row) => ({
        day: String(row.day),
        authConnects: Number(row.authConnects ?? 0),
        anonConnects: Number(row.anonConnects ?? 0),
        authUsers: Number(row.authUsers ?? 0),
        anonDevices: Number(row.anonDevices ?? 0),
      })),
    };
  });
}

export function getAdminGeoAnalytics(db: Database, period: AnalyticsPeriod = "24h") {
  const hours = periodToHours(period);
  return cachedAnalytics(db, `geo:${period}`, 120_000, async () => {
    const sinceSql = sql`now() - (${hours} * interval '1 hour')`;
    const [[ips], countries] = await Promise.all([
      db.execute(sql`SELECT count(DISTINCT NULLIF(COALESCE(properties->>'remoteIp', properties->>'remote_ip'), ''))::int AS count
        FROM tunnel_events WHERE occurred_at >= ${sinceSql} AND occurred_at <= now()`),
      db.execute(sql`SELECT upper(properties->>'country') AS country,
        count(*)::int AS "sessionCount",
        count(DISTINCT CASE WHEN user_id IS NOT NULL THEN 'user:' || user_id
          ELSE 'anon:' || NULLIF(anonymous_id, '') END)::int AS "uniqueDevices"
        FROM tunnel_events WHERE occurred_at >= ${sinceSql} AND occurred_at <= now()
          AND event_type = 'tunnel.connected' AND properties->>'country' IS NOT NULL
          AND properties->>'country' <> ''
        GROUP BY 1 ORDER BY count(DISTINCT CASE WHEN user_id IS NOT NULL THEN 'user:' || user_id
          ELSE 'anon:' || NULLIF(anonymous_id, '') END) DESC, count(*) DESC, 1 LIMIT 15`),
    ]);
    const uniqueIps = Number(ips.count);
    return {
      period,
      uniqueIps,
      uniqueIpsLast24h: uniqueIps,
      countries: countries.map((row) => ({
        country: String(row.country),
        sessionCount: Number(row.sessionCount),
        uniqueDevices: Number(row.uniqueDevices),
      })),
    };
  });
}

export async function getAdminSessionAnalytics(db: Database, metricsUrl?: string) {
  const [data, liveTunnels] = await Promise.all([
    cachedAnalytics(db, "sessions", 15_000, async () => {
    // Seed the rolling concurrency window with completed sessions whose durations
    // cross its boundary and tracked authenticated sessions still connected.
    const [[metrics], activeSessionsList, disconnectReasons, topActors] = await Promise.all([
      db.execute(sql`WITH recent AS (
        SELECT *, CASE WHEN event_type = 'tunnel.disconnected'
          AND properties->>'durationMs' ~ '^[0-9]{1,16}$'
          THEN (properties->>'durationMs')::double precision END AS duration
        FROM tunnel_events WHERE occurred_at >= now() - interval '24 hours' AND occurred_at <= now()
      ), deltas AS (
        SELECT occurred_at, sum(CASE WHEN event_type = 'tunnel.connected' THEN 1 ELSE -1 END) AS delta
        FROM recent GROUP BY occurred_at
      ), baseline AS (
        SELECT (SELECT count(*) FROM recent WHERE duration IS NOT NULL
          AND occurred_at - duration * interval '1 millisecond' < now() - interval '24 hours')
          + (SELECT count(*) FROM active_tunnel_sessions WHERE connected_at < now() - interval '24 hours') AS count
      ) SELECT
        count(*) FILTER (WHERE event_type = 'tunnel.connected' AND user_id IS NOT NULL)::int AS "totalAuthEvents",
        count(*) FILTER (WHERE event_type = 'tunnel.connected' AND user_id IS NULL)::int AS "totalAnonEvents",
        avg(duration) AS "avgSessionDurationMs",
        percentile_cont(0.5) WITHIN GROUP (ORDER BY duration) AS "medianSessionDurationMs",
        percentile_cont(0.95) WITHIN GROUP (ORDER BY duration) AS "p95SessionDurationMs",
        count(duration)::int AS "completedSessions",
        count(*) FILTER (WHERE duration IS NOT NULL AND user_id IS NULL)::int AS "totalAnonDisconnects",
        count(*) FILTER (WHERE duration IS NOT NULL AND user_id IS NULL AND duration < 30000)::int AS "shortAnonDisconnects",
        count(*) FILTER (WHERE duration IS NOT NULL AND user_id IS NOT NULL AND duration BETWEEN 590000 AND 620000)::int AS "reconnectLoopCount",
        (SELECT count(*)::int FROM active_tunnel_sessions) AS "totalActiveSessions",
        GREATEST((SELECT count FROM baseline), COALESCE((SELECT max(concurrent) FROM (
          SELECT (SELECT count FROM baseline) + sum(delta) OVER (ORDER BY occurred_at) AS concurrent FROM deltas
        ) peaks), 0))::int AS "peakConcurrentTunnelsLast24h"
        FROM recent`),
      db
        .select({
          id: activeTunnelSessions.id,
          subdomain: activeTunnelSessions.subdomain,
          remoteIp: activeTunnelSessions.remoteIp,
          country: activeTunnelSessions.country,
          city: activeTunnelSessions.city,
          connectedAt: activeTunnelSessions.connectedAt,
          userEmail: user.email,
        })
        .from(activeTunnelSessions)
        .leftJoin(user, eq(activeTunnelSessions.userId, user.id))
        .orderBy(desc(activeTunnelSessions.connectedAt))
        .limit(20),
      db.execute(sql`SELECT
        COALESCE(NULLIF(properties->>'disconnectReason', ''), 'unknown') AS reason,
        count(*)::int AS count
        FROM tunnel_events
        WHERE event_type = 'tunnel.disconnected'
          AND occurred_at >= now() - interval '24 hours' AND occurred_at <= now()
        GROUP BY 1 ORDER BY count DESC`),
      db.execute(sql`SELECT
        e.user_id IS NULL AS "isAnon",
        u.email AS "userEmail",
        CASE WHEN e.user_id IS NULL THEN e.anonymous_id END AS "anonymousId",
        p.name AS plan,
        count(*) FILTER (WHERE e.event_type = 'tunnel.connected')::int AS connects,
        count(*) FILTER (WHERE e.event_type = 'tunnel.disconnected'
          AND e.properties->>'durationMs' ~ '^[0-9]{1,16}$'
          AND (e.properties->>'durationMs')::double precision BETWEEN 590000 AND 620000)::int AS "loopCount"
        FROM tunnel_events e
        LEFT JOIN "user" u ON u.id = e.user_id
        LEFT JOIN plans p ON p.id = u.plan_id
        WHERE e.occurred_at >= now() - interval '7 days' AND e.occurred_at <= now()
        GROUP BY e.user_id, u.email, (CASE WHEN e.user_id IS NULL THEN e.anonymous_id END), p.name
        HAVING count(*) FILTER (WHERE e.event_type = 'tunnel.connected') > 0
        ORDER BY connects DESC
        LIMIT 5`),
    ]);

    const totalAnonDisconnects = Number(metrics.totalAnonDisconnects ?? 0);
    const shortAnonDisconnects = Number(metrics.shortAnonDisconnects ?? 0);

    return {
      totalAuthEvents: Number(metrics.totalAuthEvents),
      totalAnonEvents: Number(metrics.totalAnonEvents),
      totalActiveSessions: Number(metrics.totalActiveSessions),
      completedSessions: Number(metrics.completedSessions),
      avgSessionDurationMs:
        metrics.avgSessionDurationMs == null ? null : Number(metrics.avgSessionDurationMs),
      medianSessionDurationMs:
        metrics.medianSessionDurationMs == null ? null : Number(metrics.medianSessionDurationMs),
      p95SessionDurationMs:
        metrics.p95SessionDurationMs == null ? null : Number(metrics.p95SessionDurationMs),
      totalAnonDisconnects,
      shortAnonDisconnects,
      shortAnonDisconnectPct:
        totalAnonDisconnects > 0
          ? Number(((shortAnonDisconnects / totalAnonDisconnects) * 100).toFixed(1))
          : 0,
      reconnectLoopCount: Number(metrics.reconnectLoopCount ?? 0),
      peakConcurrentTunnelsLast24h: Number(metrics.peakConcurrentTunnelsLast24h),
      disconnectReasons: disconnectReasons.map((row) => ({
        reason: String(row.reason),
        count: Number(row.count),
      })),
      topActors: topActors.map((row) => ({
        isAnon: Boolean(row.isAnon),
        userEmail: row.userEmail ? String(row.userEmail) : null,
        anonymousId: row.anonymousId ? String(row.anonymousId) : null,
        plan: row.plan ? String(row.plan) : null,
        connects: Number(row.connects),
        loopCount: Number(row.loopCount),
      })),
      activeSessionsList,
    };
  }),
    fetchLiveTunnelCounts(metricsUrl),
  ]);
  return { ...data, liveTunnels };
}

export interface GetAdminAuditEventsParams {
  page?: number;
  pageSize?: number;
  search?: string;
  eventType?: "all" | "tunnel.connected" | "tunnel.disconnected";
}

export async function getAdminAuditEvents(db: Database, params: GetAdminAuditEventsParams = {}) {
  const page = Math.max(1, params.page ?? 1);
  const pageSize = Math.min(100, Math.max(1, params.pageSize ?? 20));
  const offset = (page - 1) * pageSize;

  const conditions = [];

  if (params.eventType && params.eventType !== "all") {
    conditions.push(eq(tunnelEvents.eventType, params.eventType));
  }

  if (params.search && params.search.trim() !== "") {
    const term = `%${params.search.trim()}%`;
    conditions.push(
      or(
        ilike(user.email, term),
        ilike(tunnelEvents.anonymousId, term),
        sql`(${tunnelEvents.properties}->>'subdomain') ILIKE ${term}`,
        sql`(${tunnelEvents.properties}->>'remoteIp') ILIKE ${term}`,
        sql`(${tunnelEvents.properties}->>'country') ILIKE ${term}`,
        sql`(${tunnelEvents.properties}->>'city') ILIKE ${term}`,
      ),
    );
  }

  const whereClause = conditions.length > 0 ? and(...conditions) : undefined;

  const [[{ total }], rows] = await Promise.all([
    db
      .select({ total: count() })
      .from(tunnelEvents)
      .leftJoin(user, eq(tunnelEvents.userId, user.id))
      .where(whereClause),
    db
      .select({
        id: tunnelEvents.id,
        eventId: tunnelEvents.eventId,
        eventType: tunnelEvents.eventType,
        properties: tunnelEvents.properties,
        occurredAt: tunnelEvents.occurredAt,
        anonymousId: tunnelEvents.anonymousId,
        userEmail: user.email,
      })
      .from(tunnelEvents)
      .leftJoin(user, eq(tunnelEvents.userId, user.id))
      .where(whereClause)
      .orderBy(desc(tunnelEvents.occurredAt))
      .limit(pageSize)
      .offset(offset),
  ]);

  const items = rows.map((e) => {
    const props = (e.properties as Record<string, unknown>) || {};
    const rawDuration = props.durationMs;
    const durationMs =
      typeof rawDuration === "number" && Number.isFinite(rawDuration)
        ? rawDuration
        : typeof rawDuration === "string" && /^\d+$/.test(rawDuration)
          ? Number(rawDuration)
          : null;
    return {
      id: e.id,
      eventId: e.eventId,
      eventType: e.eventType,
      subdomain: props.subdomain ? String(props.subdomain) : null,
      remoteIp: props.remoteIp
        ? String(props.remoteIp)
        : props.remote_ip
          ? String(props.remote_ip)
          : null,
      country: props.country ? String(props.country) : null,
      city: props.city ? String(props.city) : null,
      durationMs,
      disconnectReason: props.disconnectReason ? String(props.disconnectReason) : null,
      anonymousId: e.anonymousId,
      occurredAt: e.occurredAt,
      userEmail: e.userEmail,
      properties: props,
    };
  });

  const totalNum = Number(total ?? 0);
  const totalPages = Math.max(1, Math.ceil(totalNum / pageSize));

  return {
    items,
    pagination: {
      page,
      pageSize,
      total: totalNum,
      totalPages,
    },
  };
}

export interface GetAdminUsersParams {
  page?: number;
  pageSize?: number;
  search?: string;
  role?: "all" | "admin" | "user";
  planId?: string;
  sortBy?: "createdAt" | "email";
  sortOrder?: "asc" | "desc";
}

export async function getAdminUsers(db: Database, params: GetAdminUsersParams = {}) {
  const page = Math.max(1, params.page ?? 1);
  const pageSize = Math.min(100, Math.max(1, params.pageSize ?? 15));
  const offset = (page - 1) * pageSize;

  const conditions = [];

  if (params.search && params.search.trim() !== "") {
    const term = `%${params.search.trim()}%`;
    conditions.push(or(ilike(user.email, term), ilike(user.name, term)));
  }

  if (params.role && params.role !== "all") {
    conditions.push(eq(user.role, params.role));
  }

  if (params.planId && params.planId !== "all") {
    conditions.push(eq(user.planId, params.planId));
  }

  const whereClause = conditions.length > 0 ? and(...conditions) : undefined;
  const sortColumn = params.sortBy === "email" ? user.email : user.createdAt;
  const orderExpr = params.sortOrder === "asc" ? asc(sortColumn) : desc(sortColumn);

  const [[{ total }], rows] = await Promise.all([
    db.select({ total: count() }).from(user).where(whereClause),
    db
      .select({
        id: user.id,
        email: user.email,
        name: user.name,
        role: user.role,
        planName: plans.name,
        planId: plans.id,
        createdAt: user.createdAt,
      })
      .from(user)
      .leftJoin(plans, eq(user.planId, plans.id))
      .where(whereClause)
      .orderBy(orderExpr)
      .limit(pageSize)
      .offset(offset),
  ]);

  const totalNum = Number(total ?? 0);
  const totalPages = Math.max(1, Math.ceil(totalNum / pageSize));

  const userIds = rows.map((u) => u.id);
  if (userIds.length === 0) {
    return {
      users: [],
      pagination: {
        page,
        pageSize,
        total: totalNum,
        totalPages,
      },
    };
  }

  const [sshCounts, userTunnels, userCustomDomains] = await Promise.all([
    db
      .select({ userId: sshKeys.userId, keyCount: count() })
      .from(sshKeys)
      .where(inArray(sshKeys.userId, userIds))
      .groupBy(sshKeys.userId),
    db
      .select({ userId: tunnels.userId, subdomain: tunnels.subdomain })
      .from(tunnels)
      .where(inArray(tunnels.userId, userIds)),
    db
      .select({
        userId: customDomains.userId,
        domain: customDomains.domain,
        status: customDomains.status,
      })
      .from(customDomains)
      .where(inArray(customDomains.userId, userIds)),
  ]);

  const sshMap = new Map(sshCounts.map((s) => [s.userId, s.keyCount]));
  const tunnelMap = new Map<string, string[]>();
  for (const t of userTunnels) {
    const list = tunnelMap.get(t.userId) ?? [];
    list.push(t.subdomain);
    tunnelMap.set(t.userId, list);
  }

  const customDomainMap = new Map<string, { domain: string; status: string }[]>();
  for (const d of userCustomDomains) {
    const list = customDomainMap.get(d.userId) ?? [];
    list.push({ domain: d.domain, status: d.status });
    customDomainMap.set(d.userId, list);
  }

  const users = rows.map((u) => ({
    ...u,
    sshKeyCount: sshMap.get(u.id) ?? 0,
    reservedSubdomains: tunnelMap.get(u.id) ?? [],
    customDomains: customDomainMap.get(u.id) ?? [],
  }));

  return {
    users,
    pagination: {
      page,
      pageSize,
      total: totalNum,
      totalPages,
    },
  };
}

export async function updateUserPlan(db: Database, userId: string, planId: string) {
  const [targetPlan] = await db.select().from(plans).where(eq(plans.id, planId)).limit(1);

  if (!targetPlan) {
    throw badRequest(`Plan with ID '${planId}' does not exist`);
  }

  const [updatedUser] = await db
    .update(user)
    .set({ planId: targetPlan.id, updatedAt: new Date() })
    .where(eq(user.id, userId))
    .returning({ id: user.id, email: user.email, planId: user.planId });

  if (!updatedUser) {
    throw notFound("User not found");
  }

  return { success: true, user: updatedUser, plan: targetPlan.name };
}

export async function updateUserRole(db: Database, userId: string, role: "user" | "admin") {
  if (role !== "user" && role !== "admin") {
    throw badRequest("Role must be 'user' or 'admin'");
  }

  const [updatedUser] = await db
    .update(user)
    .set({ role, updatedAt: new Date() })
    .where(eq(user.id, userId))
    .returning({ id: user.id, email: user.email, role: user.role });

  if (!updatedUser) {
    throw notFound("User not found");
  }

  return { success: true, user: updatedUser };
}

export async function getAdminPlans(db: Database) {
  return db.select().from(plans).orderBy(plans.createdAt);
}

export async function createAdminPlan(
  db: Database,
  data: {
    name: string;
    maxReservedSubdomains: number;
    maxActiveTunnels: number;
    maxCustomDomains?: number;
    isDefault?: boolean;
  },
) {
  const planName = data.name.trim().toLowerCase();
  const [existing] = await db.select().from(plans).where(eq(plans.name, planName)).limit(1);

  if (existing) {
    throw conflict(`Plan with name '${planName}' already exists`);
  }

  const [newPlan] = await db
    .insert(plans)
    .values({
      name: planName,
      maxReservedSubdomains: data.maxReservedSubdomains,
      maxActiveTunnels: data.maxActiveTunnels,
      maxCustomDomains: data.maxCustomDomains ?? 1,
      isDefault: data.isDefault ?? false,
    })
    .returning();

  return newPlan;
}

export function getAdminBandwidthAnalytics(db: Database, period: AnalyticsPeriod = "24h") {
  return cachedAnalytics(db, `bandwidth:${period}`, 15_000, () =>
    queryAdminBandwidthAnalytics(db, period),
  );
}

async function queryAdminBandwidthAnalytics(db: Database, period: AnalyticsPeriod = "24h") {
  const now = Date.now();
  const since = new Date(now - periodToHours(period) * 60 * 60 * 1000);

  const [rawBuckets, topSubdomainRows] = await Promise.all([
    db
      .select({
        bucketStart: tunnelBandwidth.bucketStart,
        requestCount: sql<number>`COALESCE(SUM(${tunnelBandwidth.requestCount}), 0)::int`,
        bytesIn: sql<number>`COALESCE(SUM(${tunnelBandwidth.bytesIn}), 0)::bigint`,
        bytesOut: sql<number>`COALESCE(SUM(${tunnelBandwidth.bytesOut}), 0)::bigint`,
        errorCount: sql<number>`COALESCE(SUM(${tunnelBandwidth.errorCount}), 0)::int`,
        totalDurationMs: sql<number>`COALESCE(SUM(${tunnelBandwidth.totalDurationMs}), 0)::bigint`,
      })
      .from(tunnelBandwidth)
      .where(and(gte(tunnelBandwidth.bucketStart, since), isNotNull(tunnelBandwidth.userId)))
      .groupBy(tunnelBandwidth.bucketStart)
      .orderBy(asc(tunnelBandwidth.bucketStart)),

    db
      .select({
        subdomain: tunnelBandwidth.subdomain,
        requestCount: sql<number>`COALESCE(SUM(${tunnelBandwidth.requestCount}), 0)::int`,
        bytesIn: sql<number>`COALESCE(SUM(${tunnelBandwidth.bytesIn}), 0)::bigint`,
        bytesOut: sql<number>`COALESCE(SUM(${tunnelBandwidth.bytesOut}), 0)::bigint`,
        errorCount: sql<number>`COALESCE(SUM(${tunnelBandwidth.errorCount}), 0)::int`,
        totalDurationMs: sql<number>`COALESCE(SUM(${tunnelBandwidth.totalDurationMs}), 0)::bigint`,
        totalBytes: sql<number>`COALESCE(SUM(${tunnelBandwidth.bytesIn}::bigint + ${tunnelBandwidth.bytesOut}::bigint), 0)::bigint`,
      })
      .from(tunnelBandwidth)
      .where(and(gte(tunnelBandwidth.bucketStart, since), isNotNull(tunnelBandwidth.userId)))
      .groupBy(tunnelBandwidth.subdomain)
      .orderBy(
        sql`SUM(${tunnelBandwidth.bytesIn}::bigint + ${tunnelBandwidth.bytesOut}::bigint) DESC`,
      )
      .limit(5),
  ]);

  let totalRequests = 0;
  let totalBytesIn = 0;
  let totalBytesOut = 0;
  let totalErrors = 0;
  let totalDurationMs = 0;
  const activeBucketLatencies: number[] = [];

  const timeSeries = rawBuckets.map((b) => {
    const reqCount = Number(b.requestCount ?? 0);
    const bIn = Number(b.bytesIn ?? 0);
    const bOut = Number(b.bytesOut ?? 0);
    const errCount = Number(b.errorCount ?? 0);
    const durMs = Number(b.totalDurationMs ?? 0);

    totalRequests += reqCount;
    totalBytesIn += bIn;
    totalBytesOut += bOut;
    totalErrors += errCount;
    totalDurationMs += durMs;

    const avgDurationMs = reqCount > 0 ? Math.round(durMs / reqCount) : 0;
    if (reqCount > 0) activeBucketLatencies.push(avgDurationMs);
    const errorRate = reqCount > 0 ? +((errCount / reqCount) * 100).toFixed(1) : 0;

    return {
      bucketStart: b.bucketStart.toISOString(),
      requestCount: reqCount,
      bytesIn: bIn,
      bytesOut: bOut,
      errorCount: errCount,
      avgDurationMs,
      errorRate,
    };
  });

  activeBucketLatencies.sort((a, b) => a - b);
  const mid = Math.floor(activeBucketLatencies.length / 2);
  const medianBucketLatencyMs =
    activeBucketLatencies.length === 0
      ? 0
      : activeBucketLatencies.length % 2 === 1
        ? activeBucketLatencies[mid]
        : Math.round((activeBucketLatencies[mid - 1] + activeBucketLatencies[mid]) / 2);

  const avgDurationMs = totalRequests > 0 ? Math.round(totalDurationMs / totalRequests) : 0;
  const errorRate = totalRequests > 0 ? +((totalErrors / totalRequests) * 100).toFixed(1) : 0;
  const successRate = totalRequests > 0 ? Math.max(0, +(100 - errorRate).toFixed(1)) : 100;

  const topSubdomains = topSubdomainRows.map((s) => {
    const reqs = Number(s.requestCount ?? 0);
    const errs = Number(s.errorCount ?? 0);
    const durMs = Number(s.totalDurationMs ?? 0);
    return {
      subdomain: s.subdomain,
      requestCount: reqs,
      bytesIn: Number(s.bytesIn ?? 0),
      bytesOut: Number(s.bytesOut ?? 0),
      errorCount: errs,
      errorRate: reqs > 0 ? +((errs / reqs) * 100).toFixed(1) : 0,
      avgDurationMs: reqs > 0 ? Math.round(durMs / reqs) : 0,
      totalBytes: Number(s.totalBytes ?? 0),
    };
  });

  return {
    period,
    summary: {
      totalRequests,
      totalBytesIn,
      totalBytesOut,
      totalBandwidth: totalBytesIn + totalBytesOut,
      totalErrors,
      avgDurationMs,
      medianBucketLatencyMs,
      errorRate,
      successRate,
    },
    timeSeries,
    topSubdomains,
  };
}
