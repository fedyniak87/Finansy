const C='finansy-v3',F=['./','index.html','config.js','cloud.js','manifest.webmanifest','icon-192.png','icon-512.png','icon-maskable.png','apple-touch-icon.png'];
self.addEventListener('install',e=>{e.waitUntil(caches.open(C).then(c=>c.addAll(F.map(f=>new Request(f,{cache:'reload'})))));self.skipWaiting()});
// на тому ж сайті живуть інші додатки, тому чистимо лише свої кеші
self.addEventListener('activate',e=>e.waitUntil(Promise.all([self.clients.claim(),caches.keys().then(k=>Promise.all(k.filter(x=>x.startsWith('finansy-')&&x!==C).map(x=>caches.delete(x))))])));
// власні файли завжди звіряємо з сервером; без інтернету беремо з кешу
self.addEventListener('fetch',e=>{const u=new URL(e.request.url),own=u.origin===location.origin;if(e.request.method!=='GET'||!(own||/^fonts\.(googleapis|gstatic)\.com$/.test(u.hostname)))return;
e.respondWith((own?fetch(u.href,{cache:'no-cache'}):fetch(e.request)).then(r=>{if(r.ok){const c=r.clone();caches.open(C).then(x=>x.put(e.request,c))}return r}).catch(()=>caches.open(C).then(c=>c.match(e.request))))});

self.addEventListener('push',e=>{let d={};try{d=e.data.json()}catch(x){}e.waitUntil(self.registration.showNotification(d.title||'Новий запис',{body:d.body||'',tag:d.tag||undefined,icon:'icon-192.png',lang:'uk'}))});
self.addEventListener('notificationclick',e=>{e.notification.close();e.waitUntil(self.clients.matchAll({type:'window',includeUncontrolled:true}).then(L=>{const c=L.find(x=>x.url.startsWith(self.registration.scope));return c?c.focus():self.clients.openWindow('./')}))});
