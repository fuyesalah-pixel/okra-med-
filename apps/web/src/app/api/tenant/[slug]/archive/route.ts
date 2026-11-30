import { NextRequest, NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { tenants, tenantUsers } from "@okra-med/db";
import { requireTenantSession } from "@/lib/auth/session";
import { withTenantContext } from "@/lib/tenant/context";
import { tenantDb } from "@/lib/tenant/db";
import { countActivePatients } from "@/lib/tenant/archive";
import { evaluateArchive } from "@/lib/tenant/settings";

export async function POST(req: NextRequest, { params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const { membership } = await requireTenantSession(slug);
  if (membership.role !== "admin") {
    return NextResponse.json({ error: "FORBIDDEN" }, { status: 403 });
  }

  const body = await req.json().catch(() => ({}));
  const tenantId = membership.tenantId;

  const activePatients = await withTenantContext(tenantDb(), tenantId, (tx) =>
    countActivePatients(tx, tenantId),
  );

  const decision = evaluateArchive({
    slug,
    confirmSlug: body?.confirmSlug,
    activePatients,
  });
  if (!decision.ok) {
    return NextResponse.json({ error: decision.error, message: decision.message }, { status: decision.status });
  }

  await withTenantContext(tenantDb(), tenantId, async (tx) => {
    await tx
      .update(tenants)
      .set({ status: "archived", updatedAt: new Date() })
      .where(eq(tenants.id, tenantId));
    await tx
      .update(tenantUsers)
      .set({ isActive: false, updatedAt: new Date() })
      .where(eq(tenantUsers.tenantId, tenantId));
  });

  return NextResponse.json({ success: true });
}
