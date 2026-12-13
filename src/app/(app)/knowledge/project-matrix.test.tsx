import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, expect, it, vi } from "vitest";
import type { MatrixClaim, MatrixView } from "@/lib/project-matrix-contracts";
import { ProjectMatrix } from "./project-matrix";

const { buildProjectMatrix, refresh } = vi.hoisted(() => ({ buildProjectMatrix: vi.fn(), refresh: vi.fn() }));
vi.mock("./actions", () => ({ buildProjectMatrix }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh }) }));
beforeEach(() => {
  buildProjectMatrix.mockReset().mockResolvedValue({ ok: true, data: null });
  refresh.mockReset();
});

function claim(text: string, basis: MatrixClaim["basis"] = "source_statement"): MatrixClaim {
  return { text, basis, references: [{ sourceId: "project-1:context", quote: "Shared task queue" }] };
}
function view(overrides: Partial<MatrixView> = {}): MatrixView {
  return {
    snapshotId: "saved-1", version: 2, createdAt: "2026-11-25T12:00:00.000Z", stale: false, error: null,
    projects: [{ id: "project-1", name: "Aurora", link: "https://example.com/aurora", skills: [] }],
    sources: [{ id: "project-1:context", projectId: "project-1", field: "context", text: "Shared task queue", origin: "kb" }],
    matrix: { projects: [{ projectId: "project-1", gaps: ["Clarify deployment environment"], accomplishments: [{
      id: "queue-1", title: "Coordinated task execution", problem: claim("Coordinate queued tasks"), constraints: [],
      implementation: claim("Shared task queue"), reasoning: claim("Separate work scheduling", "technical_interpretation"),
      outcome: claim("Throughput result not measured", "unverified"), metrics: [],
      competencies: [{ name: "concurrency", evidence: claim("Coordinated task access") }],
      lifecycle: [{ stage: "implementation", evidence: claim("Implemented the queue") }],
      limitations: [claim("Additional load tests remain planned", "planned")], relevantRoles: ["backend"], gaps: ["Identify a validation example"],
    }] }] },
    ...overrides,
  };
}
async function openAccomplishment() {
  await userEvent.click(screen.getByText("Aurora", { exact: true }));
  await userEvent.click(screen.getByText("Coordinated task execution", { exact: true }));
}

it("never builds automatically and leaves the existing KB usable when there is no matrix", () => {
  render(<ProjectMatrix view={view({ matrix: null, snapshotId: null, version: null, createdAt: null })} />);
  expect(screen.getByText(/No matrix has been built yet/)).toBeVisible();
  expect(screen.getByText(/Blank engineering notes are allowed/)).toBeVisible();
  expect(screen.getByText(/does not change V5 tailoring or enable V6/)).toBeVisible();
  expect(buildProjectMatrix).not.toHaveBeenCalled();
});

it("shows understandable claims, evidence bases and expandable quoted sources rather than raw JSON", async () => {
  render(<ProjectMatrix view={view()} />);
  expect(screen.getByText(/Saved draft version 2/)).toBeVisible();
  await openAccomplishment();
  expect(screen.getByText("Technical interpretation", { exact: true })).toBeVisible();
  expect(screen.getByText("Unverified", { exact: true })).toBeVisible();
  expect(screen.getByText("Planned", { exact: true })).toBeVisible();
  expect(screen.getByText("Identify a validation example")).toBeVisible();
  expect(screen.getByText("Clarify deployment environment")).toBeVisible();
  expect(screen.getByText(/Potential role relevance:/).closest("p")).toHaveTextContent("Potential role relevance: Backend");
  await userEvent.click(screen.getByText("Quoted sources for implementation", { exact: true }));
  const sourceBlock = screen.getByText("Quoted sources for implementation", { exact: true }).closest("details")!;
  expect(within(sourceBlock).getByText("Project KB · Supporting context")).toBeVisible();
  expect(within(sourceBlock).getByRole("blockquote")).toHaveTextContent("Shared task queue");
  expect(document.querySelector("pre")).toBeNull();
});

it("marks a stale saved draft clearly without dropping its old evidence", async () => {
  render(<ProjectMatrix view={view({ stale: true })} />);
  expect(screen.getByRole("note")).toHaveTextContent("uses earlier project information");
  expect(screen.getByRole("note")).toHaveTextContent("quoted evidence belongs to the saved draft");
  await openAccomplishment();
  expect(screen.getByText(/Implementation:/).closest("p")).toHaveTextContent("Implementation: Shared task queue");
});

it("builds only on click and disables additional submissions while busy", async () => {
  let finish!: (result: { ok: boolean; data: null }) => void;
  buildProjectMatrix.mockImplementation(() => new Promise(resolve => { finish = resolve; }));
  render(<ProjectMatrix view={view()} />);
  await userEvent.dblClick(screen.getByRole("button", { name: "Build draft matrix" }));
  expect(buildProjectMatrix).toHaveBeenCalledExactlyOnceWith({});
  expect(screen.getByRole("button", { name: "Building matrix…" })).toBeDisabled();
  finish({ ok: true, data: null });
  expect(await screen.findByRole("status")).toHaveTextContent("Matrix built");
  expect(refresh).toHaveBeenCalledOnce();
});

it("preserves the last saved matrix after a reported error and permits retry", async () => {
  buildProjectMatrix.mockResolvedValueOnce({ ok: false, error: "Reconnect execution in Settings and try again." });
  render(<ProjectMatrix view={view()} />);
  await userEvent.click(screen.getByRole("button", { name: "Build draft matrix" }));
  expect(await screen.findByRole("alert")).toHaveTextContent("Reconnect execution");
  expect(screen.getByText(/Saved draft version 2/)).toBeVisible();
  await openAccomplishment();
  expect(screen.getByText(/Implementation:/).closest("p")).toHaveTextContent("Implementation: Shared task queue");
  expect(refresh).not.toHaveBeenCalled();
  await userEvent.click(screen.getByRole("button", { name: "Build draft matrix" }));
  expect(await screen.findByRole("status")).toHaveTextContent("Matrix built");
  expect(buildProjectMatrix).toHaveBeenCalledTimes(2);
});

it("shows connection guidance after an unexpected error and retains the draft", async () => {
  buildProjectMatrix.mockRejectedValueOnce(new Error("connection unavailable"));
  render(<ProjectMatrix view={view({ error: "An earlier attempt failed." })} />);
  expect(screen.getByRole("alert")).toHaveTextContent("earlier attempt failed");
  await userEvent.click(screen.getByRole("button", { name: "Build draft matrix" }));
  expect(await screen.findByRole("alert")).toHaveTextContent("Check your execution connection");
  expect(screen.getByRole("alert")).toHaveTextContent("last saved draft is retained");
  expect(screen.getByText(/Saved draft version 2/)).toBeVisible();
});

it("does not allow generation without projects", () => {
  render(<ProjectMatrix view={view({ projects: [], matrix: null })} />);
  expect(screen.getByRole("button", { name: "Build draft matrix" })).toBeDisabled();
  expect(screen.getByText(/Add a project to your profile/)).toBeVisible();
  expect(buildProjectMatrix).not.toHaveBeenCalled();
});
