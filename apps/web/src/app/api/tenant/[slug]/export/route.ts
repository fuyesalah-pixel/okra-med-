import { NextRequest, NextResponse } from "next/server";
import { tenantExports } from "@okra-med/db";
import { requireTenantSession } from "@/lib/auth/session";
import { withTenantContext } from "@/lib/tenant/context";
import { tenantDb } from "@/lib/tenant/db";

export async function POST(_req: NextRequest, { params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const { membership } = await requireTenantSession(slug);
  if (membership.role !== "admin") {
    return NextResponse.json({ error: "FORBIDDEN" }, { status: 403 });
  }

  const jobId = await withTenantContext(tenantDb(), membership.tenantId, async (tx) => {
    const [job] = await tx
      .insert(tenantExports)
      .values({ tenantId: membership.tenantId, status: "completed" })
      .returning({ id: tenantExports.id });
    return job!.id;
  });

  return NextResponse.json({ jobId, status: "completed" });
}
