# Primeros pasos (v11.73): para qué sirve cada paso, tutorial, ocultar, aviso en el botón Inicio, ?pasos=1 del correo y «¡Tu equipo está listo!».
import sys,os;sys.path.insert(0,os.path.dirname(os.path.abspath(__file__)))
from paths import *
import http.server,threading,functools,json,datetime
from playwright.sync_api import sync_playwright
from fake2 import FAKE2
FAKE2=FAKE2.replace('order(){return o},','order(){return o},limit(){return o},',1)  # para que detecte la columna de la carga
srv=http.server.ThreadingHTTPServer(('127.0.0.1',8873),functools.partial(type('Q',(http.server.SimpleHTTPRequestHandler,),{'log_message':lambda *a:None}),directory=APP));threading.Thread(target=srv.serve_forever,daemon=True).start()
res=[];errs=[]
def check(n,c,x=''):res.append(bool(c));print(('OK   ' if c else 'FALLA'),n,x)
HOY=datetime.date.today();F=lambda d:(HOY+datetime.timedelta(days=d)).isoformat()
NOM=['Hugo','Leo','Mario','Pablo','Dani','Álex','Iker','Nico','Saúl']
J=[{'id':f'j{i}','owner_id':'u1','modalidad':'7','nombre':n,'dorsal':i+1,'foto':'','created_at':'','equipo_id':'e1'} for i,n in enumerate(NOM)]
def part(g):return json.dumps([{'id':f'j{i}','minutes':50 if i<7 else 20,'goals':g[i] if i<len(g) else 0,'starter':i<7,'st':{'asi':1} if i==4 else {}} for i in range(9)])
M=[]
for k,(r,d,gf,gc,g) in enumerate([('Los Pinos',-6,3,1,[0,0,0,2,1]),('Atlético Sur',-13,2,2,[0,0,0,1,1]),('Real Norte',-20,1,0,[0,0,0,1]),('CD Río',-27,0,1,[])]):
    M.append({'id':f'm{k+1}','owner_id':'u1','modalidad':'7','equipo_id':'e1','fecha':F(d),'rival':r,'participaciones':part(g),'alineacion':json.dumps({'formation':'2-3-1','resultado':{'gf':gf,'gc':gc}}),'created_at':''})
M.append({'id':'m9','owner_id':'u1','modalidad':'7','equipo_id':'e1','fecha':F(1),'rival':'UD Vega','participaciones':'[]','alineacion':json.dumps({'formation':'2-3-1','jornada':{'t':'liga','n':'9'},'conv':{'hora':'10:30','lugar':'Campo Municipal'}}),'created_at':''})
EQ=[{'id':'e1','owner_id':'u1','modalidad':'7','nombre':'CD Alhambra','categoria':'alevin','created_at':'2026-01-01'}]
TR=[{'id':'t1','owner_id':'u1','modalidad':'7','equipo_id':'e1','fecha':F(-2),'hora':'18:30','asistencia':json.dumps({f'j{i}':('si' if i<7 else 'no') for i in range(9)}),'carga':json.dumps({'dur':75,'rpe':{f'j{i}':6 for i in range(7)}}),'created_at':''},
    {'id':'t2','owner_id':'u1','modalidad':'7','equipo_id':'e1','fecha':F(2),'hora':'18:30','asistencia':'{}','carga':None,'created_at':''}]
def seed(plan='gratis',datos=True,live=False):
    d={'perfiles':[{'id':'u1','plan':plan,'nombre':'Luis García','foto':''}]}
    if datos:
        d.update({'futbol_personal_jugadores':J,'futbol_personal_partidos':M,'equipos':EQ,'entrenamientos':TR})
        if live:d['directos']=[{'id':'00000000-0000-4000-8000-000000000001','owner_id':'u1','partido_id':'m9','modalidad':'7','equipo':'CD Alhambra','rival':'UD Vega','gf':2,'gc':1,'estado':'2T','parte_min':35,'acum_ms':0,'desde':None,'eventos':[]}]
    return 'window.__seed='+json.dumps(d)+';'

