"use client";

import Link from "next/link";
import type {Hold} from "@/lib/execution/status";

export function WorkflowHold({hold}:{hold?:Hold|null}){
  if(!hold)return null;
  const title=hold.reason==="auth"?"Reconnect ChatGPT":hold.reason==="unknown"?"Waiting for connection":"Waiting for usage reset";
  return <aside className="rounded-panel border border-line p-4 text-sm" aria-label="Codex subscription status">
    <strong>{title}</strong>
    {hold.reason==="auth"?<p>Sign in again in <Link href="/settings?section=connections" className="underline">Connections</Link>.</p>:
      <p>{hold.remaining===null?"Remaining usage unavailable":hold.remaining+"% remaining"}
      {hold.resetAt && <> · Estimated reset <time dateTime={new Date(hold.resetAt).toISOString()} suppressHydrationWarning>{new Date(hold.resetAt).toLocaleString()}</time></>}
      {hold.nextCheck && <> · Next check <time dateTime={new Date(hold.nextCheck).toISOString()} suppressHydrationWarning>{new Date(hold.nextCheck).toLocaleString()}</time></>}</p>}
    <p>Eligible Codex work resumes after usage is confirmed above 10%. Manual pauses stay in effect.</p>
  </aside>;
}
