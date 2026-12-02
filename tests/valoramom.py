# v11.92: pedir la valoración de Google Play en un buen momento (partido ganado o resumen compartido), sin ser pesado
import sys,os;sys.path.insert(0,os.path.dirname(os.path.abspath(__file__)))
from paths import *
import http.server,threading,functools,json,datetime,time
from playwright.sync_api import sync_playwright
from fake2 import FAKE2
srv=http.server.ThreadingHTTPServer(('127.0.0.1',8873),functools.partial(type('Q',(http.server.SimpleHTTPRequestHandler,),{'log_message':lambda *a:None}),directory=APP));threading.Thread(target=srv.serve_forever,daemon=True).start()
res=[];errs=[]
def check(n,c,x=''):res.append(bool(c));print(('OK   ' if c else 'FALLA'),n,x)
CFG=open(os.path.join(APP,'config.js')).read().replace("window.APP_CONFIG = {","window.APP_CONFIG = {noTutorial:true,noInicio:true,")
AND='Mozilla/5.0 (Linux; Android 14; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Mobile Safari/537.36'
IOS='Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1'
AYER=(datetime.date.today()-datetime.timedelta(days=1)).isoformat()
NOM=['Hugo','Leo','Mario','Pablo','Dani','Álex','Iker','Nico','Saúl']
J=[{'id':f'j{i}','owner_id':'u1','modalidad':'7','nombre':n,'dorsal':i+1,'foto':'','created_at':''} for i,n in enumerate(NOM)]
PART=[{'id':f'j{i}','minutes':50,'goals':[0,0,0,2,1,0,0,0,0][i],'starter':i<7} for i in range(9)]
def M(gf,gc):return [{'id':'m1','owner_id':'u1','modalidad':'7','fecha':'2026-11-08','rival':'Los Pinos','participaciones':json.dumps(PART),'alineacion':json.dumps({'formation':'2-3-1','slots':{},'resultado':{'gf':gf,'gc':gc}}),'created_at':''}]
DIR=[{'id':'00000000-0000-4000-8000-000000000001','owner_id':'u1','partido_id':'m1','modalidad':'7','equipo':'Mi equipo','rival':'Los Pinos','gf':2,'gc':0,'estado':'2T','parte_min':25,'acum_ms':60000,'desde':None,'eventos':[]}]
def abrir(b,val,ua=AND,gf=3,gc=1,directo=False):
    ctx=b.new_context(viewport={'width':390,'height':844},service_workers='block',user_agent=ua)
    ctx.add_init_script('window.__probarValora=true;window.__seed='+json.dumps({'futbol_personal_jugadores':J,'futbol_personal_partidos':M(gf,gc),'directos':DIR if directo else [],'perfiles':[{'id':'u1','plan':'gratis'}]})+';try{if(!sessionStorage.getItem("ok")){sessionStorage.setItem("ok","1");localStorage.setItem("mf_valora",'+json.dumps(json.dumps(val))+');localStorage.setItem("mf_version_abierta","99");localStorage.setItem("mf_tut_visto","1")}}catch(e){}')
    pg=ctx.new_page()
    pg.on('pageerror',lambda e:errs.append(str(e)))
    pg.route('**/supabase.js',lambda r:r.fulfill(content_type='application/javascript',body=FAKE2))
    pg.route('**/config.js*',lambda r:r.fulfill(content_type='application/javascript',body=CFG))
    pg.goto('http://127.0.0.1:8873/index.html')
    pg.fill('input[name=email]','ana@x.es');pg.fill('input[name=password]','secreto1');pg.click('[data-auth=login]');pg.wait_for_selector('#app:not(.hidden)')
    pg.wait_for_timeout(900)
    return pg
def sale(pg):return pg.locator('#info [data-valora=si]').count()==1 and pg.locator('#info').is_visible()
def tit(pg):return pg.locator('#info').inner_text()
def val(pg):return json.loads(pg.evaluate("localStorage.getItem('mf_valora')") or '{}')
def cierra(pg):pg.click('#closeInfo');pg.wait_for_timeout(1700)
def comparte(pg):
    pg.click('[data-tab=partidos]');pg.wait_for_timeout(300)
    pg.click('[data-rs=m1]');pg.wait_for_timeout(300)
    pg.click('[data-rsx=copiar]');pg.wait_for_timeout(1700)
