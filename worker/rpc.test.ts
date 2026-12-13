import {EventEmitter} from 'node:events';
import {PassThrough} from 'node:stream';
import type {ChildProcessWithoutNullStreams} from 'node:child_process';
import {expect,it} from 'vitest';
import {StdioRpc} from './rpc';
function setup(){const child=Object.assign(new EventEmitter(),{stdout:new PassThrough(),stdin:new PassThrough(),stderr:new PassThrough(),kill:()=>true});return {child,rpc:new StdioRpc(child as unknown as ChildProcessWithoutNullStreams,1000)};}
it('accepts a bounded large echoed turn and subsequent response',async()=>{const {child,rpc}=setup();const pending=rpc.request('turn/start');child.stdout.write(JSON.stringify({method:'turn/started',params:{input:'x'.repeat(2_100_000)}})+'\n'+JSON.stringify({id:1,result:{ok:true}})+'\n');await expect(pending).resolves.toEqual({ok:true});rpc.close();});
it('limits individual frames rather than coalesced notifications',async()=>{const {child,rpc}=setup();const pending=rpc.request('turn/start');const event=JSON.stringify({method:'event',params:{text:'x'.repeat(4_100_000)}})+'\n';child.stdout.write(event+event+JSON.stringify({id:1,result:true})+'\n');await expect(pending).resolves.toBe(true);rpc.close();});
it('rejects an oversized complete or incomplete frame',async()=>{for(const suffix of ['','\n']){const {child,rpc}=setup();const pending=rpc.request('turn/start');const assertion=expect(pending).rejects.toMatchObject({code:'transport'});child.stdout.write(JSON.stringify({method:'event',params:{text:'x'.repeat(8_000_001)}})+suffix);await assertion;rpc.close();}});

it('decodes multibyte UTF-8 split across chunks',async()=>{const {child,rpc}=setup();const pending=rpc.request('fixture');const bytes=Buffer.from(JSON.stringify({id:1,result:'é'})+'\n');const split=bytes.indexOf(Buffer.from('é'))+1;child.stdout.write(bytes.subarray(0,split));child.stdout.write(bytes.subarray(split));await expect(pending).resolves.toBe('é');rpc.close();});
