import sys,os,re;sys.path.insert(0,os.path.dirname(os.path.abspath(__file__)))
from paths import *
import http.server,threading,functools,json,datetime
from playwright.sync_api import sync_playwright
# v11.99 Rescate de vídeos: un entrenador (Android) grabó el entreno y al parar no pudo guardarlo. Ahora cada trozo
# de la grabación se copia en el propio móvil (IndexedDB) y, si la app se cierra o se recarga sin guardar, al
# abrirla sale «Tienes un vídeo sin guardar» para guardarlo. Al guardarlo o descartarlo se borra.
FAKE=re.search(r'FAKE=r"""(.*?)"""',open(os.path.join(TESTS,'grabaentreno.py'),encoding='utf-8').read(),re.S).group(1)
HOY=datetime.date.today().isoformat()
SEED={'futbol_personal_jugadores':[{'id':f'p{i}','owner_id':'u1','modalidad':'7','nombre':f'J{i}','foto':''} for i in range(4)],'futbol_personal_partidos':[],'perfiles':[{'id':'u1','plan':'gratis'}],'entrenamientos':[{'id':'t1','owner_id':'u1','modalidad':'7','fecha':HOY,'asistencia':{}}]}
class H(http.server.SimpleHTTPRequestHandler):
    def log_message(self,*a):pass
srv=http.server.ThreadingHTTPServer(('127.0.0.1',8899),functools.partial(H,directory=APP));threading.Thread(target=srv.serve_forever,daemon=True).start()
URL='http://127.0.0.1:8899/index.html'
res=[];errs=[]
def check(n,c,x=''):res.append(bool(c));print(('OK   ' if c else 'FALLA'),n,x)
NIDB="""(async()=>{let d=await new Promise(r=>{let q=indexedDB.open('mf_rescate',1);q.onsuccess=()=>r(q.result);q.onerror=()=>r(null)});
 if(!d||!d.objectStoreNames.contains('meta'))return [0,0];let tx=d.transaction(['meta','trozos']);
 let a=await new Promise(r=>{let q=tx.objectStore('meta').count();q.onsuccess=()=>r(q.result)});let b=await new Promise(r=>{let q=tx.objectStore('trozos').count();q.onsuccess=()=>r(q.result)});d.close();return [a,b]})()"""
def login(pg):
    pg.goto(URL);pg.fill('input[name=email]','ana@x.es');pg.fill('input[name=password]','secreto12');pg.click('[data-auth=login]');pg.wait_for_selector('#app:not(.hidden)');pg.wait_for_timeout(600)
def graba(pg,seg):
    if pg.locator('#info').is_visible() and 'sin guardar' not in pg.locator('#infoTitle').inner_text():pg.click('#closeInfo')
    pg.click('[data-tab=entrenos]');pg.wait_for_selector('#view [data-tr=rec]');pg.click('#view [data-tr=rec]');pg.wait_for_selector('.cam canvas')
    pg.wait_for_function("()=>document.querySelector('.cam canvas').width>0",timeout=5000);pg.wait_for_timeout(400)
    pg.click('[data-cam=rec]');pg.wait_for_selector('[data-cam=stop]');pg.wait_for_timeout(seg*1000)