def seed2(n_jug=0,partido=False,lvfin=False,nombre=False):
    d={'perfiles':[{'id':'u1','plan':'gratis','nombre':'Luis','foto':''}],'futbol_personal_jugadores':J[:n_jug]}
    if nombre:d['equipos']=EQ
    if partido:
        al={'formation':'2-3-1'}
        if lvfin:al.update({'lvFin':1,'resultado':{'gf':1,'gc':0}})
        d['futbol_personal_partidos']=[{'id':'m1','owner_id':'u1','modalidad':'7','equipo_id':'e1' if nombre else None,'fecha':F(-1),'rival':'UD Vega','participaciones':'[]','alineacion':json.dumps(al),'created_at':''}]
    return 'window.__seed='+json.dumps(d)+';'
def pagina(ctx,url='index.html',**k):
    pg=ctx.new_page();pg.on('pageerror',lambda e:errs.append(str(e)))
    pg.add_init_script(seed2(**k))
    pg.add_init_script("try{localStorage.setItem('mf_version_abierta','99');localStorage.setItem('mf_novedades_visto','99');localStorage.setItem('mf_tut_v1:u1','1')}catch(e){}")
    pg.route('**/supabase.js',lambda r:r.fulfill(content_type='application/javascript',body=FAKE2))
    pg.route('**/config.js',lambda r:r.fulfill(content_type='application/javascript',body="window.APP_CONFIG={supabaseUrl:'https://x.supabase.co',supabaseAnonKey:'k',noTutorial:true}"))
    pg.goto('http://127.0.0.1:8873/'+url)
    pg.fill('input[name=email]','ana@x.es');pg.fill('input[name=password]','secreto1');pg.click('[data-auth=login]');pg.wait_for_selector('#app:not(.hidden)')
    pg.wait_for_timeout(1300)
    while pg.locator('#info').is_visible():
        pg.click('#closeInfo');pg.wait_for_timeout(200)
    pg.wait_for_timeout(500)
    return pg
