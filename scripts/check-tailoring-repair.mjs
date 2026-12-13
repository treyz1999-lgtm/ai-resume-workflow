// Dependency-free checks runnable on the host. Does not call Docker, a model,
// the app database, or any external service.
import assert from 'node:assert/strict';
import {encodePromptData,decodePromptData} from '../src/lib/tailoring/prompt-data.ts';
import {isCorrectableFitFailure,correctionFailureFeedback} from '../src/lib/tailoring/recovery.ts';
const passage='Current fictional evidence: implemented transactions and verified conflicting updates. '.repeat(100);
const input=JSON.parse(JSON.stringify({kb:{projects:[{id:'p1',context:passage}]},faang:{sources:[{id:'p1:context',text:passage}]},prior:{quote:passage},nullFact:null,short:'short',other:'different'}));
const encoded=encodePromptData(input);
assert.deepEqual(decodePromptData(encoded),input);
assert.equal(encoded.duplicateTextReferences.length,2);
assert.ok(JSON.stringify(encoded).length<JSON.stringify(input).length/2);
assert.deepEqual(input.kb.projects[0].context,passage);
const unusual=JSON.parse('{"__proto__":{"value":"safe"},"constructor":"own","a.b":"literal"}');
unusual['a.b']=passage;unusual.__proto__.value=passage;
assert.deepEqual(decodePromptData(encodePromptData(unusual)),unusual);
assert.equal({}.value,undefined);
assert.throws(()=>decodePromptData({...encoded,duplicateTextReferences:[{path:['missing'],sameTextAs:['kb','projects',0,'context']}]}),/Invalid/);
for(const text of ['The rendered document must fit one page.','The LaTeX document overflows its layout. Shorten the content before retrying.','Document text extends outside the printable page.'])assert.ok(isCorrectableFitFailure(new Error(text)));
for(const text of ['Compiler unavailable','Connection disconnected','The renderer did not return the requested documents.'])assert.equal(isCorrectableFitFailure(new Error(text)),false);
const interrupted=correctionFailureFeedback(new Error('Unsupported source [p1]'),new Error('Transport disconnected'));
assert.match(interrupted.message,/Unsupported source \[p1\]/);assert.match(interrupted.message,/Transport disconnected/);
console.log('PASS: lossless evidence round-trip, duplicate reduction, literal/prototype-safe paths, invalid references, fit classification, retained correction feedback. No model or database calls.');
