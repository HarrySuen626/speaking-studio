import assert from 'node:assert/strict';import {signedUrl,normalizeTencent} from './tencent.mjs';let u=new URL(signedUrl({appid:'12345',secretid:'abc123',secretkey:'xyz123'},1700000000,123,'abc'));assert.equal(u.hostname,'soe.cloud.tencent.com');assert.equal(u.searchParams.get('eval_mode'),'3');assert.equal(u.searchParams.get('rec_mode'),'1');assert.ok(u.searchParams.get('signature'));let r=normalizeTencent([{SentenceId:-1,PronAccuracy:65,PronFluency:0.82,Words:[{Word:'float',PronAccuracy:45,PhoneInfos:[{Phone:'l',ReferencePhone:'l',PronAccuracy:24}]}]}]);assert.equal(r.accuracy,65);assert.equal(r.fluency,82);assert.equal(r.words[0].phonemes[0].score,24);assert.equal(r.prosody,null);console.log('Mock Tencent signing and acoustic normalization passed');const credentials={appid:'12345',secretid:'test-id',secretkey:'dummy'};
const targeted=new URL(signedUrl(credentials,1700000000,123,'abc','happy'));
assert.equal(targeted.searchParams.get('eval_mode'),'4');assert.equal(targeted.searchParams.get('ref_text'),'happy');
assert.throws(()=>signedUrl(credentials,1700000000,123,'abc','a&invalid'));
const target=normalizeTencent([{SentenceId:-1,PronAccuracy:.806,PronFluency:.92,Words:[{Word:'happy',PronAccuracy:79.6,MatchTag:0,PhoneInfos:[{Phone:'h',ReferencePhone:'hh',PronAccuracy:.85,Stress:true,DetectedStress:false,MatchTag:1}]}]}],'happy');
assert.equal(target.mode,'target');assert.equal(target.target,'happy');assert.equal(target.accuracy,80.6);assert.equal(target.words[0].score,79.6);
assert.deepEqual(target.words[0].phonemes[0],{phoneme:'hh',heard:'h',score:85,match:1,expectedStress:true,detectedStress:false});
console.log('Mock Tencent target normalization passed');


const fs = await import('node:fs');
const vm = await import('node:vm');
let attempts=99;
const sandbox=vm.createContext({URL,JSON,Number,Math,fileURLToPath:()=>'',readFileSync:()=>JSON.stringify({attempts}),writeFileSync:(_,text)=>{attempts=JSON.parse(text).attempts},renameSync(){}});
const source=fs.readFileSync(new URL('./tencent.mjs',import.meta.url),'utf8').replace(/^import .*$/gm,'').replace(/\bexport /g,'').replace('import.meta.url','"file:///test.mjs"');
vm.runInContext(source+'; reserve(); reserve();',sandbox);
assert.equal(attempts,101);assert.equal(vm.runInContext('quota().limit',sandbox),null);
console.log('Mock Tencent request counter crosses 100 without capping; production quota untouched');
