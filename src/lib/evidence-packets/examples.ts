import { evidenceDigest, packetContentDigest, sourceSetDigest, type EvidencePacket, type OriginalSource } from "./contracts";

/** Fictional contract examples only; these are not candidate portfolio claims. */
export function packetExample(kind:"rich"|"sparse"|"ai-assisted"|"experience"="rich") {
  const entryId="fictional-"+kind;
  const text=kind==="sparse"?"An unfinished route-planning prototype; no completed behavior is confirmed."
    :kind==="experience"?"The analyst maintained an existing estimator. The candidate reports an approximate 12% cumulative runtime reduction; this is a retrospective estimate, not a comparable benchmark."
    :kind==="ai-assisted"?"The candidate specified failure cases and reviewed AI-generated retry changes. The candidate ran six local regression scenarios covering timeouts; these were not production incidents."
    :"A dispatch simulator tracks prior device states in a lookup map to log only state changes. Local checks exercised eight boundary scenarios; no deployed usage was measured.";
  const original:OriginalSource={id:entryId+":context",entryId,snapshotId:"fictional-source-v1",field:"context",text};
  const sources=[{id:original.id,entryId,snapshotId:original.snapshotId,field:original.field,digest:evidenceDigest(text)}];
  const sparse=kind==="sparse";
  const fact={id:"f1",text,eligibility:sparse?"unverified" as const:"current" as const,basis:"source_statement" as const,evidenceIds:["e1"],supersedes:[],qualifications:sparse?["Completed behavior is unconfirmed."]:kind==="experience"?["Retrospective candidate estimate; not a benchmark."]:kind==="ai-assisted"?["AI-generated implementation; candidate specified, reviewed and executed local checks."]:["Local simulator checks; no deployed usage."]};
  const p:EvidencePacket={policy:"prepared-evidence@1",id:entryId+":packet",revision:1,entry:{id:entryId,kind:kind==="experience"?"experience":"project",label:"Fictional "+kind,metadata:{}},sourceDigest:sourceSetDigest(sources),sources,
    purpose:sparse?[]:["f1"],
    evidence:[{id:"e1",sourceId:original.id,quote:text,eligibility:fact.eligibility,qualifications:fact.qualifications}],facts:[fact],
    metrics:sparse?[]:[{id:"m1",factIds:["f1"],display:kind==="experience"?"~12%":kind==="ai-assisted"?"six local regression scenarios":"eight local boundary scenarios",kind:kind==="experience"?"estimate":"scope",value:kind==="experience"?"12":kind==="ai-assisted"?"6":"8",unit:kind==="experience"?"percent runtime reduction":"scenarios",environment:kind==="experience"?null:"local",method:kind==="experience"?"Candidate retrospective estimate":"Executed scoped checks",baseline:null,limitations:fact.qualifications}],
    accomplishments:sparse?[]:[{id:"a1",title:"Fictional scoped contribution",problem:[],constraints:[],contribution:["f1"],mechanism:kind==="rich"?["f1"]:[],decisions:[],outcomes:["f1"],metricIds:["m1"],competencies:kind==="rich"?[{name:"data-structures",factIds:["f1"]}]:[],lifecycle:[{stage:kind==="experience"?"maintenance":"testing",factIds:["f1"]}],limitations:["f1"]}],
    context:[],coverage:[{sourceId:original.id,disposition:"represented",factIds:["f1"],reason:"Retain all stated behavior and its limitations; sparse status does not establish completed work."}],conflicts:[],gaps:sparse?["Completed implementation, contribution and validation are not established."]:[],
    preparation:{state:"ready",builderExecutionId:"fictional-builder",validation:{executionId:"fictional-independent-validator",sourceDigest:sourceSetDigest(sources),contentDigest:"0".repeat(64),support:true,coverage:true,ownership:true,metrics:true,conflicts:true}}};
  const originals=[original];
  if(kind==="rich"){
    const extra={id:entryId+":architecture",entryId,snapshotId:"fictional-source-v1",field:"architecture",text:"The candidate authored the simulator components and a shared monitoring interface. Rendering and log storage are separate from threshold evaluation."};
    originals.push(extra);p.sources.push({id:extra.id,entryId,snapshotId:extra.snapshotId,field:extra.field,digest:evidenceDigest(extra.text)});
    p.evidence.push({id:"e2",sourceId:extra.id,quote:extra.text,eligibility:"current",qualifications:[]});
    p.facts.push({id:"f2",text:extra.text,eligibility:"current",basis:"source_statement",evidenceIds:["e2"],qualifications:[],supersedes:[]});
    p.coverage.push({sourceId:extra.id,disposition:"represented",factIds:["f2"],reason:"Preserve distinct contribution and component-boundary evidence."});
    p.accomplishments[0].contribution=["f2"];p.accomplishments[0].mechanism=["f1","f2"];
    p.context=[{text:"Rendering and log storage are separate responsibilities from threshold evaluation.",factIds:["f2"]}];
    p.sourceDigest=sourceSetDigest(p.sources);p.preparation.validation!.sourceDigest=p.sourceDigest;
  }
  p.preparation.validation!.contentDigest=packetContentDigest(p);
  return {packet:p,originals};
}
