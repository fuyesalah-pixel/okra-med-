import { sql } from "drizzle-orm";
import type { Db } from "@okra-med/db";

type Row = { present?: boolean; n?: number | string };

/**
 * Count clinical records that still block archiving.
 *
 * The patient/clinical schema ships with the modules phase, not this one, so the
 * table may legitimately not exist yet. Absence is treated as "no active
 * patients" rather than as an error: archiving must not depend on whether an
 * unrelated module has been deployed.
 */
export async function countActivePatients(tx: Db, tenantId: string): Promise<number> {
  const presentRes = (await tx.execute(
    sql`select to_regclass('public.patients') is not null as present`,
  )) as unknown as Row[] | { rows?: Row[] };
  const present = normalize(presentRes)[0]?.present;
  if (!present) return 0;

  const countRes = (await tx.execute(
    sql`select count(*)::int as n from patients where tenant_id = ${tenantId} and status = 'active'`,
  )) as unknown as Row[] | { rows?: Row[] };
  const n = normalize(countRes)[0]?.n;
  return typeof n === "string" ? Number.parseInt(n, 10) : (n ?? 0);
}

function normalize(result: Row[] | { rows?: Row[] }): Row[] {
  if (Array.isArray(result)) return result;
  if (result && Array.isArray(result.rows)) return result.rows;
  return [];
}
