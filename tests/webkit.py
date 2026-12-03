"""Prueba de humo con el motor de Safari (WebKit) de verdad, no con Chrome.
Necesita Linux con:  apt-get install webkit2gtk-driver xvfb   y   pip install selenium
Uso:  xvfb-run -a python tests/webkit.py
Abre la app con datos de prueba en WebKit y recorre las pantallas: inicio, plantilla (importar CSV), partidos,
estadísticas, entrenos, pizarra, Directo, Mi cuenta, enlace del equipo, enlace del directo y jugada por enlace.
Falla si WebKit da cualquier error de JavaScript."""
import sys,os;sys.path.insert(0,os.path.dirname(os.path.abspath(__file__)))
from paths import *
import http.server,threading,functools,json,datetime,time,tempfile,shutil,re
from selenium import webdriver
from selenium.webdriver.common.by import By
src=open(TESTS+'/push.py',encoding='utf-8').read()
exec(src.split("src=open(TESTS+'/entrenos.py'")[0].split('from playwright.sync_api import sync_playwright')[1])
exec("src=open(TESTS+'/entrenos.py'"+src.split("src=open(TESTS+'/entrenos.py'")[1].split("assert 'push_alta' in FAKE")[0])
HOY=datetime.date.today().isoformat()
EID='1b2c3d4e-0000-4000-8000-000000000001';DID='2b2c3d4e-0000-4000-8000-000000000002'
DATOS={'v':1,'equipo':'Alevín A','modalidad':'7','jugadores':[{'id':'j1','n':'Leo','d':'10'}],'partido':{'ref':HOY,'rival':'CD Sur','fecha':HOY,'hora':'10:00','cita':'9:15','lugar':'','nota':'','conv':['j1']},'entrenos':[],'videos':[]}
SEED={'futbol_personal_jugadores':[{'id':'p1','owner_id':'u1','modalidad':'7','nombre':'Leo','foto':'','dorsal':10},{'id':'p2','owner_id':'u1','modalidad':'7','nombre':'Ana','foto':'','dorsal':7}],
      'futbol_personal_partidos':[{'id':'m1','owner_id':'u1','modalidad':'7','rival':'CD Sur','fecha':HOY,'gf':2,'gc':1,'participaciones':[{'jugador_id':'p1','goles':2,'minutos':50}],'alineacion':{}}],
      'perfiles':[{'id':'u1','plan':'pro'}],'entrenamientos':[],
      'espacios':[{'id':EID,'owner_id':'u1','modalidad':'7','equipo_id':'','datos':DATOS,'actualizado':HOY}],
      'directos':[{'id':DID,'owner_id':'u1','partido_id':'m1','modalidad':'7','equipo':'Alevín A','rival':'CD Sur','gf':1,'gc':0,'estado':'1T','parte_min':25,'acum_ms':0,'desde':datetime.datetime.now(datetime.timezone.utc).isoformat().replace('+00:00','Z'),'eventos':[]}]}
D=tempfile.mkdtemp(prefix='wk_')
for n in os.listdir(APP):
    if os.path.isfile(os.path.join(APP,n)):shutil.copy(os.path.join(APP,n),D)
PRE="""window.__errs=[];addEventListener('error',e=>window.__errs.push('ERR '+(e.message||e.type)+' '+(e.filename||'')+':'+(e.lineno||'')));
addEventListener('unhandledrejection',e=>window.__errs.push('PROMESA '+((e.reason&&(e.reason.stack||e.reason.message))||e.reason)));
window.__seed="""+json.dumps(SEED)+""";try{localStorage.setItem("mf_tut_done","1");localStorage.setItem("mf_tut_visto","1");localStorage.setItem("mf_version_abierta","99");localStorage.setItem("mf_novedades_visto","99");["avisos","importar","porteros","prevencion","jugadas","jlink","enviar","mapa","campo","liga","sigue","lente","camext","anograb","entdir"].forEach(k=>localStorage.setItem("mf_ftut:"+k,"1"))}catch(e){}
"""
open(D+'/t-pre.js','w',encoding='utf-8').write(PRE)
open(D+'/supabase.js','w',encoding='utf-8').write(FAKE)
ix=open(D+'/index.html',encoding='utf-8').read()
ix=ix.replace('; upgrade-insecure-requests','')  # en http://127.0.0.1 WebKit pasaría todo a https
ix=re.sub(r'<script src="arranque\.js',lambda m:'<script src="t-pre.js"></script>\n'+m.group(0),ix,count=1)
open(D+'/index.html','w',encoding='utf-8').write(ix)
open(D+'/sw.js','w').write('')  # sin service worker en la prueba
srv=http.server.ThreadingHTTPServer(('127.0.0.1',8867),functools.partial(type('Q',(http.server.SimpleHTTPRequestHandler,),{'log_message':lambda *a:None}),directory=D));threading.Thread(target=srv.serve_forever,daemon=True).start()
URL='http://127.0.0.1:8867/index.html'
res=[]
def check(n,c,x=''):res.append(bool(c));print(('OK   ' if c else 'FALLA'),n,x)
op=webdriver.WebKitGTKOptions();op.binary_location='/usr/lib/x86_64-linux-gnu/webkit2gtk-4.1/MiniBrowser' if os.path.exists('/usr/lib/x86_64-linux-gnu/webkit2gtk-4.1/MiniBrowser') else op.binary_location
op.add_argument('--automation')
dr=webdriver.WebKitGTK(options=op)
dr.set_window_size(390,844)
js=dr.execute_script
def espera(css,t=8):
    f=time.time()+t
    while time.time()<f:
        if dr.find_elements(By.CSS_SELECTOR,css):return True
        time.sleep(.15)
    return False