def guarda(pg):
    pg.click('[data-tab=partidos]');pg.wait_for_timeout(300)
    pg.click('[data-action=edit-match][data-id=m1]');pg.wait_for_timeout(400)
    pg.click('[data-action=save]');pg.wait_for_selector('.mrow');pg.wait_for_timeout(1700)
ahora=time.time()*1000
with sync_playwright() as p:
    b=p.chromium.launch()
    # 1) resumen compartido con 2 días de uso
    pg=abrir(b,{'dias':[AYER]})
    check('al abrir con 2 días de uso no pregunta (hacen falta 3)',not sale(pg))
    comparte(pg)
    check('compartir el resumen no lo tapa: el resumen sigue abierto',pg.locator('#info [data-rsx=copiar]').count()==1 and not sale(pg))
    cierra(pg)
    check('al cerrar el resumen pregunta «¡Resumen enviado!»',sale(pg) and 'resumen enviado' in tit(pg).lower(),tit(pg)[:80])
    v=val(pg)
    check('apunta cuándo y cuántas veces se ha preguntado',v.get('veces')==1 and v.get('ult',0)>ahora-60000,v)
    cierra(pg)
    comparte(pg);cierra(pg)
    check('aunque lo cierre sin contestar, no vuelve a preguntar en 14 días',not sale(pg))
    pg.context.close()
    # 2) partido ganado guardado
    pg=abrir(b,{'dias':[AYER]})
    guarda(pg)
    check('al guardar un partido ganado pregunta «¡Enhorabuena por la victoria!»',sale(pg) and 'enhorabuena' in tit(pg).lower(),tit(pg)[:80])
    check('el aviso verde de «guardado» no tapa los botones',pg.locator('#message .message.ok').count()==0,pg.locator('#message').inner_text())
    pg.click('#info [data-valora=si]');pg.wait_for_timeout(200)
    check('«Valorar» lo da por hecho',val(pg).get('hecho')=='si')
    pg.context.close()
    pg=abrir(b,{'dias':[AYER]},gf=0,gc=2)
    guarda(pg)
    check('un partido perdido no pregunta',not sale(pg))
    pg.context.close()
    # 3) partido ganado al terminar el Directo: no sale encima del Directo, sí al volver
    pg=abrir(b,{'dias':[AYER]},directo=True)
    pg.click('[data-tab=partidos]');pg.wait_for_timeout(300)
    pg.click('[data-action=live][data-id=m1]');pg.wait_for_selector('.lv-board')
    pg.once('dialog',lambda d:d.accept())
    pg.click('[data-live=end]');pg.wait_for_selector('[data-lvmin]:text-is("Final")');pg.wait_for_timeout(1800)
    check('al terminar el Directo ganando no sale encima del Directo',not sale(pg) and pg.locator('.lv-board').count()==1)
    pg.click('[data-live=close]');pg.wait_for_selector('.mrow');pg.wait_for_timeout(1700)
    check('al volver del Directo pregunta «¡Enhorabuena por la victoria!»',sale(pg) and 'enhorabuena' in tit(pg).lower(),tit(pg)[:80])
    pg.context.close()
    # 4) límites
    pg=abrir(b,{'dias':[AYER],'hecho':'no'});guarda(pg)
    check('si dijo «No, gracias» no pregunta nunca',not sale(pg))
    pg.context.close()
    pg=abrir(b,{'dias':[AYER],'veces':4});guarda(pg)
    check('tras 4 veces preguntando no vuelve a preguntar',not sale(pg))
    pg.context.close()
    pg=abrir(b,{'dias':[AYER],'otra':9e15});guarda(pg)
    check('tras «Ahora no» espera sus 14 días',not sale(pg))
    pg.context.close()
    pg=abrir(b,{'dias':[]});guarda(pg)
    check('el primer día de uso no pregunta',not sale(pg))
    pg.context.close()
    pg=abrir(b,{'dias':[AYER]},ua=IOS);guarda(pg)
    check('v11.92: en iPhone, al ganar, pide la reseña en Trustpilot',sale(pg) and 'trustpilot.com' in (pg.locator('#info [data-valora=si]').get_attribute('href') or ''))
    pg.context.close()
    D3=[(datetime.date.today()-datetime.timedelta(days=k)).isoformat() for k in (3,1)]
    pg=abrir(b,{'dias':D3,'ult':ahora-86400000})
    check('al abrir: si se preguntó hace menos de 14 días no vuelve a preguntar',not sale(pg))
    pg.context.close()
    b.close()
print('PASS' if all(res) and not errs else 'FAIL',sum(res),'/',len(res),errs)
