import {formatDateRange} from "../profile";
import type {FrozenInput, TailoredContent} from "./contracts";
import {fold, inventory, protectedResumeSections, validLink} from "./grounding";
import type {FrozenPacketEvidence, PacketClaim} from "./packet-grounding";
import {checkPacketDraft, type PacketPlan} from "./packet-tasks";
import {letterRenderSchema, resumeRenderSchema} from "./render-input";

/** The bundled profile owns display identity. Claims and project selection come from packets. */
export function buildPacketContent(
  input:Pick<FrozenInput,"jd"|"role"|"company"|"preparedAt"|"options">,
  profileSnapshot:{id:string; payload:unknown},
  frozen:FrozenPacketEvidence,
  plan:PacketPlan,
  raw:unknown,
):TailoredContent {
  if(profileSnapshot.id!==frozen.profileSnapshotId)throw Error("The profile snapshot differs from the evidence bundle.");
  if(input.options.track!=="auto"&&input.options.track!==frozen.track)throw Error("The evidence bundle is for a different track.");
  const {kb,skills}=inventory(profileSnapshot.payload);
  const draft=checkPacketDraft(frozen,plan,[...skills.keys()],raw);
  const roles=frozen.packets.filter(packet=>packet.entry.kind==="experience");
  if(roles.length!==draft.experience.length||roles.some(role=>!draft.experience.some(entry=>entry.entryId===role.entry.id))) {
    throw Error("The draft changed track-configured work history.");
  }
  if(Boolean(draft.letter.length)!==input.options.coverLetter)throw Error("Cover letter does not match the run options.");
  const protectedSections=protectedResumeSections(kb,"v5-graduation-year");
  const evidence:TailoredContent["evidence"]=[];
  const facts=new Map(frozen.packets.map(packet=>[packet.entry.id,new Map(packet.facts.map(fact=>[fact.id,fact.text]))]));
  const text=(claim:PacketClaim)=>{
    const statements=claim.evidence.map(ref=>{
      const statement=facts.get(ref.entryId)?.get(ref.factId);
      if(!statement)throw Error("Approved wording has no frozen packet fact.");
      return statement;
    });
    const owner=claim.evidence[0];
    evidence.push({sourceId:owner.entryId+":"+owner.factId,text:claim.text,quote:statements.join("\n"),packetFacts:claim.evidence});
    return claim.text;
  };
  const bullets=(claims:PacketClaim[])=>{
    if(new Set(claims.map(claim=>fold(claim.text))).size!==claims.length)throw Error("Duplicate bullets in a resume entry.");
    return claims.map(text);
  };
  const resume=resumeRenderSchema.parse({
    ...protectedSections,
    skills:draft.skills.map(group=>({category:group.label,items:group.skillIds.map(id=>skills.get(id)!)})),
    experience:[...kb.experience].sort((a,b)=>a.sort-b.sort).flatMap(row=>{
      const entry=draft.experience.find(item=>item.entryId===row.id);
      if(!entry)return [];
      if(frozen.track==="data"&&(entry.bullets.length<2||entry.bullets.length>3)) {
        throw Error("Data work history needs two or three substantive bullets per included role.");
      }
      const settings=roles.find(item=>item.entry.id===row.id)!.entry.metadata;
      return [{role:row.role,company:row.company,location:row.location,dates:formatDateRange(row),
        bullets:bullets(entry.bullets),includeSwe:settings.includeSwe==="true",includeData:settings.includeData==="true"}];
    }),
    projects:draft.projects.map(entry=>{
      const row=kb.projects.find(item=>item.id===entry.entryId);
      if(!row||!validLink(row.link))throw Error("A selected project has no verified profile link.");
      const attached=new Set(row.skills.map(skill=>skill.skillId));
      if(new Set(entry.stackSkillIds).size!==entry.stackSkillIds.length||
        entry.stackSkillIds.some(id=>!attached.has(id)||!skills.has(id))) {
        throw Error("A project stack contains a duplicated or unattached skill.");
      }
      return {name:row.name,url:row.link,stack:entry.stackSkillIds.map(id=>skills.get(id)!),bullets:bullets(entry.bullets)};
    }),
  });
  if(resume.experience.length!==roles.length)throw Error("A frozen role is absent from the profile snapshot.");
  const letter=input.options.coverLetter?letterRenderSchema.parse({
    contact:resume.contact,date:input.preparedAt.slice(0,10),company:input.company,role:input.role,
    salutation:"Dear Hiring Team,",paragraphs:draft.letter.map(item=>text(item.paragraph)),closing:"Sincerely,",
  }):null;
  return {track:frozen.track,resume,letter,evidence,compositionReason:draft.allocationReason,packetPresentation:true};
}
