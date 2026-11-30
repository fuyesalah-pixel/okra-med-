import { redirect } from "next/navigation";
import { requireTenantSession } from "@/lib/auth/session";
import { SettingsClient } from "./settings-client";

export default async function SettingsPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const { membership } = await requireTenantSession(slug);

  // Settings change tenant-wide branding, terminology and archiving. Staff
  // accounts (receptionist, doctor) are redirected rather than shown a form
  // whose Save button would 403.
  if (membership.role !== "admin") redirect(`/${slug}/dashboard`);

  return <SettingsClient slug={slug} />;
}
