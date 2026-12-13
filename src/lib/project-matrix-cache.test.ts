import { mkdtemp, readdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, it } from "vitest";
import { matrixPartCache } from "../../worker/project-matrix-cache";
import { MATRIX_POLICY_VERSION, type MatrixInput, type ProjectMatrix } from "./project-matrix-contracts";

it("resumes only validated results with the exact source input and model", async () => {
  const root=await mkdtemp(join(tmpdir(),"matrix-cache-"));
  try {
    const input:MatrixInput={policyVersion:MATRIX_POLICY_VERSION,projects:[{id:"fixture",name:"Fixture",link:"",skills:[]}],sources:[{id:"s1",projectId:"fixture",origin:"kb",field:"context",text:"Built an API."}]};
    const matrix:ProjectMatrix={projects:[{projectId:"fixture",accomplishments:[],gaps:["Sparse fictional evidence."]}]};
    const cache=matrixPartCache("fictional-model",root);
    await cache.save(input,matrix);expect(await cache.load(input)).toEqual(matrix);
    expect(await matrixPartCache("different-model",root).load(input)).toBeNull();
    const changed=structuredClone(input);changed.sources[0].text="Different evidence.";
    expect(await cache.load(changed)).toBeNull();
    const file=(await readdir(root)).find(name=>name.endsWith(".json"))!;
    await writeFile(join(root,file),JSON.stringify({projects:[]}));
    expect(await cache.load(input)).toBeNull();
    await expect(cache.save(input,{projects:[]})).rejects.toThrow("every supplied project");
  }finally{await rm(root,{recursive:true,force:true});}
});
