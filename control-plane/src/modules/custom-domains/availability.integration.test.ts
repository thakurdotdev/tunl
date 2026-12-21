import { randomUUID } from "node:crypto";
import { once } from "node:events";
import { readFile } from "node:fs/promises";
import type { AddressInfo } from "node:net";
import express from "express";
import postgres from "postgres";
import { drizzle } from "drizzle-orm/postgres-js";
import { expect, it } from "vitest";
import * as schema from "../../db/schema.js";
import { errorHandler } from "../../platform/http.js";
import { createAdminRouter } from "../admin/admin.router.js";
import { customDomainsEnabled } from "./availability.js";
import { customDomainsRouter } from "./custom-domains.router.js";

const url = process.env.DOMAIN_TEST_DATABASE_URL;
it.skipIf(!url)(
  "only admins can resume domain writes, while paused mappings can be listed and removed",
  async () => {
    const namespace = "domains_" + randomUUID().replaceAll("-", "");
    const sql = postgres(url!, { max: 1, connection: { search_path: namespace } });
    const db = drizzle(sql, { schema });
    const id = randomUUID();
    const app = express();
    app.use(express.json(), (req, _res, next) => {
      req.userId = req.header("x-test-user");
      next();
    });
    app.use("/admin", createAdminRouter(db));
    app.use(
      "/domains",
      customDomainsRouter(
        db,
        { del: async () => 0, publish: async () => 0 } as never,
        { BASE_DOMAIN: "tunl.online" } as never,
      ),
    );
    app.use(errorHandler);
    const server = app.listen(0, "127.0.0.1");
    try {
      await once(server, "listening");
      await sql.unsafe(`CREATE SCHEMA "${namespace}"`);
      await sql.unsafe(await readFile("drizzle/0018_custom_domain_availability.sql", "utf8"));
      await sql.unsafe(`
      CREATE TABLE "user" (id text, role text);
      INSERT INTO "user" VALUES ('owner','user'), ('operator','admin');
      CREATE TABLE tunnels (id text, subdomain text);
      INSERT INTO tunnels VALUES ('t','example');
      CREATE TABLE ssh_keys (user_id text, fingerprint text);
      CREATE TABLE custom_domains (id uuid, user_id text, tunnel_id text, domain text, domain_lower text, verification_token text, status text, verified_at timestamptz, last_checked_at timestamptz, created_at timestamptz);
    `);
      await sql`INSERT INTO custom_domains VALUES (${id},'owner','t','app.example.org','app.example.org','token','verified',now(),now(),now())`;
      const call = (path: string, method: string, user = "owner", body?: object) =>
        fetch(`http://127.0.0.1:${(server.address() as AddressInfo).port}${path}`, {
          method,
          headers: { "x-test-user": user, "Content-Type": "application/json" },
          body: JSON.stringify(body),
        });
      expect(await customDomainsEnabled(db)).toBe(false);
      for (const path of ["/domains", "/domains/" + id + "/verify"]) {
        const r = await call(path, "POST");
        expect(r.status).toBe(503);
        expect((await r.json()).error.code).toBe("custom_domains_paused");
      }
      expect(await (await call("/domains", "GET")).json()).toMatchObject([
        { id, status: "verified" },
      ]);
      const toggle = (enabled: unknown, user = "operator") =>
        call("/admin/custom-domains", "PATCH", user, { enabled });
      expect((await toggle(true, "owner")).status).toBe(403);
      expect((await toggle("false")).status).toBe(400);
      expect((await toggle(true)).status).toBe(200);
      expect(await customDomainsEnabled(db)).toBe(true);
      expect((await call("/domains", "POST", "owner", {})).status).toBe(400);
      expect((await toggle(false)).status).toBe(200);
      expect(await customDomainsEnabled(db)).toBe(false);
      expect((await call("/domains/" + id, "DELETE")).status).toBe(204);
      expect(await (await call("/domains", "GET")).json()).toEqual([]);
    } finally {
      server.close();
      await sql.unsafe(`DROP SCHEMA IF EXISTS "${namespace}" CASCADE`);
      await sql.end();
    }
  },
);
