"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import type { MatrixClaim, MatrixSource, MatrixView } from "@/lib/project-matrix-contracts";
import { buildProjectMatrix } from "./actions";

const basisLabels: Record<MatrixClaim["basis"], string> = {
  source_statement: "Source statement",
  technical_interpretation: "Technical interpretation",
  unverified: "Unverified",
  planned: "Planned",
};
const roleLabels: Record<string, string> = {
  "general-swe": "General SWE", backend: "Backend", systems: "Systems", "full-stack": "Full stack", "data-engineering": "Data engineering",
};
const sourceLabels: Record<string, string> = {
  bullets: "Project bullets", context: "Supporting context", architecture: "Architecture", skills: "Skills",
  problemsAndConstraints: "Problems and constraints", decisionsAndReasoning: "Engineering decisions and reasoning",
};

function Claim({ label, claim, sources }: { label: string; claim: MatrixClaim | null; sources: Map<string, MatrixSource> }) {
  if (!claim) return null;
  return <div className="flex flex-col gap-2">
    <p><span className="font-medium">{label}: </span>{claim.text}</p>
    <span className="self-start rounded border border-line px-2 py-1 text-xs">{basisLabels[claim.basis]}</span>
    {claim.references.length > 0 && <details className="text-sm">
      <summary className="cursor-pointer underline">Quoted sources for {label.toLowerCase()}</summary>
      <ul className="mt-2 flex list-disc flex-col gap-3 pl-5">
        {claim.references.map((reference, index) => {
          const source = sources.get(reference.sourceId);
          return <li key={`${reference.sourceId}-${index}`}>
            <p className="text-muted">{source ? `${source.origin === "kb" ? "Project KB" : "Engineering notes"} · ${sourceLabels[source.field] ?? source.field}` : "Source unavailable in saved view"}</p>
            <blockquote className="mt-1 whitespace-pre-wrap break-words border-l-2 border-line pl-3">{reference.quote}</blockquote>
          </li>;
        })}
      </ul>
    </details>}
  </div>;
}

function GapList({ label, gaps }: { label: string; gaps: string[] }) {
  if (!gaps.length) return null;
  return <div><p className="font-medium">{label}</p><ul className="mt-2 list-disc space-y-1 pl-5">{gaps.map((gap, index) => <li key={index}>{gap}</li>)}</ul></div>;
}

export function ProjectMatrix({ view }: { view: MatrixView }) {
  const router = useRouter();
  const running = useRef(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const sources = new Map(view.sources.map(source => [source.id, source]));
  const projects = new Map(view.projects.map(project => [project.id, project]));
  const visibleError = error ?? view.error;
  return <Card role="region" aria-label="Project accomplishment matrix" className="flex flex-col gap-4">
    <h2 className="text-xl font-medium">Project accomplishment matrix</h2>
    <p className="text-sm text-muted">A source-linked draft drawn from your project KB and engineering notes. Review statements, technical interpretations, gaps and limitations before using them in a resume. Source links do not automatically verify a claim.</p>
    <p className="text-sm text-muted">Build explicitly using your current execution connection. This does not change V5 tailoring or enable V6. Blank engineering notes are allowed.</p>
    <Button type="button" className="self-start" disabled={busy || !view.projects.length} onClick={async () => {
      if (running.current) return;
      running.current = true; setBusy(true); setError(null); setSaved(false);
      try {
        const result = await buildProjectMatrix({});
        if (!result.ok) setError(result.error);
        else { setSaved(true); router.refresh(); }
      } catch { setError("The matrix could not be built. Check your execution connection and try again; the last saved draft is retained."); }
      finally { running.current = false; setBusy(false); }
    }}>{busy ? "Building matrix…" : "Build draft matrix"}</Button>
    {!view.projects.length && <p>Add a project to your profile before building the matrix.</p>}
    {visibleError && <p role="alert">{visibleError}</p>}
    {saved && <p role="status">Matrix built. Refreshing the saved draft.</p>}
    {view.matrix ? <>
      <p className="text-sm text-muted">Saved draft{view.version !== null ? ` version ${view.version}` : ""}{view.createdAt ? ` · ${view.createdAt.slice(0, 10)}` : ""}.</p>
      {view.stale && <p role="note" className="rounded-card border border-line p-3">This saved draft uses earlier project information. Rebuild it to include current changes. Its quoted evidence belongs to the saved draft.</p>}
      {view.matrix.projects.map(project => <details key={project.projectId} className="rounded-card border border-line p-4">
        <summary className="cursor-pointer font-medium">{projects.get(project.projectId)?.name || "Saved project"}</summary>
        <div className="mt-4 flex flex-col gap-5">
          {!project.accomplishments.length && <p>No source-linked accomplishment draft was identified for this project.</p>}
          {project.accomplishments.map(accomplishment => <details key={accomplishment.id} className="rounded-card border border-line p-4">
            <summary className="cursor-pointer font-medium">{accomplishment.title}</summary>
            <div className="mt-4 flex flex-col gap-4 text-sm">
              <Claim label="Problem" claim={accomplishment.problem} sources={sources} />
              {accomplishment.constraints.map((claim, index) => <Claim key={index} label={`Constraint ${index + 1}`} claim={claim} sources={sources} />)}
              <Claim label="Implementation" claim={accomplishment.implementation} sources={sources} />
              <Claim label="Reasoning" claim={accomplishment.reasoning} sources={sources} />
              <Claim label="Outcome" claim={accomplishment.outcome} sources={sources} />
              {accomplishment.metrics.map((claim, index) => <Claim key={index} label={`Metric ${index + 1}`} claim={claim} sources={sources} />)}
              {accomplishment.competencies.map((competency, index) => <Claim key={index} label={`Competency — ${competency.name}`} claim={competency.evidence} sources={sources} />)}
              {accomplishment.lifecycle.map((stage, index) => <Claim key={index} label={`Lifecycle — ${stage.stage}`} claim={stage.evidence} sources={sources} />)}
              {accomplishment.limitations.map((claim, index) => <Claim key={index} label={`Limitation ${index + 1}`} claim={claim} sources={sources} />)}
              {accomplishment.relevantRoles.length > 0 && <p><span className="font-medium">Potential role relevance: </span>{accomplishment.relevantRoles.map(role => roleLabels[role] ?? role).join(", ")}</p>}
              <GapList label="Questions and evidence gaps" gaps={accomplishment.gaps} />
            </div>
          </details>)}
          <GapList label="Project questions and evidence gaps" gaps={project.gaps} />
        </div>
      </details>)}
    </> : <p>No matrix has been built yet. Your existing KB and project information remain available.</p>}
  </Card>;
}
