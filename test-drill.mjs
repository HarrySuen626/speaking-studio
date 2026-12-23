import vm from 'node:vm';
import fs from 'node:fs';
import assert from 'node:assert/strict';
const timers=[], posted=[], ids={};
const el=id=>ids[id]??={children:[], append(x){this.children.push(x)},replaceChildren(){this.children=[]}};
const v=vm.createContext({document:{getElementById:el,createElement:()=>({})},window:{addEventListener(){}},fetch:()=>new Promise(()=>{}),crypto:{randomUUID:()=>''+posted.length},setTimeout:(fn,ms)=>(timers.push([fn,ms]),timers.length),clearTimeout:n=>{if(n&&timers[n-1])timers[n-1][0]=null},posted});
const run=s=>vm.runInContext(s,v);
run(fs.readFileSync(new URL('./public/app.js',import.meta.url),'utf8'));
run('active=ready=targetedOn=true;events={readyState:"open",send:m=>posted.push(JSON.parse(m))};renderWords({words:[{word:"first",score:91},{word:"happy",score:43},{word:"third",score:73}]});feedResult({words:[{word:"happy",score:43,error:0}]})');
assert.deepEqual(el('words').children.map(e=>e.className),['word word-good','word word-weak','word word-fair']);
assert.equal(run('drill.armed'),false);
run('onDrillAcknowledged("stale")');assert(!timers.some(t=>t[1]===1350));
function coachAcknowledges(){
 run('onDrillAcknowledged(drill.waitFor)');assert.equal(run('drill.armed'),false);
 timers.findLast(t=>t[1]===1350)[0]();assert.equal(run('drill.armed'),true);
}
function attempt(score,mode='target'){
 run('drill.armed=false;assessTarget('+JSON.stringify({mode,target:'happy',words:[{word:'happy',score,error:0,phonemes:[{phoneme:'hh',heard:'hh',score:91}]}]})+',drill)');
}
coachAcknowledges();attempt(68);coachAcknowledges();attempt(86);
assert.equal(run('drill'),null);assert(posted.some(x=>x.content.includes('68 → 86')));
run('nextDrillAt=0;feedResult({words:[{word:"happy",score:45,error:0}]});$("drill-skip").onclick()');assert.equal(run('drill'),null);
run('nextDrillAt=0;feedResult({words:[{word:"happy",score:45,error:0}]})');coachAcknowledges();attempt(68,'free');assert.equal(run('drill'),null);
console.log('Mock word rendering, acknowledgment gating, same-mode comparison and skip passed');\n