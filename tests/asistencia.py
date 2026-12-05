# Asistencia a entrenos en PDF para las familias (v11.101): solo los entrenos de un jugador (o del equipo), sin minutos ni goles.
import sys,os;sys.path.insert(0,os.path.dirname(os.path.abspath(__file__)))
from paths import *
import http.server,threading,functools,json,re
from playwright.sync_api import sync_playwright
from fake2 import FAKE2
srv=http.server.ThreadingHTTPServer(('127.0.0.1',8897),functools.partial(type('Q',(http.server.SimpleHTTPRequestHandler,),{'log_message':lambda *a:None}),directory=APP));threading.Thread(target=srv.serve_forever,daemon=True).start()
res=[];errs=[]
def check(n,c,x=''):res.append(bool(c));print(('OK   ' if c else 'FALLA'),n,x)
NOM=['Lucía','Marta','Sara','Paula','Irene','Carla','Noa','Vega','Alba']
J=[{'id':f'j{i}','owner_id':'u1','modalidad':'7','nombre':n,'dorsal':i+1,'foto':'','created_at':''} for i,n in enumerate(NOM)]
M=[{'id':'m1','owner_id':'u1','modalidad':'7','fecha':'2026-11-08','rival':'Los Pinos','participaciones':json.dumps([{'id':'j0','minutes':50,'goals':2,'starter':True}]),'alineacion':json.dumps({'resultado':{'gf':2,'gc':1}}),'created_at':''}]
# 30 entrenos pasados (para que la lista de Lucía ocupe 2 páginas) y uno futuro que no cuenta
FE=['2026-%02d-%02d'%(9+i//12,1+(i%12)*2) for i in range(30)]
def v0(i):return 'no' if i in (3,10,17) else 'jus' if i==5 else 'tarde' if i==8 else 'si'
TR=[{'id':f't{i}','owner_id':'u1','modalidad':'7','fecha':f,'hora':'18:00','nota':'Rondos y finalización' if i%2 else '','asistencia':json.dumps(dict({'j0':v0(i),'j1':'si','j2':'no' if i%2 else 'si'},**({'j3':'jus'} if i<4 else {}))),'created_at':''} for i,f in enumerate(FE)]
TR.append({'id':'tf','owner_id':'u1','modalidad':'7','fecha':'2030-01-10','asistencia':json.dumps({'j0':'no'}),'created_at':''})
def seed(plan):return 'window.__seed='+json.dumps({'futbol_personal_jugadores':J,'futbol_personal_partidos':M,'entrenamientos':TR,'perfiles':[{'id':'u1','plan':plan}]})+';'
def abre(b,plan='gratis',w=390,h=844,eo='1'):
    ctx=b.new_context(viewport={'width':w,'height':h},service_workers='block',accept_downloads=True)
    pg=ctx.new_page();pg.on('pageerror',lambda e:errs.append(str(e)))
    pg.add_init_script(seed(plan))
    pg.add_init_script("try{localStorage.setItem('mf_version_abierta','99');localStorage.setItem('mf_novedades_visto','99');localStorage.setItem('mf_tut_visto','1');localStorage.setItem('mf_entrenos:u1','"+eo+"')}catch(e){}")
    pg.route('**/supabase.js',lambda r:r.fulfill(content_type='application/javascript',body=FAKE2))
    pg.goto('http://127.0.0.1:8897/index.html')
    pg.fill('input[name=email]','ana@x.es');pg.fill('input[name=password]','secreto1');pg.click('[data-auth=login]');pg.wait_for_selector('#app:not(.hidden)')
    pg.wait_for_timeout(1200)
    while pg.locator('#info').is_visible():
        pg.click('#closeInfo');pg.wait_for_timeout(200)
    return ctx,pg
def baja(pg,sel,nom):
    with pg.expect_download(timeout=20000) as dl: pg.locator(sel).first.click()
    f=os.path.join(OUT,nom);dl.value.save_as(f);return dl.value,f
def pdfok(raw):
    xr=int(raw[raw.rindex(b'startxref')+10:].split()[0]);tab=raw[xr:].split(b'\n');n=int(tab[1].split()[1])
    return raw.startswith(b'%PDF-1.4') and raw.rstrip().endswith(b'%%EOF') and all(raw[int(tab[2+i].split()[0]):].startswith(b'%d 0 obj'%i) for i in range(1,n))
with sync_playwright() as p:
    b=p.chromium.launch()
    ctx,pg=abre(b)
    pg.click('[data-tab=entrenos]');pg.wait_for_timeout(500)
    pn=pg.locator('#view .asf-p')
    check('en Entrenos, «Asistencia por jugador» tiene «PDF para las familias»',pn.locator('[data-asf=elegir]').count()==1)
    check('cada jugador tiene su botón 📄',pn.locator('[data-asf^=j]').count()==len(NOM),pn.locator('[data-asf^=j]').count())
    check('explica para qué es','mandarla a su familia' in pn.inner_text())
    pn.scroll_into_view_if_needed();pg.screenshot(path=os.path.join(OUT,'asistencia-1-entrenos.png'))
    d,f=baja(pg,'#view .asf-p [data-asf=j0]','asistencia-lucia.pdf')
    check('PDF de un jugador con su nombre y la fecha',re.match(r'asistencia-entrenos-lucia-\d{4}-\d\d-\d\d\.pdf$',d.suggested_filename) is not None,d.suggested_filename)
    raw=open(f,'rb').read()
    check('es un PDF válido (xref bien)',pdfok(raw))
    info=pg.evaluate('window.__asfPdf')
    check('30 entrenos: la lista sigue en una segunda página',info and info['paginas']==2,info)
    try:
        from pypdf import PdfReader
        r=PdfReader(f)
        check('pypdf lo abre en A4 con título',len(r.pages)==2 and (r.metadata or {}).get('/Title','')=='Asistencia a entrenos · Lucía',r.metadata)
    except ImportError:
        check('título',b'/Title' in raw)
    # datos que van al PDF
    dd=pg.evaluate("(()=>{let d=window.__asfDatos('j0');return {a:d.a,pc:d.pc,n:d.F.length,fut:d.F.some(x=>x.t.fecha>'2029')}})()")
    check('cuenta bien: 25 vino, 1 tarde, 3 faltó, 1 justificada',dd['a']=={'si':25,'tarde':1,'no':3,'jus':1},dd)
    check('% de asistencia (tarde cuenta como venir): 87%',dd['pc']==87,dd)
    check('el entreno futuro no cuenta',dd['n']==30 and not dd['fut'],dd)
    dj=pg.evaluate("(()=>{let d=window.__asfDatos('j3');return d.F.length})()")
    check('solo cuenta los entrenos en los que se le pasó lista',dj==4,dj)
    check('el PDF no lleva minutos ni goles (sin páginas de partidos)',pg.evaluate("window.__asfDatos('j0').G===undefined && window.__asfDatos('').J.length===9"))
    pg.wait_for_timeout(300)
    # Elegir: todo el equipo
    pg.click('#view .asf-p [data-asf=elegir]');pg.wait_for_timeout(300)
    t=pg.locator('#infoBody').inner_text()
    check('el selector explica «sin minutos ni goles» y lista a todos',('sin minutos ni goles' in t) and pg.locator('#infoBody [data-asf^=j]').count()==len(NOM),t[:120])
    check('aviso del plan gratuito (quedan 2 de 3)','quedan 2 de 3' in t,t)
    pg.screenshot(path=os.path.join(OUT,'asistencia-2-elegir.png'))
    d,f=baja(pg,'#infoBody [data-asf=eq]','asistencia-equipo.pdf')
    check('PDF de todo el equipo',d.suggested_filename.startswith('asistencia-entrenos-mi-equipo-') and pdfok(open(f,'rb').read()),d.suggested_filename)
    check('el equipo cabe en 1 página',pg.evaluate('window.__asfPdf.paginas')==1)
    # Rehacer el mismo no gasta
    d,f=baja(pg,'#infoBody [data-asf=j0]','asistencia-lucia2.pdf')
    check('rehacer el de Lucía no gasta otro',pg.evaluate("JSON.parse(localStorage.getItem(Object.keys(localStorage).find(k=>k.startsWith('mf_envios:')))).asf.length")==2)
    d,f=baja(pg,'#infoBody [data-asf=j1]','asistencia-marta.pdf')
    pg.locator('#infoBody [data-asf=j2]').click();pg.wait_for_timeout(500)
    check('el 4º jugador del mes en gratis: aviso del plan Pro',pg.locator('#info').is_visible() and 'PDF de asistencia a entrenos al mes' in pg.locator('#infoBody').inner_text())
    pg.click('#closeInfo');pg.wait_for_timeout(200)
    # Desde Estadísticas
    pg.click('[data-tab=resumen]');pg.wait_for_timeout(400)
    check('en Estadísticas, la tarjeta del informe tiene «Solo entrenos»',pg.locator('#view .inf-p [data-asf=elegir]').count()==1)
    pg.click('#view .inf-p [data-asf=elegir]');pg.wait_for_timeout(300)
    check('abre el mismo selector',pg.locator('#infoTitle').inner_text().lower()=='asistencia a entrenos en pdf')
    pg.click('#closeInfo');pg.wait_for_timeout(200)
    # Guía de uso
    pg.click('#acct');pg.click('#info [data-info=ayuda]');pg.wait_for_selector('#info .ayuda');pg.wait_for_timeout(150)
    pg.locator('#info .ayuda summary',has_text='Asistencia a entrenos en PDF').click();pg.wait_for_timeout(150)
    t=pg.locator('#info .ayuda details[open]').inner_text()
    check('la Guía de uso lo explica',all(w in t for w in ('Entrenos','📄','días que faltó','3 PDF')),t[:200])
    pg.click('#closeInfo');pg.wait_for_timeout(200)
    ctx.close()
    # Sin control de entrenamientos: no salen los botones
    ctx,pg=abre(b,eo='0')
    pg.click('[data-tab=resumen]');pg.wait_for_timeout(400)
    check('sin control de entrenamientos no sale «Solo entrenos»',pg.locator('#view .inf-p [data-asf]').count()==0)
    ctx.close()
    # Pro: ilimitado y en iPad
    ctx,pg=abre(b,'pro',810,1080)
    pg.click('[data-tab=entrenos]');pg.wait_for_timeout(400)
    for j in ('j0','j1','j2','j3','j4'):
        d,f=baja(pg,f'#view .asf-p [data-asf={j}]',f'asis-pro-{j}.pdf')
    check('Pro: saca todos los que quiera sin aviso',d.suggested_filename.startswith('asistencia-entrenos-irene') and not pg.locator('#info').is_visible())
    pg.click('#view .asf-p [data-asf=elegir]');pg.wait_for_timeout(300)
    check('Pro: sin texto del plan gratuito','Plan gratuito' not in pg.locator('#infoBody').inner_text())
    ctx.close()
    b.close()
check('sin errores de JavaScript',not errs,errs[:3])
print(f'\n{sum(res)}/{len(res)} OK');sys.exit(0 if all(res) else 1)
