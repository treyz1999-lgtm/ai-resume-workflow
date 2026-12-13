import { z } from "zod";
import {isDeepStrictEqual} from "node:util";
import { formatDateRange } from "../profile";
import type { FrozenInput, SelectionPlan, TailoredContent } from "./contracts";
import { editSchema, faangEditSchema, planSchema, faangPlanSchema } from "./tasks";
import { validateFrozenFaang } from "./faang-contracts";
import { buildMatrixInput, qualifiedExcerpt } from "../project-matrix-task";
import { educationBaseline } from "./education-baseline";

const str = z.string().default("");
const dates = { startYear:z.number().nullable().default(null), startMonth:z.number().nullable().default(null), endYear:z.number().nullable().default(null), endMonth:z.number().nullable().default(null), current:z.boolean().default(false) };
const sourceRow = { id: z.string().min(1), sort:z.number().default(0), bullets:str, skills:z.array(z.object({skillId:z.string()})).default([]) };
const schema = z.object({
  fields:z.array(z.object({key:z.string(),value:z.string()})), skills:z.array(z.object({id:z.string(),name:z.string()})),
  experience:z.array(z.object({...sourceRow,...dates,role:str,company:str,location:str})),
  projects:z.array(z.object({...sourceRow,name:str,link:str})),
  education:z.array(z.object({id:z.string(),sort:z.number().default(0),...dates,school:str,degree:str,notes:str})),
  details:z.array(z.object({entryId:z.string(),kind:z.string(),context:str,architecture:str,includeSwe:z.boolean(),includeData:z.boolean()})),
  facts:z.array(z.object({id:z.string(),text:z.string()})),
});
export const fold = (s:string) => s.normalize("NFKC").replace(/\s+/g," ").trim().toLowerCase();
export function validLink(link:string) {
  try { const u=new URL(link); return ["http:","https:"].includes(u.protocol) && !u.username && !u.password; } catch { return false; }
}
export function inventory(raw:unknown) {
  const kb = schema.parse(raw);
  const skills = new Map(kb.skills.map(s => [s.id,s.name]));
  const sources = new Map<string,string[]>();
  for (const [kind,rows] of [["project",kb.projects],["experience",kb.experience]] as const) {
    for (const row of rows) {
      const detail = kb.details.find(d=>d.kind===kind && d.entryId===row.id);
      sources.set(row.id,[row.bullets,detail?.context ?? "",detail?.architecture ?? "",...row.skills.map(s=>skills.get(s.skillId) ?? "")].filter(Boolean));
    }
  }
  for (const row of kb.facts) sources.set(row.id,[row.text]);
  for (const row of kb.skills) sources.set(row.id,[row.name]);
  for (const row of kb.education) sources.set(row.id,[row.degree,row.school,row.notes]);
  const eligible=kb.projects.filter(p=>p.name.trim() && validLink(p.link) && sources.get(p.id)?.some(s=>s.trim())).map(p=>p.id);
  return {kb,sources,eligible,skills};
}
function allDistinct<T>(values:T[]) { return new Set(values).size===values.length; }
export function inputInventory(input: FrozenInput) {
  const result = inventory(input.kb);
  if (input.options.mode !== "faang") return result;
  if (input.options.track !== "swe") throw new Error("FAANG tailoring requires the SWE track.");
  const frozen = validateFrozenFaang(input.faang);
  if (frozen.matrixStatus !== "current") throw new Error("V6 requires a current context matrix. Build the matrix from the latest project evidence before retrying.");
  const supplements = frozen.input.projects.map(p => ({ projectId: p.id,
    problemsAndConstraints: frozen.input.sources.find(s => s.projectId === p.id && s.origin === "supplement" && s.field === "problemsAndConstraints")?.text ?? "",
    decisionsAndReasoning: frozen.input.sources.find(s => s.projectId === p.id && s.origin === "supplement" && s.field === "decisionsAndReasoning")?.text ?? "" }));
  const reconstructed = buildMatrixInput(input.kb, { schemaVersion: 1, projects: supplements });
  if (JSON.stringify(reconstructed) !== JSON.stringify(frozen.input)) throw new Error("FAANG sources differ from the frozen original knowledge.");
  for (const source of frozen.input.sources.filter(s => s.origin === "supplement")) result.sources.set(source.projectId, [...(result.sources.get(source.projectId) ?? []), source.text]);
  // The prepared matrix exposes exact original field IDs. Keep those valid for
  // reviewer citations as well as the inherited entry-level source IDs.
  for (const source of frozen.input.sources) result.sources.set(source.id, [source.text]);
  result.eligible = result.kb.projects.filter(p => p.name.trim() && validLink(p.link) && result.sources.get(p.id)?.some(s => s.trim())).map(p => p.id);
  return result;
}
export function checkPlan(input: FrozenInput, value: unknown): SelectionPlan {
  const plan: SelectionPlan=(input.options.mode === "faang" ? faangPlanSchema : planSchema).parse(value);
  const {kb,eligible}=inputInventory(input);
  const reviewed=plan.reviewed.map(p=>p.id);
  if (!allDistinct(reviewed) || reviewed.length!==kb.projects.length || kb.projects.some(p=>!reviewed.includes(p.id))) throw new Error("The planner must consider every project exactly once.");
  if (!allDistinct(plan.selected) || plan.selected.some(id=>!eligible.includes(id))) throw new Error("Exactly five distinct eligible projects must be frozen.");
  if (plan.requirements) {
    if (!allDistinct(plan.requirements.map(r=>r.id)) || !allDistinct(plan.requirements.map(r=>fold(r.jdQuote))) || plan.requirements.some(r=>!fold(input.jd).includes(fold(r.jdQuote)))) throw new Error("V6 requirement inventory needs distinct IDs and exact unique JD passages.");
  }
  return plan;
}
export function assertEditorFidelity(approved: unknown, edited: unknown) {
  const schema=approved && typeof approved === "object" && "craftingPlan" in approved ? faangEditSchema : editSchema;
  if (JSON.stringify(schema.parse(approved)) !== JSON.stringify(schema.parse(edited))) throw new Error("V6 editor changed planner-approved content. Return the exact approved content; semantic revisions belong to the planner.");
}
export function validateContentPlan(input: FrozenInput, plan: SelectionPlan, value: unknown) {
  const { approvedContent: _approved, ...unlocked } = plan;
  void _approved;
  buildContent(input, unlocked, value);
  return (input.options.mode === "faang" ? faangEditSchema : editSchema).parse(value);
}
const passages=(quote:string|string[])=>typeof quote==="string"?[quote]:quote;
export function quoted(sources:Map<string,string[]>,id:string,quote:string|string[]) {
  return passages(quote).length>0 && passages(quote).every(part=>Boolean(fold(part)) && Boolean(sources.get(id)?.some(value=>fold(value).includes(fold(part)))));
}
export function protectedResumeSections(kb: ReturnType<typeof inventory>["kb"],layout?:FrozenInput["educationLayout"]) {
  const fields=Object.fromEntries(kb.fields.map(f=>[f.key,f.value]));
  const contact={name:fields.name,email:fields.email,phone:fields.phone,location:[fields.city,fields.country].filter(Boolean).join(", "),website:fields.website,linkedin:fields.linkedin,github:fields.github};
  return {contact,education:educationBaseline(kb.education,layout)};
}
export function assertProtectedSections(input:FrozenInput,content:TailoredContent) {
  const {kb}=inventory(input.kb);
  const {contact,education}=protectedResumeSections(kb,input.options.mode === "faang" ? input.educationLayout : undefined);
  const normalize=(value:unknown)=>JSON.parse(JSON.stringify(value));
  if(!isDeepStrictEqual(normalize(contact),normalize(content.resume.contact))||!isDeepStrictEqual(normalize(education),normalize(content.resume.education)))throw new Error("Frozen header/contact or Education changed from the app baseline.");
}
export function buildContent(input: FrozenInput, plan:SelectionPlan, value:unknown):TailoredContent & { compositionReason: string } {
  checkPlan(input,plan);
  const crafting=input.options.mode === "faang" ? faangEditSchema.parse(value) : undefined;
  const edit=crafting ?? editSchema.parse(value);
  if (input.options.mode === "faang" && plan.approvedContent) assertEditorFidelity(plan.approvedContent, edit);
  const {kb,skills,sources}=inputInventory(input);
  if (input.options.track!=="auto" && edit.track!==input.options.track) throw new Error("Editor changed the explicit track.");
  const ids=edit.projects.map(p=>p.id);
  const maxProjects=input.options.mode === "faang" ? 5 : 4;
  if(edit.track==="swe" && (ids.length<3 || ids.length>maxProjects)) throw new Error(input.options.mode === "faang" ? "V6 SWE resumes require three to five projects." : "SWE resumes require three or four projects.");
  if (!allDistinct(ids) || ids.some(id=>!plan.selected.includes(id)) || ids.join()!==plan.selected.filter(id=>ids.includes(id)).join()) throw new Error("Edited project inventory differs from the frozen ranked plan.");
  const details=(id:string)=>kb.details.find(d=>d.kind==="experience" && d.entryId===id);
  const roles=kb.experience.filter(role=>(edit.track==="swe"?details(role.id)?.includeSwe:details(role.id)?.includeData)??true).sort((a,b)=>a.sort-b.sort);
  if (roles.length!==edit.experience.length || roles.some(r=>!edit.experience.some(e=>e.id===r.id))) throw new Error("Editor changed the configured work history.");
  if (crafting) {
    const displayed=[...edit.projects,...edit.experience].flatMap(entry=>entry.bullets.map(bullet=>({entryId:entry.id,text:bullet.text})));
    const owner=(sourceId:string)=>input.faang?.input.sources.find(source=>source.id===sourceId)?.projectId ?? sourceId;
    const storyKeys=crafting.craftingPlan.map(story=>owner(story.sourceId)+":"+fold(story.bulletText));
    if (!allDistinct(storyKeys) || crafting.craftingPlan.length!==displayed.length || displayed.some(bullet=>!crafting.craftingPlan.some(story=>owner(story.sourceId)===bullet.entryId && story.bulletText===bullet.text)) || crafting.craftingPlan.some(story=>!sources.has(story.sourceId))) throw new Error("V6 crafting plan must explain every displayed Experience/Projects bullet exactly once using that entry's source identity.");
    if(crafting.alternatives.some(alternative=>!quoted(sources,alternative.sourceId,alternative.evidence))) throw new Error("V6 omitted alternatives must cite contiguous original source evidence.");
  }
    if (input.options.mode === "faang") {
      const candidates = [...edit.projects, ...edit.experience].flatMap(entry => entry.bullets.map(bullet => ({ id: entry.id, ...bullet })))
        .concat(edit.letter.map(bullet => ({ id: bullet.sourceId, text: bullet.text, quote: bullet.quote })));
      const rejected = candidates.filter(bullet => {
        const contexts = passages(bullet.quote).flatMap(quote=>(sources.get(bullet.id) ?? []).filter(source => fold(source).includes(fold(quote))).map(source => qualifiedExcerpt(source, quote))).join(" ");
        return /\bplanned\b|\bunverified\b|\bunresolved\b|\bsuperseded\b|\bpending verification\b|\bnot (?:yet )?implemented\b|#{1,6}\s+(?:optional|future)\b/i.test(contexts);
      });
      const unsupported = candidates.filter(bullet => !quoted(sources, bullet.id, bullet.quote));
      if (unsupported.length) throw new Error("A claim references unsupported source evidence. Every quote must be one exact contiguous passage from the same entry, not spliced or paraphrased excerpts. Revise: " + unsupported.map(bullet => `[${bullet.id}] ${bullet.text}`).join("; "));
      if (rejected.length) throw new Error("FAANG claim cites planned, unverified or superseded source context. Cite current factual passages or current entry bullets rather than legacy examples. Revise: " + rejected.map(bullet => {
        const context=passages(bullet.quote).flatMap(quote=>(sources.get(bullet.id)??[]).filter(source=>fold(source).includes(fold(quote))).map(source=>qualifiedExcerpt(source,quote))).join(" ");
        const index=context.search(/\bplanned\b|\bunverified\b|\bunresolved\b|\bsuperseded\b|\bpending verification\b|\bnot (?:yet )?implemented\b|#{1,6}\s+(?:optional|future)\b/i);
        return `[${bullet.id}] ${bullet.text} Rejected source qualification: ${context.slice(Math.max(0,index-80),index+140)}.`;
      }).join("; "));
    }
  const evidence:TailoredContent["evidence"]=[];
  const grounded=(id:string,b:{text:string;quote:string|string[]})=>{
    if(!quoted(sources,id,b.quote)) throw new Error("A claim references unsupported source evidence.");
    const numbers=(s:string):string[]=>{
      const names = ["zero","one","two","three","four","five","six","seven","eight","nine","ten","eleven","twelve","thirteen","fourteen","fifteen","sixteen","seventeen","eighteen","nineteen","twenty"];
      const normalized = input.options.mode === "faang" ? s.replace(/\b(zero|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|thirteen|fourteen|fifteen|sixteen|seventeen|eighteen|nineteen|twenty)\b/gi, word=>String(names.indexOf(word.toLowerCase()))) : s;
      return normalized.match(/\d+(?:[.,]\d+)*(?:%|\+)?/g)??[];
    };
    const missing=numbers(b.text).filter(n=>!numbers(passages(b.quote).join(" ")).includes(n));
    if(missing.length) throw new Error("Claim contains a metric absent from its cited evidence. Source ["+id+"], missing numeral(s) "+[...new Set(missing)].join(", ")+": "+b.text+". Cite an original passage containing these numerals, including technology versions, or correct the claim.");
    for(const quote of passages(b.quote)){
      const field = input.options.mode === "faang" ? input.faang?.input.sources.find(source => source.projectId === id && fold(source.text).includes(fold(quote))) : undefined;
      evidence.push({sourceId:field?.id ?? id,text:b.text,quote});
    }
    return b.text;
  };
  const bullets=(id:string,items:{text:string;quote:string|string[]}[])=>{
    if (!allDistinct(items.map(b=>fold(b.text)))) throw new Error("Duplicate bullets in an entry.");
    return items.map(b=>grounded(id,b));
  };
  const fields=Object.fromEntries(kb.fields.map(f=>[f.key,f.value]));
  if (!fields.name?.trim()) throw new Error("Add a name to the validated profile before preparing a resume.");
  const contact={name:fields.name,email:fields.email,phone:fields.phone,location:[fields.city,fields.country].filter(Boolean).join(", "),website:fields.website,linkedin:fields.linkedin,github:fields.github};
  const resume={
    contact, skills:edit.skills.map(group=>({ category:group.category,items:group.skillIds.map(id=>{const name=skills.get(id); if(!name)throw new Error("Unknown profile skill ID ["+id+"]. Select exact IDs from frozen kb.skills; do not substitute names or invent an ID.");return name;}) })),
    experience:roles.map(row=>{const b=edit.experience.find(e=>e.id===row.id)!.bullets;
      if(edit.track==="data" && (b.length<2||b.length>3))throw new Error("Data work history needs two or three substantive bullets per included role.");
      return {role:row.role,company:row.company,location:row.location,dates:formatDateRange(row),bullets:bullets(row.id,b),includeSwe:details(row.id)?.includeSwe??true,includeData:details(row.id)?.includeData??true};}),
    projects:edit.projects.map(project=>{const row=kb.projects.find(p=>p.id===project.id)!;
      if(project.stack.some(tech=>!quoted(sources,row.id,tech)))throw new Error("Project stack cites an unverified technology.");
      return {name:row.name,url:row.link,stack:project.stack,bullets:bullets(row.id,project.bullets)};}),
    education:educationBaseline(kb.education,input.options.mode === "faang" ? input.educationLayout : undefined),
  };
  if (input.options.mode === "faang") {
    const skillIds=edit.skills.flatMap(group=>group.skillIds);
    if (!allDistinct(skillIds)) throw new Error("V6 Technical Skills repeats a profile skill.");
  }
  if(Boolean(edit.letter.length)!==input.options.coverLetter) throw new Error("Cover letter does not match the run options.");
  const letter=input.options.coverLetter?{contact,date:input.preparedAt.slice(0,10),company:input.company,role:input.role,salutation:"Dear Hiring Team,",paragraphs:edit.letter.map(p=>grounded(p.sourceId,{text:p.text,quote:p.quote})),closing:"Sincerely,"}:null;
  return {track:edit.track,resume,letter,evidence,compositionReason:edit.compositionReason,...(crafting ? {craftingPlan:crafting.craftingPlan,alternatives:crafting.alternatives} : {})};
}
