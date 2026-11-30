import { z } from "zod";

/**
 * Tenant settings contract, shared by the API route and the tests.
 *
 * Kept out of `route.ts` on purpose: Next route modules pull in `next/headers`
 * and the auth stack, which makes them awkward to unit test. The rules that can
 * be wrong (colour format, enum membership, terminology merge, archive guards)
 * live here and are tested directly.
 */

export const HEX_COLOR = /^#[0-9a-fA-F]{6}$/;

export const DEFAULT_TERMINOLOGY: Record<string, string> = {
  "patient.label": "Patient",
  "appointment.label": "Appointment",
  "pharmacy.label": "Pharmacy",
  "laboratory.label": "Laboratory",
  "doctor.label": "Doctor",
  "opd.label": "OPD",
  "ipd.label": "IPD",
  "mrn.label": "MRN",
  "registration.label": "Registration",
};

export const DEFAULT_BRANDING = {
  logoUrl: null as string | null,
  primaryColor: "#0f172a",
  secondaryColor: "#334155",
  accentColor: "#3b82f6",
};

export const DEFAULT_LOCALE = {
  defaultLocale: "en" as const,
  defaultCalendar: "GC" as const,
  baseCurrency: "ETB" as const,
};

export const CALENDARS = ["GC", "EC", "Hijri"] as const;
export const CURRENCIES = ["ETB", "USD", "EUR", "SAR"] as const;
export const LOCALES = ["en"] as const;

const hexColor = z.string().regex(HEX_COLOR, "must be a #rrggbb hex colour");

export const brandingSchema = z
  .object({
    logoUrl: z.string().url().max(500).nullable().optional(),
    primaryColor: hexColor.optional(),
    secondaryColor: hexColor.optional(),
    accentColor: hexColor.optional(),
  })
  .strict();

export const terminologySchema = z
  .record(z.string().min(1).max(50), z.string().max(100))
  .refine((o) => Object.keys(o).length <= 50, "at most 50 terminology keys");

export const localeSchema = z
  .object({
    defaultLocale: z.enum(LOCALES).optional(),
    defaultCalendar: z.enum(CALENDARS).optional(),
    baseCurrency: z.enum(CURRENCIES).optional(),
  })
  .strict();

export const patchSchema = z
  .object({
    branding: brandingSchema.optional(),
    terminology: terminologySchema.optional(),
    locale: localeSchema.optional(),
  })
  .strict();

export type SettingsPatch = z.infer<typeof patchSchema>;

/**
 * Stored overrides win; any key the tenant has not customised keeps the default.
 * A PATCH that sends one key must not wipe the rest, which is what a plain
 * object replace in the GET path used to do.
 */
export function mergeTerminology(
  overrides: Record<string, string> | null | undefined,
): Record<string, string> {
  return { ...DEFAULT_TERMINOLOGY, ...(overrides ?? {}) };
}

export type ArchiveRefusal = { ok: false; status: 400; error: string; message: string };
export type ArchiveDecision = { ok: true } | ArchiveRefusal;

/**
 * Archive is destructive and irreversible from the UI, so it requires the exact
 * slug and refuses while clinical records are still active.
 */
export function evaluateArchive(input: {
  slug: string;
  confirmSlug: unknown;
  activePatients: number;
}): ArchiveDecision {
  if (typeof input.confirmSlug !== "string" || input.confirmSlug !== input.slug) {
    return {
      ok: false,
      status: 400,
      error: "SLUG_MISMATCH",
      message: `Type "${input.slug}" exactly to confirm archiving.`,
    };
  }
  if (input.activePatients > 0) {
    return {
      ok: false,
      status: 400,
      error: "ACTIVE_PATIENTS",
      message: `This tenant still has ${input.activePatients} active patient(s). Discharge or archive them first.`,
    };
  }
  return { ok: true };
}
