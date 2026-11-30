import { createDb, type Db } from "@okra-med/db";

/**
 * Connection used by tenant request paths.
 *
 * This is the ordinary application role (`DATABASE_URL`), *not* the platform
 * control-plane connection: every tenant table is RLS-forced, so this
 * connection sees nothing until `withTenantContext` sets `app.tenant_id`.
 */
let cached: Db | null = null;

export function tenantDb(): Db {
  if (!process.env.DATABASE_URL) throw new Error("DATABASE_URL is not configured");
  cached ??= createDb(process.env.DATABASE_URL);
  return cached;
}

/** Test-only: drop the memoised connection so a new URL can be picked up. */
export function resetTenantDbForTests(): void {
  cached = null;
}
