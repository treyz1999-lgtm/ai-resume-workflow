import {expect,it} from "vitest";
import {decodePromptData,encodePromptData} from "./prompt-data";
import {taskPrompt,instructions} from "./tasks";
import {FAANG_GUIDANCE_DIGEST} from "./faang-contracts";

it("retains every original source passage while deduplicating repeated frozen evidence",()=>{
  const text="Fictional original evidence, including exact punctuation and 16 scoped test cases. ".repeat(100);
  const value={kb:{details:[{context:text}]},faang:{guidanceDigest:FAANG_GUIDANCE_DIGEST,input:{sources:[{id:"p1:context",text}]}},quote:text,empty:null};
  const encoded=encodePromptData(value);
  expect(decodePromptData(encoded)).toEqual(value);
  expect(encoded.duplicateTextReferences).toHaveLength(2);
  expect(JSON.stringify(encoded).length).toBeLessThan(JSON.stringify(value).length/2);
  const prompt=taskPrompt("compose",value,"faang");
  expect(prompt).toContain(text);
  expect(prompt).toContain("Resolve every such reference");
});

it("keeps V5 serialization unchanged and never relies on prior turns for V6 originals",()=>{
  const data={kb:"Fictional evidence",jd:"Fictional posting"};
  expect(taskPrompt("plan",data,"v5")).toBe(instructions.plan+"\n\n"+JSON.stringify(data));
  const prompt=taskPrompt("compose",data,"faang");
  expect(decodePromptData(JSON.parse(prompt.slice(prompt.lastIndexOf("\n\n")+2)))).toEqual(data);
});

it("handles literal keys safely and rejects invalid reference targets",()=>{
  const value=JSON.parse('{"__proto__":{"literal":"safe"},"a.b":"unchanged"}');
  value["a.b"]=value.__proto__.literal="Fictional ".repeat(100);
  expect(decodePromptData(encodePromptData(value))).toEqual(value);
  expect(Object.hasOwn(Object.prototype,"literal")).toBe(false);
  expect(()=>decodePromptData({format:"v6-lossless-references@1",data:{a:null},duplicateTextReferences:[{path:["a"],sameTextAs:["missing"]}]})).toThrow("Invalid");
});
