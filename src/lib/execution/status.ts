import type {Prisma} from "@/generated/prisma/client";
import {quotaKey,resumeStage,waitStage} from "./recovery";

export const connectionStage="Waiting for connection";
export const retries=[15_000,60_000] as const;
const transportCodes=new Set(["transport","ECONNREFUSED","ECONNRESET","ETIMEDOUT","EPIPE","EAI_AGAIN","UND_ERR_SOCKET","UND_ERR_CONNECT_TIMEOUT","UND_ERR_HEADERS_TIMEOUT","UND_ERR_BODY_TIMEOUT"]);

export function failureCode(error:unknown){
  for(let i=0;i<5 && error instanceof Error;i++,error=error.cause){
    if(error.name==="TimeoutError")return "transport";
    const code="code" in error ? error.code : undefined;
    if(typeof code==="string"){
      if(transportCodes.has(code))return "transport";
      if(["section-timeout","auth","context","model-unavailable","cancelled","invalid-result","quota","usage-unavailable"].includes(code))return code;
    }
    if("kind" in error){
      if(error.kind==="auth")return "provider-auth";
      if(error.kind==="too-long")return "context";
      if(error.kind==="unreachable"||error.kind==="timeout")return "transport";
    }
  }
  return null;
}

export function retryConnection(error:unknown,disconnects:number,now=Date.now()){
  const delay=retries[disconnects];
  if(failureCode(error)!=="transport" || !delay)return null;
  return {disconnects:disconnects+1,retryAt:new Date(now+delay),status:"QUEUED",owner:null,leaseUntil:null};
}
export function diagnostic(code:unknown){
  switch(code){
    case "provider-auth":return "Check credentials in AI provider settings before retrying.";
    case "auth":return "Reconnect ChatGPT in Settings → Connections, then retry.";
    case "context":return "Model context exceeded. The input was preserved. Review its size or start a new run with a larger context.";
    case "section-timeout":return "Bookkeeper reached the section time limit. Completed sections are saved. Retry to resume.";
    case "transport":return "Connection lost after 2 automatic retries. Check the worker and retry.";
    default:return null;
  }
}

export type Hold={reason:"reserve"|"quota"|"auth"|"unknown";remaining:number|null;resetAt:number|null;nextCheck:number|null};
export async function loadHold(db:Prisma.TransactionClient):Promise<Hold|null>{
  const row=await db.setting.findUnique({where:{key:quotaKey}});
  if(!row)return null;
  const unknown:Hold={reason:"unknown",remaining:null,resetAt:null,nextCheck:null};
  try{
    const data=JSON.parse(row.value);
    if(data.reason==="ready")return null;
    if(!["reserve","quota","auth","unknown"].includes(data.reason))return unknown;
    const time=(x:unknown)=>typeof x==="number"&&x>0&&x<8640000000000000?x:null;
    return {reason:data.reason,remaining:typeof data.remaining==="number"&&data.remaining>=0&&data.remaining<=100?data.remaining:null,
      resetAt:time(data.resetAt),nextCheck:time(data.nextCheck)};
  }catch{return unknown;}
}

export function queueLabel(row:{status:string;stage?:string|null;retryAt?:Date|null;disconnects?:number},paused:boolean,hold?:Hold|null){
  if(row.status==="RUNNING")return row.stage==="Resuming"?"Resuming":"Running";
  if(row.status==="FAILED"||row.status==="BLOCKED"||row.status==="INTERRUPTED")return "Failed — requires attention";
  if(row.status==="CANCELLED")return "Cancelled";
  if(row.status!=="QUEUED")return "Completed";
  if(paused)return "Manually paused";
  if(hold)return hold.reason==="auth"?"Reconnect ChatGPT":hold.reason==="unknown"?connectionStage:waitStage;
  if(row.retryAt)return connectionStage+" · retry "+row.disconnects+" of "+retries.length;
  if(row.stage===resumeStage || row.stage===waitStage || row.stage===connectionStage)return "Resuming";
  return "Queued";
}
