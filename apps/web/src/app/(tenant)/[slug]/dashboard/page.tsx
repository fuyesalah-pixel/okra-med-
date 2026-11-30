import { eq } from "drizzle-orm";
import { tenantSettings } from "@okra-med/db";
import { requireTenantSession } from "@/lib/auth/session";
import { withTenantContext } from "@/lib/tenant/context";
import { tenantDb } from "@/lib/tenant/db";
import { mergeTerminology } from "@/lib/tenant/settings";

export default async function TenantDashboard({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const { membership } = await requireTenantSession(slug);

  const settings = await withTenantContext(tenantDb(), membership.tenantId, async (tx) => {
    const [row] = await tx
      .select({ terminologyOverrides: tenantSettings.terminologyOverrides })
      .from(tenantSettings)
      .where(eq(tenantSettings.tenantId, membership.tenantId))
      .limit(1);
    return row ?? null;
  });
  const terms = mergeTerminology(settings?.terminologyOverrides as Record<string, string> | null);

  return (
    <div className="p-8">
      <h1 className="text-2xl font-bold">{membership.tenantName}</h1>
      <p className="text-sm text-gray-500">Tenant Dashboard</p>
      <p className="mt-4">Hello, {membership.name}</p>

      <dl className="mt-6 grid gap-3 sm:grid-cols-2">
        <div className="rounded border p-4">
          <dt className="text-sm text-gray-500">{terms["patient.label"]}</dt>
          <dd className="text-2xl font-semibold" data-testid="term-patient">
            {terms["patient.label"]}
          </dd>
        </div>
        <div className="rounded border p-4">
          <dt className="text-sm text-gray-500">{terms["appointment.label"]}</dt>
          <dd className="text-2xl font-semibold" data-testid="term-appointment">
            {terms["appointment.label"]}
          </dd>
        </div>
      </dl>

      {membership.role === "admin" && (
        <a href={`/${slug}/settings`} className="mt-6 inline-block text-blue-600 underline">
          Tenant settings
        </a>
      )}
    </div>
  );
}
