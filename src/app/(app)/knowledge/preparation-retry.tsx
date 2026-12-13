"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { buttonClassName } from "@/components/ui/button";
import { retryEvidencePreparation } from "./actions";

export function PreparationRetry() {
  const router = useRouter();
  const [error, setError] = useState<string>();
  const [pending, startTransition] = useTransition();

  return <>
    <button className={buttonClassName("secondary")} type="button" disabled={pending} onClick={() => {
      setError(undefined);
      startTransition(async () => {
        try {
          const result = await retryEvidencePreparation({});
          if (result.ok) router.refresh();
          else setError(result.error);
        } catch {
          setError("Packet preparation could not be retried. Try again.");
        }
      });
    }}>Retry interrupted packet preparation</button>
    {error && <p role="alert">{error}</p>}
  </>;
}
