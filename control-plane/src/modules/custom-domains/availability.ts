import { eq } from "drizzle-orm";
import type { Database } from "../../db/client.js";
import { featureFlags } from "../../db/schema.js";
import { AppError } from "../../platform/errors.js";
import { asyncRoute } from "../../platform/http.js";

const name = "custom_domains";

export async function customDomainsEnabled(db: Database) {
  const [flag] = await db
    .select({ enabled: featureFlags.enabled })
    .from(featureFlags)
    .where(eq(featureFlags.name, name))
    .limit(1);
  return flag?.enabled === true;
}

export function requireCustomDomainsEnabled(db: Database) {
  return asyncRoute(async (_req, _res, next) => {
    if (!(await customDomainsEnabled(db))) {
      throw new AppError(
        503,
        "custom_domains_paused",
        "Custom domain registration and DNS verification are paused. Use your tunl.online address instead.",
      );
    }
    next();
  });
}

export async function setCustomDomainsEnabled(db: Database, enabled: boolean, updatedBy: string) {
  const values = { enabled, updatedBy, updatedAt: new Date() };
  await db
    .insert(featureFlags)
    .values({ name, ...values })
    .onConflictDoUpdate({ target: featureFlags.name, set: values });
}
