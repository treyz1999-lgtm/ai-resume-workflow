import {expect,it} from "vitest";
import {diagnostic,failureCode,queueLabel,retryConnection,type Hold} from "./status";
const row={status:"QUEUED",stage:"Waiting for usage reset"};
const hold:Hold={reason:"reserve",remaining:10,resetAt:null,nextCheck:10000};
it("keeps operator controls distinct from account holds",()=>{
  expect(queueLabel(row,true,hold)).toBe("Manually paused");
  expect(queueLabel(row,false,hold)).toBe("Waiting for usage reset");
  expect(queueLabel(row,false,{...hold,reason:"auth"})).toBe("Reconnect ChatGPT");
  expect(queueLabel(row,false,{...hold,reason:"unknown"})).toBe("Waiting for connection");
  expect(queueLabel(row,false,null)).toBe("Resuming");
  expect(queueLabel({status:"CANCELLED"},true,hold)).toBe("Cancelled");
  expect(queueLabel({status:"PENDING"},false,hold)).toBe("Completed");
});
it("bounds disconnect retries and preserves structured failure classification",()=>{
  const socket=new Error("interrupted correction",{cause:Object.assign(Error(),{code:"ECONNRESET"})});
  expect(retryConnection(socket,0,500)?.retryAt.getTime()).toBe(15500);
  expect(retryConnection(socket,1,500)?.retryAt.getTime()).toBe(60500);
  expect(retryConnection(socket,2)).toBeNull();
  for(const code of ["auth","context","quota","usage-unavailable","cancelled","provider","invalid-result","model-unavailable"]){
    expect(retryConnection(Object.assign(Error(),{code}),0)).toBeNull();
  }
  expect(diagnostic(failureCode(Object.assign(Error(),{code:"auth"})))).toMatch(/Reconnect ChatGPT/);
  expect(retryConnection(Error("Unsupported claim"),0)).toBeNull();
});
