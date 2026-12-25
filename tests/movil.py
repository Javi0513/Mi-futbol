import sys,os;sys.path.insert(0,os.path.dirname(os.path.abspath(__file__)))
from paths import *
import http.server,threading,functools,json,datetime
from playwright.sync_api import sync_playwright
# v11.121: prueba en móviles de verdad (pantalla pequeña y táctil): iPhone SE, iPhone 14 y Android pequeño.
# Recorre las pantallas principales sin scroll horizontal ni errores, comprueba que en el Directo
# «¿Quién ha marcado?», el cambio y la tarjeta quedan a la vista (no debajo de la barra de abajo)
# y que en iPhone/iPad Safari ya no acerca la pantalla al tocar una casilla (maximum-scale=1 solo en iOS).
src=open(TESTS+'/push.py',encoding='utf-8').read()
exec(src.split("src=open(TESTS+'/entrenos.py'")[0].split('from playwright.sync_api import sync_playwright')[1])
exec("src=open(TESTS+'/entrenos.py'"+src.split("src=open(TESTS+'/entrenos.py'")[1].split("assert 'push_alta' in FAKE")[0])
HOY=datetime.date.today().isoformat()
EID='1b2c3d4e-0000-4000-8000-000000000001';DID='2b2c3d4e-0000-4000-8000-000000000002'
JUG=[{'id':f'p{i}','owner_id':'u1','modalidad':'7','nombre':n,'foto':'','dorsal':i} for i,n in enumerate(['Leo','Ana','Hugo','Martina Fernández López','Pablo','Lucía','Mateo','Sara','Daniel','Valentina'],1)]
DATOS={'v':1,'equipo':'Alevín A','modalidad':'7','jugadores':[{'id':'j1','n':'Leo','d':'10'}],'partido':{'ref':HOY,'rival':'CD Sur','fecha':HOY,'hora':'10:00','cita':'9:15','lugar':'','nota':'','conv':['j1']},'entrenos':[],'videos':[]}
SEED={'futbol_personal_jugadores':JUG,
 'futbol_personal_partidos':[{'id':'m1','owner_id':'u1','modalidad':'7','rival':'CD Sur Granada Club de Fútbol','fecha':HOY,'gf':2,'gc':1,'participaciones':[{'jugador_id':'p1','goles':2,'minutos':50}],'alineacion':{}}],
 'perfiles':[{'id':'u1','plan':'gratis'}],'entrenamientos':[],
 'espacios':[{'id':EID,'owner_id':'u1','modalidad':'7','equipo_id':'','datos':DATOS,'actualizado':HOY}],
 'directos':[{'id':DID,'owner_id':'u1','partido_id':'m1','modalidad':'7','equipo':'Alevín A','rival':'CD Sur','gf':1,'gc':0,'estado':'1T','parte_min':25,'acum_ms':0,'desde':datetime.datetime.now(datetime.timezone.utc).isoformat().replace('+00:00','Z'),'eventos':[]}]}
srv=http.server.ThreadingHTTPServer(('127.0.0.1',8872),functools.partial(type('Q',(http.server.SimpleHTTPRequestHandler,),{'log_message':lambda *a:None}),directory=APP));threading.Thread(target=srv.serve_forever,daemon=True).start()
URL='http://127.0.0.1:8872/index.html'
DEV={'iPhone SE':(375,667,'Mozilla/5.0 (iPhone; CPU iPhone OS 15_8 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/15.0 Mobile/15E148 Safari/604.1'),
     'iPhone 14':(390,844,'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1'),
     'Android pequeño':(360,740,'Mozilla/5.0 (Linux; Android 13; SM-A135F) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0 Mobile Safari/537.36')}
