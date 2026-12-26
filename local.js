/* Guarda todo dentro del dispositivo (IndexedDB). Nada sale del móvil. */
{
const fail=e=>{throw{code:e?.name==='QuotaExceededError'?'quota_exceeded':'unavailable',message:String(e)}};
const open=new Promise((ok,no)=>{const r=indexedDB.open('apuntes-aleman',1);
  r.onupgradeneeded=()=>{r.result.createObjectStore('cards');r.result.createObjectStore('blobs')};
  r.onsuccess=()=>ok(r.result);r.onerror=()=>no(r.error)});
const tx=async(store,mode,fn)=>{const d=await open;return new Promise((ok,no)=>{const t=d.transaction(store,mode),r=fn(t.objectStore(store));
  t.oncomplete=()=>ok(r?.result);t.onerror=t.onabort=()=>no(t.error||r?.error)}).catch(fail)};
const cards=new Map();let listen,timer;
/* con muchos cambios seguidos, avisa como mucho cada 400 ms */
let last=0;
const fire=()=>{if(timer)return;timer=setTimeout(()=>{timer=0;last=Date.now();listen?.({size:cards.size,metadata:{fromCache:false},docs:[...cards].map(([id,v])=>({id,data:()=>v}))})},Math.max(0,last+400-Date.now()))};
const reload=async()=>{const d=await open;await new Promise((ok,no)=>{cards.clear();const r=d.transaction('cards').objectStore('cards').openCursor();r.onerror=()=>no(r.error);r.onsuccess=()=>{const c=r.result;if(!c)return ok();cards.set(c.key,c.value);c.continue()}});fire()};
const db={
  doc(p){const id=p.split('/')[1];const put=async v=>{await tx('cards','readwrite',s=>s.put(v,id));cards.set(id,v);fire()};
    return{set:put,update:v=>cards.has(id)?put({...cards.get(id),...v}):Promise.reject({code:'invalid_argument'}),async delete(){await tx('cards','readwrite',s=>s.delete(id));cards.delete(id);fire()}}},
  collection:()=>({onSnapshot(f,err){listen=f;reload().catch(e=>err?.(e))}})};
const assets={
  async upload(b){navigator.storage?.persist?.().catch(()=>{});const id=[...crypto.getRandomValues(new Uint8Array(12))].map(x=>x.toString(16).padStart(2,'0')).join('');await tx('blobs','readwrite',s=>s.put(b,id));return{id}},
  delete:id=>tx('blobs','readwrite',s=>s.delete(id)),
  async list(){const e=await navigator.storage.estimate();return{usage:{bytes:e.usage||0,maxBytes:e.quota||0}}}};

/* Las imágenes las sirve sw.js desde IndexedDB: hay que esperar a que controle la página */
const ready=(async()=>{if(!('serviceWorker'in navigator))return;
  await navigator.serviceWorker.register('sw.js');if(navigator.serviceWorker.controller)return;
  const r=await navigator.serviceWorker.ready;
  await new Promise(ok=>{const t=setTimeout(ok,4000);navigator.serviceWorker.addEventListener('controllerchange',()=>{clearTimeout(t);ok()},{once:true});r.active?.postMessage('claim')})})().catch(()=>{});
window.claude={async use(n){if(n==='sample')return null;await ready;return{db,assets}[n]||null}};

/* Copia: "APUNTES1" + largo del índice (uint32) + índice JSON + archivos seguidos */
const MAGIC='APUNTES1';
const PACK=200e6,media=c=>[c.img,c.thumb,c.sheet].filter(Boolean),getBlob=id=>tx('blobs','readonly',s=>s.get(id));
window.backup={
  /* reparte los apuntes en grupos de unos 200 MB */
  async plan(onlyNew){const out=[];let cur=[],n=0;
    for(const [id,c] of cards){if(onlyNew&&c.saved)continue;let z=0;for(const m of media(c))z+=(await getBlob(m))?.size||0;
      if(cur.length&&n+z>(window.PACK_TEST||PACK)){out.push(cur);cur=[];n=0}cur.push(id);n+=z}
    if(cur.length)out.push(cur);return out},
  async make(ids,k=1,of=1){const files=[],parts=[],list=ids.filter(id=>cards.has(id)).map(id=>[id,{...cards.get(id),saved:true}]);
    for(const [,c] of list)for(const id of media(c)){const b=await getBlob(id);if(b){files.push({id,type:b.type,size:b.size});parts.push(b)}}
    const j=new TextEncoder().encode(JSON.stringify({cards:list,files})),n=new Uint8Array(4);new DataView(n.buffer).setUint32(0,j.length);
    const d=new Date(),p=x=>String(x).padStart(2,'0');
    return new File([MAGIC,n,j,...parts],`aleman-${d.getFullYear()}-${p(d.getMonth()+1)}-${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}-parte-${p(k)}-de-${p(of)}.apuntes`,{type:'application/octet-stream'})},
  async mark(ids){const l=ids.filter(id=>cards.has(id)).map(id=>[id,{...cards.get(id),saved:true}]);await tx('cards','readwrite',s=>{l.forEach(([id,c])=>s.put(c,id))});l.forEach(([id,c])=>cards.set(id,c));fire()},
  async restore(f,note){if(await f.slice(0,8).text()!==MAGIC)throw{code:'format'};
    const n=new DataView(await f.slice(8,12).arrayBuffer()).getUint32(0);let m;try{m=JSON.parse(await f.slice(12,12+n).text())}catch{throw{code:'format'}}
    if(12+n+m.files.reduce((a,x)=>a+x.size,0)!==f.size)throw{code:'format'};
    const at=new Map();let o=12+n;for(const x of m.files){at.set(x.id,[o,x]);o+=x.size}
    let added=0,done=0;for(const [id,c] of m.cards){note?.(done++,m.cards.length);if(cards.has(id))continue;
      for(const b of media(c))if(at.has(b)){const [p,x]=at.get(b),buf=await f.slice(p,p+x.size).arrayBuffer();await tx('blobs','readwrite',s=>s.put(new Blob([buf],{type:x.type}),b))}
      await db.doc('cards/'+id).set(c);added++}
    return added}};
}
