import { expect, it, vi } from "vitest";
import { buildMatrixInput, extractMatrixWithCorrection, extractPortfolioMatrix, matrixPrompt, validateProjectMatrix } from "./project-matrix-task";
import type { MatrixInput, ProjectMatrix } from "./project-matrix-contracts";

function fixture() {
  const kb = { fields: [{ key: "email", value: "private@example.invalid" }], projects: [
    { id: "aurora", name: "Aurora", link: "https://example.com/aurora", bullets: "Grouped order and stock changes in one transaction. Tested 3 scenarios.", skills: [{ skillId: "sql" }] },
    { id: "sparse", name: "Sparse", link: "", bullets: "", skills: [] },
  ], skills: [{ id: "sql", name: "SQL" }], details: [] };
  const input = buildMatrixInput(kb, { schemaVersion: 1, projects: [{ projectId: "aurora", problemsAndConstraints: "Avoid partial updates.", decisionsAndReasoning: "Planned: add a concurrency test." }] });
  const passage = { text: "Grouped order and stock changes in one transaction.", basis: "source_statement" as const,
    references: [{ sourceId: "aurora:kb.bullets", quote: "Grouped order and stock changes in one transaction." }] };
  const matrix: ProjectMatrix = { projects: [{ projectId: "aurora", accomplishments: [{ id: "atomic-update", title: "Atomic updates", problem: null,
    constraints: [], implementation: passage, reasoning: null, outcome: null, metrics: [], competencies: [{ name: "transactions", evidence: passage }],
    lifecycle: [{ stage: "implementation", evidence: passage }], limitations: [], relevantRoles: ["backend"], gaps: [] }], gaps: [] },
  { projectId: "sparse", accomplishments: [], gaps: ["No detailed source evidence supplied."] }] };
  return { input, matrix };
}

it("projects every project with full contextual sources while excluding personal contact/work data", () => {
  const { input } = fixture();
  expect(input.projects.map(project => project.id)).toEqual(["aurora", "sparse"]);
  expect(input.sources.find(source => source.id === "aurora:kb.skills")?.text).toBe("SQL");
  expect(input.sources.find(source => source.origin === "supplement")?.text).toBe("Avoid partial updates.");
  expect(JSON.stringify(input)).not.toContain("private@example.invalid");
  expect(matrixPrompt(input)).toContain("never invented personal history");
  expect(matrixPrompt(input)).toContain("Metrics are optional");
});

it("extracts every complete project separately and combines validated results in inventory order", async () => {
  const {input,matrix}=fixture();const seen:MatrixInput[]=[];
  const result=await extractPortfolioMatrix(input,async prompt=>{
    const part=JSON.parse(prompt.slice(prompt.lastIndexOf("\n\n")+2)).input as MatrixInput;
    seen.push(part);
    expect(part.projects).toHaveLength(1);
    expect(part.sources).toEqual(input.sources.filter(s=>s.projectId===part.projects[0].id));
    return {projects:matrix.projects.filter(p=>p.projectId===part.projects[0].id)};
  },new AbortController().signal);
  expect(result).toEqual(matrix);
  expect(seen.flatMap(p=>p.projects).map(p=>p.id).sort()).toEqual(input.projects.map(p=>p.id).sort());
});

it("rejects the entire portfolio when any project cannot pass source checks", async () => {
  const {input}=fixture();const execute=vi.fn(async()=>({projects:[]}));
  await expect(extractPortfolioMatrix(input,execute,new AbortController().signal)).rejects.toThrow("every supplied project");
});

it("revalidates resumable parts and still requires the complete combined matrix", async () => {
  const {input,matrix}=fixture();const execute=vi.fn(async()=>{throw Error("Unexpected model call");});
  const load=vi.fn(async(part:MatrixInput)=>({projects:matrix.projects.filter(p=>p.projectId===part.projects[0].id)}));
  const save=vi.fn(async()=>{});
  expect(await extractPortfolioMatrix(input,execute,new AbortController().signal,{load,save})).toEqual(matrix);
  expect(execute).not.toHaveBeenCalled();expect(load).toHaveBeenCalledTimes(2);
  load.mockResolvedValue({projects:[]});
  await expect(extractPortfolioMatrix(input,execute,new AbortController().signal,{load,save})).rejects.toThrow("Unexpected model call");
});

it("accepts source-linked draft interpretations and restores inventory order", () => {
  const { input, matrix } = fixture();
  matrix.projects[0].accomplishments[0].reasoning = {
    text: "A transaction keeps the updates within one database operation boundary.", basis: "technical_interpretation",
    references: [{ sourceId: "aurora:kb.bullets", quote: "Grouped order and stock changes in one transaction." }],
  };
  const result = validateProjectMatrix({ projects: [...matrix.projects].reverse() }, input);
  expect(result.projects.map(project => project.projectId)).toEqual(["aurora", "sparse"]);
  expect(result.projects[0].accomplishments[0].reasoning?.basis).toBe("technical_interpretation");
});

