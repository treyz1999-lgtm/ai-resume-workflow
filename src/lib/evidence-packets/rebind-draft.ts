import {evidenceDigest,validatePacket,type OriginalSource} from "./contracts";
import {bindDraft,packetDraftSchema,type PreparationInput} from "./preparation-task";

/** Reuse pilot content only when the authoritative app input has identical evidence. */
export function rebindPacketDraft(raw:unknown,previousOriginals:OriginalSource[],input:PreparationInput,builderExecutionId:string){
  const packet=validatePacket(raw,previousOriginals);
  const evidenceFields=(sources:OriginalSource[])=>sources.map(({id,entryId,field,text})=>({id,entryId,field,text})).sort((a,b)=>a.id.localeCompare(b.id));
  if(evidenceDigest(packet.entry)!==evidenceDigest(input.entry)||
     evidenceDigest(evidenceFields(previousOriginals))!==evidenceDigest(evidenceFields(input.originals))){
    throw Error("Saved packet evidence differs from the current app input.");
  }
  const keys=Object.keys(packetDraftSchema.shape) as (keyof typeof packetDraftSchema.shape)[];
  const body=Object.fromEntries(keys.map(key=>[key,packet[key]]));
  return bindDraft(body,input,builderExecutionId);
}