res=[];errs=[]
def check(n,c,x=''):res.append(bool(c));print(('OK   ' if c else 'FALLA'),n,x)
SCROLLX="Math.max(document.documentElement.scrollWidth,document.body.scrollWidth)-innerWidth"
PICK="""()=>{let p=document.querySelector('#view .lv-pick'),d=document.querySelector('.dock').getBoundingClientRect().top,h=document.querySelector('.head').getBoundingClientRect().bottom;if(!p)return null;let r=p.getBoundingClientRect(),b=p.querySelector('.slotmenu button');let rb=b?b.getBoundingClientRect():r;return {top:r.top,bottom:r.bottom,dock:d,head:h,btop:rb.top,bbottom:rb.bottom}}"""
with sync_playwright() as p:
    b=p.chromium.launch()
    for dev,(w,h,ua) in DEV.items():
        ctx=b.new_context(viewport={'width':w,'height':h},is_mobile=True,has_touch=True,user_agent=ua,service_workers='block')
        pg=ctx.new_page();pg.on('pageerror',lambda e:errs.append(str(e)));pg.on('dialog',lambda d:d.accept())
        pg.add_init_script('window.__seed='+json.dumps(SEED)+';try{localStorage.setItem("mf_tut_done","1");localStorage.setItem("mf_tut_visto","1");localStorage.setItem("mf_version_abierta","99");localStorage.setItem("mf_novedades_visto","99")}catch(e){}')
        pg.route('**/supabase.js',lambda r:r.fulfill(content_type='application/javascript',body=FAKE))
        pg.goto(URL);pg.wait_for_selector('input[name=email]')
        vp=pg.evaluate("document.querySelector('meta[name=viewport]').content")
        if 'iPhone' in dev: check(f'{dev}: sin zoom al tocar una casilla (maximum-scale=1)','maximum-scale=1' in vp,vp)
        else: check(f'{dev}: en Android se deja el zoom con los dedos como estaba','maximum-scale' not in vp,vp)
        check(f'{dev}: pantalla de entrada sin scroll horizontal',pg.evaluate(SCROLLX)<=1)
        pg.fill('input[name=email]','ana@x.es');pg.fill('input[name=password]','secreto12');pg.tap('[data-auth=login]');pg.wait_for_selector('#app:not(.hidden)');pg.wait_for_timeout(700)
        for _ in range(6):
            if pg.locator('#info').is_visible():pg.click('#closeInfo');pg.wait_for_timeout(200)
        malas=[]
        for t in ['plantilla','partidos','resumen','pizarra']:
            pg.tap(f'[data-tab={t}]');pg.wait_for_timeout(350)
            if pg.evaluate(SCROLLX)>1:malas.append(t)
        pg.tap('#acct');pg.wait_for_timeout(350)
        if pg.evaluate(SCROLLX)>1:malas.append('Mi cuenta')
        pg.click('#closeInfo');pg.wait_for_timeout(200)
        pg.tap('[data-tab=partidos]');pg.wait_for_timeout(300);pg.tap('[data-cv=abrir]');pg.wait_for_timeout(350)
        if pg.evaluate(SCROLLX)>1:malas.append('convocatoria')
        pg.keyboard.press('Escape');pg.wait_for_timeout(150)
        if pg.locator('#closeInfo').is_visible():pg.click('#closeInfo')
        check(f'{dev}: plantilla, partidos, estadísticas, pizarra, Mi cuenta y convocatoria sin scroll horizontal',not malas,malas)
        pg.tap('[data-tab=partidos]');pg.wait_for_timeout(300);pg.tap('[data-action=live]');pg.wait_for_timeout(900)
        check(f'{dev}: el Directo cabe a lo ancho',pg.evaluate(SCROLLX)<=1)
        for k,n in [('gf','«Gol nuestro» › ¿Quién ha marcado?'),('sub','«Cambio»'),('ta','«Amarilla»')]:
            pg.evaluate(f"document.querySelector('[data-live={k}]').scrollIntoView({{block:'center'}})");pg.wait_for_timeout(150)
            pg.tap(f'[data-live={k}]');pg.wait_for_timeout(1200)
            r=pg.evaluate(PICK)
            check(f'{dev}: {n}: los jugadores se ven, no quedan debajo de la barra de abajo',r and r['bbottom']<=r['dock']+1 and r['btop']>=r['head']-1,r)
            pg.tap('[data-live=nopick]') if pg.locator('[data-live=nopick]').first.is_visible() else None;pg.wait_for_timeout(250)
        if dev=='iPhone SE':pg.screenshot(path=OUT+'/movil_directo_se.png')
        pg.goto(URL+'?equipo='+EID);pg.wait_for_timeout(1200)
        check(f'{dev}: enlace del equipo (familias) sin scroll horizontal',pg.evaluate(SCROLLX)<=1)
        pg.goto(URL+'?directo='+DID);pg.wait_for_timeout(1200)
        check(f'{dev}: enlace del directo (familias) sin scroll horizontal',pg.evaluate(SCROLLX)<=1)
        ctx.close()
    b.close()
check('sin errores de JavaScript',not errs,errs[:3])
print(f'\n{sum(res)}/{len(res)} correctas')
sys.exit(0 if all(res) else 1)
