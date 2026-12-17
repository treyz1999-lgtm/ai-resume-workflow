import {Pool} from "pg";
import {it,expect,afterAll} from "vitest";
import {createTestClient,resetDatabase,testDatabaseUrl} from "@/test/db";
import {modelStore} from "../../../worker/models";
const db=createTestClient();
const pool=new Pool({connectionString:testDatabaseUrl()});
afterAll(async()=>{await pool.end();await db.$disconnect();});
it("pins defaults through restart and separates requested, thread and turn metadata",async()=>{
  await resetDatabase(db);
  const original={id:"one",name:"One",isDefault:true,defaultEffort:"low",efforts:["low","high"]};
  const next={...original,id:"two",defaultEffort:"high"};
  const task={runKey:"discovery:scan",id:"1",prompt:"fixture"};
  const first=modelStore(pool);
  const frozen={model:"one",effort:"low"};
  expect(await first.pin(task,[original])).toEqual(frozen);
  const restart=modelStore(pool);
  expect(await restart.pin(task,[next,{...original,isDefault:false,defaultEffort:"high"}])).toEqual(frozen);
  await expect(restart.pin(task,[next])).rejects.toMatchObject({code:"model-unavailable"});
  await expect(restart.pin({...task,effort:"high"},[original])).rejects.toMatchObject({code:"model-unavailable"});
  const id=await restart.record(task.runKey,"thread","turn",undefined,undefined,{model:"one",reasoningEffort:"low"});
  expect(await db.workflowModel.findFirst({include:{turns:true}})).toMatchObject({
    requestedModel:null,requestedEffort:null,...frozen,turns:[{threadModel:"one",threadEffort:"low",reportedModel:null,reportedEffort:null}]
  });
  await restart.completed(id,"one","low");
  expect(await db.workflowModelTurn.findFirst()).toMatchObject({reportedModel:"one",reportedEffort:"low"});
});
