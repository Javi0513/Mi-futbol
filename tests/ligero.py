# v11.119 · App más ligera en iPad: modo ligero (automático en iOS 15 o anterior) y la app guardada en el dispositivo
import sys,os;sys.path.insert(0,os.path.dirname(os.path.abspath(__file__)))
from paths import *
import http.server,threading,functools,json
from playwright.sync_api import sync_playwright
from fake2 import FAKE2
VER=json.load(open(os.path.join(APP,'version.json'),encoding='utf-8'))['version']
PEDIDOS=[]
class H(http.server.SimpleHTTPRequestHandler):
    def log_message(self,*a):pass
    def do_GET(self):
        PEDIDOS.append(self.path);return super().do_GET()
srv=http.server.ThreadingHTTPServer(('127.0.0.1',8873),functools.partial(H,directory=APP));threading.Thread(target=srv.serve_forever,daemon=True).start()
URL='http://127.0.0.1:8873/index.html'
res=[];errs=[]
def check(n,c,x=''):res.append(bool(c));print(('OK   ' if c else 'FALLA'),n,x)
IPAD15='Mozilla/5.0 (iPad; CPU OS 15_7 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/15.6 Mobile/15E148 Safari/604.1'
IPHONE17='Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.4 Mobile/15E148 Safari/604.1'
IPADOS15_MAC='Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/15.6 Safari/605.1.15'
def pagina(b,ua=None,touch=False,sw='block',ls=None):
    o=dict(viewport={'width':768,'height':1024},service_workers=sw)
    if ua:o['user_agent']=ua
    if touch:o['has_touch']=True
    ctx=b.new_context(**o);pg=ctx.new_page();pg.on('pageerror',lambda e:errs.append(str(e)))
    if touch:pg.add_init_script("Object.defineProperty(navigator,'maxTouchPoints',{get:()=>5})")
    if ls:pg.add_init_script("if(!sessionStorage.getItem('__ls')){sessionStorage.setItem('__ls','1');"+"".join("localStorage.setItem(%r,%r);"%kv for kv in ls.items())+"}")
    pg.route('**/supabase.js',lambda r:r.fulfill(content_type='application/javascript',body=FAKE2))
    return ctx,pg
def entra(pg):
    pg.goto(URL);pg.fill('input[name=email]','ana@x.es');pg.fill('input[name=password]','secreto1');pg.click('[data-auth=login]');pg.wait_for_selector('#app:not(.hidden)');pg.wait_for_timeout(900)
    pg.evaluate("document.getElementById('info').classList.add('hidden');document.getElementById('tut')&&document.getElementById('tut').remove()")
