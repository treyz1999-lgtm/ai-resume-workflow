import {expect,it,vi} from "vitest";
import { Pool } from "pg";
import { testDatabaseUrl } from "../../test/db";
import {intervalMs, postgresStore, quotaKey, WorkflowManager} from "../../../worker/workflow-manager";

it("retains the hold across pool restarts and elects one checker at reset",async()=>{
  const options={connectionString:testDatabaseUrl()};
  const first=new Pool(options);
  let now=100;
  const clear='DELETE FROM "Setting" WHERE key=$1';
  try {
    await first.query(clear,[quotaKey]);
    const manager=new WorkflowManager(postgresStore(first),()=>now);
    await expect(manager.admit(async()=>({rateLimits:{primary:{usedPercent:90,resetsAt:30}}}))).rejects.toMatchObject({code:"quota"});
  } finally {await first.end();}
  const pool=new Pool(options);
  try {
    const managers=[1,2,3].map(()=>new WorkflowManager(postgresStore(pool),()=>now));
    const read=vi.fn(async()=>({rateLimits:{primary:{usedPercent:89}}}));
    now+=intervalMs-1;
    expect(await managers[0].poll(read)).toMatchObject({reason:"reserve",remaining:10,resetAt:30000});
    expect(read).not.toHaveBeenCalled();
    now++;
    const results=await Promise.all(managers.map(m=>m.poll(read)));
    expect(results.map(r=>r?.reason)).toEqual(["ready","ready","ready"]);
    expect(read).toHaveBeenCalledTimes(1);
  } finally {await pool.query(clear,[quotaKey]);await pool.end();}
});
