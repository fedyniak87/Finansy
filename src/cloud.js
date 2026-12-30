// Вхід і спільна база (Firebase). Збірка у ../cloud.js:
//   npm i firebase esbuild && npx esbuild src/cloud.js --bundle --minify --format=iife --target=safari15 --outfile=cloud.js
// families/{id}: owner, uids (хто має доступ), invited (пошти запрошених), title, rates; усередині колекції KINDS
import {initializeApp} from 'firebase/app';
import {initializeAuth,indexedDBLocalPersistence,browserLocalPersistence,onAuthStateChanged,createUserWithEmailAndPassword,updateProfile,signInWithEmailAndPassword,
 sendPasswordResetEmail,sendEmailVerification,signOut,deleteUser,reauthenticateWithCredential,EmailAuthProvider} from 'firebase/auth';
import {initializeFirestore,persistentLocalCache,persistentMultipleTabManager,collection,doc,onSnapshot,writeBatch,getDocsFromServer,setDoc,updateDoc,deleteDoc,
 arrayUnion,arrayRemove,query,where,waitForPendingWrites,terminate,clearIndexedDbPersistence} from 'firebase/firestore';

if(window.FB){
const app=initializeApp(window.FB),auth=initializeAuth(app,{persistence:[indexedDBLocalPersistence,browserLocalPersistence]});auth.languageCode='uk';
const db=initializeFirestore(app,{localCache:persistentLocalCache({tabManager:persistentMultipleTabManager()})});
const KINDS=['people','accs','recs','plans','goals','cats'],known={};let fid='',stops=[],stopF=null;
const fams=collection(db,'families'),F=id=>doc(fams,id),col=k=>collection(db,'families',fid,k),me=()=>auth.currentUser.uid;
const canon=v=>Array.isArray(v)?v.map(canon):v&&typeof v==='object'?Object.fromEntries(Object.keys(v).sort().map(k=>[k,canon(v[k])])):v,str=v=>JSON.stringify(canon(v));
const mineQ=()=>query(fams,where('uids','array-contains',me())),row=d=>({...d.data(),id:d.id});
async function commit(ops){const all=[];for(let i=0;i<ops.length;i+=400){const b=writeBatch(db);ops.slice(i,i+400).forEach(([r,v])=>v?b.set(r,v):b.delete(r));all.push(b.commit())}await Promise.all(all)}
const close=()=>{stops.forEach(f=>f());stops=[];fid=''};
const dropSubs=async f=>{try{await commit((await getDocsFromServer(query(collection(db,'families',f,'subs'),where('uid','==',me())))).docs.map(d=>[d.ref,null]))}catch(e){}};
const leave=async f=>{await dropSubs(f.id);const rest=f.uids.filter(x=>x!==me());return updateDoc(F(f.id),{uids:arrayRemove(me()),...(f.owner===me()?{owner:rest[0]}:{})})};
async function wipe(){close();stopF?.();stopF=null;try{await terminate(db);await clearIndexedDbPersistence(db)}catch(e){}}
window.Cloud={
 onUser:f=>onAuthStateChanged(auth,f),user:()=>auth.currentUser,
 async signUp(mail,pass,name){const c=await createUserWithEmailAndPassword(auth,mail,pass);await updateProfile(c.user,{displayName:name}).catch(()=>{});sendEmailVerification(c.user).catch(()=>{})},
 signIn:(mail,pass)=>signInWithEmailAndPassword(auth,mail,pass),reset:mail=>sendPasswordResetEmail(auth,mail),verify:()=>sendEmailVerification(auth.currentUser),
 refresh:async()=>{await auth.currentUser?.reload()},
 // нову сімʼю показуємо, лише коли сервер її прийняв: до того вкладені колекції ще закриті правилами
 families(got,bad){stopF?.();const seen=new Set();stopF=onSnapshot(mineQ(),{includeMetadataChanges:true},s=>{const L=s.docs.filter(d=>seen.has(d.id)||!d.metadata.hasPendingWrites);L.forEach(d=>seen.add(d.id));got(L.map(row),!s.metadata.fromCache&&L.length===s.docs.length)},bad)},
 // токен, виданий до підтвердження пошти, ще каже «не підтверджено», тому оновлюємо його
 async invites(){const u=auth.currentUser;if(!u?.emailVerified)return [];if(!(await u.getIdTokenResult()).claims.email_verified)await u.getIdToken(true);
  return (await getDocsFromServer(query(fams,where('invited','array-contains',u.email.toLowerCase())))).docs.map(row).filter(f=>!f.uids.includes(u.uid))},
 async create(title,rates){const r=doc(fams);await setDoc(r,{owner:me(),uids:[me()],invited:[],title,rates,created:Date.now()});return r.id},
 join:id=>updateDoc(F(id),{uids:arrayUnion(me()),invited:arrayRemove(auth.currentUser.email.toLowerCase())}),
 invite:mail=>updateDoc(F(fid),{invited:arrayUnion(mail)}),uninvite:mail=>updateDoc(F(fid),{invited:arrayRemove(mail)}),
 kick:uid=>updateDoc(F(fid),{uids:arrayRemove(uid)}),leave,rates:r=>updateDoc(F(fid),{rates:r}),
 open(id,got,bad){close();fid=id;for(const k of KINDS){known[k]=new Map();stops.push(onSnapshot(col(k),{includeMetadataChanges:true},s=>{const L=s.docs.map(row);known[k]=new Map(L.map(x=>[x.id,str(x)]));got(k,L,!s.metadata.fromCache)},bad))}},
 close,
 // сповіщення: підписка цього пристрою лежить у families/{id}/subs
 token:()=>auth.currentUser.getIdToken(),
 subscribe:(id,s)=>setDoc(doc(col('subs'),id),{uid:me(),endpoint:s.endpoint,p256dh:s.keys.p256dh,auth:s.keys.auth,t:Date.now()}),
 unsubscribe:(id,ids)=>Promise.all(ids.map(f=>deleteDoc(doc(db,'families',f,'subs',id)))),
 // надсилає лише те, що змінилося; без інтернету записи чекають у черзі на пристрої
 push(S){if(!fid)return Promise.resolve();const ops=[];for(const k of KINDS){const now=new Map(S[k].map(x=>[x.id,str(x)]));
   for(const [id,v] of now)if(known[k].get(id)!==v)ops.push([doc(col(k),id),JSON.parse(v)]);for(const id of known[k].keys())if(!now.has(id))ops.push([doc(col(k),id),null]);known[k]=now}return commit(ops)},
 synced:ms=>Promise.race([waitForPendingWrites(db).then(()=>true),new Promise(r=>setTimeout(()=>r(false),ms))]),
 async signOut(){await wipe();await signOut(auth)},
 async remove(pass){const u=auth.currentUser;await reauthenticateWithCredential(u,EmailAuthProvider.credential(u.email,pass));const L=(await getDocsFromServer(mineQ())).docs.map(row);close();stopF?.();stopF=null;
  for(const f of L)if(f.uids.length>1){const p=(await getDocsFromServer(collection(db,'families',f.id,'people'))).docs.filter(d=>d.data().uid===u.uid);await commit(p.map(d=>{const {uid,...x}=d.data();return [d.ref,x]}));await leave(f)}
   else{for(const k of KINDS)await commit((await getDocsFromServer(collection(db,'families',f.id,k))).docs.map(d=>[d.ref,null]));await dropSubs(f.id);await deleteDoc(F(f.id))}
  await deleteUser(u);await wipe()}
};
}
