import type { V5Track, V5ResumeInput, CoverLetterInput } from "../templates/v5";
import type { FrozenFaang } from "./faang-contracts";
import type { EducationLayout } from "./education-baseline";
import type {FrozenPacketEvidence} from "./packet-grounding";
import type {PacketClarification,PacketPlan} from "./packet-tasks";

/** All reads after the run starts use these frozen inputs. The theme itself is
 * resolved by the coordinator only after the five-project plan is persisted. */
export type FrozenInput = {
  url?:string; source?:string; extracted?:unknown;
  kb: unknown; jd: string; company: string; role: string; preparedAt: string;
  options: { track: "auto" | V5Track; themeId: string | null; coverLetter: boolean; mode?: "v5" | "faang" };
  faang?: FrozenFaang;
  packetEvidence?: FrozenPacketEvidence;
  packetPolicy?: {version:string;guidanceDigest:string; evidenceScope?: "shortlist-and-roles"};
  /** Frozen app presentation policy; absent on historical runs. */
  educationLayout?: EducationLayout;
  provider: "codex" | "configured"; model: string; effort?:string; bookkeeper?:{model:string; effort?:string};
  revisionFeedback?: string; priorContent?: TailoredContent;
  runtimeRunId?: string;
  modelRevision?:string;
  renderFeedback?: { text: string; verification: Record<string, unknown> };
};
export type SelectionPlan = { reviewed: { id: string; reason: string }[]; selected: string[]; rationale: string;
  requirements?: { id: string; jdQuote: string; importance: "core" | "preference"; interpretation: string }[];
  approvedContent?: unknown;
  packetPlan?: PacketPlan;
  packetClarifications?: PacketClarification[];
  renderedSpaceReview?: unknown;
};
export type TailoredContent = {
  packetPresentation?: true;
  compositionReason?: string;
  craftingPlan?: { sourceId: string; bulletText: string; problem: string; contribution: string; mechanism: string; result: string; metricDecision: string; roleValue: string }[];
  alternatives?: { sourceId: string; evidence: string; reasonOmitted: string }[];
  track: V5Track; resume: V5ResumeInput; letter: CoverLetterInput | null;
  evidence: { text: string; quote: string; sourceId: string; packetFacts?: {entryId:string;factId:string}[] }[];
};
export type RenderedDocument = {
  kind: "resume" | "letter"; format: "latex" | "html"; source: string;
  pdf: Uint8Array; preview: Uint8Array; text: string; verification: Record<string, unknown>;
};
export type ReviewResult = { verified: boolean; problems: string[]; score: number | null; report: Record<string, unknown> };
export type QueueStatus = "QUEUED" | "RUNNING" | "FAILED" | "CANCELLED" | "PENDING" | "SUBMITTED";
export type QueueView = { hold?:import("../execution/status").Hold|null; paused: boolean; rows: {
  id: string; role: string; company: string; status: QueueStatus; stage: string; error: string | null;
  label?:string; retryAt?:string|null; managerDecision?:string|null;
  admissionReason?:string|null; position: number; score: number | null; scoreKind?: "simulated"; documents: { id: string; kind: string; format: string }[];
}[] };
