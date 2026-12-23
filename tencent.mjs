import {createHmac,randomUUID,randomInt} from 'node:crypto';
import WebSocket from 'ws';
import {HttpsProxyAgent} from 'https-proxy-agent';
import {readFileSync,writeFileSync,renameSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
const usageFile=fileURLToPath(new URL('./tencent-trial-usage.json',import.meta.url)), limit=100;
export function usage(){try{const x=JSON.parse(readFileSync(usageFile,'utf8'));if(!Number.isSafeInteger(x.attempts)||x.attempts<0)throw Error('Invalid quota state');return x.attempts;}catch(e){if(e.code==='ENOENT')return 0;throw e;}}
function reserve(){let n=usage();if(n>=limit)throw Error('Local Tencent trial limit reached (100 requests); ask to extend it.');writeFileSync(usageFile+'.tmp',JSON.stringify({attempts:n+1}),'utf8');renameSync(usageFile+'.tmp',usageFile);}
export function quota(){return {used:usage(),limit};}
export const validTarget = word => typeof word==="string" && /^[A-Za-z]{2,28}(?:['-][A-Za-z]{1,10})?$/.test(word) && word.length<=32;
export function signedUrl({appid,secretid,secretkey}, now=Math.floor(Date.now()/1000), nonce=randomInt(1,999999999), voice=randomUUID(), target=null){
 if(target!==null&&!validTarget(target))throw Error("Invalid target word");
 const host='soe.cloud.tencent.com/soe/api/'+appid, p={eval_mode:3,expired:now+300,nonce,rec_mode:1,score_coeff:3,secretid,sentence_info_enabled:1,server_engine_type:'16k_en',timestamp:now,voice_format:1,voice_id:voice};
 if(target){p.eval_mode=4;p.ref_text=target;}
 const ordered=Object.entries(p).sort(([a],[b])=>a.localeCompare(b,'en')), raw=ordered.map(([k,v])=>k+'='+v).join('&');
 const sign=createHmac('sha1',secretkey).update(host+'?'+raw).digest('base64');
 return 'wss://'+host+'?'+ordered.map(([k,v])=>encodeURIComponent(k)+'='+encodeURIComponent(v)).join('&')+'&signature='+encodeURIComponent(sign);
}
const score=(n,scale=1)=>typeof n==='number'&&Number.isFinite(n)&&n>=0&&n<=100/scale?Math.round(n*scale*10)/10:null;
export function normalizeTencent(results,target=null){
 const summary=results.filter(x=>x.SentenceId===-1).at(-1), base=summary||results.at(-1)||{};
 const wordsRaw=summary?.Words?.length?summary.Words:results.filter(x=>x.SentenceId!==-1).flatMap(x=>x.Words||[]);
 const all=wordsRaw.length?wordsRaw:(base.Words||[]);
 const words=all.filter(w=>(w.Word||w.ReferenceWord)&&(w.Word||w.ReferenceWord)!=='*').map(w=>({word:w.Word||w.ReferenceWord,score:score(w.PronAccuracy),error:w.MatchTag??w.Tag??null,phonemes:(w.PhoneInfos||w.PhoneInfo||[]).filter(p=>p.Phone||p.ReferencePhone).map(p=>({phoneme:p.ReferencePhone||null,heard:p.Phone||null,score:score(p.PronAccuracy,target?100:1),match:p.MatchTag??null,expectedStress:typeof p.Stress==='boolean'?p.Stress:null,detectedStress:typeof p.DetectedStress==='boolean'?p.DetectedStress:null}))}));
 let accuracy=score(base.PronAccuracy,target?100:1),fluency=score(base.PronFluency,100);
 if(accuracy===null||!words.length)throw Error('Tencent returned no reliable sentence-level result; retry with a longer utterance.');
 return {provider:'Tencent SOE',mode:target?'target':'free',target,text:words.map(w=>w.word).join(' '),confidence:null,accuracy,fluency,prosody:null,words,quota:quota()};
}
export async function assessTencent(wav,credentials,target=null){
 if(target!==null&&!validTarget(target))throw Error("Invalid target word");
 reserve();return await new Promise((resolve,reject)=>{
 let ws,handshake=false,closed=false,results=[],timer;
 const finish=(error,value)=>{if(closed)return;closed=true;clearTimeout(timer);try{ws?.close()}catch{};if(error)reject(Error(error));else resolve(value)};
 timer=setTimeout(()=>finish('Tencent assessment timed out'),22000);
 try{ws=new WebSocket(signedUrl(credentials,undefined,undefined,undefined,target),{...(process.env.TENCENT_PROXY?{agent:new HttpsProxyAgent(process.env.TENCENT_PROXY)}:{}),handshakeTimeout:10000})}catch{finish('Tencent connection could not start');return}
 ws.addEventListener('error',()=>finish('Tencent WebSocket connection failed (check credentials and network)'));
 ws.addEventListener('close',()=>finish('Tencent closed before final assessment'));
 ws.addEventListener('message',async ev=>{try{
 const data=typeof ev.data==='string'?ev.data:await ev.data.text();const m=JSON.parse(data);
 if(m.code!==0)return finish('Tencent API error '+m.code);
 if(!handshake){handshake=true;ws.send(wav);ws.send(JSON.stringify({type:'end'}));}
 if(m.result){let r=m.result;if(typeof r==='string'){try{r=JSON.parse(r)}catch{return finish('Tencent returned an unsupported result format')}};if(Array.isArray(r))results.push(...r);else results.push(r);}
 if(m.final===1)try{finish(null,normalizeTencent(results,target))}catch(e){finish(e.message)}
 }catch{finish('Invalid Tencent response')}})
 });
}
