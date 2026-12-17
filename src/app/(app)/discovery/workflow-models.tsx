"use client";

import {useEffect,useState} from "react";
import {Button} from "@/components/ui/button";
import {Select} from "@/components/ui/select";
import type {ConnectionView} from "@/lib/execution/contracts";
import type {DiscoveryConfig} from "@/lib/discovery/contracts";

export function WorkflowModels({config,change}:{config:DiscoveryConfig;change:(patch:Partial<DiscoveryConfig>)=>void}){
  const [revision,refresh]=useState(0);
  const [catalog,setCatalog]=useState<ConnectionView["models"]>();
  const [error,setError]=useState("");
  useEffect(()=>{
    const controller=new AbortController();
    async function load(){
      const response=await fetch("/api/execution/connection",{cache:"no-store",signal:controller.signal});
      if(!response.ok)throw Error();
      const view:ConnectionView=await response.json();
      if(controller.signal.aborted)return;
      if(!view.connected || !view.models.length){
        setError(view.connected?"No models returned. Refresh to retry.":"Connect ChatGPT in Connections to load models.");
        return;
      }
      setCatalog(view.models);
    }
    void load().catch(()=>{if(!controller.signal.aborted)setError("Unable to refresh models. Saved choices are unchanged.");});
    return ()=>controller.abort();
  },[revision]);
  const settings=config.provider==="codex"?["Discovery","Tailoring","Bookkeeper"] as const:["Bookkeeper"] as const;
  return <fieldset className="grid gap-3 rounded-panel border border-line p-4">
    <legend className="px-1 font-medium">Workflow models · ChatGPT</legend>
    <p className="text-sm text-muted">Choices apply to new runs. Active runs keep their selections across retries. Bookkeeper handles packet preparation and clarification.</p>
    <div><Button type="button" variant="secondary" disabled={!catalog && !error} onClick={()=>{setCatalog(undefined);setError("");refresh(n=>n+1);}}>Refresh models</Button></div>
    {error && <p className="text-sm text-warning">{error}</p>}
    {settings.map(name=>{
      const choice=name==="Discovery"?config:name==="Tailoring"?config.tailoring??{model:config.model}:config.bookkeeper;
      const selected=choice?.model;
      const effort=choice?.effort;
      const model=catalog?.find(item=>selected ? item.id===selected : item.isDefault);
      const missing=catalog && !!choice && !model;
      const unsupported=!!model && !!effort && !model.efforts?.includes(effort);
      function update(value:{model:string;effort?:string}){
        if(name==="Discovery")change({...value,tailoring:config.tailoring??{model:config.model}});
        else if(name==="Tailoring")change({tailoring:value});
        else change({bookkeeper:value});
      }
      return <div key={name} className="grid gap-3 sm:grid-cols-2">
        <Select label={name+" model"} disabled={!catalog} value={selected??"__legacy"} onChange={event=>update({model:event.target.value,effort:undefined})}>
          {!choice && <option value="__legacy" disabled>Existing packet and clarification defaults</option>}
          <option value="">Account default {catalog?.find(item=>item.isDefault)?.name}</option>
          {selected && !model && <option value={selected}>{selected}</option>}
          {catalog?.map(item=><option key={item.id} value={item.id}>{item.name}</option>)}
        </Select>
        <Select label={name+" reasoning effort"} disabled={!choice || !model?.efforts?.length} value={effort??""} onChange={event=>update({model:selected??"",effort:event.target.value || undefined})}>
          <option value="">Model default {choice && model?.defaultEffort}</option>
          {effort && !model?.efforts?.includes(effort) && <option value={effort}>{effort}</option>}
          {model?.efforts?.map(value=><option key={value} value={value}>{value}</option>)}
        </Select>
        {(missing || unsupported) && <p className="text-warning sm:col-span-2" role="alert">{name} selection unavailable. Choose a supported model and effort. No replacement will be made automatically.</p>}
      </div>;
    })}
  </fieldset>;
}
