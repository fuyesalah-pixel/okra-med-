import { NextRequest, NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { tenantSettings } from "@okra-med/db";
import { requireTenantSession } from "@/lib/auth/session";
import { withTenantContext } from "@/lib/tenant/context";
import { tenantDb } from "@/lib/tenant/db";
import {
  DEFAULT_BRANDING,
  DEFAULT_LOCALE,
  mergeTerminology,
  patchSchema,
} from "@/lib/tenant/settings";

export async function GET(_req: NextRequest, { params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const { membership } = await requireTenantSession(slug);

  const row = await withTenantContext(tenantDb(), membership.tenantId, async (tx) => {
    const [found] = await tx
      .select()
      .from(tenantSettings)
      .where(eq(tenantSettings.tenantId, membership.tenantId))
      .limit(1);
    return found ?? null;
  });

  const branding = {
    logoUrl: row?.logoUrl ?? DEFAULT_BRANDING.logoUrl,
    primaryColor: row?.primaryColor ?? DEFAULT_BRANDING.primaryColor,
    secondaryColor: row?.secondaryColor ?? DEFAULT_BRANDING.secondaryColor,
    accentColor: row?.accentColor ?? DEFAULT_BRANDING.accentColor,
  };

  return NextResponse.json({
    branding,
    terminology: mergeTerminology(row?.terminologyOverrides as Record<string, string> | null),
    locale: {
      defaultLocale: row?.defaultLocale ?? DEFAULT_LOCALE.defaultLocale,
      // The DB enum spells it HIJRI; the API contract (and the form) use Hijri.
      defaultCalendar: row?.defaultCalendar === "HIJRI" ? "Hijri" : row?.defaultCalendar ?? DEFAULT_LOCALE.defaultCalendar,
      baseCurrency: row?.baseCurrency ?? DEFAULT_LOCALE.baseCurrency,
    },
  });
}

export async function PATCH(req: NextRequest, { params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const { membership } = await requireTenantSession(slug);
  if (membership.role !== "admin") {
    return NextResponse.json({ error: "FORBIDDEN" }, { status: 403 });
  }

  const body = await req.json().catch(() => null);
  const parsed = patchSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "VALIDATION", issues: parsed.error.issues },
      { status: 400 },
    );
  }
  const { branding, terminology, locale } = parsed.data;

  const patch = {
    ...(branding?.logoUrl !== undefined ? { logoUrl: branding.logoUrl } : {}),
    ...(branding?.primaryColor ? { primaryColor: branding.primaryColor } : {}),
    ...(branding?.secondaryColor ? { secondaryColor: branding.secondaryColor } : {}),
    ...(branding?.accentColor ? { accentColor: branding.accentColor } : {}),
    ...(locale?.defaultLocale ? { defaultLocale: locale.defaultLocale } : {}),
    ...(locale?.defaultCalendar
      ? { defaultCalendar: locale.defaultCalendar.toUpperCase() as "GC" | "EC" | "HIJRI" }
      : {}),
    ...(locale?.baseCurrency ? { baseCurrency: locale.baseCurrency } : {}),
    ...(terminology ? { terminologyOverrides: terminology } : {}),
  };

  if (Object.keys(patch).length > 0) {
    await withTenantContext(tenantDb(), membership.tenantId, async (tx) => {
      await tx
        .insert(tenantSettings)
        .values({ tenantId: membership.tenantId, ...patch })
        .onConflictDoUpdate({
          target: tenantSettings.tenantId,
          set: { ...patch, updatedAt: new Date() },
        });
    });
  }

  return NextResponse.json({ ok: true });
}
