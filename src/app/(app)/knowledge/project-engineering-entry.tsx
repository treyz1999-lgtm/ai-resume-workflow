"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { saveEngineeringContext } from "./actions";

type EngineeringContext = { problemsAndConstraints: string; decisionsAndReasoning: string };
const empty: EngineeringContext = { problemsAndConstraints: "", decisionsAndReasoning: "" };

export function ProjectEngineeringEntry({ projectId, title, initial }: {
  projectId: string;
  title: string;
  initial?: EngineeringContext;
}) {
  const router = useRouter();
  const [value, setValue] = useState<EngineeringContext>(() => ({
    problemsAndConstraints: initial?.problemsAndConstraints ?? empty.problemsAndConstraints,
    decisionsAndReasoning: initial?.decisionsAndReasoning ?? empty.decisionsAndReasoning,
  }));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [saved, setSaved] = useState(false);
  const update = (patch: Partial<EngineeringContext>) => {
    setValue(current => ({ ...current, ...patch }));
    setSaved(false);
  };
  return <details className="rounded-card border border-line p-4">
    <summary className="cursor-pointer font-medium">Engineering context — {title}</summary>
    <p className="mt-4 text-sm text-muted">Optional notes for future V6 tailoring. These supplement your existing project information and are saved separately. V5 does not use them yet. Saving a note does not verify it as a completed accomplishment.</p>
    <form aria-label={`Engineering context for ${title}`} className="mt-5 flex flex-col gap-4" onSubmit={async event => {
      event.preventDefault();
      if (busy) return;
      setBusy(true); setError(""); setSaved(false);
      try {
        const result = await saveEngineeringContext({ projectId, ...value });
        if (!result.ok) setError(result.error);
        else { setSaved(true); router.refresh(); }
      } catch { setError("Engineering context could not be saved. Please try again."); }
      finally { setBusy(false); }
    }}>
      <fieldset disabled={busy} className="flex min-w-0 flex-col gap-4">
        <Textarea label="Problems and constraints" value={value.problemsAndConstraints} maxLength={50_000} rows={5}
          hint="Describe the problem, requirements, difficult cases or practical limits. Leave this blank when the existing project context is sufficient."
          onChange={event => update({ problemsAndConstraints: event.target.value })} />
        <Textarea label="Engineering decisions and reasoning" value={value.decisionsAndReasoning} maxLength={50_000} rows={5}
          hint="Explain the implementation, reasoning and trade-offs, with evidence references where available. Mark unverified ideas and planned work clearly; do not present inferred reasoning as personal history."
          onChange={event => update({ decisionsAndReasoning: event.target.value })} />
        <Button type="submit" className="self-start">{busy ? "Saving…" : "Save engineering context"}</Button>
      </fieldset>
      {error && <p role="alert">{error}</p>}
      {saved && <p role="status">Engineering context saved separately.</p>}
    </form>
  </details>;
}