lig=lambda pg:pg.evaluate("document.documentElement.classList.contains('ligero')")
with sync_playwright() as p:
    b=p.chromium.launch()
    # 1) iPad con iOS 15: ligero automático
    ctx,pg=pagina(b,IPAD15);pg.goto(URL);pg.wait_for_timeout(300)
    check('iPad con iOS 15: el modo ligero se activa solo',lig(pg))
    check('sin animaciones (acaban al instante)',pg.evaluate("parseFloat(getComputedStyle(document.querySelector('.primary')).transitionDuration)===0"))
    pg.set_content('');pg.goto(URL);pg.add_style_tag(content='@keyframes zz{from{opacity:0}to{opacity:1}} .zz{animation:zz 2s infinite}')
    pg.evaluate("let d=document.createElement('div');d.className='zz';d.id='zz';document.body.appendChild(d)")
    check('una animación infinita se queda en una vuelta instantánea',pg.evaluate("let s=getComputedStyle(document.getElementById('zz'));return s.animationIterationCount==='1'&&parseFloat(s.animationDuration)<0.01".replace('return ','')))
    entra(pg)
    pg.click('#acct');pg.wait_for_selector('#info [data-acct=ligero]')
    t=pg.locator('#info [data-acct=ligero]').text_content()
    check('Mi cuenta dice que está activado',('activado' in t) and pg.locator('#info [data-acct=ligero]').get_attribute('aria-pressed')=='true',t)
    pg.click('#info [data-acct=ligero]');pg.wait_for_timeout(200)
    check('se puede quitar a mano',not lig(pg) and pg.evaluate("localStorage.getItem('mf_ligero')")=='0')
    check('el botón cambia a «Activar»','Activar' in pg.locator('#info [data-acct=ligero]').text_content())
    pg.reload();pg.wait_for_timeout(300)
    check('quitado, sigue quitado al volver a abrir',not lig(pg))
    pg.evaluate("localStorage.removeItem('mf_ligero')");pg.reload();pg.wait_for_timeout(300)
    check('sin elegir nada vuelve a lo automático',lig(pg))
    ctx.close()
    # 2) iPad con iPadOS (se presenta como Mac) con Safari 15: también
    ctx,pg=pagina(b,IPADOS15_MAC,touch=True);pg.goto(URL);pg.wait_for_timeout(300)
    check('iPad que se presenta como Mac (Safari 15): también ligero',lig(pg))
    ctx.close()
    # 3) iPhone moderno: no, pero se puede activar
    ctx,pg=pagina(b,IPHONE17);pg.goto(URL);pg.wait_for_timeout(300)
    check('iPhone con iOS 17: sin modo ligero',not lig(pg))
    entra(pg);pg.click('#acct');pg.wait_for_selector('#info [data-acct=ligero]')
    pg.click('#info [data-acct=ligero]');pg.wait_for_timeout(200)
    check('se activa a mano y se guarda en el dispositivo',lig(pg) and pg.evaluate("localStorage.getItem('mf_ligero')")=='1')
    check('avisa de que está activado',pg.locator('#message').inner_text().find('Modo ligero activado')>=0)
    pg.reload();pg.wait_for_timeout(300)
    check('activado, sigue al volver a abrir',lig(pg))
    ctx.close()
    # 4) La intro es la corta (sin nieve ni chispas) en modo ligero
    ctx,pg=pagina(b,IPAD15);pg.add_init_script("window.__probarIntro=true;window.__probarNavidad=true");pg.goto(URL);pg.wait_for_timeout(250)
    check('modo ligero: la intro es la corta, sin nieve ni chispas',pg.locator('#intro.corta').count()==1 and pg.locator('#intro .in-nieve i, #intro .in-chispas i').count()==0)
    ctx.close()
    # 5) Guía de uso, novedad y tutorial
    ctx,pg=pagina(b,ls={'mf_novedades_visto':VER});entra(pg)
    pg.click('#acct');pg.click('#info [data-info=ayuda]');pg.wait_for_timeout(300)
    check('la Guía de uso explica el modo ligero',all(w in pg.locator('#infoBody').text_content() for w in ('Modo ligero','iOS 15 o anterior','Abre más rápido')))
    check('la novedad trae su tutorial',pg.evaluate("fetch('version.json').then(r=>r.json()).then(j=>j.novedades[0].tut==='ligero'&&j.novedades[0].v===j.version)"))
    ctx.close()
    # 6) La app se guarda en el dispositivo: al volver a abrir no se descargan otra vez app.js ni styles.css
    ctx,pg=pagina(b,sw='allow');pg.goto('http://localhost:8873/index.html')
    pg.wait_for_function("navigator.serviceWorker.ready.then(()=>true)",timeout=15000);pg.wait_for_timeout(1500)
    keys=pg.evaluate("caches.open('jv32-%s').then(c=>c.keys()).then(k=>k.map(r=>r.url))"%VER)
    check('se guarda app.js con su versión',any(k.endswith('app.js?v='+VER) for k in keys))
    pg.reload();pg.wait_for_timeout(800);del PEDIDOS[:]
    pg.reload();pg.wait_for_timeout(1500)
    pg.evaluate("fetch('version.json?_='+Date.now(),{cache:'no-store'})");pg.wait_for_timeout(500)
    pg.evaluate("fetch('version.json?_='+(Date.now()+1),{cache:'no-store'})");pg.wait_for_timeout(500)
    bajados=[x for x in PEDIDOS if any(f in x for f in ('app.js','styles.css','logo.css','supabase.js','abp.js'))]
    check('al volver a abrir NO se descarga otra vez la app (antes ~2 MB cada vez)',bajados==[],bajados)
    check('la página sí se mira en internet (para enterarse de versiones nuevas)',any(x.startswith('/index.html') for x in PEDIDOS),PEDIDOS[:6])
    keys=pg.evaluate("caches.open('jv32-%s').then(c=>c.keys()).then(k=>k.map(r=>r.url))"%VER)
    check('version.json se guarda una sola vez (antes una copia por cada comprobación)',len([k for k in keys if 'version.json' in k])==1 and not any('?_=' in k for k in keys),[k for k in keys if 'version' in k])
    ctx.set_offline(True);pg.goto('http://localhost:8873/index.html');pg.wait_for_timeout(1000)
    check('sin internet abre igual',pg.locator('#login h1').count()==1 and pg.evaluate("window.MF_LISTO===true"))
    ctx.close()
    b.close()
print('PASS' if all(res) and not errs else 'FAIL',sum(res),'/',len(res),errs)
