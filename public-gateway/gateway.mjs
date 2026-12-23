import http from 'node:http';
import {randomBytes,scryptSync,createHmac,timingSafeEqual} from 'node:crypto';
import {readFileSync,writeFileSync} from 'node:fs';
import {join,dirname} from 'node:path';
import {fileURLToPath} from 'node:url';
const dir=dirname(fileURLToPath(import.meta.url)), configPath=join(dir,'auth.json');
if(process.argv[2]==='init'){
 const pw=process.env.STUDIO_PASSWORD;
 if(!pw||pw.length<24)throw Error('Password too short');
 const salt=randomBytes(24).toString('hex');
 writeFileSync(configPath,JSON.stringify({salt,hash:scryptSync(pw,salt,64).toString('hex'),secret:randomBytes(48).toString('hex')}),{flag:'wx'});process.exit(0);
}
const cfg=JSON.parse(readFileSync(configPath,'utf8'));
const hostname=process.env.STUDIO_PUBLIC_HOST, publicPort=Number(process.env.STUDIO_PUBLIC_PORT||10000), localPort=Number(process.env.STUDIO_GATEWAY_PORT||18842), backendPort=Number(process.env.STUDIO_BACKEND_PORT||18841), origin='https://'+hostname+(publicPort===443?'':':'+publicPort), backend='http://127.0.0.1:'+backendPort, ttl=7200; if(!hostname||!/^[a-z0-9.-]+$/i.test(hostname)||![443,8443,10000].includes(publicPort)||![localPort,backendPort].every(p=>Number.isInteger(p)&&p>=1024&&p<=65535)||localPort===backendPort)throw Error('Invalid gateway settings');
const secure={'Cache-Control':'no-store','X-Content-Type-Options':'nosniff','Referrer-Policy':'same-origin','X-Frame-Options':'DENY','Strict-Transport-Security':'max-age=86400','Permissions-Policy':'microphone=(self), camera=(), geolocation=()','Content-Security-Policy':"default-src 'self'; connect-src 'self'; media-src 'self' blob:; style-src 'self' 'unsafe-inline'; script-src 'self'; object-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'"};
const bucket=new Map();function limit(k,n,ms){let x=bucket.get(k),now=Date.now();if(!x||x.end<now){x={count:0,end:now+ms};bucket.set(k,x)}return ++x.count<=n}
function same(a,b){const aa=Buffer.from(a),bb=Buffer.from(b);return aa.length===bb.length&&timingSafeEqual(aa,bb)}
function sign(v){return createHmac('sha256',Buffer.from(cfg.secret,'hex')).update(v).digest('base64url')}
function token(){const v=Date.now()+ttl*1000+'.'+randomBytes(24).toString('base64url');return v+'.'+sign(v)}
function authenticated(req){const raw=(req.headers.cookie||'').split(';').map(x=>x.trim()).find(x=>x.startsWith('studio_auth='))?.slice(12)||'',p=raw.split('.');return p.length===3&&Number.isFinite(+p[0])&&+p[0]>Date.now()&&same(p[2],sign(p[0]+'.'+p[1]))}
function cookie(v,t){return 'studio_auth='+v+'; Secure; HttpOnly; SameSite=Strict; Path=/; Max-Age='+t}
function send(res,code,body,extra={}){res.writeHead(code,{...secure,'Content-Type':'text/plain; charset=utf-8',...extra});return res.end(body)}
const usedCsrf=new Map(); function csrfToken(){const v=Date.now()+300000+'.'+randomBytes(24).toString('base64url');return v+'.'+sign('login:'+v)} function consumeCsrf(req,v){const now=Date.now();for(const [k,end] of usedCsrf)if(end<=now)usedCsrf.delete(k);const c=(req.headers.cookie||'').split(';').map(x=>x.trim()).find(x=>x.startsWith('studio_login='))?.slice(13)||'';const p=v.split('.');if(p.length!==3||!Number.isFinite(+p[0])||+p[0]<=now||+p[0]>now+300000||!same(v,c)||!same(p[2],sign('login:'+p[0]+'.'+p[1]))||usedCsrf.has(v)||usedCsrf.size>=5000)return false; usedCsrf.set(v,+p[0]);return true} function login(res,code=200,msg=''){const csrf=csrfToken();return send(res,code,'<!doctype html><html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Speaking Studio — Sign in</title><style>body{background:#101924;color:#f6f5f0;font:17px system-ui;display:grid;place-items:center;min-height:90vh;margin:0}main{padding:30px;max-width:340px;width:85%;background:#1c2a3a;border-radius:18px}input,button{font:inherit;width:100%;box-sizing:border-box;padding:12px;margin:8px 0;border-radius:9px;border:1px solid #6f7e93}button{background:#f1cf84;color:#172435;font-weight:bold}p{color:#bbc7d3}</style><main><h1>Speaking Studio</h1><p>Private English coaching. Sign in to begin.</p><form method="post" action="/login"><input type="hidden" name="csrf" value="'+csrf+'"><label for="pw">Password</label><input id="pw" type="password" name="password" autocomplete="current-password" required maxlength="256"><button>Sign in</button></form><p>'+msg+'</p></main></html>',{'Content-Type':'text/html; charset=utf-8','Set-Cookie':'studio_login='+csrf+'; Secure; HttpOnly; SameSite=Strict; Path=/login; Max-Age=300'})}
async function read(req,max){const a=[];let n=0;for await(const c of req){n+=c.length;if(n>max)throw Error('body too large');a.push(c)}return Buffer.concat(a)}
const paths=new Map([['/','GET'],['/app.js','GET'],['/style.css','GET'],['/api/status','GET'],['/api/session','POST'],['/api/assess','POST']]);
let boundCookie='';
async function backendCookie(){const r=await fetch(backend+'/',{signal:AbortSignal.timeout(5000)});const c=r.headers.get('set-cookie');await r.arrayBuffer();if(!r.ok||!c||!c.startsWith('coach='))throw Error('Backend unavailable');return c.split(';')[0]}
async function proxy(req,res,path){if(!boundCookie)boundCookie=await backendCookie();
 const post=req.method==='POST',h={Cookie:boundCookie};
 if(post){h.Origin=backend;h['Content-Type']=req.headers['content-type']||'';}
 if(path==='/api/assess'&&req.headers['x-studio-target']!==undefined){
  const t=req.headers['x-studio-target'];
  if(typeof t!=='string'||t.length>32||!(/^[A-Za-z]{2,28}(?:['-][A-Za-z]{1,10})?$/).test(t))return send(res,400,'Invalid drill word.');
  h['X-Studio-Target']=t;
 }
 const body=post?await read(req,path==='/api/assess'?3*1024*1024:96*1024):undefined;
 let r=await fetch(backend+path,{method:req.method,headers:h,body,redirect:'error',signal:AbortSignal.timeout(55000)});
 if(r.status===403){await r.arrayBuffer();boundCookie=await backendCookie();h.Cookie=boundCookie;r=await fetch(backend+path,{method:req.method,headers:h,body,redirect:'error',signal:AbortSignal.timeout(55000)})}
 if(path==='/'&&r.ok){let html=await r.text();html=html.replace('</html>','<style>#setup{display:none!important}</style></html>').replace('</html>','<form method="post" action="/logout" style="text-align:center;margin:20px"><button type="submit">Sign out</button></form></html>');return send(res,r.status,html,{'Content-Type':'text/html; charset=utf-8'})}
 return send(res,r.status,Buffer.from(await r.arrayBuffer()),{'Content-Type':r.headers.get('content-type')||'application/octet-stream'});
}
async function handle(req,res){
 if(![hostname,hostname+':'+publicPort].includes(req.headers.host))return send(res,421,'Incorrect host');
 const path=req.url;
 if(typeof path!=='string'||path.includes('?')||path.includes('#'))return send(res,404,'Not found');
 const isPost=req.method==='POST';
 if(isPost&&path!=='/login'&&req.headers.origin!==origin)return send(res,403,'Incorrect origin');
 if(path==='/login'&&isPost){const o=req.headers.origin;const fetchSite=req.headers['sec-fetch-site'];if((o&&o!=='null'&&o!==origin)||(fetchSite&&fetchSite!=='same-origin'&&fetchSite!=='none'))return send(res,403,'Incorrect origin');if(!limit('all-login',8,600000))return login(res,429,'Too many attempts. Retry in ten minutes.');
 if(!(req.headers['content-type']||'').startsWith('application/x-www-form-urlencoded'))return send(res,415,'Invalid content type');
 const form=new URLSearchParams((await read(req,2048)).toString());const csrf=form.get('csrf')||'';if(!consumeCsrf(req,csrf))return login(res,403,'Expired or invalid login form. Please retry.');const pw=form.get('password')||'';
 if(!pw||pw.length>256||!same(scryptSync(pw,cfg.salt,64).toString('hex'),cfg.hash))return login(res,401,'Incorrect password');
 bucket.delete('all-login');return send(res,303,'Redirecting',{Location:'/','Set-Cookie':cookie(token(),ttl)})}
 if(path==='/login'&&req.method==='GET')return login(res);
 if(path==='/logout'&&isPost)return send(res,303,'Signed out',{Location:'/','Set-Cookie':cookie('',0)});
 if(!paths.has(path)||paths.get(path)!==req.method)return send(res,404,'Not found');
 if(!authenticated(req))return path==='/'?login(res):send(res,401,'Sign in required');
 if(path==='/api/session'&&(!limit('sessions',5,3600000)||!(req.headers['content-type']||'').startsWith('application/json')))return send(res,429,'Session creation limited; retry later.');
 if(path==='/api/assess'&&(!limit('assess',20,60000)||req.headers['content-type']!=='audio/wav'))return send(res,429,'Assessment rate limited; retry later.');
 return proxy(req,res,path);
}
const server=http.createServer((req,res)=>{handle(req,res).catch(()=>{if(!res.headersSent)send(res,502,'Service unavailable or invalid request');else res.end()})});
server.requestTimeout=65000;server.headersTimeout=10000;server.maxHeadersCount=40;server.listen(localPort,'127.0.0.1');
