import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { eq, inArray, sql } from "drizzle-orm";
import { createDb, tenantSettings, tenants } from "@okra-med/db";
import { withTenantContext } from "@/lib/tenant/context";

/**
 * Tenant settings + archive, exercised through the real route handlers against
 * a real PostgreSQL database.
 *
 * Only the session is mocked: the routes call `requireTenantSession`, which
 * needs Next's request context. Everything below that — Zod validation, the
 * terminology merge, the upsert, the archive guards — is production code.
 *
 * Break-it targets:
 *   - relax the hex/enum validators -> the 400 tests go green-only-by-accident,
 *     i.e. they fail
 *   - render terminology without merging defaults -> the merge test goes red
 */

const state = vi.hoisted(() => ({
  membership: null as null | {
    userId: string;
    tenantId: string;
    email: string;
    name: string;
    isActive: boolean;
    tenantSlug: string;
    tenantName: string;
    tenantStatus: "trial" | "active" | "suspended" | "archived";
    role: "admin" | "doctor" | "receptionist" | null;
  },
}));

vi.mock("@/lib/auth/session", () => ({
  requireTenantSession: vi.fn(async () => ({ membership: state.membership })),
}));

const db = createDb(process.env.DATABASE_URL!);
const run = Date.now().toString(36);
const SLUG = `set-test-${run}`;
const ARCHIVE_SLUG = `set-arch-${run}`;

let tenantId = "";
let archiveTenantId = "";
let patientsTableCreated = false;

async function callRoute(
  method: "GET" | "PATCH",
  route: { GET?: unknown; PATCH?: unknown },
  slug: string,
  body?: unknown,
) {
  const handler = route[method] as (
    req: Request,
    ctx: { params: Promise<{ slug: string }> },
  ) => Promise<Response>;
  const req = new Request(`http://localhost/api/tenant/${slug}/settings`, {
    method,
    headers: { "Content-Type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const res = await handler(req, { params: Promise.resolve({ slug }) });
  return { status: res.status, json: await res.json() };
}

function setMembership(target: { id: string; slug: string; role: "admin" | "receptionist" }) {
  state.membership = {
    userId: "00000000-0000-4000-8000-000000000000",
    tenantId: target.id,
    email: "admin@test.local",
    name: "Test Admin",
    isActive: true,
    tenantSlug: target.slug,
    tenantName: target.slug,
    tenantStatus: "trial",
    role: target.role,
  };
}

async function seedTenant(slug: string) {
  const [tenant] = await db
    .insert(tenants)
    .values({ slug, name: slug, status: "trial" })
    .returning({ id: tenants.id });
  await withTenantContext(db, tenant!.id, async (tx) => {
    await tx.insert(tenantSettings).values({ tenantId: tenant!.id });
  });
  return tenant!.id;
}

beforeAll(async () => {
  tenantId = await seedTenant(SLUG);
  archiveTenantId = await seedTenant(ARCHIVE_SLUG);
});

afterAll(async () => {
  if (patientsTableCreated) {
    await db.execute(sql`DROP TABLE IF EXISTS patients`);
  }
  await db.delete(tenants).where(inArray(tenants.id, [tenantId, archiveTenantId]));
});

beforeEach(() => {
  setMembership({ id: tenantId, slug: SLUG, role: "admin" });
});

describe("settings validation (unit)", () => {
  it("rejects invalid hex color", async () => {
    const settingsRoute = await import("@/app/api/tenant/[slug]/settings/route");
    const res = await callRoute("PATCH", settingsRoute, SLUG, { branding: { primaryColor: "red" } });
    expect(res.status).toBe(400);
    expect(res.json.error).toBe("VALIDATION");
  });

  it("rejects invalid calendar", async () => {
    const settingsRoute = await import("@/app/api/tenant/[slug]/settings/route");
    const res = await callRoute("PATCH", settingsRoute, SLUG, { locale: { defaultCalendar: "BC" } });
    expect(res.status).toBe(400);
    expect(res.json.error).toBe("VALIDATION");
  });

  it("rejects invalid currency", async () => {
    const settingsRoute = await import("@/app/api/tenant/[slug]/settings/route");
    const res = await callRoute("PATCH", settingsRoute, SLUG, { locale: { baseCurrency: "GBP" } });
    expect(res.status).toBe(400);
    expect(res.json.error).toBe("VALIDATION");
  });

  it("rejects a non-admin PATCH with 403", async () => {
    const settingsRoute = await import("@/app/api/tenant/[slug]/settings/route");
    setMembership({ id: tenantId, slug: SLUG, role: "receptionist" });
    const res = await callRoute("PATCH", settingsRoute, SLUG, { branding: { primaryColor: "#112233" } });
    expect(res.status).toBe(403);
  });

  it("merges terminology overrides with defaults", async () => {
    const settingsRoute = await import("@/app/api/tenant/[slug]/settings/route");
    const patch = await callRoute("PATCH", settingsRoute, SLUG, {
      terminology: { "patient.label": "Client" },
    });
    expect(patch.status).toBe(200);

    const get = await callRoute("GET", settingsRoute, SLUG);
    expect(get.status).toBe(200);
    expect(get.json.terminology["patient.label"]).toBe("Client");
    // Everything the tenant did not override must keep its default.
    expect(get.json.terminology["appointment.label"]).toBe("Appointment");
    expect(get.json.terminology["registration.label"]).toBe("Registration");
    expect(Object.keys(get.json.terminology)).toHaveLength(9);
  });
});

describe("archive guards (unit)", () => {
  it("archive rejects tenant with active patients", async () => {
    await db.execute(
      sql`CREATE TABLE IF NOT EXISTS patients (
            id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
            tenant_id uuid NOT NULL,
            status varchar(20) NOT NULL DEFAULT 'active'
          )`,
    );
    patientsTableCreated = true;
    await db.execute(
      sql`INSERT INTO patients (tenant_id, status) VALUES (${archiveTenantId}, 'active')`,
    );

    const archiveRoute = await import("@/app/api/tenant/[slug]/archive/route");
    setMembership({ id: archiveTenantId, slug: ARCHIVE_SLUG, role: "admin" });

    // callRoute only speaks GET/PATCH; call POST directly for clarity.
    const handler = archiveRoute.POST;
    const response = await handler(
      new Request(`http://localhost/api/tenant/${ARCHIVE_SLUG}/archive`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ confirmSlug: ARCHIVE_SLUG }),
      }),
      { params: Promise.resolve({ slug: ARCHIVE_SLUG }) },
    );
    const body = await response.json();
    expect(response.status).toBe(400);
    expect(body.error).toBe("ACTIVE_PATIENTS");

    const [unchanged] = await db
      .select({ status: tenants.status })
      .from(tenants)
      .where(eq(tenants.id, archiveTenantId));
    expect(unchanged!.status).toBe("trial");
  });

  it("archive rejects slug mismatch", async () => {
    const archiveRoute = await import("@/app/api/tenant/[slug]/archive/route");
    setMembership({ id: archiveTenantId, slug: ARCHIVE_SLUG, role: "admin" });
    const response = await archiveRoute.POST(
      new Request(`http://localhost/api/tenant/${ARCHIVE_SLUG}/archive`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ confirmSlug: "wrong" }),
      }),
      { params: Promise.resolve({ slug: ARCHIVE_SLUG }) },
    );
    expect(response.status).toBe(400);
    expect((await response.json()).error).toBe("SLUG_MISMATCH");
  });

  it("archives once the slug matches and no patient is active", async () => {
    const archiveRoute = await import("@/app/api/tenant/[slug]/archive/route");
    setMembership({ id: archiveTenantId, slug: ARCHIVE_SLUG, role: "admin" });
    await db.execute(sql`UPDATE patients SET status = 'archived' WHERE tenant_id = ${archiveTenantId}`);

    const response = await archiveRoute.POST(
      new Request(`http://localhost/api/tenant/${ARCHIVE_SLUG}/archive`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ confirmSlug: ARCHIVE_SLUG }),
      }),
      { params: Promise.resolve({ slug: ARCHIVE_SLUG }) },
    );
    expect(response.status).toBe(200);

    const [row] = await db
      .select({ status: tenants.status })
      .from(tenants)
      .where(eq(tenants.id, archiveTenantId));
    expect(row!.status).toBe("archived");
  });
});

