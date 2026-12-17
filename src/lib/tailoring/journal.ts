import { randomUUID } from "node:crypto";
import { evidenceDigest } from "../evidence-packets/contracts";
import type { FrozenInput } from "./contracts";

type Journal = {
  generation:number;
  composed?:boolean;
  spaceReviewed?:boolean;
  dependency?:{key:string; entryId:string; question:string; factIds:string[]};
  calls:Record<string,{result:unknown; executionId?:string}>;
};
const journals=new WeakMap<FrozenInput, {state:Journal; persist:()=>Promise<void>}>();

export function journalFor(input:FrozenInput,generation:number,stored:unknown,save:(j:Journal)=>Promise<void>){
  const prior=stored as Journal|null;
  const state:Journal=prior?.generation===generation ? prior : {generation,calls:{}};
  journals.set(input,{state,persist:()=>save(state)});
  return state;
}

export async function pendingQuestion(input:FrozenInput,question:{entryId:string;question:string;factIds:string[]}){
  const journal=journals.get(input);
  if(!journal)return;
  const key=evidenceDigest(question);
  if(journal.state.dependency?.key===key)return;
  journal.state.dependency={...question,key};
  await journal.persist();
}

export function receiptId(input:FrozenInput,task:string,data:unknown){
  return journals.get(input)?.state.calls[evidenceDigest({task,data})]?.executionId ?? randomUUID();
}

// Only replay a successful response from this generation and this exact input.
// The caller still performs its normal schema, citation and evidence checks.
export async function checkpointedCall(input:FrozenInput,task:string,data:unknown,execute:()=>Promise<unknown>,executionId?:string){
  const journal=journals.get(input);
  if(!journal)return execute();
  const key=evidenceDigest({task,data});
  const cached=journal.state.calls[key];
  if(cached)return cached.result;
  const result=await execute();
  journal.state.calls[key]={result,...(executionId?{executionId}:{})};
  await journal.persist();
  return result;
}
