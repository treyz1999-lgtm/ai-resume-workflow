import {readFileSync} from "node:fs";
import {expect,it} from "vitest";
import {FAANG_GUIDANCE} from "./faang-guidance";
import {taskInstructions, type Task} from "./tasks";
import {packetGuidanceFor,packetSchemaFor,usesPacketAllocationReview,PACKET_GUIDANCE_DIGEST,PACKET_TAILORING_POLICY} from "./packet-tasks";

const read=(name:string)=>readFileSync("docs/tailoring/"+name+".md","utf8").replace(/^\uFEFF/,"").replace(/\r\n/g,"\n").trim();
const previous="adde59a937240da49e1432a0ec22e1d784ec374804477fc7f58b6b3545be2090";
const current=packetGuidanceFor(PACKET_TAILORING_POLICY,PACKET_GUIDANCE_DIGEST)!;

it("matches the frozen non-packet role instructions to the legacy reading copies",()=>{
  const legacy=(tasks:Task[],mode:"v5"|"faang")=>tasks.map(task=>"# "+task+"\n\n"+taskInstructions(task,mode,"[Shared guide above]")).join("\n\n");
  expect(read("legacy-v5")).toBe(legacy(["plan","edit","review"],"v5"));
  expect(read("legacy-v67")).toBe((FAANG_GUIDANCE+"\n"+legacy(["plan","compose","edit","space","review"],"faang")).trim());
});

it("bundles the V2 markdown only for the assigned roles",()=>{
  const writing=read("v2-writing");
  expect(writing).toContain("[Action and engineering contribution] using [relevant mechanism], enabling [verified outcome or scope].");
  expect(writing).toContain("Compare credible three-, four- and five-project compositions");
  const expected=Object.fromEntries(read("v2-agents").split(/^## /m).slice(1).map(section=>{
    const [task,...lines]=section.split("\n");
    return [task,lines.join("\n").trim()+(["plan","compose","review"].includes(task)?"\n\n"+writing:"")];
  }));
  expect(current).toEqual(expected);
  expect(current.plan).toContain("exactly five");
  expect(current.compose).toContain("Give each bullet one coherent engineering accomplishment");
  expect(current.review).toContain("Inspect every rendered Experience and Projects bullet");
  expect(JSON.stringify(current)).not.toMatch(/compositionReason|craftingPlan|matrix|spaceDecision/);
});

it("carries the final editorial decisions into the tasks that can act on them",()=>{
  expect(current.plan).toContain("compare alternative accomplishments across entries");
  expect(current.compose).toContain("a validation result its own bullet");
  expect(current.review).toContain("qualification appears only in Skills");
  expect(current.review).toContain("intended destination");
  for(const prompt of [current.plan,current.compose,current.review]){
    expect(prompt).toContain("object design through responsibility boundaries");
    expect(prompt).toContain("Credit verified deployment");
    expect(prompt).toContain("independent performance and business results");
    expect(prompt).not.toMatch(/10583340|CardGamePlus|OrderFlow|Solon Corporation/i);
  }
});

it("preserves the prior packet guide and enforces complete blocks only for fresh drafts",()=>{
  expect(packetGuidanceFor(PACKET_TAILORING_POLICY,previous)?.compose).toContain("compositionReason");
  expect(usesPacketAllocationReview(previous)).toBe(true);
  const draft=(count:number)=>({experience:[],skills:[],letter:[],allocationReason:"Complementary work",
    projects:["a","b","c"].map(entryId=>({entryId,stackSkillIds:[],bullets:Array.from({length:count},(_,i)=>({
      text:"Result "+i,evidence:[{entryId,factId:"f"+i}],
    }))}))});
  for(const task of ["compose","edit"] as const){
    expect(packetSchemaFor(task,previous).safeParse(draft(1)).success).toBe(true);
    const kira="4a048b7fac5018d59c18964992b00acca2deab17dfab19a8566a4deae614c30e";
    expect(packetGuidanceFor(PACKET_TAILORING_POLICY,kira)).toBeDefined();
    expect(packetSchemaFor(task,kira).safeParse(draft(2)).success).toBe(false);
    expect(packetSchemaFor(task,PACKET_GUIDANCE_DIGEST).safeParse(draft(1)).success).toBe(false);
    expect(packetSchemaFor(task,PACKET_GUIDANCE_DIGEST).safeParse(draft(2)).success).toBe(true);
    expect(packetSchemaFor(task,PACKET_GUIDANCE_DIGEST).safeParse(draft(3)).success).toBe(true);
  }
});

it("retains the full legacy metrics guidance, editorial sections and research checks",()=>{
  const legacy=read("legacy-v67");
  for(const prompt of [current.plan,current.compose,current.review]){
    for(let i=1;i<=12;i++)expect(prompt).toContain("## "+i+". ");
    expect(prompt).toContain(legacy.slice(legacy.indexOf("## 5."),legacy.indexOf("## 6.")).trim());
    expect(prompt).toContain(legacy.slice(legacy.indexOf("| Source | Applied"),legacy.indexOf("The actual Phase 2")).trim());
    expect(prompt).toContain("AI used during development");
    expect(prompt).toContain("Three substantive bullets per project is the baseline");
  }
});
