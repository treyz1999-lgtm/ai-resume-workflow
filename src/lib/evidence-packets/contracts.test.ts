import {expect,it} from "vitest";
import {createHash} from "node:crypto";
import {packetExample} from "./examples";
import {evidenceDigest,packetContentDigest,validateManifest,validatePacket,PACKET_POLICY} from "./contracts";
import {rebindPacketDraft} from "./rebind-draft";
import {originalMetadata,originalsDigest} from "./sources";

it("reuses identical pilot evidence without carrying its validation into the app revision",()=>{
 const {packet,originals}=packetExample();
 const target=originals.map(source=>({...source,snapshotId:"app-source"}));
 const input={entry:packet.entry,originals:target,sources:originalMetadata(target),sourceDigest:originalsDigest(target),packetId:packet.id,nextRevision:2};
 const draft=rebindPacketDraft(packet,originals,input,"draft-assembly");
 expect(draft.revision).toBe(2);
 expect(draft.preparation).toEqual({state:"draft",builderExecutionId:"draft-assembly",validation:null});
 expect(draft.facts).toEqual(packet.facts);
 const changed=target.map(source=>({...source,text:source.text+" Edited."}));
 expect(()=>rebindPacketDraft(packet,originals,{...input,originals:changed}, "draft-assembly")).toThrow("differs");
});

it.each(["rich","sparse","ai-assisted","experience"] as const)("preserves a %s entry including its limitations",kind=>{
 const {packet,originals}=packetExample(kind);const valid=validatePacket(packet,originals);
 expect(valid).toEqual(packet);
 if(kind==="sparse"){expect(valid.accomplishments).toHaveLength(0);expect(valid.facts[0].eligibility).toBe("unverified");}
 if(kind==="experience"){expect(valid.metrics[0].kind).toBe("estimate");expect(valid.metrics[0].baseline).toBeNull();}
});
it("rejects cross-entry and changed-original evidence rather than accepting a matching phrase elsewhere",()=>{
 const {packet,originals}=packetExample();const foreign=structuredClone(originals);foreign[0].entryId="another-project";
 expect(()=>validatePacket(packet,foreign)).toThrow("source inventory");
 originals[0].text+=" Later source edit.";
 expect(()=>validatePacket(packet,originals)).toThrow("source inventory");
});
it("does not promote planned evidence into a current accomplishment",()=>{
 const {packet,originals}=packetExample();packet.evidence[0].eligibility="planned";
 expect(()=>validatePacket(packet,originals)).toThrow("promotes ineligible");
 packet.facts[0].eligibility="planned";
 expect(()=>validatePacket(packet,originals)).toThrow("ineligible fact");
});
it("requires independent validation, complete source disposition and resolution of material conflicts before ready",()=>{
 for(const defect of ["self-review","coverage","conflict","old-validation"]){
  const {packet,originals}=packetExample();
  if(defect==="self-review")packet.preparation.validation!.executionId=packet.preparation.builderExecutionId;
  if(defect==="coverage")packet.coverage=[];
  if(defect==="conflict")packet.conflicts=[{id:"conflict1",factIds:["f1"],material:true,resolved:false,explanation:"Two incompatible source statements."}];
  if(defect==="old-validation")packet.preparation.validation!.sourceDigest="0".repeat(64);
  packet.preparation.validation!.contentDigest=packetContentDigest(packet);
  expect(()=>validatePacket(packet,originals)).toThrow();
 }
});
it("distinguishes an estimate from a measured improvement and requires metric support",()=>{
 const {packet,originals}=packetExample("experience");packet.metrics[0].kind="improvement";
 expect(()=>validatePacket(packet,originals)).toThrow("baseline");
 packet.metrics[0].kind="estimate";packet.metrics[0].limitations=[];
 expect(()=>validatePacket(packet,originals)).toThrow("limitations");
 packet.metrics[0].limitations=["Estimate"];packet.metrics[0].factIds=["invented-fact"];
 expect(()=>validatePacket(packet,originals)).toThrow("Unknown packet fact");
});
it("pins exactly the supplied ready packet versions and detects later mutation",()=>{
 const {packet,originals}=packetExample();validatePacket(packet,originals);
 const manifest={policy:PACKET_POLICY,id:"bundle1",requestedSourceRevision:"source-set1",profileSnapshotId:"profile1",packets:[{entryId:packet.entry.id,packetId:packet.id,revision:1,digest:evidenceDigest(packet)}]};
 const parents={requestedSourceRevision:"source-set1",profileSnapshotId:"profile1",entries:[{entryId:packet.entry.id,sourceDigest:packet.sourceDigest}]};
 expect(validateManifest(manifest,[packet],parents)).toEqual(manifest);
 expect(()=>validateManifest(manifest,[packet],{...parents,profileSnapshotId:"new-profile"})).toThrow("parents differ");
 packet.facts[0].text="Changed after publication";
 expect(()=>validateManifest(manifest,[packet],parents)).toThrow("changed ready packet");
});
it("requires a new semantic review after same-source fact, ownership, or metric changes",()=>{
 for(const kind of ["fact","ownership","metric"]){
  const {packet,originals}=packetExample("rich");
  if(kind==="fact")packet.facts[0].text="An unsupported production service.";
  if(kind==="ownership")packet.facts[1].text="The candidate authored all inherited code.";
  if(kind==="metric")packet.metrics[0].value="8000";
  expect(()=>validatePacket(packet,originals)).toThrow("sources and content");
 }
});
it("hashes object key order consistently without conflating ordered content",()=>{
 expect(evidenceDigest({b:2,a:1})).toBe(evidenceDigest({a:1,b:2}));
 expect(evidenceDigest([1,2])).not.toBe(evidenceDigest([2,1]));
 expect(evidenceDigest({"é":1,z:2})).toBe(createHash("sha256").update('{"z":2,"é":1}').digest("hex"));
});
