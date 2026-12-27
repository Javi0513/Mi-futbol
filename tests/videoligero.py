import sys,os,re;sys.path.insert(0,os.path.dirname(os.path.abspath(__file__)))
from paths import *
import http.server,threading,functools,json
from playwright.sync_api import sync_playwright
# v11.126 vídeo del partido que no se guardó (torneo 26/12, iPhone): grabación «ligera» en iPhone (cada trozo ya guardado en
# «Mis vídeos» se suelta de la memoria y al parar el vídeo se monta desde ahí) y «Mis vídeos» monta cada vídeo al tocarlo.
# Base: v11.122 videoiphone.py.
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
srv=http.server.ThreadingHTTPServer(('127.0.0.1',8873),functools.partial(H,directory=APP));threading.Thread(target=srv.serve_forever,daemon=True).start()
URL='http://127.0.0.1:8873/index.html'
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

# Guarda el grabador en window.__rec (sin tocar nada más)
REC=r"""(()=>{const P=MediaRecorder.prototype,st=P.start;P.start=function(){window.__rec=this;return st.apply(this,arguments)}})();"""
AND='Mozilla/5.0 (Linux; Android 14; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Mobile Safari/537.36'
def mem(pg):return pg.evaluate("(()=>{let r=window.__rec;return {n:r.trozos.length,vivos:r.trozos.filter(Boolean).length,libre:!!r.vgLibre,vgN:r.vgN||0}})()")
def baja(pg,sel):
    with pg.expect_download() as dl:pg.click(sel)
    f=dl.value.path();return os.path.getsize(f),open(f,'rb').read(12)
def valido(hd):return hd[4:8]==b'ftyp' or hd[:4]==b'\x1a\x45\xdf\xa3'
with sync_playwright() as p:
    b=p.chromium.launch(args=['--use-fake-device-for-media-stream','--use-fake-ui-for-media-stream'])
    # 1) iPhone: mientras graba, lo ya guardado no se queda en memoria; al parar el vídeo sale entero
    pg=page(b,seed('gratis',CP(T)),ON+PV+REC,IOS);login(pg);abre(pg);graba(pg,20000)
    x=mem(pg)
    check('iPhone grabando: los trozos guardados se sueltan de la memoria',x['libre'] and x['n']>=2 and x['vivos']<=1 and x['vgN']>=x['n']-1,x)
    pg.click('[data-cam=stop]');pg.wait_for_selector('[data-vg-ok]',timeout=15000);pg.wait_for_timeout(500)
    m=metas(pg)
    check('al parar: vídeo listo y guardado en «Mis vídeos»',len(m)==1 and m[0]['fin'] and m[0]['bytes']>50000,m)
    t=pg.locator('.cam-fin').inner_text()
    check('la pantalla dice «Vídeo listo» con sus MB','Vídeo listo' in t and 'MB' in t,t[:120])
    sz,hd=baja(pg,'[data-cam=save]')
    check('«Guardar en Archivos» da el vídeo entero (todo lo grabado, no solo lo que quedaba en memoria)',valido(hd) and abs(sz-m[0]['bytes'])<4000,(sz,m[0]['bytes'],hd))
    pg.click('[data-cam=again]');pg.wait_for_timeout(300);graba(pg,5000)
    pg.click('[data-cam=stop]');pg.wait_for_selector('[data-vg-ok]',timeout=15000);pg.wait_for_timeout(500)
    m=sorted(metas(pg),key=lambda z:z['t'])
    sz,hd=baja(pg,'[data-cam=save]')
    check('un segundo vídeo seguido también sale entero y aparte',len(m)==2 and valido(hd) and abs(sz-m[1]['bytes'])<4000,(sz,[z['bytes'] for z in m]))
    pg.context.close()
    # 2) iPhone sin aviso «parado» (fallo de Safari) y sin Blob en IndexedDB: igual de entero
    pg=page(b,seed('gratis',CP(T)),ON+PV+SINSTOP+SINBLOB+SHARE,IOS);login(pg);abre(pg);graba(pg,7000)
    x=mem(pg)
    check('iPhone sin Blob: también se suelta de la memoria',x['libre'] and x['vivos']<=1,x)
    pg.click('[data-cam=stop]');pg.wait_for_selector('[data-vg-ok]',timeout=20000);pg.wait_for_timeout(500)
    m=metas(pg)
    pg.click('[data-cam=share]');pg.wait_for_timeout(500)
    sh=pg.evaluate('window.__share||""')
    check('sin aviso «parado»: «Guardar en Fotos» comparte el vídeo entero',len(m)==1 and sh and abs(int(sh.split('|')[1])-m[0]['bytes'])<4000,(sh,m))
    pg.context.close()
    # 3) Android: como siempre (en memoria; se baja solo, no se monta desde «Mis vídeos»)
    pg=page(b,seed('gratis',CP(T)),ON+PV+REC,AND);login(pg);abre(pg);graba(pg,12000)
    x=mem(pg)
    check('Android: la grabación sigue en memoria como antes',not x['libre'] and x['vivos']==x['n'] and x['n']>=2,x)
    with pg.expect_download() as dl:pg.click('[data-cam=stop]')
    f=dl.value.path();m=metas(pg)
    check('Android: al parar se baja solo, entero',valido(open(f,'rb').read(12)) and abs(os.path.getsize(f)-m[0]['bytes'])<4000,(os.path.getsize(f),m))
    pg.context.close()
    # 4) «Mis vídeos» con varios vídeos: la lista sale sin montarlos y cada uno se monta al tocarlo
    pg=page(b,seed('gratis',CP(T)),ON+PV+TRES+SHARE,IOS);login(pg);pg.wait_for_timeout(500)
    pg.evaluate("""()=>{window.__nf=0;const F=window.File;window.File=function(a,n,o){window.__nf++;return new F(a,n,o)};window.File.prototype=F.prototype}""")
    pg.click('#acct');pg.click('#info [data-info=videos]');pg.wait_for_selector('#info .vg-v')
    n0=pg.evaluate('window.__nf');t=pg.locator('#infoBody').inner_text()
    check('abrir «Mis vídeos» no monta ningún vídeo (no llena la memoria)',n0==0 and pg.locator('#info .vg-v').count()==3,(n0,t[-200:]))
    pg.locator('#info [data-vg=share]').nth(1).click();pg.wait_for_timeout(600)
    sh=pg.evaluate('window.__share||""')
    check('«Guardar en Fotos» monta solo ese vídeo y lo comparte',sh.startswith('viejo-1.webm|100') and pg.evaluate('window.__nf')==1,(sh,pg.evaluate('window.__nf')))
    pg.locator('#info [data-vg=ver]').nth(0).click();pg.wait_for_timeout(500)
    check('«▶ Ver» de otro vídeo lo monta y lo pone',pg.locator('#info video.vg-play').count()==1 and pg.evaluate('window.__nf')==2)
    pg.locator('#info [data-vg=del]').nth(2).click();pg.wait_for_timeout(500)
    check('«Borrar» funciona sin montarlo',pg.locator('#info .vg-v').count()==2 and len(metas(pg))==2 and pg.evaluate('window.__nf')==2)
    pg.context.close()
    b.close()
srv.shutdown()
errs=[e for e in errs if 'Failed to load resource' not in e]
print('PASS' if all(res) and not errs else 'FAIL',sum(res),'/',len(res),errs)
sys.exit(0 if all(res) and not errs else 1)
