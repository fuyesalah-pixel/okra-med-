"use client";
import { useCallback, useEffect, useState } from "react";

const TABS = ["Branding", "Terminology", "Locale", "Departments", "Danger Zone"] as const;
type Tab = (typeof TABS)[number];

const DEFAULT_TERMS: Record<string, string> = {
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

const COLOR_LABELS: Record<string, string> = {
  primaryColor: "Primary colour",
  secondaryColor: "Secondary colour",
  accentColor: "Accent colour",
};

type Branding = {
  logoUrl: string | null;
  primaryColor: string;
  secondaryColor: string;
  accentColor: string;
};
type Locale = { defaultLocale: string; defaultCalendar: string; baseCurrency: string };

export function SettingsClient({ slug }: { slug: string }) {
  const [tab, setTab] = useState<Tab>("Branding");
  const [loaded, setLoaded] = useState(false);
  const [branding, setBranding] = useState<Branding>({
    logoUrl: "",
    primaryColor: "#0f172a",
    secondaryColor: "#334155",
    accentColor: "#3b82f6",
  });
  const [terms, setTerms] = useState<Record<string, string>>({ ...DEFAULT_TERMS });
  const [locale, setLocale] = useState<Locale>({
    defaultLocale: "en",
    defaultCalendar: "GC",
    baseCurrency: "ETB",
  });
  const [saving, setSaving] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const [dirty, setDirty] = useState(false);
  const [confirmLeave, setConfirmLeave] = useState(false);
  const [archiveSlug, setArchiveSlug] = useState("");
  const [archiveError, setArchiveError] = useState<string | null>(null);
  const [exportStatus, setExportStatus] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    fetch(`/api/tenant/${slug}/settings`)
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
      .then((d) => {
        if (cancelled) return;
        if (d.branding) setBranding({ logoUrl: "", ...d.branding });
        if (d.terminology) setTerms(d.terminology);
        if (d.locale) setLocale(d.locale);
        setLoaded(true);
      })
      .catch(() => {
        if (!cancelled) setToast("Could not load settings");
      });
    return () => {
      cancelled = true;
    };
  }, [slug]);

  useEffect(() => {
    if (!dirty) return;
    const warn = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = "";
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);

  const change = useCallback(<T,>(setter: (v: T) => void, value: T) => {
    setter(value);
    setDirty(true);
  }, []);

  async function save(section: string, payload: unknown) {
    setSaving(true);
    try {
      const res = await fetch(`/api/tenant/${slug}/settings`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      if (res.ok) {
        setDirty(false);
        setToast(`${section} saved`);
      } else {
        const body = await res.json().catch(() => ({}));
        setToast(body?.error === "VALIDATION" ? "Invalid value — check the form" : "Error saving");
      }
    } catch {
      setToast("Error saving");
    } finally {
      setSaving(false);
      setTimeout(() => setToast(null), 2500);
    }
  }

  async function archive() {
    setArchiveError(null);
    const res = await fetch(`/api/tenant/${slug}/archive`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ confirmSlug: archiveSlug }),
    });
    const body = await res.json().catch(() => ({}));
    if (!res.ok) {
      setArchiveError(body?.message ?? "Could not archive this tenant");
      return;
    }
    window.location.href = `/${slug}/login`;
  }

  async function exportData() {
    setExportStatus("Preparing export…");
    const res = await fetch(`/api/tenant/${slug}/export`, { method: "POST" });
    const body = await res.json().catch(() => ({}));
    setExportStatus(res.ok ? `Export ${body.status ?? "queued"} (job ${body.jobId})` : "Export failed");
  }

  function navigateAway(e: React.MouseEvent) {
    if (!dirty) return;
    e.preventDefault();
    setConfirmLeave(true);
  }

  return (
    <div className="mx-auto min-h-screen max-w-4xl p-8 dark:bg-slate-950 dark:text-slate-100">
      <div className="mb-4 flex items-center justify-between">
        <h1 className="text-2xl font-bold">Tenant Settings</h1>
        <a href={`/${slug}/dashboard`} onClick={navigateAway} className="text-sm text-blue-600 underline">
          Back to dashboard
        </a>
      </div>

      <div className="mb-6 flex flex-wrap gap-2 border-b" role="tablist">
        {TABS.map((t) => (
          <button
            key={t}
            role="tab"
            aria-selected={tab === t}
            onClick={() => setTab(t)}
            className={`px-4 py-2 ${tab === t ? "border-b-2 border-blue-500 font-semibold" : "text-gray-500"}`}
          >
            {t}
          </button>
        ))}
      </div>

      {!loaded && <p className="text-sm text-gray-500">Loading settings…</p>}

      {loaded && tab === "Branding" && (
        <div className="space-y-4">
          <div>
            <label htmlFor="logo-url" className="block text-sm font-medium">
              Logo URL
            </label>
            <input
              id="logo-url"
              className="w-full rounded border px-3 py-2"
              value={branding.logoUrl ?? ""}
              onChange={(e) => change(setBranding, { ...branding, logoUrl: e.target.value })}
            />
            {branding.logoUrl && (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={branding.logoUrl} alt="Logo preview" className="mt-2 h-10" />
            )}
          </div>
          {(["primaryColor", "secondaryColor", "accentColor"] as const).map((k) => (
            <div key={k}>
              <label htmlFor={`${k}-hex`} className="block text-sm font-medium">
                {COLOR_LABELS[k]}
              </label>
              <div className="flex items-center gap-2">
                <input
                  type="color"
                  aria-label={`${COLOR_LABELS[k]} picker`}
                  value={branding[k]}
                  onChange={(e) => change(setBranding, { ...branding, [k]: e.target.value })}
                />
                <input
                  id={`${k}-hex`}
                  className="rounded border px-3 py-2"
                  value={branding[k]}
                  onChange={(e) => change(setBranding, { ...branding, [k]: e.target.value })}
                />
              </div>
            </div>
          ))}
          <div className="rounded border p-4" style={{ background: branding.primaryColor, color: "#fff" }}>
            <span style={{ color: branding.accentColor }}>Preview header</span>
          </div>
          <button
            disabled={saving}
            onClick={() => save("Branding", { branding })}
            className="rounded bg-blue-600 px-4 py-2 text-white disabled:opacity-50"
          >
            Save
          </button>
        </div>
      )}

      {loaded && tab === "Terminology" && (
        <div className="space-y-3">
          {Object.keys(terms).map((k) => (
            <div key={k} className="flex items-center gap-2">
              <label htmlFor={`term-${k}`} className="w-52 text-sm">
                {k}
              </label>
              <input
                id={`term-${k}`}
                className="flex-1 rounded border px-3 py-2"
                value={terms[k]}
                onChange={(e) => change(setTerms, { ...terms, [k]: e.target.value })}
              />
              <button
                onClick={() => change(setTerms, { ...terms, [k]: DEFAULT_TERMS[k] ?? "" })}
                className="text-sm text-gray-500"
              >
                Reset
              </button>
            </div>
          ))}
          <p className="text-sm text-gray-500">
            Your {terms["patient.label"]} will be registered at {terms["mrn.label"]}
          </p>
          <button
            disabled={saving}
            onClick={() => save("Terminology", { terminology: terms })}
            className="rounded bg-blue-600 px-4 py-2 text-white disabled:opacity-50"
          >
            Save
          </button>
        </div>
      )}

      {loaded && tab === "Locale" && (
        <div className="space-y-4">
          <div>
            <label htmlFor="default-locale" className="block text-sm font-medium">
              Default Language
            </label>
            <select
              id="default-locale"
              className="rounded border px-3 py-2"
              value={locale.defaultLocale}
              onChange={(e) => change(setLocale, { ...locale, defaultLocale: e.target.value })}
            >
              <option value="en">English</option>
            </select>
          </div>
          <div>
            <label htmlFor="default-calendar" className="block text-sm font-medium">
              Default Calendar
            </label>
            <select
              id="default-calendar"
              className="rounded border px-3 py-2"
              value={locale.defaultCalendar}
              onChange={(e) => change(setLocale, { ...locale, defaultCalendar: e.target.value })}
            >
              <option value="GC">GC</option>
              <option value="EC">EC</option>
              <option value="Hijri">Hijri</option>
            </select>
          </div>
          <div>
            <label htmlFor="base-currency" className="block text-sm font-medium">
              Base Currency
            </label>
            <select
              id="base-currency"
              className="rounded border px-3 py-2"
              value={locale.baseCurrency}
              onChange={(e) => change(setLocale, { ...locale, baseCurrency: e.target.value })}
            >
              <option value="ETB">ETB</option>
              <option value="USD">USD</option>
              <option value="EUR">EUR</option>
              <option value="SAR">SAR</option>
            </select>
          </div>
          <button
            disabled={saving}
            onClick={() => save("Locale", { locale })}
            className="rounded bg-blue-600 px-4 py-2 text-white disabled:opacity-50"
          >
            Save
          </button>
        </div>
      )}

      {loaded && tab === "Departments" && (
        <div>
          <p className="mb-4 text-sm text-gray-500">
            Departments (read-only). The full editor ships with the departments module.
          </p>
          <button disabled className="text-sm text-gray-400" title="Not available yet">
            Manage departments
          </button>
        </div>
      )}

      {loaded && tab === "Danger Zone" && (
        <div className="space-y-6">
          <div>
            <button onClick={exportData} className="rounded bg-gray-700 px-4 py-2 text-white">
              Export all tenant data
            </button>
            {exportStatus && <p className="mt-2 text-sm text-gray-600">{exportStatus}</p>}
          </div>
          <div className="rounded border border-red-300 p-4">
            <h2 className="font-semibold text-red-700">Archive tenant</h2>
            <p className="mb-3 text-sm text-gray-600">
              Archiving disables every user and hides this tenant. Type <code>{slug}</code> to confirm.
            </p>
            <label htmlFor="confirm-slug" className="sr-only">
              Type slug to confirm
            </label>
            <input
              id="confirm-slug"
              placeholder="Type slug to confirm"
              className="rounded border px-3 py-2"
              value={archiveSlug}
              onChange={(e) => setArchiveSlug(e.target.value)}
            />
            <button onClick={archive} className="ml-2 rounded bg-red-600 px-4 py-2 text-white">
              Archive tenant
            </button>
            {archiveError && (
              <p role="alert" className="mt-2 text-sm text-red-700">
                {archiveError}
              </p>
            )}
          </div>
        </div>
      )}

      {confirmLeave && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40">
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="leave-title"
            className="w-96 rounded bg-white p-6 text-slate-900 shadow-lg"
          >
            <h2 id="leave-title" className="text-lg font-semibold">
              Unsaved changes
            </h2>
            <p className="mt-2 text-sm text-gray-600">
              You have unsaved settings. Leaving now discards them.
            </p>
            <div className="mt-4 flex justify-end gap-2">
              <button onClick={() => setConfirmLeave(false)} className="rounded border px-4 py-2">
                Stay
              </button>
              <a href={`/${slug}/dashboard`} className="rounded bg-red-600 px-4 py-2 text-white">
                Leave
              </a>
            </div>
          </div>
        </div>
      )}

      {toast && (
        <div role="status" className="fixed bottom-4 right-4 rounded bg-black px-4 py-2 text-white">
          {toast}
        </div>
      )}
    </div>
  );
}
