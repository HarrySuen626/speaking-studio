import vm from 'node:vm';
import fs from 'node:fs';
import assert from 'node:assert/strict';
const ids={}, posted=[];
const el=id=>ids[id]??={children:[],append(...x){this.children.push(...x)},replaceChildren(){this.children=[]}};
const v=vm.createContext({document:{getElementById:el,createElement:()=>el(Symbol())},window:{addEventListener(){}},clearTimeout() {},fetch:()=>new Promise(()=>{}),crypto:{randomUUID:()=>''+posted.length},posted});
const run=s=>vm.runInContext(s,v);
run(fs.readFileSync(new URL('./public/app.js',import.meta.url),'utf8'));
run('active=ready=targetedOn=true;events={readyState:"open",send:m=>posted.push(JSON.parse(m))};renderWords({words:[{word:"first",score:91},{word:"rhythm",score:43},{word:"third",score:73}]});feedResult({words:[{word:"rhythm",score:43,error:0}]})');
assert.deepEqual(el('words').children.map(e=>e.className),['word word-good','word word-weak','word word-fair']);
assert.equal(run('drill.phase'),'coaching');
function phrase(s){run('onCoachTranscript({delta:'+JSON.stringify(s)+'})')}
function attempt(score,target='rhythm',mode='target'){
 const sample={mode,target,words:[{word:target,score,error:0,phonemes:[{phoneme:'dh',heard:'d',score:72,expectedStress:false,detectedStress:false},{phoneme:'ah',heard:'ih',score:65}]}]};
 run('drill.armed=false;drill.phase="measuring";assessTarget('+JSON.stringify(sample)+',drill)');
}
phrase('Your turn to');assert.equal(run('drill.armed'),false);
phrase(' practice.');assert.equal(run('drill.phase'),'listening');
attempt(61);assert.equal(run('drill.phase'),'coaching');
for (const score of [58,72,86]){phrase('Your turn to practice.');assert.equal(run('drill.armed'),true);attempt(score);assert.equal(run('drill.word'),'rhythm');}
assert.equal(el('drill-history').textContent,'Attempts: 61 → 58 → 72 → 86 / 100');
assert.equal(run('ipa("dh")'),'ð');
assert.equal(run('ipa("ah")'),'ə / ʌ');
assert.equal(el('drill-phones').children[1].children[0].children[0].textContent,'/ð/ → /d/');
phrase('Your turn to practice.');attempt(100,'unrelated');assert.equal(run('drill.word'),'rhythm');assert.equal(run('drill.armed'),false);assert.equal(run('drill.attempts.length'),4);
phrase('Your turn to practice.');attempt(99,'rhythm','free');assert.equal(run('drill.word'),'rhythm');assert.equal(run('drill.attempts.length'),4);
phrase('Practice com');assert.equal(run('drill.word'),'rhythm');
phrase('plete.');assert.equal(run('drill'),null);
run('nextDrillAt=0;feedResult({words:[{word:"happy",score:45,error:0}]});$("drill-skip").onclick()');assert.equal(run('drill'),null);
const gateway=fs.readFileSync(new URL('./public-gateway/gateway.mjs',import.meta.url),'utf8');
assert.match(gateway,/h\['X-Studio-Target'\]=t/);
assert.match(gateway,/req\.headers\['x-studio-target'\]/);
assert.match(gateway,/limit\('assess',20,60000\)/);
console.log('Mock word rendering, 4 same-word attempts, IPA, errors retaining target, finish cue, skip, and gateway contract passed');
