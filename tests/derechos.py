# v11.124: derechos de autor (LICENSE, aviso en la entrada y en Mi cuenta, guía) y aviso rojo si la app se abre en otra web
import sys,os;sys.path.insert(0,os.path.dirname(os.path.abspath(__file__)))
from paths import *
import http.server,threading,functools
from playwright.sync_api import sync_playwright
from fake2 import FAKE2
srv=http.server.ThreadingHTTPServer(('127.0.0.1',8871),functools.partial(type('Q',(http.server.SimpleHTTPRequestHandler,),{'log_message':lambda *a:None}),directory=APP));threading.Thread(target=srv.serve_forever,daemon=True).start()
res=[];errs=[]
def check(n,c,x=''):res.append(bool(c));print(('OK   ' if c else 'FALLA'),n,x)
lic=open(os.path.join(REPO,'LICENSE'),encoding='utf-8').read()
check('hay archivo LICENSE propietario','Todos los derechos reservados' in lic and 'Francisco Javier Casado García' in lic and 'PROHIBIDO' in lic)
check('LICENSE trae resumen en inglés','All rights' in lic and 'reserved' in lic)
check('el README enlaza la licencia','[LICENSE](LICENSE)' in open(os.path.join(REPO,'README.md'),encoding='utf-8').read())
check('app.js, styles.css y sw.js llevan el aviso ©',all('Todos los derechos reservados' in open(os.path.join(REPO,f),encoding='utf-8').read()[:300] for f in ('app.js','styles.css','sw.js','arranque.js')))
check('la librería de Supabase (de terceros) no lleva nuestro aviso','derechos reservados' not in open(os.path.join(REPO,'supabase.js'),encoding='utf-8').read()[:300])
SEED="window.__seed={futbol_personal_jugadores:[],futbol_personal_partidos:[],perfiles:[{id:'u1',plan:'gratis'}]};"
with sync_playwright() as p:
    b=p.chromium.launch()
    def abre(host):
        ctx=b.new_context(viewport={'width':390,'height':844},service_workers='block')
        pg=ctx.new_page();pg.on('pageerror',lambda e:errs.append(str(e)))
        pg.add_init_script(SEED+"try{localStorage.setItem('mf_novedades_visto','99.0')}catch(e){}")
        if host!='127.0.0.1':  # otra web: servimos los mismos archivos con otro nombre de dominio (sin salir a internet)
            import mimetypes
            def sirve(r):
                f=os.path.join(APP,r.request.url.split('://',1)[1].split('/',1)[1].split('?')[0] or 'index.html')
                if os.path.isfile(f):r.fulfill(path=f,content_type=mimetypes.guess_type(f)[0] or 'application/octet-stream')
                else:r.fulfill(status=404,body='')
            pg.route('**://%s/**'%host,sirve)
        pg.route('**/supabase.js',lambda r:r.fulfill(content_type='application/javascript',body=FAKE2))
        pg.goto(('http://%s:8871/index.html' if host=='127.0.0.1' else 'http://%s/index.html')%host);pg.wait_for_timeout(600)
        return ctx,pg
    ctx,pg=abre('127.0.0.1')
    t=pg.locator('#login .copy-app').inner_text()
    check('la pantalla de entrada dice «© … todos los derechos reservados»','©' in t and 'derechos reservados' in t,t)
    check('la meta copyright está en la página',pg.locator('meta[name=copyright]').count()==1)
    check('en la web oficial (o en pruebas) no sale el aviso de copia',pg.locator('#copiaAviso').count()==0)
    pg.fill('input[name=email]','ana@x.es');pg.fill('input[name=password]','secreto1');pg.click('[data-auth=login]');pg.wait_for_selector('#app:not(.hidden)');pg.wait_for_timeout(1200)
    if pg.locator('#info').is_visible() and pg.locator('#info [data-acct=novedades-ok]').count():pg.click('#info [data-acct=novedades-ok]')
    pg.click('#acct');pg.wait_for_timeout(300)
    c=pg.locator('#info .copy-app')
    check('«Mi cuenta» tiene el aviso de derechos abajo del todo',c.count()==1 and 'Todos los derechos reservados' in c.inner_text() and 'app.monetizaplus.com' in c.inner_text())
    check('y el correo para avisar de una copia',pg.locator('#info .copy-app a[href="mailto:mifutboljv32@gmail.com"]').count()==1)
    check('el aviso va después de los botones',pg.evaluate("(()=>{const s=document.querySelector('#info .stack'),c=document.querySelector('#info .copy-app');return !!(s&&c&&(s.compareDocumentPosition(c)&4))})()"))
    pg.click('#info [data-info=ayuda]');pg.wait_for_timeout(300)
    tits=pg.locator('#info .ayuda details summary').all_inner_texts()
    check('la guía tiene «©️ La app oficial y sus derechos»',any('La app oficial y sus derechos' in x for x in tits),tits[-3:])
    ctx.close()
    ctx,pg=abre('copia-jv32.test')
    a=pg.locator('#copiaAviso')
    check('en otra web sale el aviso rojo de copia no autorizada',a.count()==1 and 'copia no autorizada' in a.inner_text())
    check('con el enlace a la app oficial',pg.locator('#copiaAviso a[href="https://app.monetizaplus.com"]').count()==1)
    check('el aviso no tapa la entrada (se puede escribir)',pg.locator('input[name=email]').is_visible() and (pg.fill('input[name=email]','x@y.es') or True))
    ctx.close();b.close()
print('PASS' if all(res) and not errs else 'FAIL',sum(res),'/',len(res),errs)
sys.exit(0 if all(res) and not errs else 1)
