import sys,os,re;sys.path.insert(0,os.path.dirname(os.path.abspath(__file__)))
from paths import *
import http.server,threading,functools,json
from playwright.sync_api import sync_playwright
# v11.122 vídeo que no se guardaba en iPhone (26/12): trozos como bytes si Safari no deja guardar Blob, pedir datos si el móvil no los da, y «Mis vídeos» rescata sin reabrir.
# Base: v11.102 «Mis vídeos»: al parar (o si la app se cierra grabando) el vídeo se guarda solo en el móvil (IndexedDB); en Android además se baja solo.
# Antes: grabar el entreno (v9.5): cámara desde la pestaña Entrenos, sin marcador ni emisión, el vídeo se guarda en el móvil.
# Mismo Supabase simulado que teams.py. Supabase simulado con filtros eq / is / in encadenados,
# borrado en cascada de jugadores y partidos al borrar su equipo, y la tabla equipos opcional.
FAKE=r"""
window.__calls=[];
window.__db=window.__seed||{};
const CP=(x)=>JSON.parse(JSON.stringify(x));
window.supabase={createClient:()=>{let cb=null,session=null;
 const q=(t)=>{let F=[],op='select',payload=null,sel=false;
  const ok=(r)=>F.every(([k,c,v])=>k==='eq'?r[c]===v:k==='is'?(r[c]==null)===(v===null):v.includes(r[c]));
  const o={select(){sel=true;return o},order(){return o},eq(c,v){F.push(['eq',c,v]);return o},is(c,v){F.push(['is',c,v]);return o},in(c,v){F.push(['in',c,v]);return o},
  insert(p){op='insert';payload=p;return o},update(p){op='update';payload=p;return o},delete(){op='delete';return o},
  then(res){let out;
   if(window.__noTeams&&t==='equipos')out={data:null,error:{message:'relation "public.equipos" does not exist'}};
   else{let rows=window.__db[t]=window.__db[t]||[];
    if(op==='select')out={data:rows.filter(ok).map(CP),error:null};
    else if(op==='insert'){let r=CP(payload);if(t==='equipos')r.created_at=new Date(Date.now()+rows.length).toISOString();rows.push(r);window.__calls.push(['insert',t,r]);out={data:sel?[CP(r)]:null,error:null}}
    else if(op==='update'){rows.filter(ok).forEach(r=>Object.assign(r,CP(payload)));window.__calls.push(['update',t,payload]);out={data:null,error:null}}
    else{let gone=rows.filter(ok).map(r=>r.id);window.__db[t]=rows.filter(r=>!ok(r));window.__calls.push(['delete',t]);
      if(t==='equipos')['futbol_personal_jugadores','futbol_personal_partidos'].forEach(k=>window.__db[k]=(window.__db[k]||[]).filter(r=>!gone.includes(r.equipo_id)));
      out={error:null}}}
   return Promise.resolve(out).then(res)}};return o};
 return{from:q,rpc:async()=>({error:null}),
  auth:{getSession:async()=>({data:{session}}),
   onAuthStateChange(c){cb=c;setTimeout(()=>c('INITIAL_SESSION',null),0);return{data:{subscription:{}}}},
   signInWithPassword:async()=>{session={user:{id:'u1',email:'ana@x.es'}};cb('SIGNED_IN',session);return{data:{session},error:null}},
   getUser:async()=>({data:{user:session&&session.user}}),signOut:async()=>{session=null;cb('SIGNED_OUT',null)}}}}};
"""

CP=lambda x:json.loads(json.dumps(x))
import datetime
HOY=datetime.date.today().isoformat()
P=[{'id':f'p{i}','owner_id':'u1','modalidad':'7','nombre':f'J{i}','foto':''} for i in range(4)]
def seed(plan,tr=None):
    d={'futbol_personal_jugadores':CP(P),'futbol_personal_partidos':[],'perfiles':[{'id':'u1','plan':plan}]}
    if tr is not None:d['entrenamientos']=tr
    return d
class H(http.server.SimpleHTTPRequestHandler):
    def log_message(self,*a):pass
srv=http.server.ThreadingHTTPServer(('127.0.0.1',8871),functools.partial(H,directory=APP));threading.Thread(target=srv.serve_forever,daemon=True).start()
URL='http://127.0.0.1:8871/index.html'
res=[];errs=[]
def check(n,c,x=''):res.append(bool(c));print(('OK   ' if c else 'FALLA'),n,x)
def page(b,sd,extra='',ua=None):
    pg=b.new_context(viewport={'width':390,'height':844},**({'user_agent':ua} if ua else {}),service_workers='block',accept_downloads=True,permissions=['camera','microphone']).new_page()
    pg.on('pageerror',lambda e:errs.append('PAGEERR '+str(e)));pg.on('console',lambda m:errs.append(m.text) if m.type=='error' else None)
    pg.on('dialog',lambda d:d.accept())
    pg.route('**/supabase.js',lambda r:r.fulfill(content_type='application/javascript',body=FAKE))
    pg.add_init_script('window.__seed='+json.dumps(sd)+';'+extra)
    return pg