it("rejects missing/duplicate projects, duplicate accomplishment IDs and transferred quotations", () => {
  const { input, matrix } = fixture();
  expect(() => validateProjectMatrix({ projects: matrix.projects.slice(0, 1) }, input)).toThrow("every supplied project");
  expect(() => validateProjectMatrix({ projects: [matrix.projects[0], matrix.projects[0]] }, input)).toThrow("every supplied project");
  const duplicate = structuredClone(matrix);
  duplicate.projects[0].accomplishments.push(duplicate.projects[0].accomplishments[0]);
  expect(() => validateProjectMatrix(duplicate, input)).toThrow("distinct");
  const transferred = structuredClone(matrix);
  transferred.projects[1].accomplishments.push(transferred.projects[0].accomplishments[0]);
  expect(() => validateProjectMatrix(transferred, input)).toThrow("transferred");
});

it("rejects invented numbers, missing quotes and promoted planned source statements", () => {
  const { input, matrix } = fixture();
  const invented = structuredClone(matrix);
  invented.projects[0].accomplishments[0].implementation!.text = "Tested 100 scenarios.";
  expect(() => validateProjectMatrix(invented, input)).toThrow("number absent");
  const missing = structuredClone(matrix);
  missing.projects[0].accomplishments[0].implementation!.references[0].quote = "Invented text";
  expect(() => validateProjectMatrix(missing, input)).toThrow("unsupported source");
  const planned = structuredClone(matrix);
  planned.projects[0].accomplishments[0].implementation = { text: "Added a concurrency test.", basis: "source_statement",
    references: [{ sourceId: "aurora:supplement.decisionsAndReasoning", quote: "Planned: add a concurrency test." }] };
  expect(() => validateProjectMatrix(planned, input)).toThrow("qualification");
  planned.projects[0].accomplishments[0].implementation!.references[0].quote = "add a concurrency test.";
  expect(() => validateProjectMatrix(planned, input)).toThrow("qualification");
  planned.projects[0].accomplishments[0].implementation!.basis = "planned";
  planned.projects[0].accomplishments[0].implementation!.text = "Add a concurrency test.";
  expect(validateProjectMatrix(planned, input)).toEqual(planned);
});

it("allows one correction pass with full sources but never retries connection failures", async () => {
  const { input, matrix } = fixture();
  const execute = vi.fn().mockResolvedValueOnce({ projects: [] }).mockResolvedValueOnce(matrix);
  expect(await extractMatrixWithCorrection(input, execute, new AbortController().signal)).toEqual(matrix);
  expect(execute).toHaveBeenCalledTimes(2);
  expect(execute.mock.calls[1][0]).toContain("every supplied project");
  expect(execute.mock.calls[1][0]).toContain(input.sources[0].text);
  const unavailable = vi.fn().mockRejectedValue(new Error("quota"));
  await expect(extractMatrixWithCorrection(input, unavailable, new AbortController().signal)).rejects.toThrow("quota");
  expect(unavailable).toHaveBeenCalledOnce();
});

it("reports all detected citation problems together without accepting any invalid claim", async () => {
  const {input,matrix}=fixture();const invalid=structuredClone(matrix);
  invalid.projects[0].accomplishments[0].implementation!.text="Tested 100 scenarios.";
  invalid.projects[0].accomplishments[0].reasoning={text:"Added concurrency checks.",basis:"source_statement",references:[{sourceId:"aurora:supplement.decisionsAndReasoning",quote:"Planned: add a concurrency test."}]};
  const execute=vi.fn().mockResolvedValueOnce(invalid).mockResolvedValueOnce(matrix);
  expect(await extractMatrixWithCorrection(input,execute,new AbortController().signal)).toEqual(matrix);
  expect(execute.mock.calls[1][0]).toContain("number absent");
  expect(execute.mock.calls[1][0]).toContain("drops an explicit source qualification");
  expect(execute).toHaveBeenCalledTimes(2);
  expect(()=>validateProjectMatrix(invalid,input)).toThrow("number absent");
});

it("keeps implemented statements usable beside planned work while inheriting section qualifiers", () => {
  const { input, matrix } = fixture();
  input.sources.find(source => source.field === "bullets")!.text += " Planned: add concurrency tests.";
  expect(validateProjectMatrix(matrix, input)).toEqual(matrix);
  input.sources.find(source => source.field === "bullets")!.text = "Planned: add caching. " + input.sources.find(source => source.field === "bullets")!.text;
  expect(validateProjectMatrix(matrix, input)).toEqual(matrix);
  const source = input.sources.find(source => source.field === "decisionsAndReasoning")!;
  source.text = "Planned:\nadd a concurrency test.";
  matrix.projects[0].accomplishments[0].implementation = { text: "Added a concurrency test.", basis: "source_statement",
    references: [{ sourceId: source.id, quote: "add a concurrency test." }] };
  expect(() => validateProjectMatrix(matrix, input)).toThrow("qualification");
});

it("fails explicitly rather than clipping an oversized context, and honors cancellation", async () => {
  const { input } = fixture();
  const huge: MatrixInput = { ...input, sources: [{ ...input.sources[0], text: "x".repeat(8 * 1024 * 1024) }] };
  expect(() => matrixPrompt(huge)).toThrow("Nothing was omitted");
  const controller = new AbortController(); controller.abort();
  const execute = vi.fn();
  await expect(extractMatrixWithCorrection(input, execute, controller.signal)).rejects.toThrow();
  expect(execute).not.toHaveBeenCalled();
});
