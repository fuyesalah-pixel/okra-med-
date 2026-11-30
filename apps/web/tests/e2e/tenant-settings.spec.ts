import { test, expect, type Page } from "@playwright/test";
import { mkdirSync } from "node:fs";

/**
 * Tenant settings journey: login → settings → save → dashboard reflects it.
 *
 * Serial on purpose: these tests change demo-clinic's branding/terminology and
 * the assertions depend on the value written by the previous step.
 *
 * Break-it targets:
 *   #1 terminology: hardcode "Patient" on the dashboard -> test 2 goes red.
 *   #2 role guard: drop the admin check on the settings page -> test 3 goes red.
 */
test.describe.configure({ mode: "serial" });

const SLUG = "demo-clinic";
const PASSWORD = process.env.E2E_PASSWORD ?? "CiOnlyPassword123!";
const ADMIN_EMAIL = process.env.E2E_TENANT_ADMIN ?? "admin@demo-clinic.com";
const STAFF_EMAIL = process.env.E2E_TENANT_STAFF ?? "reception@demo-clinic.com";
const PLATFORM_EMAIL = process.env.E2E_PLATFORM_ADMIN ?? "admin@okramed.com";

async function loginTenant(page: Page, slug: string, email: string, password = PASSWORD) {
  await page.goto(`/${slug}/login`);
  await page.getByPlaceholder("Email").fill(email);
  await page.getByPlaceholder("Password").fill(password);
  await page.getByRole("button", { name: "Login" }).click();
  await page.waitForURL(`/${slug}/dashboard`, { timeout: 15000 });
}

async function loginPlatform(page: Page) {
  const res = await page.request.post("/api/platform-auth/sign-in/email", {
    data: { email: PLATFORM_EMAIL, password: PASSWORD },
    headers: { Origin: new URL(page.url() || "http://localhost:3000").origin },
  });
  expect(res.ok(), "platform API sign-in").toBe(true);
}

test("admin can update branding and save", async ({ page }) => {
  await loginTenant(page, SLUG, ADMIN_EMAIL);
  await page.goto(`/${SLUG}/settings`);
  await expect(page.getByRole("heading", { name: "Tenant Settings" })).toBeVisible();

  const hex = page.getByLabel("Primary colour", { exact: true });
  await hex.fill("#7c3aed");
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByRole("status")).toContainText("Branding saved");

  await page.reload();
  await expect(page.getByLabel("Primary colour", { exact: true })).toHaveValue("#7c3aed");
});

test("terminology override shows on dashboard", async ({ page }) => {
  await loginTenant(page, SLUG, ADMIN_EMAIL);
  await page.goto(`/${SLUG}/settings`);
  await page.getByRole("tab", { name: "Terminology" }).click();

  await page.getByLabel("patient.label", { exact: true }).fill("Client");
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByRole("status")).toContainText("Terminology saved");

  await page.goto(`/${SLUG}/dashboard`);
  await expect(page.getByTestId("term-patient")).toHaveText("Client");
  await expect(page.getByTestId("term-patient")).not.toHaveText("Patient");
  await expect(page.getByText("Patient", { exact: true })).toHaveCount(0);
});

test("non-admin cannot access settings", async ({ page }) => {
  await loginTenant(page, SLUG, STAFF_EMAIL);
  await page.goto(`/${SLUG}/settings`);
  await expect(page).toHaveURL(new RegExp(`/${SLUG}/dashboard`));
  await expect(page.getByRole("heading", { name: "Tenant Settings" })).toHaveCount(0);
});

test("archive requires slug confirmation", async ({ page }) => {
  const stamp = Date.now().toString(36);
  const slug = `e2e-arch-${stamp}`;
  const email = `admin@${slug}.test`;

  await page.goto("/platform/login");
  await loginPlatform(page);
  const provision = await page.request.post("/api/platform/tenants", {
    data: {
      name: `Archive Target ${stamp}`,
      slug,
      adminEmail: email,
      adminPassword: PASSWORD,
      modules: [{ key: "registration", count: 1 }],
    },
    headers: { Origin: new URL(page.url()).origin },
  });
  expect(provision.status(), await provision.text()).toBe(201);

  await loginTenant(page, slug, email);
  await page.goto(`/${slug}/settings`);
  await page.getByRole("tab", { name: "Danger Zone" }).click();

  const confirm = page.getByLabel("Type slug to confirm");
  await confirm.fill("not-the-slug");
  await page.getByRole("button", { name: "Archive tenant" }).click();
  // Generous timeout: the first archive request lazily compiles the route in
  // `next dev`, which can take longer than the 5s default on a cold start.
  await expect(
    page.getByRole("alert").filter({ hasText: `Type "${slug}" exactly to confirm` }),
  ).toBeVisible({ timeout: 15000 });

  await confirm.fill(slug);
  await page.getByRole("button", { name: "Archive tenant" }).click();
  await page.waitForURL(new RegExp(`/${slug}/login`), { timeout: 15000 });
});

