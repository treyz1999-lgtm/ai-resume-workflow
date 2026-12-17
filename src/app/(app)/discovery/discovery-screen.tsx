"use client";

import { useEffect, useState, useTransition } from "react";
import {WorkflowHold} from "@/components/workflow-hold";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { PageHeader } from "@/components/page-header";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import type { ActionResult } from "@/lib/action";
import type { DiscoveryView, IntakeInput, PostingState } from "@/lib/discovery/contracts";
import { fetchRole, pause, resume, stop, cancelScan, addPosting, changeState, removeSelection, retryScan, scanNow, selectPostings, startSession, stopSession } from "./actions";
import { DiscoveryConfiguration } from "./discovery-config";
import { displayTime, eligible, PostingCard } from "./posting-card";

const EMPTY_INTAKE: IntakeInput = { url: "", jd: "", company: "", role: "" };
export function DiscoveryScreen({ view, initialIntake = EMPTY_INTAKE, manualOnly = false }: { view: DiscoveryView; initialIntake?: IntakeInput; manualOnly?: boolean }) {
  const router = useRouter();
  const [busy, startTransition] = useTransition();
  const [notice, setNotice] = useState<{ error: boolean; text: string } | null>(null);
  const [intake, setIntake] = useState(initialIntake);
  const [filter, setFilter] = useState<"ALL" | PostingState>("NEW");
  const [checked, setChecked] = useState<string[]>([]);
  const running = view.scans.some(scan => scan.status === "RUNNING" || scan.status === "QUEUED");
  const watching = running || view.config.enabled || Boolean(view.sessionUntil);
  useEffect(() => {
    if (!watching) return;
    const timer = setInterval(() => { if (document.visibilityState === "visible") router.refresh(); }, 10_000);
    return () => clearInterval(timer);
  }, [watching, router]);
  function run(operation: () => Promise<ActionResult<null>>, message: string, success?: () => void) {
    setNotice(null);
    startTransition(async () => {
      try {
        const result = await operation();
        if (!result.ok) { setNotice({ error: true, text: result.error }); return; }
        success?.(); setNotice({ error: false, text: message }); router.refresh();
      } catch { setNotice({ error: true, text: "The request could not be completed. Your input is still here; try again." }); }
    });
  }
  const postings = view.postings.filter(posting => filter === "ALL" || posting.state === filter);
  const selectedIds = postings.filter(posting => checked.includes(posting.id) && eligible(posting)).map(posting => posting.id);
  return <>
    <PageHeader title={manualOnly ? "New application" : "Discover your next role"} description={view.config.autoQueueMinimum!==undefined
        ? `Auto-queue is on for new eligible postings at or above ${view.config.autoQueueMinimum}% KB evidence coverage.${view.config.autoQueueMinimum===0?" This includes complete unscored postings.":""}`
        : manualOnly ? "Review a job description, analyze it against your knowledge base and select it for tailoring."
        : "Auto-queue is off. Select individual roles below or enable automatic selection in Discovery settings."}
      actions={<Button variant="secondary" disabled={busy} onClick={() => router.refresh()}>Refresh results</Button>} />
    <div className="flex flex-col gap-7 p-5 sm:p-10">
      <WorkflowHold hold={view.hold}/>
      {running && <p className="text-sm">Current scan · {view.scans.find(scan=>scan.status==="RUNNING"||scan.status==="QUEUED")?.label??"Queued"}</p>}
      {notice && <p role={notice.error ? "alert" : "status"} className={notice.error ? "text-danger" : "text-ink"}>{notice.text}</p>}
      {!manualOnly && <><Card className="flex flex-col gap-4">
        <h2 className="text-xl font-medium">Run discovery</h2>
        <p className="text-sm text-muted">Quick sessions use your saved sources, model and interval. They run outside weekly windows too. At expiry, no new session scans start; a scan already running can finish.</p>
        <div className="flex flex-wrap gap-3"><Button disabled={busy || running || view.config.paused} onClick={() => run(() => scanNow({}), "Discovery scan queued.")}>{running ? (view.scans.some(scan=>scan.status==="RUNNING")?"Scan in progress":"Scan queued") : "Scan now"}</Button>
          {([1, 2, 3] as const).map(hours => <Button key={hours} variant="secondary" disabled={busy} onClick={() => run(() => startSession({ hours }), `${hours}-hour discovery session started.`)}>Run for {hours} {hours === 1 ? "hour" : "hours"}</Button>)}
          {view.sessionUntil && <Button variant="text" disabled={busy} onClick={() => run(() => stopSession({}), "Quick session stopped. Your weekly schedule is unchanged.")}>Stop quick session</Button>}
        </div>
        <div className="flex flex-wrap gap-3">
          <Button variant="secondary" disabled={busy} onClick={() => run(() => view.config.paused ? resume({}) : pause({}), view.config.paused ? "Discovery resumed." : "Discovery paused. The current scan can finish.")}>{view.config.paused ? "Resume discovery" : "Pause discovery"}</Button>
          <Button variant="secondary" disabled={busy || (view.config.paused && !running)} onClick={() => run(() => stop({}), "Discovery stopped. Active work cancelled; saved findings retained.")}>Stop now</Button>
        </div>
        <p className="text-sm text-muted">Pause prevents new board searches and lets active work finish. Manual posting analysis remains available. Stop now also cancels active and queued scans. Resume restores your schedule; Scan now runs once. Quick sessions also resume discovery.</p>
        <p className="text-sm">Discovery: {view.config.paused ? "manually paused" : view.hold ? "Codex on hold" : running?"in progress":"ready"} · Weekly schedule: {view.config.enabled ? "on" : "off"} · Quick session ends: {view.sessionUntil ? displayTime(view.sessionUntil) : "not active"} · Next check: {view.nextTickAt ? displayTime(view.nextTickAt) : "not scheduled"}</p>
      </Card>
      <DiscoveryConfiguration initial={view.config} configured={view.configured} busy={busy} run={run} /></>}
      <Card className="flex flex-col gap-4">
        <h2 className="text-xl font-medium">Add a role</h2><p className="text-sm text-muted">Paste a public posting link or the entire job description. Pasted text is used when both are supplied. Manual intake works even when discovery is paused. Review fetched text before analyzing.</p>
        <form className="flex flex-col gap-4" onSubmit={event => { event.preventDefault(); run(() => addPosting(intake), "Posting queued for discovery analysis.", () => setIntake(intake.jd.trim()?EMPTY_INTAKE:intake)); }}>
          <Input label="Posting URL" disabled={busy} type="text" value={intake.url} maxLength={4000} onChange={event => setIntake({ ...intake, url: event.target.value })} />
          <div><Button type="button" variant="secondary" disabled={busy || !intake.url.trim() || Boolean(intake.jd.trim())} onClick={() => {
            setNotice(null);
            startTransition(async () => {
              try {
                const result = await fetchRole({ url: intake.url });
                if (!result.ok) { setNotice({ error: true, text: result.error }); return; }
                setIntake(current => ({ ...current, url: result.data.url, jd: result.data.jd }));
                setNotice({ error: false, text: "Posting fetched. Review the description below, then click Analyze posting." });
              } catch { setNotice({ error: true, text: "The posting could not be fetched. Your input is preserved; retry or paste the full job description." }); }
            });
          }}>Fetch posting</Button><p className="mt-2 text-sm text-muted">If the site blocks fetching, paste the full JD below. Clear existing description text before fetching another link.</p></div>
          <div className="grid gap-4 sm:grid-cols-2"><Input label="Company (optional)" value={intake.company} maxLength={2000} onChange={event => setIntake({ ...intake, company: event.target.value })} /><Input label="Role (optional)" value={intake.role} maxLength={2000} onChange={event => setIntake({ ...intake, role: event.target.value })} /></div>
          <Textarea disabled={busy} label="Full job description" rows={7} value={intake.jd} maxLength={500_000} onChange={event => setIntake({ ...intake, jd: event.target.value })} />
          <div><Button type="submit" disabled={busy || (!intake.url.trim() && !intake.jd.trim())}>Analyze posting</Button></div>
        </form>
      </Card>
      <section className="flex flex-col gap-4" aria-labelledby="discovery-findings">
        <div className="flex flex-wrap items-end justify-between gap-4"><div><h2 id="discovery-findings" className="text-xl font-medium">Discovery findings</h2><p className="text-sm text-muted">Scores describe evidence in the whole KB. They are not final resume scores or submission analytics.</p></div><Select label="Show roles" value={filter} onChange={event => { setFilter(event.target.value as typeof filter); setChecked([]); }}><option value="NEW">New</option><option value="SAVED">Saved</option><option value="DISMISSED">Dismissed</option><option value="ALL">All</option></Select></div>
        <div className="flex flex-wrap items-center gap-3"><Button variant="secondary" disabled={busy || !postings.some(eligible)} onClick={() => setChecked(postings.filter(eligible).slice(0, 100).map(posting => posting.id))}>Select eligible roles</Button><Button variant="text" disabled={!checked.length || busy} onClick={() => setChecked([])}>Clear selection</Button><Button disabled={busy || !selectedIds.length} onClick={() => run(() => selectPostings({ ids: selectedIds }), "Roles added to the tailoring selection list.", () => setChecked([]))}>Select {selectedIds.length} for tailoring</Button></div>
        {!postings.length && <Card><p>No {filter === "ALL" ? "discovery" : filter.toLowerCase()} roles yet. Run a scan or add a posting.</p></Card>}
        {postings.map(posting => <PostingCard key={posting.id} posting={posting} checked={selectedIds.includes(posting.id)} busy={busy}
          onCheck={value => setChecked(previous => value ? [...new Set([...previous, posting.id])].slice(0, 100) : previous.filter(id => id !== posting.id))}
          onState={state => run(() => changeState({ ids: [posting.id], state }), "Role updated.")}
          onSelect={() => run(() => selectPostings({ ids: [posting.id] }), "Role added to the tailoring selection list.")} />)}
      </section>
      <Card className="flex flex-col gap-4"><h2 className="text-xl font-medium">Selected for tailoring</h2><p className="text-sm text-muted">Visit the <Link className="underline" href="/tailoring">tailoring queue</Link> to reorder waiting roles, follow progress and download verified documents.</p>
        {!view.selections.length ? <p>No roles selected yet.</p> : <ul className="flex flex-col gap-3">{view.selections.map(selection => <li key={selection.id} className="flex flex-wrap items-center justify-between gap-3 border-t border-line pt-3"><div><p className="font-medium">{selection.role || "Unknown role"} · {selection.company || "Unknown company"}</p><p className="text-sm text-muted">Selected {displayTime(selection.createdAt)}</p>{selection.admissionReason && <p className="text-sm">{selection.admissionReason}</p>}</div><Button variant="text" disabled={busy} onClick={() => run(() => removeSelection({ id: selection.id }), "Role removed from the tailoring selection list.")}>Remove {selection.role || "role"}</Button></li>)}</ul>}
      </Card>
      <Card className="flex flex-col gap-4"><h2 className="text-xl font-medium">Scan history</h2>{!view.scans.length && <p>No scans yet.</p>}{view.scans.map(scan => <details key={scan.id} className="border-t border-line pt-3"><summary className="cursor-pointer">{scan.label??scan.status.toLowerCase()} · {displayTime(scan.createdAt)}{scan.status!=="QUEUED" && scan.stage && scan.label!==scan.stage ? ` · ${scan.stage}` : ""}{scan.retryAt && !view.config.paused && !view.hold && ` · ${displayTime(scan.retryAt)}`}</summary><div className="mt-3 flex flex-col gap-2 text-sm">{scan.error && <p className="text-danger">{scan.error}</p>}{scan.sourceResults.map((source, index) => <p key={index}>{source.source}: {source.error || `${source.found} postings found`}</p>)}{["RUNNING", "QUEUED"].includes(scan.status) && <Button variant="secondary" disabled={busy} onClick={() => run(() => cancelScan({ id: scan.id }), "Scan cancelled. Its saved progress is retained.")}>Cancel scan</Button>}{scan.finishedAt && <p>Finished {displayTime(scan.finishedAt)}</p>}{["FAILED", "INTERRUPTED", "CANCELLED"].includes(scan.status) && <div><Button variant="secondary" disabled={busy || running || (view.config.paused && !scan.manualInput)} onClick={() => run(() => retryScan({ id: scan.id }), "Scan queued for retry.")}>Retry scan</Button></div>}</div></details>)}</Card>
    </div>
  </>;
}
