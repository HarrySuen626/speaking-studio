const $=id=>document.getElementById(id);
let pendingFeedback=new Map(),receivedCount=0,utteranceNo=0,feedbackQueue=[],targetedOn=false,drill=null,nextDrillAt=0,drillCount=0,drillTimer,armTimer;
function sendCoach(type,text){const id=send(type,text);if(id)pendingFeedback.set(id,utteranceNo);return id;}
function feedResult(r){
 const n=++utteranceNo;
 sendCoach('session.thinking.append','Free speech assessment #'+n+': '+JSON.stringify((r.words||[]).map(w=>[w.word,w.score])).slice(0,850)+'. Acoustic scores only; no phoneme diagnosis or drill unless explicitly requested.');
 if(!targetedOn||drill||Date.now()<nextDrillAt||drillCount>=3)return;
 const w=(r.words||[]).filter(w=>typeof w.word==='string'&&/^[A-Za-z]{3,28}(?:['-][A-Za-z]{1,10})?$/.test(w.word)&&w.word.length<=32&&Number.isFinite(w.score)&&w.score<60&&(w.error===0||w.error===null||w.error===undefined)).sort((a,b)=>a.score-b.score)[0];
 if(!w)return;
 const id=sendCoach('session.commentary.append','Briefly pause and model '+JSON.stringify(w.word)+' in American English. Ask the learner to say the word once after your model and short pause, or skip. No exact sound diagnosis yet. Wait for target evidence.');
 if(!id)return;
 drill={word:w.word,baseline:null,armed:false,waitFor:id};drillCount++;feedbackQueue=[];record=[];pre=[];
 $('drill').hidden=false;$('drill-record').disabled=false;
 show('drill-state','Practice '+w.word+' · Listen to the model, then say the word once.');
 drillTimer=setTimeout(()=>finishDrill('Practice timed out; return to the original conversation.',true),45000);
}
function finishDrill(message,notify=false){
 if(!drill)return;clearTimeout(drillTimer);clearTimeout(armTimer);drill=null;nextDrillAt=Date.now()+45000;record=[];pre=[];feedbackQueue=[];
 $('drill').hidden=true;show('feedbackState',message);
 if(notify)sendCoach('session.commentary.append',message+' Resume the original topic. Do not infer why practice ended.');
}
function assessTarget(r,d){
 const w=(r.words||[]).filter(w=>String(w.word).toLowerCase()===d.word.toLowerCase())[0];
 if(r.mode!=='target'||r.target!==d.word||!w||!Number.isFinite(w.score)||!w.phonemes?.length||(w.error!=null&&w.error!==0)){
   finishDrill('No reliable isolated-word result; return to the conversation.',true);return;
 }
 const evidence=JSON.stringify({word:d.word,score:w.score,phones:w.phonemes.filter(p=>p.phoneme||p.heard).map(p=>[p.phoneme,p.heard,p.score,p.expectedStress,p.detectedStress,p.match])}).slice(0,880);
 sendCoach('session.thinking.append','Targeted Tencent mode 4 acoustic evidence (expected, heard, score 0–100, expected stress flag, detected stress flag, match tag): '+evidence+'. Scores are estimates; null means missing. A provider stress flag is not a syllable diagnosis. Do not reconstruct omitted data.');
 if(!d.baseline){
   d.baseline=w.score;$('drill-record').disabled=false;show('drill-state','Practice '+d.word+' · First attempt '+Math.round(w.score)+'/100. Listen to the feedback, then say the word once more.');
   d.waitFor=sendCoach('session.commentary.append','Use the isolated-word acoustic evidence just supplied. Explain one supported sound issue (or say no clear issue) and model the word. Ask the learner to say the word once more after your feedback; do not invent stress or a misheard sound.');
 }else{
   const result=d.word+': '+Math.round(d.baseline)+' → '+Math.round(w.score)+' / 100';
   sendCoach('session.commentary.append','Same-word Tencent mode 4 comparison: '+result+'. Briefly describe the measured change without asserting a meaningful difference from a small change; then resume the original topic.');
   finishDrill(result+' · Back to conversation.');
 }
}
function armDrill(d){
 if(!active||!ready||drill!==d||!d||busy||d.armed)return;
 clearTimeout(armTimer);d.waitFor=null;record=[];pre=[];spokenMs=quiet=0;d.armed=true;
 $('drill-record').disabled=true;show('drill-state','Listening for '+d.word+'… Say it once.');
}
function onDrillAcknowledged(id){
 const d=drill;if(!d||d.waitFor!==id)return;
 d.waitFor=null;clearTimeout(armTimer);armTimer=setTimeout(()=>armDrill(d),1350);
}
$('drill-record').onclick=()=>armDrill(drill);
$('drill-skip').onclick=()=>finishDrill('Practice skipped.',true);
function renderWords(r){
 $('words').replaceChildren();
 for(const w of r.words||[]){
  const el=document.createElement('span'), v=Number.isFinite(w.score)?Math.round(w.score):null;
  el.className='word word-'+(v===null?'none':v>=80?'good':v>=65?'fair':'weak');
  el.textContent=w.word+' · '+(v??'—');
  $('words').append(el);
 }
}
let remoteSource,remoteAnalyser,remoteBuffer,lastRemoteVoice=0;let stream,pc,events,ctx,proc,source,silent,active=false,ready=false,assessmentOn=false,record=[],pre=[],quiet=0,spokenMs=0,busy=false,closeTimer,sequence=0;
const show=(id,text)=>$(id).textContent=text;const status=t=>show('state',t);
async function request(url,options={}){let r=await fetch(url,options),v=await r.json();if(!r.ok)throw Error(v.error||'Request failed');return v}
async function check(){let r=await request('/api/status');assessmentOn=r.tencent||r.azure;targetedOn=!!r.targeted;show('config','OpenAI: '+(r.openai?'Configured':'Not configured')+' · Tencent: '+(r.tencent?'Configured':'Not configured')+' · Azure: '+(r.azure?'Configured':'Not configured'));show('quota','Trial: '+r.quota.used+' / '+r.quota.limit+' Tencent requests used (billing units may differ).');$('start').disabled=!r.openai||active;show('assessment',assessmentOn?'Ready to measure':'Pronunciation service not connected');$('setup').open=!r.openai||!assessmentOn;status(r.openai?'Ready to converse':'Connect your OpenAI key first')}
$('save').onclick=async()=>{try{await request('/api/config',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({openai:$('openai').value.trim(),azure:$('azure').value.trim(),region:$('region').value.trim().toLowerCase(),appid:$('appid').value.trim(),secretid:$('secretid').value.trim(),secretkey:$('secretkey').value.trim()})});$('openai').value=$('azure').value=$('secretid').value=$('secretkey').value='';await check()}catch(e){show('config',e.message)}};
function send(type,content){if(ready&&events?.readyState==='open'){const id=crypto.randomUUID();events.send(JSON.stringify({type,event_id:id,delegation_id:null,content}));return id}return null}
function wav(samples,sampleRate){let total=samples.reduce((a,b)=>a+b.length,0),merged=new Float32Array(total),i=0;for(let c of samples){merged.set(c,i);i+=c.length}let count=Math.floor(total*16000/sampleRate),b=new ArrayBuffer(44+count*2),v=new DataView(b);for(let [off,str] of [[0,'RIFF'],[8,'WAVE'],[12,'fmt '],[36,'data']])for(let j=0;j<str.length;j++)v.setUint8(off+j,str.charCodeAt(j));v.setUint32(4,36+count*2,true);v.setUint32(16,16,true);v.setUint16(20,1,true);v.setUint16(22,1,true);v.setUint32(24,16000,true);v.setUint32(28,32000,true);v.setUint16(32,2,true);v.setUint16(34,16,true);v.setUint32(40,count*2,true);let ratio=sampleRate/16000;for(let k=0;k<count;k++){let a=Math.floor(k*ratio),z=Math.min(total,Math.max(a+1,Math.floor((k+1)*ratio))),sum=0;for(let j=a;j<z;j++)sum+=merged[j];v.setInt16(44+k*2,Math.max(-1,Math.min(1,sum/(z-a)))*32767,true)}return b}
async function evaluate(chunks,sr,id){
 if(!assessmentOn||!active)return;
 const d=drill;if(d&&!d.armed)return;
 if(busy){if(!d&&feedbackQueue.length<3)feedbackQueue.push({chunks,sr,id});return;}
 if(d)d.armed=false;
 busy=true;show('assessment','Analyzing audio…');
 try{
  const headers={'Content-Type':'audio/wav'};if(d)headers['X-Studio-Target']=d.word;
  const r=await request('/api/assess',{method:'POST',headers,body:wav(chunks,sr)});
  if(id!==sequence||!active||drill!==d)return;
  for(const k of ['accuracy','fluency','prosody'])show(k,Number.isFinite(r[k])?Math.round(r[k]):'—');
  show('spoken',r.text||'No transcript');renderWords(r);
  show('assessment','Measured by '+(r.provider||'Azure Speech'));
  if(r.quota)show('quota','Trial: '+r.quota.used+' / '+r.quota.limit+' requests used.');
  if(d)assessTarget(r,d);else feedResult(r);
 }catch(e){if(id===sequence&&active){show('assessment',e.message);if(d&&drill===d)finishDrill('Targeted assessment unavailable.',true);}}
 finally{if(id===sequence){busy=false;const next=feedbackQueue.shift();if(next&&active&&!drill&&next.id===sequence)evaluate(next.chunks,next.sr,next.id);}}
}
function capture(){source=ctx.createMediaStreamSource(stream);proc=ctx.createScriptProcessor(2048,1,1);silent=ctx.createGain();silent.gain.value=0;source.connect(proc);proc.connect(silent);silent.connect(ctx.destination);proc.onaudioprocess=e=>{if(!active)return;let c=new Float32Array(e.inputBuffer.getChannelData(0)),rms=Math.sqrt(c.reduce((a,b)=>a+b*b,0)/c.length),ms=c.length/ctx.sampleRate*1000;document.querySelector('#meter div').style.width=Math.min(100,rms*550)+'%';if(!assessmentOn||!ready||(drill&&!drill.armed))return;if(drill&&!record.length&&remoteAnalyser&&remoteBuffer){remoteAnalyser.getFloatTimeDomainData(remoteBuffer);const r=remoteBuffer.reduce((a,b)=>a+b*b,0)/remoteBuffer.length;if(r>.00003)lastRemoteVoice=Date.now();if(Date.now()-lastRemoteVoice<550){pre=[];return;}}let loud=rms>.013;if(!record.length){pre.push(c);while(pre.length>Math.ceil(300/ms))pre.shift();if(loud){record=pre.splice(0);spokenMs=ms;quiet=0}}else{record.push(c);if(loud){spokenMs+=ms;quiet=0}else quiet+=ms;let duration=record.length*ms;if(quiet>=650||duration>=14000){let chunks=record;record=[];pre=[];quiet=0;if(spokenMs>=240)evaluate(chunks,ctx.sampleRate,sequence);spokenMs=0}}};}
function cleanup(){clearTimeout(closeTimer);sequence++;active=ready=false;events?.close();pc?.close();stream?.getTracks().forEach(t=>t.stop());try{proc?.disconnect();source?.disconnect();silent?.disconnect();remoteSource?.disconnect();ctx?.close()}catch{};remoteSource=remoteAnalyser=remoteBuffer=null;lastRemoteVoice=0;record=[];pre=[];busy=false;feedbackQueue=[];pendingFeedback.clear();clearTimeout(drillTimer);clearTimeout(armTimer);drill=null;nextDrillAt=0;drillCount=0;$('drill').hidden=true;receivedCount=0;utteranceNo=0;document.querySelector('#meter div').style.width='0%';$('start').disabled=false;$('stop').disabled=true;$('remote').srcObject=null}
$('start').onclick=async()=>{if(active)return;active=true;sequence++;$('start').disabled=true;$('stop').disabled=false;status('Connecting microphone…');try{stream=await navigator.mediaDevices.getUserMedia({audio:{echoCancellation:true,noiseSuppression:true,autoGainControl:true}});ctx=new AudioContext();await ctx.resume();pc=new RTCPeerConnection();pc.ontrack=e=>{$('remote').srcObject=e.streams[0];$('remote').play().catch(()=>{});try{remoteSource?.disconnect();remoteSource=ctx.createMediaStreamSource(e.streams[0]);remoteAnalyser=ctx.createAnalyser();remoteAnalyser.fftSize=1024;remoteBuffer=new Float32Array(1024);remoteSource.connect(remoteAnalyser);}catch{remoteAnalyser=null;}};stream.getTracks().forEach(t=>pc.addTrack(t,stream));events=pc.createDataChannel('oai-events');events.onmessage=e=>{try{let v=JSON.parse(e.data);if(v.type==='session.started'){ready=true;status('Conversation connected');send('session.instructions.append','Greet the learner briefly in American English.');}else if(v.type==='session.closed'){status('Conversation ended');cleanup()}else if(v.type==='session.thinking.appended'||v.type==='session.commentary.appended'){if(v.type==='session.commentary.appended')onDrillAcknowledged(v.client_event_id);if(pendingFeedback.has(v.client_event_id)){let n=pendingFeedback.get(v.client_event_id);pendingFeedback.delete(v.client_event_id);receivedCount=Math.max(receivedCount,n);show('feedbackState','GPT-Live acknowledged assessment #'+receivedCount+' · '+pendingFeedback.size+' detail messages pending.')}}else if(v.type==='error'){if(pendingFeedback.has(v.error?.client_event_id)){pendingFeedback.delete(v.error.client_event_id);show('feedbackState','GPT-Live rejected a feedback update; retry the phrase.')}else status('Live service reported an error')}}catch{}};pc.onconnectionstatechange=()=>{if(['failed','closed'].includes(pc.connectionState)&&active){status('Connection ended');cleanup()}};capture();await pc.setLocalDescription(await pc.createOffer());await new Promise(resolve=>{if(pc.iceGatheringState==='complete')resolve();else{let t=setTimeout(resolve,5000);pc.addEventListener('icegatheringstatechange',()=>{if(pc.iceGatheringState==='complete'){clearTimeout(t);resolve()}})}});if(!active)return;let r=await request('/api/session',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({sdp:pc.localDescription.sdp})});if(!active)return;await pc.setRemoteDescription({type:'answer',sdp:r.transport.sdp});status('Waiting for GPT-Live…')}catch(e){cleanup();status(e.message)}};
$('stop').onclick=()=>{if(ready&&events?.readyState==='open'){status('Ending session…');$('stop').disabled=true;events.send(JSON.stringify({type:'session.close'}));closeTimer=setTimeout(()=>{cleanup();status('Session disconnected')},5000)}else{cleanup();status('Stopped')}};
window.addEventListener('pagehide',cleanup);check().catch(e=>status(e.message));