test("unsaved changes warning appears", async ({ page }) => {
  await loginTenant(page, SLUG, ADMIN_EMAIL);
  await page.goto(`/${SLUG}/settings`);
  await page.getByRole("tab", { name: "Terminology" }).click();
  await page.getByLabel("patient.label", { exact: true }).fill("Temporary Edit");

  await page.getByRole("link", { name: "Back to dashboard" }).click();
  const dialog = page.getByRole("dialog", { name: "Unsaved changes" });
  await expect(dialog).toBeVisible();
  await dialog.getByRole("button", { name: "Stay" }).click();
  await expect(dialog).toHaveCount(0);
  await expect(page).toHaveURL(new RegExp(`/${SLUG}/settings`));
});

test("capture settings screenshots (5 tabs x light/dark/mobile)", async ({ page }) => {
  test.setTimeout(120_000);
  const dir = "../../docs/screenshots/prompt-2.1";
  mkdirSync(dir, { recursive: true });

  await loginTenant(page, SLUG, ADMIN_EMAIL);
  await page.goto(`/${SLUG}/settings`);
  await expect(page.getByRole("heading", { name: "Tenant Settings" })).toBeVisible();

  const tabs = ["Branding", "Terminology", "Locale", "Departments", "Danger Zone"];
  const fileBase = (tab: string) => tab.toLowerCase().replace(/\s+/g, "-");

  for (const tab of tabs) {
    await page.getByRole("tab", { name: tab }).click();

    await page.setViewportSize({ width: 1280, height: 800 });
    await page.evaluate(() => document.documentElement.classList.remove("dark"));
    await page.screenshot({ path: `${dir}/${fileBase(tab)}-desktop-light.png`, fullPage: true });

    await page.evaluate(() => document.documentElement.classList.add("dark"));
    await page.screenshot({ path: `${dir}/${fileBase(tab)}-desktop-dark.png`, fullPage: true });

    await page.evaluate(() => document.documentElement.classList.remove("dark"));
    await page.setViewportSize({ width: 390, height: 844 });
    await page.screenshot({ path: `${dir}/${fileBase(tab)}-mobile.png`, fullPage: true });
  }
});

/**
 * @break-it — terminology override.
 *
 * Deliberately tagged so it can be run on its own (`--grep @break-it`) during a
 * break-it proof. It only passes while the dashboard reads the tenant's
 * terminology override.
 *
 * Manual procedure (run whenever the settings contract changes):
 *   1. In `src/app/(tenant)/[slug]/dashboard/page.tsx`, hardcode the word
 *      "Patient" in the term-patient slot:
 *        <dd data-testid="term-patient">Patient</dd>
 *   2. Run: pnpm --filter @okra-med/web exec playwright test --grep @break-it
 *      Expected: RED — `toHaveText("Client")` fails.
 *   3. Restore the file and rerun. Expected: GREEN.
 *
 * The red run is the evidence that this guard detects a hardcoded term; a guard
 * that cannot fail proves nothing.
 */
test.describe("break-it", { tag: "@break-it" }, () => {
  test("terminology override: dashboard hardcoded Patient", async ({ page }) => {
    await loginTenant(page, SLUG, ADMIN_EMAIL);
    await page.goto(`/${SLUG}/settings`);
    await page.getByRole("tab", { name: "Terminology" }).click();
    await page.getByLabel("patient.label", { exact: true }).fill("Client");
    await page.getByRole("button", { name: "Save", exact: true }).click();
    await expect(page.getByRole("status")).toContainText("Terminology saved");

    await page.goto(`/${SLUG}/dashboard`);
    await expect(page.getByTestId("term-patient")).toHaveText("Client");
    await expect(page.getByTestId("term-patient")).not.toHaveText("Patient");
  });
});
