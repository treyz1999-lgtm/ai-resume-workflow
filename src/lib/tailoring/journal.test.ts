import {afterEach,it,expect,vi} from "vitest";
import {journalFor} from "./journal";
import {clarifyPacketPlan} from "./workflow";
import {PACKET_GUIDANCE_DIGEST,PACKET_TAILORING_POLICY} from "./packet-tasks";
import type {FrozenInput,SelectionPlan} from "./contracts";
import {saveValidatedBookkeeperAnswer} from "../evidence-packets/storage";

vi.mock("../evidence-packets/storage",()=>({
  resolvePacketEvidence:async()=>({packetDigest:"d",facts:[],evidence:[{sourceId:"s",quote:"Checked output"}],
    originals:[{id:"s",text:"Checked output"}]}),
  saveValidatedBookkeeperAnswer:vi.fn(),
}));
afterEach(()=>{vi.unstubAllGlobals();vi.unstubAllEnvs();});
it("reuses a checkpointed Bookkeeper answer with its real receipt across a reviewer hold",async()=>{
  vi.stubEnv("DOSSIER_SECRET","fixture");
  const input={runtimeRunId:"run",options:{mode:"faang"},provider:"codex",model:"fixture",
    packetEvidence:{bundleId:"b",exportDigest:"x",qa:[],packets:[{entry:{id:"p"},packetDigest:"d"}]},
    packetPolicy:{version:PACKET_TAILORING_POLICY,guidanceDigest:PACKET_GUIDANCE_DIGEST}} as unknown as FrozenInput;
  const plan={packetPlan:{clarifications:[{entryId:"p",question:"What was checked?",factIds:["f"]}]}} as unknown as SelectionPlan;
  const fetcher=vi.fn().mockResolvedValueOnce(Response.json({outcome:"answered",answer:"Checked output",citations:[{sourceId:"s",quote:"Checked output"}]}))
    .mockResolvedValueOnce(Response.json({code:"quota"},{status:503}))
    .mockResolvedValueOnce(Response.json({supported:true,problems:[]}));
  vi.stubGlobal("fetch",fetcher);
  let saved:unknown;
  const resume=async()=>{
    const fresh=structuredClone(input);
    journalFor(fresh,1,saved,async state=>{saved=structuredClone(state);});
    return clarifyPacketPlan(fresh,plan,new AbortController().signal,async()=>{});
  };
  await expect(resume()).rejects.toMatchObject({code:"quota"});
  expect(saved).toMatchObject({dependency:{entryId:"p"}});
  expect(saveValidatedBookkeeperAnswer).not.toHaveBeenCalled();
  expect((await resume()).packetClarifications?.[0].outcome).toBe("answered");
  expect(fetcher).toHaveBeenCalledTimes(3);
  expect(saveValidatedBookkeeperAnswer).toHaveBeenCalledWith(expect.anything(),expect.objectContaining({
    answerExecutionId:JSON.parse(fetcher.mock.calls[0][1].body).executionId,
    reviewExecutionId:JSON.parse(fetcher.mock.calls[2][1].body).executionId,
  }));
});