with sync_playwright() as p:
    b=p.chromium.launch()
    ctx=b.new_context(viewport={'width':390,'height':844},service_workers='block',device_scale_factor=2)
    pg=pagina(ctx,n_jug=2)
    t=pg.locator('.ini-pasos').inner_text()
    check('salen los primeros pasos (0/4, 2/5 jugadores)','0/4' in t and '(2/5)' in t,t.replace('\n',' '))
    check('cada paso dice para qué sirve',pg.locator('.ini-paso .ini-por').count()==4 and 'familias' in t)
    check('botones «Ver el tutorial» y «Ocultar»',pg.locator('.ini-pasos [data-ini=tut]').count()==1 and pg.locator('.ini-pasos [data-ini=pasosocu]').count()==1)
    check('en el Inicio el botón no lleva número',pg.locator('#iniTab .ini-badge').count()==0)
    pg.screenshot(path=os.path.join(OUT,'pasos-1-inicio.png'))
    pg.click('[data-tab=plantilla]');pg.wait_for_timeout(400)
    check('fuera del Inicio, el botón Inicio marca los 4 pasos que faltan',pg.locator('#iniTab .ini-badge').inner_text()=='4')
    pg.screenshot(path=os.path.join(OUT,'pasos-2-aviso-boton.png'))
    pg.click('[data-tab=inicio]');pg.wait_for_timeout(300)
    pg.click('.ini-pasos [data-ini=tut]');pg.wait_for_timeout(500)
    check('«Ver el tutorial» abre el tutorial de bienvenida',pg.locator('#tut').count()==1)
    pg.evaluate("document.getElementById('tut')&&document.querySelector('#tut [data-tut=close],#tut .tut-x,#tut [data-tut=skip]')&&document.querySelector('#tut [data-tut=close],#tut .tut-x,#tut [data-tut=skip]').click()")
    pg.wait_for_timeout(300)
    if pg.locator('#tut').count():pg.keyboard.press('Escape');pg.wait_for_timeout(300)
    pg.click('[data-tab=inicio]');pg.wait_for_timeout(300)
    pg.click('.ini-pasos [data-ini=pasosocu]');pg.wait_for_timeout(400)
    check('«Ocultar» los quita del Inicio',pg.locator('.ini-pasos').count()==0)
    pg.click('[data-tab=plantilla]');pg.wait_for_timeout(300)
    check('ocultos: el botón Inicio ya no marca número',pg.locator('#iniTab .ini-badge').count()==0)
    pg.click('#acct');pg.wait_for_timeout(300)
    check('Mi cuenta ofrece «Primeros pasos» para volver a verlos',pg.locator('#info [data-acct=pasos]').count()==1)
    pg.click('#info [data-acct=pasos]');pg.wait_for_timeout(900)
    check('y vuelven a salir en el Inicio, resaltados',pg.locator('[data-tab=inicio][aria-current=page]').count()==1 and pg.locator('#iniPasos.ini-luz').count()==1)
    pg.close()
    # El correo de los 3 días abre la app con ?pasos=1
    pg=pagina(ctx,url='index.html?pasos=1',n_jug=6,nombre=True)
    pg.wait_for_timeout(500)
    t=pg.locator('.ini-pasos').inner_text()
    check('?pasos=1: Inicio con los pasos resaltados (2/4 hechos)',pg.locator('#iniPasos.ini-luz').count()==1 and '2/4' in t,t[:80])
    check('?pasos=1 se quita de la dirección',pg.evaluate("location.search")=='')
    pg.screenshot(path=os.path.join(OUT,'pasos-3-desde-correo.png'))
    pg.close()
    # Al completarlos: «¡Tu equipo está listo!» una vez
    pg=pagina(ctx,n_jug=6,nombre=True,partido=True,lvfin=True)
    t=pg.locator('.ini-listo').inner_text() if pg.locator('.ini-listo').count() else ''
    check('al completarlos sale «¡Tu equipo está listo!»','listo' in t.lower() and '4/4' in t,t.replace('\n',' '))
    check('con lo siguiente: convocatoria, pizarra y entrenos',pg.locator('.ini-listo [data-ini=conv]').count()==1 and pg.locator('.ini-listo [data-t=pizarra]').count()==1 and pg.locator('.ini-listo [data-ini=entrenos]').count()==1)
    check('completados: el botón Inicio no marca número',(pg.click('[data-tab=plantilla]') or pg.wait_for_timeout(300) or True) and pg.locator('#iniTab .ini-badge').count()==0)
    pg.click('[data-tab=inicio]');pg.wait_for_timeout(300)
    pg.screenshot(path=os.path.join(OUT,'pasos-4-equipo-listo.png'))
    pg.click('.ini-listo [data-ini=pasosok]');pg.wait_for_timeout(300)
    check('«Entendido» lo quita',pg.locator('.ini-pasos').count()==0)
    pg.reload();pg.wait_for_timeout(1500)
    check('y no vuelve a salir',pg.locator('.ini-pasos').count()==0)
    pg.close();ctx.close()
    # Quien ya lo tenía todo hecho antes (nunca vio los pasos) no ve la felicitación
    ctx=b.new_context(viewport={'width':390,'height':844},service_workers='block')
    pg=pagina(ctx,n_jug=6,nombre=True,partido=True,lvfin=True)
    check('usuario veterano: ni pasos ni felicitación',pg.locator('.ini-pasos').count()==0)
    check('no se sale de ancho',pg.evaluate("document.documentElement.scrollWidth<=innerWidth"))
    ctx.close();b.close()
print('PASS' if all(res) and not errs else 'FAIL',sum(res),'/',len(res),errs)
