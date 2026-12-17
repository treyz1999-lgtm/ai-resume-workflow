import { expect, test } from "@playwright/test";
import { resetData, sql } from "./support";

test.beforeEach(resetData);

for (const minimumScore of [67, 0]) {
test("auto-queue admits an exact match once while tailoring stays paused at threshold " + minimumScore, async ({ page }) => {
  await sql(`INSERT INTO "Project" (id,name,bullets,"updatedAt") VALUES ('discovery-fixture','Aurora reports','Built SQL reports for fictional data.',now())`);
  await page.goto("/tailoring");
  await page.getByRole("button", { name: "Pause queue" }).click();
  await expect(page.getByRole("button", { name: "Resume queue" })).toBeVisible();
  await page.goto("/discovery");
  const toggle = page.getByLabel("Auto-queue new eligible postings");
  await expect(toggle).not.toBeChecked();
  await expect(page.getByRole("button", {name:"Refresh models"})).toBeVisible();
  await page.getByLabel("Discovery model connection").selectOption("configured");
  await toggle.check();
  const minimum = page.getByLabel("Minimum KB evidence coverage (%)");
  await minimum.fill(String(minimumScore));
  await page.getByRole("button", { name: "Save discovery settings" }).click();
  await expect(page.getByText("Discovery settings saved.")).toBeVisible();
  await page.reload();
  await expect(minimum).toHaveValue(String(minimumScore));
  await page.goto("/new?fresh=1");
  await page.getByLabel("Company (optional)").fill("Aurora Labs");
  await page.getByLabel("Role (optional)").fill("Data Engineer");
  // The fake analysis quotes en dashes. Mismatched quotes force a genuine fallback.
  const description = "Aurora Labs - Data Engineer. Remote, US. SQL is required. Python is preferred. 0-2 years of experience. $90,000-$110,000 USD per year. Requisition AUR-101.";
  await page.getByLabel("Full job description").fill(minimumScore === 0 ? description :
    description.replace("0-2","0\u20132").replace("000-$","000\u2013$"));
  await page.getByRole("button", { name: "Analyze posting" }).click();
  await expect(page.getByText(minimumScore === 0 ? "Coverage unavailable" : "67%", { exact: true })).toBeVisible({ timeout: 45_000 });
  await page.goto("/tailoring");
  await expect(page.getByRole("button", { name: "Resume queue" })).toBeVisible();
  await expect(page.getByText(minimumScore === 0 ? /0% minimum includes unscored/ : /Auto-queued at 67%/).first()).toBeVisible();
  expect(await sql(`SELECT status FROM "TailoringSelection" WHERE "admissionReason" IS NOT NULL`)).toEqual([{status:"QUEUED"}]);
});
}
