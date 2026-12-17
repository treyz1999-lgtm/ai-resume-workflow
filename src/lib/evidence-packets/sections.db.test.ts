import {afterAll,afterEach,expect,it,vi} from "vitest";
import {createTestClient,resetDatabase} from "@/test/db";
import {claimPreparation,executePreparation,schedulePreparation,setPreparationEnabled,retryPreparation} from "./preparation";
import {executePacketCall} from "./preparation-runner";
import {sectionName} from "./sections";
import {packetSchema} from "./contracts";

vi.mock("@/lib/env",()=>({env:{DOSSIER_SECRET:"s".repeat(32)}}));
const db=createTestClient();
afterAll(()=>db.$disconnect());
afterEach(()=>vi.unstubAllGlobals());

it("uses real queue and HTTP dispatcher, checkpoints slices, then revises only affected facts",async()=>{
 await resetDatabase(db);
 await db.project.create({data:{id:"demo",name:"Example",bullets:"Built a rule engine."}});
 await setPreparationEnabled(true,"fixture",db);
 const schedule=async()=>{await schedulePreparation(db,new Date(Date.now()+6000));return (await claimPreparation(db))!;};
 const first=await schedule();
 expect(sectionName.safeParse("build").success).toBe(false);
 const seen:string[]=[];
 let timeout=true;
 vi.stubGlobal("fetch",vi.fn(async(_:string,init:RequestInit)=>{
   const {stage,prompt}=JSON.parse(String(init.body));
   seen.push(sectionName.parse(stage));
   let structured:unknown;
   if(stage==="evidence"){
    const {input}=JSON.parse(prompt.split("\n").at(-1)!);
    expect(input.originals).toHaveLength(1);
    const source=input.originals[0];
    structured={evidence:[{id:"e1",sourceId:source.id,quote:source.text,eligibility:"current",qualifications:[]}],
      facts:[{id:"f1",text:source.text,eligibility:"current",basis:"source_statement",evidenceIds:["e1"],qualifications:[],supersedes:[]}],
      conflicts:[],coverage:[{sourceId:source.id,disposition:"represented",factIds:["f1"],reason:"Included."}]};
   }else if(stage==="purpose"&&timeout){
    timeout=false;
    return Response.json({code:"section-timeout"},{status:503});
   }else if(stage==="facts"){
    const data=JSON.parse(prompt.slice(prompt.indexOf("{")));
    expect(data.facts).toHaveLength(1);
    structured={facts:[{...data.facts[0],text:data.evidence[0].quote}]};
   }else if(stage==="validate")structured={support:true,coverage:true,ownership:true,metrics:true,conflicts:true,problems:[]};
   else structured={[stage]:[]};
   return Response.json({structured});
 }));
 await executePreparation(first,executePacketCall,db);
 expect(await db.evidencePreparationJob.findUniqueOrThrow({where:{id:first.id}})).toMatchObject({status:"BLOCKED",feedback:"section-timeout"});
 expect(await db.evidencePacketRevision.count()).toBe(0);
 await retryPreparation(first.id,db);
 const after=seen.length;
 await executePreparation((await claimPreparation(db))!,executePacketCall,db);
 expect(seen.slice(after)).toEqual(["purpose","metrics","accomplishments","context","gaps","validate"]);
 expect(await db.evidencePacketRevision.count()).toBe(1);
 await db.project.update({where:{id:"demo"},data:{bullets:"Built a deterministic rule engine."}});
 const second=await schedule();
 const index=seen.length;
 await executePreparation(second,executePacketCall,db);
 expect(seen.slice(index)).toEqual(["facts","validate"]);
 const updated=packetSchema.parse((await db.evidencePacketRevision.findFirstOrThrow({where:{revision:2}})).payload);
 expect(updated.facts.some(f=>f.text==="Built a deterministic rule engine.")).toBe(true);
 expect(updated.facts.some(f=>f.text==="Built a rule engine.")).toBe(false);
});
