# Ficha del partido en PDF (v11.125): desde «Ver resumen y estadísticas», mismo diseño que el PDF de asistencia.
import sys,os;sys.path.insert(0,os.path.dirname(os.path.abspath(__file__)))
from paths import *
import http.server,threading,functools,json
from playwright.sync_api import sync_playwright
from fake2 import FAKE2
srv=http.server.ThreadingHTTPServer(('127.0.0.1',8871),functools.partial(type('Q',(http.server.SimpleHTTPRequestHandler,),{'log_message':lambda *a:None}),directory=APP));threading.Thread(target=srv.serve_forever,daemon=True).start()
res=[];errs=[]
def check(n,c,x=''):res.append(bool(c));print(('OK   ' if c else 'FALLA'),n,x)
NOM=['Hugo','Leo','Mario','Pablo','Dani','Álex','Iker','Nico','Saúl']
J=[{'id':f'j{i}','owner_id':'u1','modalidad':'7','nombre':n,'dorsal':i+1,'foto':'','created_at':''} for i,n in enumerate(NOM)]
PART=[{'id':f'j{i}','minutes':[50,50,50,50,35,50,25,15,0][i],'goals':[0,0,0,2,1,0,0,0,0][i],'starter':i<7} for i in range(9)]
PART[3]['st']={'rob':3,'tp':4,'tf':1};PART[0]['st']={'par':6};PART[4]['st']={'asi':2,'per':1}
AL={'formation':'2-3-1','slots':{},'resultado':{'gf':3,'gc':1},'capitan':'j3','portero':'j0','parte':25,
    'cambios':[{'id':'c1','m':25,'sale':'j6','entra':'j7'},{'id':'c2','m':35,'sale':'j4','entra':'j8'}],
    'tarjetas':[{'id':'t1','m':30,'pid':'j5','c':'a'}],'estR':{'tir':5},'tarjetasR':[{'id':'r1','m':40,'d':'9','n':'Rubén','c':'a'}],
    'faltas':{'n1':2,'r1':3,'n2':1,'r2':4}}
M=[{'id':'m1','owner_id':'u1','modalidad':'7','fecha':'2026-11-08','rival':'Los Pinos','participaciones':json.dumps(PART),'alineacion':json.dumps(AL),'created_at':''}]
for k,(r,f) in enumerate([('Atlético Sur','2026-11-01'),('Real Norte','2026-10-25'),('CD Río','2026-10-18')]):
    M.append({'id':f'm{k+2}','owner_id':'u1','modalidad':'7','fecha':f,'rival':r,'participaciones':json.dumps([{'id':'j3','minutes':50,'goals':1,'starter':True}]),'alineacion':json.dumps({'resultado':{'gf':1,'gc':k}}),'created_at':''})
EV=[{'id':'e1','t':'f','m':7,'n':'Pablo','d':'4','pid':'j3','p':1},{'id':'e2','t':'c','m':18,'p':1},{'id':'e3','t':'f','m':31,'n':'Dani','d':'5','pid':'j4','p':2},{'id':'e4','t':'f','m':44,'n':'Pablo','d':'4','pid':'j3','p':2}]
D=[{'id':'00000000-0000-4000-8000-000000000001','owner_id':'u1','partido_id':'m1','modalidad':'7','equipo':'Mi equipo','rival':'Los Pinos','gf':3,'gc':1,'estado':'FIN','parte_min':25,'acum_ms':0,'desde':None,'eventos':EV}]
NOM2=['Rober','Toni','Raúl','Edu','Fer','Gabi','Kike','Lolo','Manu','Óscar','Pepe','Quique','Rafa','Sergio','Tomás','Uri','Víctor','Willy','Xavi','Yago','Zoe','Adri']
J2=[{'id':f'k{i}','owner_id':'u1','modalidad':'11','nombre':n,'dorsal':i+1,'foto':'','created_at':''} for i,n in enumerate(NOM2)]
P2=[{'id':f'k{i}','minutes':90 if i<11 else 20,'goals':1 if i==9 else 0,'starter':i<11,'st':{'rob':i%3,'per':1,'tp':i%2,'tf':1,'par':0,'asi':i%2,'fal':1}} for i in range(22)]
AL2={'resultado':{'gf':1,'gc':1},'cambios':[{'id':f'c{i}','m':60+i,'sale':f'k{i}','entra':f'k{11+i}'} for i in range(5)],'tarjetas':[{'id':f't{i}','m':10*i+5,'pid':f'k{i}','c':'a'} for i in range(6)]}
J+=J2
M.append({'id':'m9','owner_id':'u1','modalidad':'11','fecha':'2026-11-15','rival':'Gran Equipo','participaciones':json.dumps(P2),'alineacion':json.dumps(AL2),'created_at':''})
SEED='window.__seed='+json.dumps({'futbol_personal_jugadores':J,'futbol_personal_partidos':M,'directos':D,'perfiles':[{'id':'u1','plan':'gratis'}]})+';'
def abre(b,ancho=390,alto=844,pro=False):
    ctx=b.new_context(viewport={'width':ancho,'height':alto},service_workers='block',accept_downloads=True,device_scale_factor=2)
    pg=ctx.new_page();pg.on('pageerror',lambda e:errs.append(str(e)))
    pg.add_init_script(SEED.replace("'gratis'","'pro'").replace('"gratis"','"pro"') if pro else SEED)
    pg.add_init_script("try{localStorage.setItem('mf_version_abierta','99');localStorage.setItem('mf_tut_visto','1')}catch(e){}")
    pg.route('**/supabase.js',lambda r:r.fulfill(content_type='application/javascript',body=FAKE2))
    pg.goto('http://127.0.0.1:8871/index.html')
    pg.fill('input[name=email]','ana@x.es');pg.fill('input[name=password]','secreto1');pg.click('[data-auth=login]');pg.wait_for_selector('#app:not(.hidden)')
    pg.wait_for_timeout(1200)
    while pg.locator('#info').is_visible():
        pg.click('#closeInfo');pg.wait_for_timeout(200)
    return ctx,pg
