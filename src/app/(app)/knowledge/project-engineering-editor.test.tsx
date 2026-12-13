import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, expect, it, vi } from "vitest";
import { ProjectEngineeringEntry } from "./project-engineering-entry";
import { KnowledgeEntry } from "./knowledge-entry";

const { saveEngineeringContext, saveDetail, refresh } = vi.hoisted(() => ({
  saveEngineeringContext: vi.fn(), saveDetail: vi.fn(), refresh: vi.fn(),
}));
vi.mock("./actions", () => ({ saveEngineeringContext, saveDetail }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh }) }));
beforeEach(() => {
  saveEngineeringContext.mockReset().mockResolvedValue({ ok: true, data: null });
  saveDetail.mockReset().mockResolvedValue({ ok: true, data: null });
  refresh.mockReset();
});

async function openEngineering() {
  await userEvent.click(screen.getByText("Engineering context — Aurora", { exact: true }));
  return screen.getByRole("form", { name: "Engineering context for Aurora" });
}

it("reads saved supplemental fields and submits only those fields and the project identity", async () => {
  const stored = { projectId: "aurora", problemsAndConstraints: "Conflicting updates", decisionsAndReasoning: "Used transactional writes", updatedAt: new Date() };
  render(<ProjectEngineeringEntry projectId="aurora" title="Aurora" initial={stored} />);
  const form = await openEngineering();
  expect(within(form).getByLabelText("Problems and constraints")).toHaveValue("Conflicting updates");
  expect(within(form).getByLabelText("Engineering decisions and reasoning")).toHaveValue("Used transactional writes");
  await userEvent.click(within(form).getByRole("button", { name: "Save engineering context" }));
  expect(await within(form).findByRole("status")).toHaveTextContent("saved separately");
  expect(saveEngineeringContext).toHaveBeenCalledWith({ projectId: "aurora", problemsAndConstraints: "Conflicting updates", decisionsAndReasoning: "Used transactional writes" });
  expect(saveDetail).not.toHaveBeenCalled();
  expect(refresh).toHaveBeenCalledOnce();
});

it("allows blank optional notes and explains they do not change V5 or verify claims", async () => {
  render(<ProjectEngineeringEntry projectId="aurora" title="Aurora" />);
  const form = await openEngineering();
  expect(screen.getByText(/V5 does not use them yet/)).toBeVisible();
  expect(screen.getByText(/Saving a note does not verify/)).toBeVisible();
  await userEvent.click(within(form).getByRole("button", { name: "Save engineering context" }));
  expect(await within(form).findByRole("status")).toHaveTextContent("saved separately");
  expect(saveEngineeringContext).toHaveBeenCalledWith({ projectId: "aurora", problemsAndConstraints: "", decisionsAndReasoning: "" });
});

it("preserves unsaved notes after a failed save and supports retry", async () => {
  saveEngineeringContext.mockResolvedValueOnce({ ok: false, error: "Project no longer exists." });
  render(<ProjectEngineeringEntry projectId="aurora" title="Aurora" />);
  const form = await openEngineering();
  await userEvent.type(within(form).getByLabelText("Problems and constraints"), "Inconsistent input formats");
  await userEvent.click(within(form).getByRole("button", { name: "Save engineering context" }));
  expect(await within(form).findByRole("alert")).toHaveTextContent("Project no longer exists");
  expect(within(form).getByLabelText("Problems and constraints")).toHaveValue("Inconsistent input formats");
  expect(refresh).not.toHaveBeenCalled();
  await userEvent.click(within(form).getByRole("button", { name: "Save engineering context" }));
  expect(await within(form).findByRole("status")).toHaveTextContent("saved separately");
  await userEvent.type(within(form).getByLabelText("Engineering decisions and reasoning"), "Normalized inputs");
  expect(within(form).queryByRole("status")).not.toBeInTheDocument();
});

it("handles a thrown save error without discarding notes", async () => {
  saveEngineeringContext.mockRejectedValueOnce(new Error("offline"));
  render(<ProjectEngineeringEntry projectId="aurora" title="Aurora" />);
  const form = await openEngineering();
  await userEvent.type(within(form).getByLabelText("Engineering decisions and reasoning"), "Kept prior state on failure");
  await userEvent.click(within(form).getByRole("button", { name: "Save engineering context" }));
  expect(await within(form).findByRole("alert")).toHaveTextContent("Please try again");
  expect(within(form).getByLabelText("Engineering decisions and reasoning")).toHaveValue("Kept prior state on failure");
});

it("keeps existing project context and supplemental saves independent", async () => {
  render(<><KnowledgeEntry kind="project" entryId="aurora" title="Aurora" /><ProjectEngineeringEntry projectId="aurora" title="Aurora" /></>);
  const engineering = await openEngineering();
  await userEvent.type(within(engineering).getByLabelText("Problems and constraints"), "Supplement in progress");
  await userEvent.click(screen.getByText("Aurora", { exact: true }));
  const knowledge = screen.getByRole("form", { name: "Knowledge for Aurora" });
  await userEvent.type(within(knowledge).getByLabelText("Validated context and evidence"), "Existing verified facts");
  await userEvent.click(within(knowledge).getByRole("button", { name: "Save context" }));
  expect(await within(knowledge).findByRole("status")).toHaveTextContent("Context saved");
  expect(saveEngineeringContext).not.toHaveBeenCalled();
  expect(within(engineering).getByLabelText("Problems and constraints")).toHaveValue("Supplement in progress");
  await userEvent.click(within(engineering).getByRole("button", { name: "Save engineering context" }));
  expect(await within(engineering).findByRole("status")).toHaveTextContent("saved separately");
  expect(saveDetail).toHaveBeenCalledOnce();
});
