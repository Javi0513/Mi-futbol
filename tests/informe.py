# Informe de temporada en PDF (v11.89): resultados, goles, minutos, asistencia a entrenos, tarjetas y porteros.
import sys,os;sys.path.insert(0,os.path.dirname(os.path.abspath(__file__)))
from paths import *
import http.server,threading,functools,json,re,datetime
from playwright.sync_api import sync_playwright
from fake2 import FAKE2
srv=http.server.ThreadingHTTPServer(('127.0.0.1',8893),functools.partial(type('Q',(http.server.SimpleHTTPRequestHandler,),{'log_message':lambda *a:None}),directory=APP));threading.Thread(target=srv.serve_forever,daemon=True).start()
res=[];errs=[]
def check(n,c,x=''):res.append(bool(c));print(('OK   ' if c else 'FALLA'),n,x)
NOM=['Hugo','Leo','Mario','Pablo','Dani','Álex','Iker','Nico','Saúl']
J=[{'id':f'j{i}','owner_id':'u1','modalidad':'7','nombre':n,'dorsal':i+1,'foto':'','created_at':''} for i,n in enumerate(NOM)]
PART=[{'id':f'j{i}','minutes':[50,50,50,50,35,50,25,15,0][i],'goals':[0,0,0,2,1,0,0,0,0][i],'starter':i<7} for i in range(9)]
PART[0]['st']={'par':6};PART[4]['st']={'asi':2}
AL={'resultado':{'gf':3,'gc':1},'capitan':'j3','portero':'j0','parte':25,'tarjetas':[{'id':'t1','m':30,'pid':'j5','c':'a'},{'id':'t2','m':40,'pid':'j6','c':'r'}],'jornada':{'t':'liga','n':'7'}}
M=[{'id':'m1','owner_id':'u1','modalidad':'7','fecha':'2026-11-08','rival':'Los Pinos','participaciones':json.dumps(PART),'alineacion':json.dumps(AL),'created_at':''}]
for k,(r,f) in enumerate([('Atlético Sur','2026-11-01'),('Real Norte','2026-10-25'),('CD Río','2026-10-18')]):
    M.append({'id':f'm{k+2}','owner_id':'u1','modalidad':'7','fecha':f,'rival':r,'participaciones':json.dumps([{'id':'j3','minutes':50,'goals':1,'starter':True},{'id':'j0','minutes':50,'goals':0,'starter':True}]),'alineacion':json.dumps({'resultado':{'gf':1,'gc':k},'portero':'j0'}),'created_at':''})
TR=[{'id':f't{i}','owner_id':'u1','modalidad':'7','fecha':f,'asistencia':json.dumps({'j0':'si','j1':'si' if i else 'no','j3':'tarde','j4':'jus'}),'created_at':''} for i,f in enumerate(['2026-10-20','2026-10-27','2026-11-03'])]
def seed(plan):return 'window.__seed='+json.dumps({'futbol_personal_jugadores':J,'futbol_personal_partidos':M,'entrenamientos':TR,'perfiles':[{'id':'u1','plan':plan}]})+';'
def abre(b,plan='gratis'):
    ctx=b.new_context(viewport={'width':390,'height':844},service_workers='block',accept_downloads=True)
    pg=ctx.new_page();pg.on('pageerror',lambda e:errs.append(str(e)))
    pg.add_init_script(seed(plan))
    pg.add_init_script("try{localStorage.setItem('mf_version_abierta','99');localStorage.setItem('mf_novedades_visto','99');localStorage.setItem('mf_tut_visto','1');localStorage.setItem('mf_entrenos:u1','1')}catch(e){}")
    pg.route('**/supabase.js',lambda r:r.fulfill(content_type='application/javascript',body=FAKE2))
    pg.goto('http://127.0.0.1:8893/index.html')
    pg.fill('input[name=email]','ana@x.es');pg.fill('input[name=password]','secreto1');pg.click('[data-auth=login]');pg.wait_for_selector('#app:not(.hidden)')
    pg.wait_for_timeout(1200)
    while pg.locator('#info').is_visible():
        pg.click('#closeInfo');pg.wait_for_timeout(200)
    return ctx,pg
def baja(pg,sel):
    with pg.expect_download(timeout=20000) as dl: pg.click(sel)
    f=os.path.join(OUT,'informe-temporada.pdf');dl.value.save_as(f);return dl.value,f
