const $=id=>document.getElementById(id);
let pendingFeedback=new Map(),receivedCount=0,utteranceNo=0,feedbackQueue=[],targetedOn=false,drill=null,nextDrillAt=0,drillCount=0,drillTimer,armTimer;
function sendCoach(type,text){const id=send(type,text);if(id)pendingFeedback.set(id,utteranceNo);return id;}

const COACH_RULES='For active word practice, YOU control when to listen and when to finish. Never move on automatically after two attempts or on a timer. Stay on the same word and use only isolated-word acoustic evidence. If feedback is pending, wait; answer questions about articulation without asking for a recording until ready. To request exactly one isolated repetition, model the word and end with the exact standalone sentence "Your turn to practice." Then wait. After each measured result choose: explain one concrete IPA sound, model it, request another try with that exact cue; or, only after consistent satisfactory evidence or the learner explicitly wants to stop, say the exact standalone sentence "Practice complete." and resume the original conversation. Do not utter these control phrases as examples, quotes, or in ordinary chatter. A low or worse score means keep coaching, not move on. Phone estimates are not proof of exact articulation. No fabricated feedback.';
const IPA={ih:'ɪ',ah:'ə / ʌ',ao:'ɒ / ɔ',uh:'ʊ',eh:'ɛ',ae:'æ',iy:'i',er:'ɜ / ɚ',uw:'u',aa:'ɑ',ey:'eɪ',ay:'aɪ',oy:'ɔɪ',aw:'aʊ',ow:'oʊ',p:'p',b:'b',t:'t',d:'d',k:'k',g:'ɡ',f:'f',v:'v',th:'θ',dh:'ð',s:'s',z:'z',sh:'ʃ',zh:'ʒ',ch:'tʃ',jh:'dʒ',hh:'h',m:'m',n:'n',ng:'ŋ',l:'l',r:'ɹ',y:'j',w:'w'};
function ipa(code){if(!code)return '—';return IPA[String(code).toLowerCase()]||String(code)}
function renderPhones(w){
 const el=$('drill-phones');el.replaceChildren();
 const heading=document.createElement('p');heading.className='phone-caption';heading.textContent='Sound-by-sound · target → detected';el.append(heading);
 const grid=document.createElement('div');grid.className='phone-grid';
 for(const p of w.phonemes){
  const card=document.createElement('div'),score=Number.isFinite(p.score)?Math.round(p.score):null;
  card.className='phone-card word-'+(score===null?'none':score>=80?'good':score>=65?'fair':'weak');
  const label=document.createElement('strong');label.textContent='/'+ipa(p.phoneme)+'/ → /'+ipa(p.heard)+'/';
  const details=document.createElement('small');details.textContent=(score===null?'No score':score+'/100')+(p.expectedStress===true||p.detectedStress===true?' · stress '+(p.expectedStress===true?'expected':'not expected')+' / '+(p.detectedStress===true?'detected':p.detectedStress===false?'not detected':'unknown'):'');
  const raw=document.createElement('small');raw.textContent='SOE: '+(p.phoneme||'—')+' → '+(p.heard||'—');
  card.append(label,details,raw);grid.append(card);
 }
 el.append(grid);
 const note=document.createElement('p');note.className='phone-caption';note.textContent='IPA mapped from Tencent sound codes; alternatives (ə / ʌ, etc.) are ambiguous. Detected sounds and stress are estimates.';el.append(note);
}
function cuePrompt(d,message){
 d.armed=false;d.phase='coaching';d.coachText='';record=[];pre=[];
 $('drill-record').disabled=false;
 sendCoach('session.commentary.append',message);
}
function feedResult(r){
 const n=++utteranceNo;
 sendCoach('session.thinking.append','Free speech assessment #'+n+': '+JSON.stringify((r.words||[]).map(w=>[w.word,w.score])).slice(0,850)+'. Acoustic scores only; no phoneme diagnosis or drill unless explicitly requested.');
 if(!targetedOn||drill||Date.now()<nextDrillAt||drillCount>=3)return;
 const w=(r.words||[]).filter(w=>typeof w.word==='string'&&/^[A-Za-z]{3,28}(?:['-][A-Za-z]{1,10})?$/.test(w.word)&&w.word.length<=32&&Number.isFinite(w.score)&&w.score<60&&(w.error===0||w.error===null||w.error===undefined)).sort((a,b)=>a.score-b.score)[0];
 if(!w)return;
 drill={word:w.word,attempts:[],armed:false,phase:'coaching',coachText:''};drillCount++;feedbackQueue=[];record=[];pre=[];
 $('drill').hidden=false;$('drill-skip').disabled=false;$('drill-phones').replaceChildren();show('drill-history','');
 show('drill-state','Practice '+w.word+' · Coach controls each attempt.');
 send('session.instructions.append',COACH_RULES+' Active target: '+JSON.stringify(w.word)+'.');
 cuePrompt(drill,'Start isolated-word practice: '+JSON.stringify(w.word)+'. Model the word naturally, then invite an isolated repetition using the exact cue "Your turn to practice." Wait for measured results. The learner may skip at any time.');
}
function finishDrill(message,notify=false){
 if(!drill)return;clearTimeout(drillTimer);clearTimeout(armTimer);drill=null;nextDrillAt=Date.now()+45000;record=[];pre=[];feedbackQueue=[];
 $('drill-record').disabled=true;$('drill-skip').disabled=true;show('drill-state',message);show('feedbackState',message);
 if(notify)sendCoach('session.commentary.append',message+' The app has ended the drill. Resume the original topic.');
 else send('session.thinking.append','Practice ended on your completion cue; normal conversation assessment is active again.');
}
function assessTarget(r,d){
 const w=(r.words||[]).find(w=>String(w.word).toLowerCase()===d.word.toLowerCase());
 if(r.mode!=='target'||r.target!==d.word||!w||!Number.isFinite(w.score)||!w.phonemes?.length||(w.error!=null&&w.error!==0)){
   show('drill-state','Practice '+d.word+' · No reliable result. Keep the same target.');
   cuePrompt(d,'No reliable isolated-word assessment for '+JSON.stringify(d.word)+'. Do not switch words or invent a score. Ask the learner to repeat it alone and use the cue "Your turn to practice."');return;
 }
 d.attempts.push(w.score);renderPhones(w);
 const scores=d.attempts.map(Math.round);show('drill-history','Attempts: '+scores.join(' → ')+' / 100');
 show('drill-state','Practice '+d.word+' · Attempt '+scores.length+' · '+scores.at(-1)+'/100 · Waiting for coach.');
 const evidence=JSON.stringify({word:d.word,attempts:scores.slice(-8),phones:w.phonemes.filter(p=>p.phoneme||p.heard).sort((a,b)=>(Number.isFinite(a.score)?a.score:101)-(Number.isFinite(b.score)?b.score:101)).slice(0,6).map(p=>[p.phoneme,ipa(p.phoneme),p.heard,ipa(p.heard),Number.isFinite(p.score)?Math.round(p.score):null,p.expectedStress,p.detectedStress,p.match]),totalPhones:w.phonemes.length});
 cuePrompt(d,'Targeted acoustic evidence, lowest six scored phones (code, IPA, detected code, IPA, score 0–100, expected stress, detected stress, match): '+evidence+'. IPA alternatives are ambiguous; use the word context, do not invent exact errors. Explain one supported sound issue and how to adjust tongue or lips, model the sound and word. Compare the actual attempts. Decide whether more practice is needed. To repeat say "Your turn to practice." Only with satisfactory consistent evidence or learner request to stop say "Practice complete." Stay with this same word until then.');
}
function armDrill(d){
 if(!active||!ready||drill!==d||!d||busy||d.armed||d.phase==='measuring')return;
 record=[];pre=[];spokenMs=quiet=0;d.armed=true;d.phase='listening';d.coachText='';
 $('drill-record').disabled=true;show('drill-state','Listening for '+d.word+'… Say it once.');
}
function onCoachTranscript(v){
 const d=drill;if(!d||d.phase==='measuring'||typeof v.delta!=='string')return;
 d.coachText=(d.coachText+v.delta).slice(-400);
 const t=d.coachText.toLowerCase().replace(/\s+/g,' ');
 const finish=/\bpractice complete\b/i.test(t);
 const arm=/\byour turn to practice\b/i.test(t);
 if(finish){finishDrill(d.word+' · Coach completed practice.');return}
 if(arm&&d.phase==='coaching'){if(busy)d.armRequested=true;else armDrill(d);}
}
$('drill-record').onclick=()=>armDrill(drill);
$('drill-skip').onclick=()=>finishDrill('Practice skipped by learner.',true);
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
async function check(){let r=await request('/api/status');assessmentOn=r.tencent||r.azure;targetedOn=!!r.targeted;show('config','OpenAI: '+(r.openai?'Configured':'Not configured')+' · Tencent: '+(r.tencent?'Configured':'Not configured')+' · Azure: '+(r.azure?'Configured':'Not configured'));show('quota','Tencent requests used: '+r.quota.used+' · No local trial cap (billing units may differ).');$('start').disabled=!r.openai||active;show('assessment',assessmentOn?'Ready to measure':'Pronunciation service not connected');$('setup').open=!r.openai||!assessmentOn;status(r.openai?'Ready to converse':'Connect your OpenAI key first')}
$('save').onclick=async()=>{try{await request('/api/config',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({openai:$('openai').value.trim(),azure:$('azure').value.trim(),region:$('region').value.trim().toLowerCase(),appid:$('appid').value.trim(),secretid:$('secretid').value.trim(),secretkey:$('secretkey').value.trim()})});$('openai').value=$('azure').value=$('secretid').value=$('secretkey').value='';await check()}catch(e){show('config',e.message)}};
function send(type,content){if(ready&&events?.readyState==='open'){const id=crypto.randomUUID();events.send(JSON.stringify({type,event_id:id,delegation_id:null,content}));return id}return null}
function wav(samples,sampleRate){let total=samples.reduce((a,b)=>a+b.length,0),merged=new Float32Array(total),i=0;for(let c of samples){merged.set(c,i);i+=c.length}let count=Math.floor(total*16000/sampleRate),b=new ArrayBuffer(44+count*2),v=new DataView(b);for(let [off,str] of [[0,'RIFF'],[8,'WAVE'],[12,'fmt '],[36,'data']])for(let j=0;j<str.length;j++)v.setUint8(off+j,str.charCodeAt(j));v.setUint32(4,36+count*2,true);v.setUint32(16,16,true);v.setUint16(20,1,true);v.setUint16(22,1,true);v.setUint32(24,16000,true);v.setUint32(28,32000,true);v.setUint16(32,2,true);v.setUint16(34,16,true);v.setUint32(40,count*2,true);let ratio=sampleRate/16000;for(let k=0;k<count;k++){let a=Math.floor(k*ratio),z=Math.min(total,Math.max(a+1,Math.floor((k+1)*ratio))),sum=0;for(let j=a;j<z;j++)sum+=merged[j];v.setInt16(44+k*2,Math.max(-1,Math.min(1,sum/(z-a)))*32767,true)}return b}
async function evaluate(chunks,sr,id){
 if(!assessmentOn||!active)return;
 const d=drill;if(d&&!d.armed)return;
 if(busy){if(!d&&feedbackQueue.length<3)feedbackQueue.push({chunks,sr,id});return;}
 if(d){d.armed=false;d.phase='measuring';d.coachText='';$('drill-record').disabled=true;send('session.thinking.append','Measuring isolated target '+JSON.stringify(d.word)+'. Wait for acoustic evidence before another cue.');}
 busy=true;show('assessment','Analyzing audio…');
 try{
  const headers={'Content-Type':'audio/wav'};if(d)headers['X-Studio-Target']=d.word;
  const r=await request('/api/assess',{method:'POST',headers,body:wav(chunks,sr)});
  if(id!==sequence||!active||drill!==d)return;
  for(const k of ['accuracy','fluency','prosody'])show(k,Number.isFinite(r[k])?Math.round(r[k]):'—');
  show('spoken',r.text||'No transcript');renderWords(r);
  show('assessment','Measured by '+(r.provider||'Azure Speech'));
  if(r.quota)show('quota','Tencent requests used: '+r.quota.used+' · No local trial cap.');
  if(d)assessTarget(r,d);else feedResult(r);
 }catch(e){if(id===sequence&&active){show('assessment',e.message);if(d&&drill===d){show('drill-state','Practice '+d.word+' · Assessment unavailable. Target retained.');cuePrompt(d,'Assessment unavailable. Explain briefly; keep the same target, allow retry or ask if the learner wants to stop.');}}}
 finally{if(id===sequence){busy=false;if(drill?.armRequested){drill.armRequested=false;armDrill(drill);}const next=feedbackQueue.shift();if(next&&active&&!drill&&next.id===sequence)evaluate(next.chunks,next.sr,next.id);}}
}
function capture(){source=ctx.createMediaStreamSource(stream);proc=ctx.createScriptProcessor(2048,1,1);silent=ctx.createGain();silent.gain.value=0;source.connect(proc);proc.connect(silent);silent.connect(ctx.destination);proc.onaudioprocess=e=>{if(!active)return;let c=new Float32Array(e.inputBuffer.getChannelData(0)),rms=Math.sqrt(c.reduce((a,b)=>a+b*b,0)/c.length),ms=c.length/ctx.sampleRate*1000;document.querySelector('#meter div').style.width=Math.min(100,rms*550)+'%';if(!assessmentOn||!ready||(drill&&!drill.armed))return;if(drill&&!record.length&&remoteAnalyser&&remoteBuffer){remoteAnalyser.getFloatTimeDomainData(remoteBuffer);const r=remoteBuffer.reduce((a,b)=>a+b*b,0)/remoteBuffer.length;if(r>.00003)lastRemoteVoice=Date.now();if(Date.now()-lastRemoteVoice<550){pre=[];return;}}let loud=rms>.013;if(!record.length){pre.push(c);while(pre.length>Math.ceil(300/ms))pre.shift();if(loud){record=pre.splice(0);spokenMs=ms;quiet=0}}else{record.push(c);if(loud){spokenMs+=ms;quiet=0}else quiet+=ms;let duration=record.length*ms;if(quiet>=650||duration>=14000){let chunks=record;record=[];pre=[];quiet=0;if(spokenMs>=(drill?110:240))evaluate(chunks,ctx.sampleRate,sequence);spokenMs=0}}};}
function cleanup(){clearTimeout(closeTimer);sequence++;active=ready=false;events?.close();pc?.close();stream?.getTracks().forEach(t=>t.stop());try{proc?.disconnect();source?.disconnect();silent?.disconnect();remoteSource?.disconnect();ctx?.close()}catch{};remoteSource=remoteAnalyser=remoteBuffer=null;lastRemoteVoice=0;record=[];pre=[];busy=false;feedbackQueue=[];pendingFeedback.clear();clearTimeout(drillTimer);clearTimeout(armTimer);drill=null;nextDrillAt=0;drillCount=0;$('drill').hidden=true;receivedCount=0;utteranceNo=0;document.querySelector('#meter div').style.width='0%';$('start').disabled=false;$('stop').disabled=true;$('remote').srcObject=null}
$('start').onclick=async()=>{if(active)return;active=true;sequence++;$('start').disabled=true;$('stop').disabled=false;status('Connecting microphone…');try{stream=await navigator.mediaDevices.getUserMedia({audio:{echoCancellation:true,noiseSuppression:true,autoGainControl:true}});ctx=new AudioContext();await ctx.resume();pc=new RTCPeerConnection();pc.ontrack=e=>{$('remote').srcObject=e.streams[0];$('remote').play().catch(()=>{});try{remoteSource?.disconnect();remoteSource=ctx.createMediaStreamSource(e.streams[0]);remoteAnalyser=ctx.createAnalyser();remoteAnalyser.fftSize=1024;remoteBuffer=new Float32Array(1024);remoteSource.connect(remoteAnalyser);}catch{remoteAnalyser=null;}};stream.getTracks().forEach(t=>pc.addTrack(t,stream));events=pc.createDataChannel('oai-events');events.onmessage=e=>{try{let v=JSON.parse(e.data);if(v.type==='session.started'){ready=true;status('Conversation connected');send('session.instructions.append','Greet the learner briefly in American English. '+COACH_RULES);}else if(v.type==='session.output_transcript.delta'){onCoachTranscript(v)}else if(v.type==='session.closed'){status('Conversation ended');cleanup()}else if(v.type==='session.thinking.appended'||v.type==='session.commentary.appended'){if(pendingFeedback.has(v.client_event_id)){let n=pendingFeedback.get(v.client_event_id);pendingFeedback.delete(v.client_event_id);receivedCount=Math.max(receivedCount,n);show('feedbackState','GPT-Live acknowledged assessment #'+receivedCount+' · '+pendingFeedback.size+' detail messages pending.')}}else if(v.type==='error'){if(pendingFeedback.has(v.error?.client_event_id)){pendingFeedback.delete(v.error.client_event_id);show('feedbackState','GPT-Live rejected a feedback update; retry the phrase.')}else status('Live service reported an error')}}catch{}};pc.onconnectionstatechange=()=>{if(['failed','closed'].includes(pc.connectionState)&&active){status('Connection ended');cleanup()}};capture();await pc.setLocalDescription(await pc.createOffer());await new Promise(resolve=>{if(pc.iceGatheringState==='complete')resolve();else{let t=setTimeout(resolve,5000);pc.addEventListener('icegatheringstatechange',()=>{if(pc.iceGatheringState==='complete'){clearTimeout(t);resolve()}})}});if(!active)return;let r=await request('/api/session',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({sdp:pc.localDescription.sdp})});if(!active)return;await pc.setRemoteDescription({type:'answer',sdp:r.transport.sdp});status('Waiting for GPT-Live…')}catch(e){cleanup();status(e.message)}};
$('stop').onclick=()=>{if(ready&&events?.readyState==='open'){status('Ending session…');$('stop').disabled=true;events.send(JSON.stringify({type:'session.close'}));closeTimer=setTimeout(()=>{cleanup();status('Session disconnected')},5000)}else{cleanup();status('Stopped')}};
window.addEventListener('pagehide',cleanup);check().catch(e=>status(e.message));