with sync_playwright() as p:
    from pypdf import PdfReader
    b=p.chromium.launch()
    ctx,pg=abre(b)
    pg.click('[data-tab=partidos]');pg.wait_for_timeout(400)
    pg.click('[data-rs=m1]');pg.wait_for_timeout(400)
    check('el resumen tiene «Ficha del partido en PDF»',pg.locator('[data-rsx=pdf]').count()==1 and 'como PDF' in pg.locator('#infoBody').inner_text())
    d=pg.evaluate("(()=>{let d=window.__rsPdfDatos('m1');return {eq:d.eq,riv:d.riv,r:d.r,n:d.js.length,st:d.st.length,cb:d.cb.length,tj:d.tj.length,g:d.goles.length,fal:!!d.fal,mod:d.mod}})()")
    check('datos de la ficha: resultado, convocados, goles, cambios, tarjetas, estadísticas',d['r']=={'gf':3,'gc':1} and d['n']==9 and d['g']==4 and d['cb']==2 and d['tj']==1 and d['st']>=5 and d['fal'],str(d))
    pg.locator('#infoBody').evaluate('e=>e.scrollTop=e.scrollHeight');pg.wait_for_timeout(200)
    pg.screenshot(path=os.path.join(OUT,'fichapdf-1-boton.png'))
    with pg.expect_download() as dl: pg.click('[data-rsx=pdf]')
    f=os.path.join(OUT,'ficha-partido.pdf');dl.value.save_as(f)
    check('descarga el PDF con buen nombre',dl.value.suggested_filename=='partido-mi-equipo-vs-los-pinos-2026-11-08.pdf',dl.value.suggested_filename)
    r=PdfReader(f)
    check('PDF A4 (1 o 2 páginas)',len(r.pages) in (1,2) and abs(float(r.pages[0].mediabox.width)-595.28)<1,str(len(r.pages)))
    check('PDF con título',(r.metadata.title or '').startswith('Ficha del partido'),str(r.metadata.title))
    pg.wait_for_timeout(300)
    check('cuenta como resumen compartido (1 del mes)',pg.evaluate("JSON.parse(Object.entries(localStorage).find(e=>e[0].startsWith('mf_envios'))[1]).rs.length")==1)
    with pg.expect_download() as dl: pg.click('[data-rsx=pdf]')
    pg.wait_for_timeout(300)
    check('rehacer el PDF del mismo partido no gasta otro',pg.evaluate("JSON.parse(Object.entries(localStorage).find(e=>e[0].startsWith('mf_envios'))[1]).rs.length")==1)
    try:
        import pypdfium2 as pdfium
        pdfium.PdfDocument(f)[0].render(scale=1.2).to_pil().save(os.path.join(OUT,'fichapdf-2-pagina.png'))
    except Exception as e: print('sin render',e)
    pg.click('#closeInfo');pg.wait_for_timeout(200)
    # Fútbol 11 con 22 convocados: sigue en otra página
    pg.evaluate("window.__rsPdfDatos('m9')")
    d2=pg.evaluate("(()=>{let d=window.__rsPdfDatos('m9');return d&&d.js.length})()")
    ctx.close()
    ctx,pg=abre(b,pro=True)
    pg.evaluate("document.querySelector('[data-mode=\"11\"]')&&document.querySelector('[data-mode=\"11\"]').click()");pg.wait_for_timeout(600)
    pg.click('[data-tab=partidos]');pg.wait_for_timeout(400)
    if pg.locator('[data-rs=m9]').count():
        pg.click('[data-rs=m9]');pg.wait_for_timeout(300)
        check('con Pro no hay contador',pg.locator('#infoBody .lim-q').count()==0)
        with pg.expect_download() as dl: pg.click('[data-rsx=pdf]')
        f2=os.path.join(OUT,'ficha-partido-f11.pdf');dl.value.save_as(f2)
        n=len(PdfReader(f2).pages)
        check('22 convocados con estadísticas: sigue en más páginas',n>=2,str(n))
        try:
            import pypdfium2 as pdfium
            doc=pdfium.PdfDocument(f2)
            for i in range(len(doc)): doc[i].render(scale=1.2).to_pil().save(os.path.join(OUT,f'fichapdf-3-f11-p{i+1}.png'))
        except Exception as e: print('sin render',e)
    else: check('partido de fútbol 11 visible',False)
    ctx.close()
    # iPhone y iPad antiguo
    for w,h,nm in ((390,844,'iphone'),(768,1024,'ipad')):
        ctx,pg=abre(b,w,h)
        pg.click('[data-tab=partidos]');pg.wait_for_timeout(300);pg.click('[data-rs=m1]');pg.wait_for_timeout(300)
        bt=pg.locator('[data-rsx=pdf]');bt.scroll_into_view_if_needed()
        bb=bt.bounding_box()
        check(f'botón visible y entero en {nm}',bb and bb['x']>=0 and bb['x']+bb['width']<=w and bb['height']>=36,str(bb))
        ctx.close()
    b.close()
check('sin errores',not errs,errs[:3])
srv.shutdown()
print(f'\n{sum(res)}/{len(res)} correctas');sys.exit(0 if all(res) else 1)
