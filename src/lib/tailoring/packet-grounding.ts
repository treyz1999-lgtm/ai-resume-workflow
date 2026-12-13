import {z} from "zod";
import type {freezeTailoringEvidence} from "../evidence-packets/storage";

export type FrozenPacketEvidence = Awaited<ReturnType<typeof freezeTailoringEvidence>>;

export const packetClaimSchema = z.object({
  text: z.string().trim().min(1).max(1200),
  evidence: z.array(z.object({
    entryId: z.string().min(1),
    factId: z.string().min(1),
  }).strict()).min(1).max(20),
}).strict();

export type PacketClaim = z.infer<typeof packetClaimSchema>;

/** Validates provenance and entry ownership. The independent reviewer checks meaning. */
export function checkPacketClaim(
  frozen: FrozenPacketEvidence,
  ownerEntryId: string,
  raw: unknown,
): PacketClaim {
  const claim = packetClaimSchema.parse(raw);
  const packet = frozen.packets.find(item => item.entry.id === ownerEntryId);
  if (!packet) throw Error("Claim owner is absent from the frozen track.");
  const seen = new Set<string>();
  for (const ref of claim.evidence) {
    if (ref.entryId !== ownerEntryId) throw Error("Claim cites evidence from a different portfolio entry.");
    if (seen.has(ref.factId) || !packet.facts.some(fact => fact.id === ref.factId && fact.eligibility === "current")) {
      throw Error("Claim cites an unknown, ineligible or duplicated packet fact.");
    }
    seen.add(ref.factId);
  }
  return claim;
}

/** Model input carries facts and opaque lookup handles. Original quotes remain behind the Bookkeeper. */
export function packetPromptEvidence(frozen: FrozenPacketEvidence, shortlist?: readonly string[]) {
  const packets = frozen.packets.filter(packet =>
    !shortlist || packet.entry.kind === "experience" || shortlist.includes(packet.entry.id));
  const entryIds = new Set(packets.map(packet => packet.entry.id));
  return {
    format: frozen.format,
    track: frozen.track,
    bundleId: frozen.bundleId,
    packets: packets.map(packet => ({
      entry: packet.entry,
      purpose: packet.purpose,
      facts: packet.facts.map(({evidenceIds, ...fact}) => ({...fact, lookupHandles:evidenceIds})),
      metrics: packet.metrics,
      accomplishments: packet.accomplishments,
      context: packet.context,
      gaps: packet.gaps,
    })),
    qa: frozen.qa.filter(answer => entryIds.has(answer.entryId)),
  };
}
