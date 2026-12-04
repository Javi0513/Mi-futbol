import sys,os,re;sys.path.insert(0,os.path.dirname(os.path.abspath(__file__)))
from paths import *
import http.server,threading,functools,json
from playwright.sync_api import sync_playwright
# v11.99 Guardar el vídeo aunque el iPhone no avise de «parado» (fallo de Safari: el evento stop no llega).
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
srv=http.server.ThreadingHTTPServer(('127.0.0.1',8851),functools.partial(H,directory=APP));threading.Thread(target=srv.serve_forever,daemon=True).start()
URL='http://127.0.0.1:8851/index.html'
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
with sync_playwright() as p:
    b=p.chromium.launch(args=['--use-fake-device-for-media-stream','--use-fake-ui-for-media-stream'])
    # 1) iPhone: Parar sin aviso «stop» → «Preparando el vídeo…» y luego «Guardar en Fotos»
    pg=page(b,seed('gratis',CP(T)),ON+SINSTOP+SHARE,IOS);login(pg);abre(pg)
    pg.click('[data-cam=rec]');pg.wait_for_selector('[data-cam=stop]');pg.wait_for_timeout(4500)
    pg.click('[data-cam=stop]');pg.wait_for_timeout(300)
    check('al parar sale «Preparando el vídeo…» (no se queda colgado en «Parar»)','preparando el vídeo' in pg.locator('.cam-ui').inner_text().lower() and pg.locator('[data-cam=stop]').count()==0)
    pg.wait_for_selector('.cam-fin',timeout=9000)
    check('aunque el iPhone no avise de «parado», sale «Guardar en Fotos»',pg.locator('[data-cam=share]').is_visible() and 'guardar en fotos' in pg.locator('[data-cam=share]').inner_text().lower())
    check('y también «Guardar en Archivos»',pg.locator('[data-cam=save]').count()==1)
    pg.screenshot(path=OUT+'/grabaguarda_iphone.png')
    pg.click('[data-cam=share]');pg.wait_for_timeout(400)
    sh=pg.evaluate("window.__share||''")
    check('«Guardar en Fotos» abre compartir con el vídeo del entreno',re.match(r'entreno-mi-equipo-'+HOY+r'-\d\dh\d\d\.(mp4|webm)\|\d+$',sh) and int(sh.split('|')[1])>20000,sh)
    check('queda marcado como guardado','ya está en fotos' in pg.locator('.cam-ui').inner_text().lower())
    pg.context.close()
    # 2) Android: el grabador se paró solo sin avisar; al pulsar «Parar» sale «Guardar en el móvil» al momento
    pg=page(b,seed('gratis',CP(T)),ON+SINSTOP);login(pg);abre(pg)
    pg.click('[data-cam=rec]');pg.wait_for_selector('[data-cam=stop]');pg.wait_for_timeout(4500)
    pg.evaluate("window.__rec.stop()");pg.wait_for_timeout(500)
    pg.click('[data-cam=stop]');pg.wait_for_selector('.cam-fin',timeout=3000)
    check('grabador ya parado en silencio: «Parar» deja el vídeo listo al momento',pg.locator('[data-cam=save]').count()==1)
    with pg.expect_download() as dl:pg.click('[data-cam=save]')
    d=dl.value;sz=os.path.getsize(d.path())
    check('«Guardar en el móvil» descarga el vídeo completo',sz>20000,f'{d.suggested_filename} {sz}')
    pg.click('[data-cam=close]');pg.wait_for_timeout(200)
    check('cerrar tras guardar no pregunta nada y apaga la cámara',pg.locator('.cam').count()==0)
    pg.context.close()
    # 3) Normal (el aviso «stop» sí llega): todo igual que siempre y sin avisos raros
    pg=page(b,seed('gratis',CP(T)),ON);login(pg);abre(pg)
    pg.click('[data-cam=rec]');pg.wait_for_selector('[data-cam=stop]');pg.wait_for_timeout(2500)
    pg.click('[data-cam=stop]');pg.wait_for_selector('.cam-fin',timeout=3000)
    check('con aviso normal sale «Guardar en el móvil» enseguida',pg.locator('[data-cam=save]').count()==1)
    pg.wait_for_timeout(4500)
    check('y no se termina dos veces (sin aviso de «nada grabado»)','no se ha llegado a grabar' not in pg.locator('body').inner_text().lower())
    pg.click('[data-cam=again]');pg.wait_for_timeout(200)
    pg.click('[data-cam=rec]');pg.wait_for_selector('[data-cam=stop]');pg.wait_for_timeout(2500)
    pg.click('[data-cam=stop]');pg.wait_for_selector('.cam-fin',timeout=3000)
    check('se puede grabar otro trozo y vuelve a salir para guardar',pg.locator('[data-cam=save]').count()==1)
    pg.context.close()
    # 5) El grabador se para solo sin avisar a mitad (lo del entrenador de Android): un solo vídeo listo con lo grabado
    pg=page(b,seed('gratis',CP(T)),ON+SINSTOP);login(pg);abre(pg)
    pg.click('[data-cam=rec]');pg.wait_for_selector('[data-cam=stop]');pg.wait_for_timeout(4000)
    pg.evaluate("window.__rec.stop()")
    pg.wait_for_selector('.cam-fin',timeout=9000);pg.wait_for_timeout(500)
    check('grabador parado en silencio: no se queda «Parar»; sale un solo vídeo para guardar',pg.locator('[data-cam=stop]').count()==0 and pg.locator('[data-cam=save]').count()==1 and pg.locator('.cam-parte').count()==0)
    check('y avisa de que se paró sola','se ha parado sola' in pg.locator('body').inner_text())
    pg.context.close()
    # 6) Grabación larga sin partes: un solo vídeo
    pg=page(b,seed('gratis',CP(T)),ON);login(pg);abre(pg)
    pg.click('[data-cam=rec]');pg.wait_for_selector('[data-cam=stop]');pg.wait_for_timeout(9000)
    pg.click('[data-cam=stop]');pg.wait_for_selector('.cam-fin',timeout=9000)
    check('sin partes: todo lo grabado es un solo vídeo',pg.locator('.cam-parte').count()==0 and pg.locator('[data-cam=save]').count()==1)
    pg.context.close()
    # 4) Grabación larga (v11.99): en partes (aquí de 4 s en vez de 10 min), cada una con su botón
    pg=page(b,seed('gratis',CP(T)),ON+"window.__mfParteMs=4000;");login(pg);abre(pg)
    pg.click('[data-cam=rec]');pg.wait_for_selector('[data-cam=stop]');pg.wait_for_timeout(11000)
    pg.click('[data-cam=stop]');pg.wait_for_selector('.cam-fin',timeout=9000);pg.wait_for_timeout(1500)
    n=pg.locator('.cam-parte').count()
    check('grabación larga: sale en partes, cada una con «Guardar en el móvil»',n>=2 and pg.locator('.cam-parte [data-cam=save]').count()==n,n)
    check('la cabecera dice cuántas partes son',f'{n} partes' in pg.locator('.cam-fin').inner_text().lower())
    pg.screenshot(path=OUT+'/grabaguarda_partes.png')
    nombres=[]
    for k in range(n):
        with pg.expect_download() as dl:pg.locator('.cam-parte [data-cam=save]').nth(k).click()
        d=dl.value;nombres.append((d.suggested_filename,os.path.getsize(d.path()),open(d.path(),'rb').read(12)[4:8]))
        pg.wait_for_timeout(200)
    check('cada parte se descarga con su nombre «-parte-N» y con vídeo',all(re.search(r'-parte-%d\.(mp4|webm)$'%(k+1),x[0]) and x[1]>10000 and x[2] in (b'ftyp',b'\xa3\xdf\x9f\x42') for k,x in enumerate(nombres)),nombres)
    check("cada parte guardada sale marcada","guardada" in pg.locator(".cam-fin").inner_text().lower() and pg.locator(".cam-parte").filter(has_text=re.compile("guardada",re.I)).count()==n)
    pg.click('[data-cam=close]');pg.wait_for_timeout(300)
    check('con todas guardadas, cerrar no pregunta y apaga la cámara',pg.locator('.cam').count()==0)
    pg.context.close()
    b.close()
srv.shutdown()
errs=[e for e in errs if 'Failed to load resource' not in e]
print('PASS' if all(res) and not errs else 'FAIL',sum(res),'/',len(res),errs)
sys.exit(0 if all(res) and not errs else 1)
