import sys,os,re;sys.path.insert(0,os.path.dirname(os.path.abspath(__file__)))
from paths import *
import http.server,threading,functools,json
from playwright.sync_api import sync_playwright
# v11.102 «Mis vídeos»: al parar (o si la app se cierra grabando) el vídeo se guarda solo en el móvil (IndexedDB); en Android además se baja solo.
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
srv=http.server.ThreadingHTTPServer(('127.0.0.1',8857),functools.partial(H,directory=APP));threading.Thread(target=srv.serve_forever,daemon=True).start()
URL='http://127.0.0.1:8857/index.html'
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
with sync_playwright() as p:
    b=p.chromium.launch(args=['--use-fake-device-for-media-stream','--use-fake-ui-for-media-stream'])
    # 1) Android: al parar, sin tocar nada, queda en «Mis vídeos» y se baja solo a Descargas
    pg=page(b,seed('gratis',CP(T)),ON+PV)
    CFGI=open(os.path.join(APP,'config.js')).read().replace('noInicio: true','noInicio: false')
    pg.route('**/config.js*',lambda r:r.fulfill(content_type='application/javascript',body=CFGI))
    login(pg);abre(pg);graba(pg)
    with pg.expect_download(timeout=15000) as dl:pg.click('[data-cam=stop]')
    d=dl.value;sz=os.path.getsize(d.path())
    check('Android: al parar el vídeo se baja solo (sin pulsar «Guardar»)',sz>20000 and re.search(r'^entreno-.*\.(mp4|webm)$',d.suggested_filename),f'{d.suggested_filename} {sz}')
    pg.wait_for_selector('[data-vg-ok]',timeout=5000)
    check('y la cámara dice «Guardado solo en Mis vídeos» y en Descargas','guardado solo en «mis vídeos»' in pg.locator('.cam-fin').inner_text().lower() and 'descargas' in pg.locator('.cam-fin').inner_text().lower())
    check('aviso «✅ Vídeo guardado solo»','guardado solo' in pg.locator('#message').inner_text().lower(),pg.locator('#message').inner_text())
    m=metas(pg)
    check('en el móvil (IndexedDB, base «mf_grabaciones», distinta de la de vídeos de jugadas «mf_videos») queda el vídeo terminado, con su tamaño y nombre',len(m)==1 and m[0]['fin'] and m[0]['bytes']>20000 and m[0]['nombre']==d.suggested_filename and m[0]['pasado'],m)
    check('el vídeo guardado en el móvil es igual de grande que el descargado',abs(m[0]['bytes']-sz)<2000,(m[0]['bytes'],sz))
    pg.screenshot(path=OUT+'/videosolo_android.png')
    dlg=[];pg.on('dialog',lambda x:dlg.append(x.message))
    pg.click('[data-cam=close]');pg.wait_for_timeout(300)
    check('cerrar no pregunta nada (ya está guardado)',pg.locator('.cam').count()==0 and not dlg,dlg)
    pg.click('[data-tab=inicio]');pg.wait_for_timeout(300)
    check('Inicio › «Mis vídeos» dice «1 vídeo guardado»','1 vídeo guardado' in pg.locator('#view [data-ini=videos]').inner_text())
    pg.click('#view [data-ini=videos]');pg.wait_for_selector('#info .vg-v')
    t=pg.locator('#infoBody').inner_text()
    check('«Mis vídeos» lo lista (entreno, ✓ En tu móvil) con el uso del plan gratis','Entreno' in t and 'En tu móvil' in t and '1/3' in t,t[:300])
    check('en Android sale la casilla «bajar también a Descargas» marcada',pg.locator('#info [data-vg=auto]').is_checked())
    pg.click('#info [data-vg=ver]');pg.wait_for_timeout(800)
    check('«▶ Ver» lo reproduce en la app',pg.evaluate("(()=>{let v=document.querySelector('#info video.vg-play');return !!v&&v.readyState>=1})()"))
    pg.screenshot(path=OUT+'/videosolo_panel.png')
    with pg.expect_download() as dl:pg.click('#info [data-vg=save]')
    check('«Guardar en el móvil» lo descarga otra vez desde «Mis vídeos»',os.path.getsize(dl.value.path())==sz)
    pg.click('#info [data-vg=del]');pg.wait_for_timeout(500)
    check('«Borrar» lo quita de la app',metas(pg)==[] and pg.locator('#info .vg-v').count()==0)
    pg.context.close()
    # 2) Sin la bajada automática: solo en «Mis vídeos», sin descarga
    pg=page(b,seed('gratis',CP(T)),ON+PV+"localStorage.setItem('mf_vg_auto','0');");login(pg);abre(pg);graba(pg,2500)
    dls=[];pg.on('download',lambda x:dls.append(x))
    pg.click('[data-cam=stop]');pg.wait_for_selector('[data-vg-ok]',timeout=8000);pg.wait_for_timeout(800)
    check('con la casilla quitada no se descarga, pero queda en «Mis vídeos»',not dls and len(metas(pg))==1 and 'guardar en el móvil' in pg.locator('.cam-fin').inner_text().lower())
    pg.context.close()
    # 3) La app se cierra grabando: al volver, «Tu vídeo está a salvo» con lo grabado
    pg=page(b,seed('gratis',CP(T)),ON+PV);login(pg);abre(pg);graba(pg,9000)
    login(pg);pg.wait_for_timeout(1200)
    check('al volver a abrir sale «Tu vídeo está a salvo»','a salvo' in pg.locator('#infoTitle').inner_text().lower(),pg.locator('#infoTitle').inner_text())
    pg.click('#info [data-info=videos]');pg.wait_for_selector('#info .vg-v')
    t=pg.locator('#infoBody').inner_text();m=metas(pg)
    check('y en «Mis vídeos» está lo grabado hasta que se cerró',len(m)==1 and m[0]['fin'] and m[0]['bytes']>20000 and 'se cerró grabando' in t,(m,t[:200]))
    with pg.expect_download() as dl:pg.click('#info [data-vg=save]')
    f=dl.value.path();hd=open(f,'rb').read(12)
    check('el vídeo rescatado es un vídeo de verdad',os.path.getsize(f)>20000 and (hd[4:8]==b'ftyp' or hd[:4]==b'\x1a\x45\xdf\xa3'),hd)
    pg.context.close()
    # 4) iPhone: no se puede meter en Fotos sin tocar; queda en «Mis vídeos» y sale «Guardar en Fotos»
    pg=page(b,seed('gratis',CP(T)),ON+PV+SHARE,IOS);login(pg);abre(pg);graba(pg,2500)
    dls=[];pg.on('download',lambda x:dls.append(x))
    pg.click('[data-cam=stop]');pg.wait_for_selector('[data-vg-ok]',timeout=8000);pg.wait_for_timeout(500)
    t=pg.locator('.cam-fin').inner_text().lower()
    check('iPhone: guardado solo en «Mis vídeos», sin descarga, y sigue «Guardar en Fotos»',not dls and 'guardado solo' in t and pg.locator('[data-cam=share]').count()==1 and len(metas(pg))==1)
    pg.screenshot(path=OUT+'/videosolo_iphone.png')
    pg.click('[data-cam=share]');pg.wait_for_timeout(500)
    check('«Guardar en Fotos» lo marca como pasado al móvil',metas(pg)[0]['pasado'])
    pg.click('[data-cam=close]');pg.wait_for_timeout(300)
    pg.click('#acct');pg.click('#info [data-info=videos]');pg.wait_for_selector('#info .vg-v')
    check('iPhone: en «Mis vídeos» no sale la casilla de Descargas y sí «Guardar en Fotos»',pg.locator('#info [data-vg=auto]').count()==0 and pg.locator('#info [data-vg=share]').count()==1)
    pg.context.close()
    # 5) Plan gratis con 3 vídeos ya guardados: el 4º se guarda igual, pero se queda 7 días
    pg=page(b,seed('gratis',CP(T)),ON+PV+TRES+"localStorage.setItem('mf_vg_auto','0');");login(pg);abre(pg);graba(pg,2500)
    pg.click('[data-cam=stop]');pg.wait_for_selector('[data-vg-ok]',timeout=8000);pg.wait_for_timeout(800)
    m=metas(pg);nuevo=[x for x in m if not x['id'].startswith('v')]
    check('gratis: el 4º vídeo se guarda pero se borra de la app en 7 días',len(m)==4 and nuevo and nuevo[0]['extra']>0 and '7 días' in pg.locator('#message').inner_text(),pg.locator('#message').inner_text())
    pg.context.close()
    pg=page(b,seed('pro',CP(T)),ON+PV+TRES+"localStorage.setItem('mf_vg_auto','0');");login(pg);abre(pg);graba(pg,2500)
    pg.click('[data-cam=stop]');pg.wait_for_selector('[data-vg-ok]',timeout=8000);pg.wait_for_timeout(800)
    m=metas(pg);nuevo=[x for x in m if not x['id'].startswith('v')]
    check('Pro: sin límite (no caduca)',len(m)==4 and nuevo and not nuevo[0]['extra'])
    pg.context.close()
    # 6) Emitir no es Pro aquí (entreno), pero la guía lo explica
    pg=page(b,seed('gratis',CP(T)),ON);login(pg)
    pg.click('#acct');pg.click('#info [data-info=ayuda]');pg.wait_for_timeout(300)
    check('la Guía de uso explica «Mis vídeos»','Mis vídeos: el vídeo se guarda solo' in pg.evaluate("document.querySelector('#infoBody').textContent"))
    pg.context.close()
    b.close()
srv.shutdown()
errs=[e for e in errs if 'Failed to load resource' not in e]
print('PASS' if all(res) and not errs else 'FAIL',sum(res),'/',len(res),errs)
sys.exit(0 if all(res) and not errs else 1)
