import { expect, test } from "@playwright/test";
import { DEFAULT_DISCOVERY_CONFIG } from "../src/lib/discovery/contracts";
import { FAKE_AI_PORT, resetData, sql } from "./support";

test.beforeEach(async () => {
  await resetData();
  await sql('TRUNCATE "Project" CASCADE');
  await sql(`INSERT INTO "Project" (id,name,link,bullets,"updatedAt") VALUES
    ('matrix-project','Fictional Matrix API','https://example.com/matrix','Grouped order and stock changes in one transaction.',now())`);
  await sql(`INSERT INTO "ProjectEngineeringContext" ("projectId","problemsAndConstraints","decisionsAndReasoning","updatedAt")
    VALUES ('matrix-project','Reject partial order updates.','A shared transaction groups the fictional changes.',now())`);
  await sql(`INSERT INTO "DiscoveryControl" (id,config,"updatedAt") VALUES ('discovery',$1,now())
    ON CONFLICT (id) DO UPDATE SET config=EXCLUDED.config`, [JSON.stringify({ ...DEFAULT_DISCOVERY_CONFIG, provider: "configured" })]);
});

test("builds a source-linked draft explicitly, preserves old sources and retains it after invalid model output", async ({ page }) => {
  test.setTimeout(90_000);
  await page.goto("/knowledge");
  await expect(page.getByText(/No matrix has been built yet/)).toBeVisible();
  expect(await sql('SELECT id FROM "ProjectMatrixSnapshot"')).toEqual([]);
  const [kbBefore] = await sql<{ id: string; digest: string }>('SELECT id,digest FROM "KnowledgeSnapshot" ORDER BY version DESC LIMIT 1');
  await page.getByRole("button", { name: "Build draft matrix" }).click();
  await expect(page.getByText(/Saved draft version 1/)).toBeVisible({ timeout: 30_000 });
  const [accepted] = await sql<{ id: string; payload: unknown; input: unknown }>('SELECT id,payload,input FROM "ProjectMatrixSnapshot" ORDER BY version DESC LIMIT 1');
  expect(JSON.stringify(accepted.input)).toContain("Reject partial order updates.");
  expect(JSON.stringify(accepted.input)).toContain("Grouped order and stock changes");
  const [kbAfter] = await sql<{ id: string; digest: string }>('SELECT id,digest FROM "KnowledgeSnapshot" ORDER BY version DESC LIMIT 1');
  expect(kbAfter).toEqual(kbBefore);
  expect(await sql('SELECT id FROM "TailoringSelection"')).toEqual([]);
  expect(await sql('SELECT id FROM "TailoringRevision"')).toEqual([]);
  const last = await (await fetch(`http://localhost:${FAKE_AI_PORT}/last`)).json() as { messages: { content: string }[] };
  expect(last.messages.some(message => message.content.includes("Reject partial order updates."))).toBe(true);

  const matrixRegion = page.getByRole("region", { name: "Project accomplishment matrix" });
  const projectDraft = matrixRegion.locator("details").filter({ has: page.locator("summary", { hasText: /^Fictional Matrix API$/ }) });
  await projectDraft.locator("summary").first().click();
  await projectDraft.getByText("Source-linked implementation", { exact: true }).click();
  await expect(projectDraft.locator("p").filter({ hasText: "Grouped order and stock changes in one transaction." }).first()).toBeVisible();
  await projectDraft.getByText("Quoted sources for problem", { exact: true }).click();
  await expect(projectDraft.locator("blockquote").filter({ hasText: "Reject partial order updates." })).toBeVisible();
  await matrixRegion.screenshot({ path: "runtime/v6-stage-c-preview.png", animations: "disabled", style: "header { visibility: hidden; }" });

  await page.reload();
  await expect(page.getByText(/Saved draft version 1/)).toBeVisible();
  await sql(`UPDATE "ProjectEngineeringContext" SET "problemsAndConstraints"='New current constraint.',"updatedAt"=now() WHERE "projectId"='matrix-project'`);
  await page.reload();
  await expect(page.getByRole("note")).toContainText("earlier project information");
  await sql(`UPDATE "Project" SET bullets='MATRIX_REJECT_FIXTURE',"updatedAt"=now() WHERE id='matrix-project'`);
  await page.reload();
  await page.getByRole("button", { name: "Build draft matrix" }).click();
  await expect(matrixRegion.getByRole("alert")).toContainText("previous matrix is unchanged", { timeout: 30_000 });
  await expect(page.getByText(/Saved draft version 1/)).toBeVisible();
  expect(await sql('SELECT id,payload,input FROM "ProjectMatrixSnapshot"')).toEqual([accepted]);
  await projectDraft.locator("summary").first().click();
  await projectDraft.getByText("Source-linked implementation", { exact: true }).click();
  await projectDraft.getByText("Quoted sources for problem", { exact: true }).click();
  await expect(projectDraft.locator("blockquote").filter({ hasText: "Reject partial order updates." })).toBeVisible();
});