with sync_playwright() as p:
    b=p.chromium.launch(args=['--use-fake-device-for-media-stream','--use-fake-ui-for-media-stream'])
    ctx=b.new_context(viewport={'width':390,'height':844},service_workers='block',accept_downloads=True,permissions=['camera','microphone'])
    ctx.add_init_script('window.__seed='+json.dumps(SEED)+";window.__probarRescate=true;localStorage.setItem('mf_entrenos:u1','1');localStorage.setItem('mf_novedades_visto','99');")
    pg=ctx.new_page()
    pg.on('pageerror',lambda e:errs.append('PAGEERR '+str(e)));pg.on('console',lambda m:errs.append(m.text) if m.type=='error' else None)
    pg.on('dialog',lambda d:d.accept())
    pg.route('**/supabase.js',lambda r:r.fulfill(content_type='application/javascript',body=FAKE))
    login(pg)
    # 1) Graba 5 s y la app se recarga sin parar (como si el móvil la cerrara)
    graba(pg,7.0)
    n=pg.evaluate(NIDB)
    check('mientras graba, los trozos se copian en el móvil',n[0]==1 and n[1]>=2,n)
    pg.reload();pg.fill('input[name=email]','ana@x.es');pg.fill('input[name=password]','secreto12');pg.click('[data-auth=login]');pg.wait_for_selector('#app:not(.hidden)')
    pg.wait_for_selector('#info:not(.hidden) [data-resc=save]',timeout=8000)
    t=pg.locator('#infoBody').inner_text()
    check('al volver a abrir la app sale «Tienes un vídeo sin guardar»','sin guardar' in pg.locator('#infoTitle').inner_text().lower() and 'entreno' in t.lower(),t[:300])
    pg.wait_for_timeout(800);pg.screenshot(path=OUT+'/rescate_aviso.png')
    with pg.expect_download() as dl:pg.click('[data-resc=save]')
    d=dl.value;sz=os.path.getsize(d.path())
    check('se puede guardar lo grabado, con el nombre del entreno',d.suggested_filename.startswith('entreno-') and sz>20000,f'{d.suggested_filename} {sz}')
    check('después pregunta si ya lo tiene antes de quitarlo','ya lo tengo' in pg.locator('[data-resc=del]').inner_text().lower() and pg.evaluate(NIDB)[0]==1)
    pg.click('[data-resc=del]');pg.wait_for_timeout(500)
    check('«Ya lo tengo» lo quita del móvil y cierra el aviso',pg.evaluate(NIDB)==[0,0] and pg.locator('#info').is_hidden(),pg.evaluate(NIDB))
    # 2) Grabar, parar y guardar: no queda nada
    graba(pg,2.5);pg.click('[data-cam=stop]');pg.wait_for_selector('.cam-fin')
    check('al parar sigue copiado hasta que se guarde',pg.evaluate(NIDB)[0]==1)
    with pg.expect_download() as dl:pg.click('[data-cam=save]')
    pg.wait_for_timeout(500)
    check('al guardarlo se borra la copia',pg.evaluate(NIDB)==[0,0],pg.evaluate(NIDB))
    pg.click('[data-cam=close]');pg.wait_for_timeout(300)
    # 3) Grabar, parar y descartar («Grabar otro trozo» sin guardar): se borra
    graba(pg,2.5);pg.click('[data-cam=stop]');pg.wait_for_selector('.cam-fin');pg.click('[data-cam=again]');pg.wait_for_timeout(500)
    check('al descartarlo se borra la copia',pg.evaluate(NIDB)==[0,0],pg.evaluate(NIDB))
    pg.click('[data-cam=close]');pg.wait_for_timeout(300)
    # 4) Borrar desde el aviso
    graba(pg,4.5);pg.reload();pg.fill('input[name=email]','ana@x.es');pg.fill('input[name=password]','secreto12');pg.click('[data-auth=login]');pg.wait_for_selector('#app:not(.hidden)')
    pg.wait_for_selector('#info:not(.hidden) [data-resc=del]',timeout=8000);pg.click('[data-resc=del]');pg.wait_for_timeout(500)
    check('«Borrar este vídeo» lo quita',pg.evaluate(NIDB)==[0,0] and pg.locator('#info').is_hidden())
    # 5) En Android se graba el micro directo, como antes de la v11.72 (el mezclador es solo para iPhone/iPad)
    graba(pg,1.5)
    check('v11.99: en Android la grabación lleva el micro directo (sin mezclador)',pg.evaluate("(()=>{let c=window.__mfCam();return !c.ac&&!c.usaMezcla&&c.out.getAudioTracks().every(t=>c.s.getAudioTracks().includes(t))})()"))
    pg.click('[data-cam=stop]');pg.wait_for_selector('.cam-fin');pg.click('[data-cam=again]');pg.click('[data-cam=close]')
    b.close()
print('errores:',errs[:5])
check('sin errores en la consola',not errs,errs[:3])
print('PASS',sum(res),'/',len(res),[i for i,x in enumerate(res) if not x])
sys.exit(0 if all(res) else 1)
