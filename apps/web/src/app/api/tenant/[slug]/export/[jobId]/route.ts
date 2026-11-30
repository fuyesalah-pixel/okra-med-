import { NextRequest, NextResponse } from "next/server";
import { and, eq } from "drizzle-orm";
import { tenantExports } from "@okra-med/db";
import { requireTenantSession } from "@/lib/auth/session";
import { withTenantContext } from "@/lib/tenant/context";
import { tenantDb } from "@/lib/tenant/db";

export async function GET(
  _req: NextRequest,
  { params }: { params: Promise<{ slug: string; jobId: string }> },
) {
  const { slug, jobId } = await params;
  const { membership } = await requireTenantSession(slug);

  const job = await withTenantContext(tenantDb(), membership.tenantId, async (tx) => {
    const [found] = await tx
      .select({
        id: tenantExports.id,
        status: tenantExports.status,
        fileUrl: tenantExports.fileUrl,
        error: tenantExports.error,
      })
      .from(tenantExports)
      .where(and(eq(tenantExports.id, jobId), eq(tenantExports.tenantId, membership.tenantId)))
      .limit(1);
    return found ?? null;
  });

  if (!job) return NextResponse.json({ error: "NOT_FOUND" }, { status: 404 });

  return NextResponse.json({ jobId: job.id, status: job.status, file_url: job.fileUrl, error: job.error });
}
