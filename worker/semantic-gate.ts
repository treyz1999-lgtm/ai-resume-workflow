/** One local worker process, one semantic Codex turn across every adapter. */
export class SemanticGate {
 private busy=false;
 private waiting:{signal:AbortSignal;resolve:(release:()=>void)=>void;reject:(e:Error)=>void;abort:()=>void}[]=[];
 acquire(signal:AbortSignal):Promise<()=>void>{
  signal.throwIfAborted();
  if(!this.busy){this.busy=true;return Promise.resolve(this.release());}
  if(this.waiting.length>=16)return Promise.reject(Error("Semantic worker queue is full."));
  return new Promise((resolve,reject)=>{
   const row={signal,resolve,reject,abort:()=>{this.waiting=this.waiting.filter(r=>r!==row);reject(Error("Semantic task cancelled while waiting."));}};
   this.waiting.push(row);signal.addEventListener("abort",row.abort,{once:true});
  });
 }
 private release(){let released=false;return ()=>{if(released)return;released=true;const next=this.waiting.shift();if(next){next.signal.removeEventListener("abort",next.abort);next.resolve(this.release());}else this.busy=false;};}
}
export const semanticGate=new SemanticGate();