def login(pg):
    pg.goto(URL);pg.fill('input[name=email]','ana@x.es');pg.fill('input[name=password]','secreto12');pg.click('[data-auth=login]');pg.wait_for_selector('#app:not(.hidden)');pg.wait_for_timeout(300)
DB=lambda pg,js:pg.evaluate('(()=>{let d=window.__db;return '+js+'})()')

ON="localStorage.setItem('mf_entrenos:u1','1');"
# Simula el fallo de Safari: el aviso «stop» nunca llega; guardamos el grabador en window.__rec
SINSTOP=r"""
(()=>{const P=MediaRecorder.prototype,st=P.start;
P.start=function(){window.__rec=this;return st.apply(this,arguments)};
Object.defineProperty(P,'onstop',{configurable:true,get(){return null},set(f){}});
const ae=P.addEventListener;P.addEventListener=function(t){if(t==='stop')return;return ae.apply(this,arguments)};})();
"""
IOS='Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1'
SHARE="navigator.canShare=()=>true;navigator.share=async(o)=>{window.__share=o.files[0].name+'|'+o.files[0].size};"
T=[{'id':'t1','owner_id':'u1','modalidad':'7','fecha':HOY,'asistencia':{}}]
def abre(pg):
    pg.click('[data-tab=entrenos]');pg.wait_for_selector('#view [data-tr=rec]');pg.click('#view [data-tr=rec]');pg.wait_for_selector('.cam canvas')
    pg.wait_for_function("()=>document.querySelector('.cam canvas').width>0",timeout=5000);pg.wait_for_timeout(400)

PV="window.__probarVg=true;"
def metas(pg):return pg.evaluate("""()=>new Promise(ok=>{let r=indexedDB.open('mf_grabaciones',1);r.onupgradeneeded=()=>{let d=r.result;d.createObjectStore('meta',{keyPath:'id'});d.createObjectStore('trozos',{autoIncrement:true}).createIndex('id','id')};r.onsuccess=()=>{let d=r.result,g=d.transaction('meta').objectStore('meta').getAll();g.onsuccess=()=>{ok(g.result);d.close()}}})""")
# Tres vídeos ya guardados (para el tope del plan gratis)
TRES=r"""
(()=>{if(sessionStorage.getItem('__tres'))return;sessionStorage.setItem('__tres','1');let r=indexedDB.open('mf_grabaciones',1);r.onupgradeneeded=()=>{let d=r.result;d.createObjectStore('meta',{keyPath:'id'});d.createObjectStore('trozos',{autoIncrement:true}).createIndex('id','id')};
r.onsuccess=()=>{let d=r.result,tx=d.transaction(['meta','trozos'],'readwrite');for(let i=0;i<3;i++){let id='v'+i;tx.objectStore('meta').put({id,uid:'u1',tipo:'video/webm',t:Date.now()-864e5*(i+1),dur:60000,bytes:100,fin:true,entreno:true,nombre:'viejo-'+i+'.webm',pasado:false,extra:0});tx.objectStore('trozos').add({id,b:new Blob([new Uint8Array(100)],{type:'video/webm'})})}tx.oncomplete=()=>d.close()}})();
"""

def graba(pg,ms=4000):
    pg.click('[data-cam=rec]');pg.wait_for_selector('[data-cam=stop]');pg.wait_for_timeout(ms)