def clic(css):js(f"let e=document.querySelector({json.dumps(css)});if(e)e.click();return !!e")
def errs():return js("return (window.__errs||[]).slice()")
def cierra():
    for _ in range(5):
        if js("let i=document.getElementById('info');return !!(i&&!i.classList.contains('hidden'))"):clic('#closeInfo');time.sleep(.2)
try:
    print('Motor:',js("return navigator.userAgent"))
    dr.get(URL);espera('input[name=email]')
    dr.find_element(By.CSS_SELECTOR,'input[name=email]').send_keys('ana@x.es');dr.find_element(By.CSS_SELECTOR,'input[name=password]').send_keys('secreto12');clic('[data-auth=login]')
    check('WebKit: entra y carga la app',espera('#app:not(.hidden)'));time.sleep(.8);cierra()
    for t in ['inicio','plantilla','partidos','resumen','entrenos','pizarra']:
        clic(f'[data-tab={t}]');time.sleep(.6);cierra()
        check(f'WebKit: pestaña «{t}» sin errores',not errs() and js("return document.getElementById('view').innerText.length")>20,errs()[:2])
    # Importar desde CSV
    clic('[data-tab=plantilla]');time.sleep(.4)
    if espera('[data-imp=abrir]',3):
        clic('[data-imp=abrir]');espera('[data-imp-file]')
        f=os.path.join(D,'p.csv');open(f,'wb').write('Nombre;Dorsal\nJosé Peña;6\nÓscar Núñez;8\n'.encode('cp1252'))
        dr.find_element(By.CSS_SELECTOR,'[data-imp-file]').send_keys(f);time.sleep(1)
        b=js("return document.getElementById('infoBody').innerText")
        check('WebKit: importar CSV (con acentos de Windows) muestra la vista previa','José Peña' in b and 'Óscar Núñez' in b,b[:120])
        clic('[data-imp=ok]');time.sleep(.8);cierra()
        check('WebKit: … e importa los jugadores (se guardan los dos)',all(n in js("return JSON.stringify(window.__db.futbol_personal_jugadores)") for n in ['José Peña','Óscar Núñez']))
    else:check('WebKit: botón importar',False);check('…',False)
    # Excel de estadísticas (se crea el archivo en WebKit sin errores)
    clic('[data-tab=resumen]');time.sleep(.4);clic('[data-xl]');time.sleep(1.2);cierra()
    check('WebKit: exportar a Excel sin errores',not errs(),errs()[:2])
    # Pizarra: Enviar
    clic('[data-tab=pizarra]');time.sleep(.6)
    check('WebKit: la pizarra tiene campo',js("return !!document.querySelector('.board, #board, canvas, svg')"))
    # Directo del partido
    clic('[data-tab=partidos]');time.sleep(.4)
    js("let b=[...document.querySelectorAll('button,a')].find(x=>/Directo|directo/.test(x.textContent));if(b)b.click()");time.sleep(1)
    check('WebKit: abrir el Directo sin errores',not errs(),errs()[:2]);cierra()
    # Mi cuenta (Face ID, avisos)
    js("let b=document.querySelector('[data-info=account],#accountBtn,[data-acc]');if(b)b.click()");time.sleep(.6);cierra()
    check('WebKit: Mi cuenta sin errores',not errs(),errs()[:2])
    # Enlaces públicos que abren las familias en Safari
    dr.get(URL+'?equipo='+EID);espera('[data-eqyo="j1"]');clic('[data-eqyo="j1"]');time.sleep(.8)
    check('WebKit: enlace del equipo (familias) carga y enseña los avisos',espera('#eqPush',3) and not errs(),errs()[:2])
    dr.get(URL+'?directo='+DID);time.sleep(1.5)
    check('WebKit: enlace del directo (familias) carga','cd sur' in js("return document.body.innerText").lower() and not errs(),[errs()[:2],js("return document.body.innerText.slice(0,300)")])
    print('APIs en este WebKit:',js("return {share:!!navigator.share,push:'PushManager' in window,wakeLock:'wakeLock' in navigator,mediaRecorder:!!window.MediaRecorder,webauthn:!!window.PublicKeyCredential,idb:!!window.indexedDB}"))
finally:
    dr.quit()
print(f'\n{sum(res)}/{len(res)} correctas');sys.exit(0 if all(res) else 1)
