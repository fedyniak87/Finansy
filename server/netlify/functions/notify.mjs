// Надсилає сповіщення рідним про новий запис. Живе на Netlify (проєкт finansy-push), ключі: VAPID_PUBLIC, VAPID_PRIVATE.
// Базу читаємо токеном того, хто додав запис: доступ перевіряють самі правила Firestore, окремого ключа до бази тут немає.
import webpush from 'web-push';
const ORIGIN='https://fedyniak87.github.io',DB='https://firestore.googleapis.com/v1/projects/finansy-102a2/databases/(default)/documents/';
// надсилаємо лише на справжні служби сповіщень
const HOSTS=/^(web\.push\.apple\.com|fcm\.googleapis\.com|updates\.push\.services\.mozilla\.com|[a-z0-9-]+\.notify\.windows\.com)$/;
const head={'access-control-allow-origin':ORIGIN,'access-control-allow-headers':'authorization,content-type','access-control-allow-methods':'POST','access-control-max-age':'86400',vary:'origin'};
const out=(status,b)=>new Response(b?JSON.stringify(b):null,{status,headers:{...head,'content-type':'application/json'}});
const str=f=>f?.stringValue||'',cut=(s,n)=>String(s??'').slice(0,n);
const okUrl=u=>{try{const x=new URL(u);return x.protocol==='https:'&&HOSTS.test(x.hostname)}catch{return false}};
export default async req=>{
 if(req.method==='OPTIONS')return new Response(null,{status:204,headers:head});
 if(req.method!=='POST')return out(405,{error:'method'});
 const auth=req.headers.get('authorization')||'';let b,uid;
 try{b=await req.json();uid=JSON.parse(Buffer.from(auth.slice(7).split('.')[1],'base64url')).user_id}catch{return out(400,{error:'bad'})}
 if(!uid||!/^[\w-]{1,64}$/.test(b?.fid||'')||!b.title)return out(400,{error:'bad'});
 const H={headers:{authorization:auth}},F=DB+'families/'+b.fid;
 // токен справжній, якщо його прийняв Firestore
 const f=await fetch(F,H);if(!f.ok)return out(f.status>=500?502:403,{error:'access'});
 const uids=((await f.json()).fields?.uids?.arrayValue?.values||[]).map(str);if(!uids.includes(uid))return out(403,{error:'access'});
 const r=await fetch(F+'/subs?pageSize=100',H);if(!r.ok)return out(r.status>=500?502:403,{error:'subs'});
 const subs=((await r.json()).documents||[]).map(d=>({name:d.name,uid:str(d.fields.uid),endpoint:str(d.fields.endpoint),keys:{p256dh:str(d.fields.p256dh),auth:str(d.fields.auth)}}))
  .filter(s=>s.uid!==uid&&uids.includes(s.uid)&&okUrl(s.endpoint));
 const vapidDetails={subject:ORIGIN+'/Finansy/',publicKey:process.env.VAPID_PUBLIC,privateKey:process.env.VAPID_PRIVATE};
 const text=JSON.stringify({title:cut(b.title,120),body:cut(b.body,240),tag:cut(b.id,64)});let sent=0;
 await Promise.all(subs.map(async s=>{try{await webpush.sendNotification({endpoint:s.endpoint,keys:s.keys},text,{vapidDetails,TTL:86400,urgency:'high',timeout:10000});sent++}
  catch(e){if(e.statusCode===404||e.statusCode===410)await fetch('https://firestore.googleapis.com/v1/'+s.name,{method:'DELETE',...H}).catch(()=>{});else console.error('push',e.statusCode||e.message)}}));
 return out(200,{sent,of:subs.length});
};