def trozos(pg):return pg.evaluate("""()=>new Promise(ok=>{let r=indexedDB.open('mf_grabaciones',1);r.onsuccess=()=>{let d=r.result,g=d.transaction('trozos').objectStore('trozos').getAll();g.onsuccess=()=>{ok(g.result.map(x=>({b:!!x.b,a:x.a?x.a.byteLength:0})));d.close()}}})""")
# Como en algunos iPhone: IndexedDB no deja guardar Blob («Error preparing Blob/File data»)
SINBLOB=r"""(()=>{const ad=IDBObjectStore.prototype.add;IDBObjectStore.prototype.add=function(v){if(v&&v.b instanceof Blob)throw new DOMException('Error preparing Blob/File data to be stored in object store','UnknownError');return ad.apply(this,arguments)}})();"""
# Como en algunos móviles: el grabador no entrega nada hasta que se le pide (no hace caso al «cada 2 s»)
SINTROZOS=r"""(()=>{const P=MediaRecorder.prototype,d=Object.getOwnPropertyDescriptor(P,'ondataavailable'),rd=P.requestData;
Object.defineProperty(P,'ondataavailable',{configurable:true,get(){return this.__fn||null},set(f){this.__fn=f;this.__buf=[];d.set.call(this,(e)=>{this.__buf.push(e.data);if(this.state==='inactive'||this.__pide){this.__pide=false;let bl=new Blob(this.__buf.splice(0),{type:e.data.type});f({data:bl})}})}});
P.requestData=function(){this.__pide=true;return rd.call(this)}})();"""
with sync_playwright() as p:
    b=p.chromium.launch(args=['--use-fake-device-for-media-stream','--use-fake-ui-for-media-stream'])
    # 1) iPhone sin Blob en IndexedDB: se guarda igual (como bytes) y sale en «Mis vídeos»
    pg=page(b,seed('gratis',CP(T)),ON+PV+SHARE+SINBLOB,IOS);login(pg);abre(pg);graba(pg,5000)
    pg.click('[data-cam=stop]');pg.wait_for_selector('[data-vg-ok]',timeout=10000);pg.wait_for_timeout(500)
    m=metas(pg);tz=trozos(pg)
    check('iPhone sin Blob: el vídeo queda guardado en «Mis vídeos» (trozos como bytes)',len(m)==1 and m[0]['fin'] and m[0]['bytes']>20000 and not m[0]['parcial'] and tz and all(x['a'] and not x['b'] for x in tz),(m,tz[:3]))
    check('y no sale el aviso falso de «No queda espacio»','espacio' not in pg.locator('#message').inner_text().lower(),pg.locator('#message').inner_text())
    check('suma de los trozos = tamaño guardado',sum(x['a'] for x in tz)==m[0]['bytes'],(sum(x['a'] for x in tz),m[0]['bytes']))
    pg.click('[data-cam=close]');pg.wait_for_timeout(300)
    pg.click('#acct');pg.click('#info [data-info=videos]');pg.wait_for_selector('#info .vg-v')
    pg.click('#info [data-vg=ver]');pg.wait_for_timeout(1000)
    check('«▶ Ver» lo reproduce',pg.evaluate("(()=>{let v=document.querySelector('#info video.vg-play');return !!v&&v.readyState>=1})()"))
    with pg.expect_download() as dl:pg.click('#info [data-vg=save]')
    f=dl.value.path();hd=open(f,'rb').read(12)
    check('y «Guardar en Archivos» da un vídeo de verdad, entero',abs(os.path.getsize(f)-m[0]['bytes'])<4000 and (hd[4:8]==b'ftyp' or hd[:4]==b'\x1a\x45\xdf\xa3'),(os.path.getsize(f),hd))
    pg.context.close()
    # 2) El grabador no da trozos solo: la app los pide (cada ~8-10 s), así si se cierra la app queda casi todo
    pg=page(b,seed('gratis',CP(T)),ON+PV+SINTROZOS,IOS);login(pg);abre(pg);graba(pg,30000)
    m=metas(pg)
    check('sin trozos automáticos: a los 30 s ya hay varios trozos guardado',len(m)==1 and len(trozos(pg))>=3 and m[0]['bytes']>100000,(m,len(trozos(pg))))
    login(pg);pg.wait_for_timeout(1200)
    check('al reabrir, «Tu vídeo está a salvo»','a salvo' in pg.locator('#infoTitle').inner_text().lower())
    m=metas(pg)
    check('con casi todo lo grabado (más de 20 s)',len(m)==1 and m[0]['fin'] and m[0]['dur']>20000,m)
    pg.context.close()
    # 3) Un vídeo a medias sin terminar sale en «Mis vídeos» sin tener que reabrir la app
    pg=page(b,seed('gratis',CP(T)),ON+PV);login(pg);pg.wait_for_timeout(500)
    pg.evaluate("""()=>new Promise(ok=>{let r=indexedDB.open('mf_grabaciones',1);r.onupgradeneeded=()=>{let d=r.result;d.createObjectStore('meta',{keyPath:'id'});d.createObjectStore('trozos',{autoIncrement:true}).createIndex('id','id')};r.onsuccess=()=>{let d=r.result,tx=d.transaction(['meta','trozos'],'readwrite');tx.objectStore('meta').put({id:'h1',uid:'u1',tipo:'video/webm',t:Date.now()-60000,dur:50000,bytes:300,fin:false,entreno:false,nombre:'',pasado:false,extra:0});tx.objectStore('trozos').add({id:'h1',b:new Blob([new Uint8Array(300)],{type:'video/webm'})});tx.oncomplete=()=>{d.close();ok()}}})""")
    pg.click('#acct');pg.click('#info [data-info=videos]');pg.wait_for_selector('#info .vg-v',timeout=5000)
    t=pg.locator('#infoBody').inner_text();m=metas(pg)
    check('«Mis vídeos» lo muestra ya (Partido, «se cerró grabando»)','Partido' in t and 'se cerró grabando' in t and m[0]['fin'] and m[0]['nombre'].startswith('partido-'),(t[-300:],m))
    pg.context.close()
    b.close()
srv.shutdown()
errs=[e for e in errs if 'Failed to load resource' not in e]
print('PASS' if all(res) and not errs else 'FAIL',sum(res),'/',len(res),errs)
sys.exit(0 if all(res) and not errs else 1)
