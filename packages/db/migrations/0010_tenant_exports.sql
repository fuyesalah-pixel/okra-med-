-- Phase 2 / Prompt 2.1: tenant data export jobs.
--
-- POST /api/tenant/[slug]/export inserted into this table before it existed, so
-- every export request failed at runtime. The row is tenant-scoped, so it gets
-- the same RLS standard as every other tenant table.

CREATE TABLE IF NOT EXISTS tenant_exports (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  status varchar(20) NOT NULL DEFAULT 'pending',
  file_url varchar(500),
  error text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS tenant_exports_tenant_idx ON tenant_exports (tenant_id, created_at DESC);

ALTER TABLE tenant_exports ENABLE ROW LEVEL SECURITY;
ALTER TABLE tenant_exports FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation ON tenant_exports;
CREATE POLICY tenant_isolation ON tenant_exports
  USING (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid)
  WITH CHECK (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid);
