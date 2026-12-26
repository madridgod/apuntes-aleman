/* App sin conexión + imágenes y vídeos servidos desde IndexedDB */
const V='v4',SHELL=['./','index.html','local.js','mediabunny.js','manifest.webmanifest','icon-180.png','icon-512.png','fonts/b400.woff2','fonts/b500.woff2','fonts/b600.woff2','fonts/c700.woff2'];
addEventListener('install',e=>e.waitUntil(caches.open(V).then(c=>c.addAll(SHELL.map(u=>new Request(u,{cache:'reload'})))).then(()=>skipWaiting())));
addEventListener('activate',e=>e.waitUntil((async()=>{for(const k of await caches.keys())if(k!==V)await caches.delete(k);await clients.claim()})()));
addEventListener('message',e=>{if(e.data==='claim')e.waitUntil(clients.claim())});
const get=id=>new Promise((ok,no)=>{const r=indexedDB.open('apuntes-aleman',1);
  r.onupgradeneeded=()=>{r.result.createObjectStore('cards');r.result.createObjectStore('blobs')};r.onerror=()=>no(r.error);
  r.onsuccess=()=>{const d=r.result,q=d.transaction('blobs').objectStore('blobs').get(id);q.onsuccess=()=>{ok(q.result);d.close()};q.onerror=()=>{no(q.error);d.close()}}});
async function blob(req,id){const b=await get(id);if(!b)return new Response('',{status:404});
  const h={'Content-Type':b.type,'Accept-Ranges':'bytes','Cache-Control':'no-store'},m=/^bytes=(\d*)-(\d*)$/.exec(req.headers.get('range')||'');
  if(!m||(!m[1]&&!m[2]))return new Response(b,{headers:{...h,'Content-Length':String(b.size)}});
  const a=m[1]?+m[1]:Math.max(0,b.size-m[2]),z=m[1]&&m[2]?Math.min(+m[2],b.size-1):b.size-1;
  if(a>z)return new Response('',{status:416,headers:{'Content-Range':'bytes */'+b.size}});
  return new Response(b.slice(a,z+1,b.type),{status:206,headers:{...h,'Content-Length':String(z-a+1),'Content-Range':`bytes ${a}-${z}/${b.size}`}})}
addEventListener('fetch',e=>{const u=new URL(e.request.url),root=new URL('./',location).href;if(e.request.method!=='GET'||!u.href.startsWith(root))return;
  const p=u.href.slice(root.length);
  if(p.startsWith('_blob/'))return e.respondWith(blob(e.request,p.slice(6)));
  e.respondWith((async()=>{const c=await caches.open(V),hit=await c.match(e.request,{ignoreSearch:true});return hit||fetch(e.request)})())});