describe("settings persistence (integration)", () => {
  it("full settings save flow", async () => {
    const settingsRoute = await import("@/app/api/tenant/[slug]/settings/route");
    const patch = await callRoute("PATCH", settingsRoute, SLUG, {
      branding: {
        primaryColor: "#123456",
        secondaryColor: "#654321",
        accentColor: "#abcdef",
        logoUrl: "https://cdn.example.test/logo.png",
      },
      locale: { defaultCalendar: "Hijri", baseCurrency: "USD" },
      terminology: { "patient.label": "Client", "doctor.label": "Clinician" },
    });
    expect(patch.status).toBe(200);

    const get = await callRoute("GET", settingsRoute, SLUG);
    expect(get.json.branding).toEqual({
      logoUrl: "https://cdn.example.test/logo.png",
      primaryColor: "#123456",
      secondaryColor: "#654321",
      accentColor: "#abcdef",
    });
    expect(get.json.locale).toEqual({
      defaultLocale: "en",
      defaultCalendar: "Hijri",
      baseCurrency: "USD",
    });
    expect(get.json.terminology["doctor.label"]).toBe("Clinician");
  });

  it("terminology change persists across reload", async () => {
    const settingsRoute = await import("@/app/api/tenant/[slug]/settings/route");
    await callRoute("PATCH", settingsRoute, SLUG, {
      terminology: { "patient.label": "Service User" },
    });

    // A fresh connection cannot be served from any in-process cache.
    const { resetTenantDbForTests } = await import("@/lib/tenant/db");
    resetTenantDbForTests();

    const reloaded = await import("@/app/api/tenant/[slug]/settings/route");
    const get = await callRoute("GET", reloaded, SLUG);
    expect(get.json.terminology["patient.label"]).toBe("Service User");
  });
});