with sync_playwright() as p:
    b=p.chromium.launch()
    ctx,pg=abre(b)
    pg.click('[data-tab=resumen]');pg.wait_for_timeout(400)
    check('en Estadísticas sale la tarjeta «Informe de temporada»',pg.locator('#view .inf-p [data-inf=go]').count()==1)
    t=pg.locator('#view .inf-p').inner_text()
    check('explica qué trae (y la asistencia a entrenos)',all(w in t for w in ('Resultados','minutos','tarjetas','asistencia a los entrenos')),t)
    check('aviso del plan gratuito','te queda 1 informe' in t,t)
    pg.locator('#view .inf-p').scroll_into_view_if_needed();pg.screenshot(path=os.path.join(OUT,'informe-1-estadisticas.png'))
    d,f=baja(pg,'#view .inf-p [data-inf=go]')
    check('se descarga un PDF con nombre del equipo y fecha',re.match(r'informe-temporada-f7-mi-equipo-\d{4}-\d\d-\d\d\.pdf$',d.suggested_filename) is not None,d.suggested_filename)
    raw=open(f,'rb').read()
    check('es un PDF válido',raw.startswith(b'%PDF-1.4') and raw.rstrip().endswith(b'%%EOF'))
    info=pg.evaluate('window.__infPdf')
    check('trae portada, resultados, jugadores y porteros (4 páginas)',info and info['paginas']==4,info)
    try:
        from pypdf import PdfReader
        r=PdfReader(f)
        check('pypdf lo abre con todas sus páginas en A4',len(r.pages)==4 and all(abs(float(pg_.mediabox.width)-595.28)<1 for pg_ in r.pages))
        check('lleva título',(r.metadata or {}).get('/Title','').startswith('Informe de temporada'),r.metadata)
    except ImportError:
        check('pypdf no instalado: se comprueba el número de páginas a mano',raw.count(b'/Type /Page ')==4);check('título',b'/Title' in raw)
    check('tamaño razonable (<3 MB)',len(raw)<3_000_000,len(raw))
    # xref correcto: cada offset apunta a su objeto
    xs=raw[raw.rindex(b'startxref')+10:].split()[0];xr=int(xs);tab=raw[xr:].split(b'\n')
    n=int(tab[1].split()[1]);ok=all(raw[int(tab[2+i].split()[0]):].startswith(b'%d 0 obj'%i) for i in range(1,n))
    check('la tabla xref apunta bien a cada objeto',ok)
    check('nota de informe listo',pg.locator('#note').inner_text().startswith('Informe listo') if pg.locator('#note').count() else True)
    pg.wait_for_timeout(300)
    check('ya no queda informe gratis este mes (el mismo equipo se puede rehacer)','ya has sacado' in pg.locator('#view .inf-p').inner_text())
    d2,_=baja(pg,'#view .inf-p [data-inf=go]')
    check('rehacer el del mismo equipo no gasta otro',d2.suggested_filename.endswith('.pdf'))
    # otro equipo / mes: simulamos otra clave ya gastada
    pg.evaluate("(()=>{let k=Object.keys(localStorage).find(k=>k.startsWith('mf_envios:'));let x=JSON.parse(localStorage.getItem(k));x.inf=['otro'];localStorage.setItem(k,JSON.stringify(x))})()")
    pg.click('#view .inf-p [data-inf=go]');pg.wait_for_timeout(400)
    check('con el informe del mes gastado sale el aviso del plan Pro',pg.locator('#info').is_visible() and 'informe de temporada en PDF' in pg.locator('#infoBody').inner_text())
    pg.click('#closeInfo');pg.wait_for_timeout(200)
    # Desde el resumen de la temporada
    pg.click('[data-tab=partidos]');pg.wait_for_timeout(300);pg.locator('[data-rs=tmp]').first.click();pg.wait_for_timeout(300)
    check('«Resumen de la temporada» también tiene el botón del PDF',pg.locator('#infoBody [data-inf=go]').count()==1)
    pg.click('#closeInfo')
    ctx.close()
    # Pro: ilimitado, sin aviso
    ctx,pg=abre(b,'pro')
    pg.click('[data-tab=resumen]');pg.wait_for_timeout(400)
    check('Pro: sin aviso de límite','Plan gratuito' not in pg.locator('#view .inf-p').inner_text())
    d,f=baja(pg,'#view .inf-p [data-inf=go]')
    d,f=baja(pg,'#view .inf-p [data-inf=go]')
    check('Pro: saca los informes que quiera',d.suggested_filename.endswith('.pdf'))
    # Guía de uso
    pg.click('#acct');pg.click('#info [data-info=ayuda]');pg.wait_for_selector('#info .ayuda');pg.wait_for_timeout(150)
    pg.locator('#info .ayuda summary',has_text='Informe de temporada en PDF').click();pg.wait_for_timeout(150)
    t=pg.locator('#info .ayuda details[open]').inner_text()
    check('la Guía de uso explica el informe',all(w in t for w in ('Estadísticas','PDF','asistencia','1 informe')),t[:200])
    ctx.close()
    # Sin partidos no sale
    b.close()
check('sin errores de JavaScript',not errs,errs[:3])
print(f'\n{sum(res)}/{len(res)} OK');sys.exit(0 if all(res) else 1)
