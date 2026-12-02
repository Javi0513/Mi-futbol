import sys,os;sys.path.insert(0,os.path.dirname(os.path.abspath(__file__)))
from paths import *
import http.server,threading,functools,json,datetime
from playwright.sync_api import sync_playwright
# v11.95: que todo funcione en iPhone/iPad. Se simula Safari de iPhone (agente, pantalla táctil y lo que le falta
# a cada versión de iOS): avisos al móvil según iOS e instalación, y compartir cuando Safari pide un toque nuevo.
src=open(TESTS+'/push.py',encoding='utf-8').read()
exec(src.split("src=open(TESTS+'/entrenos.py'")[0].split('from playwright.sync_api import sync_playwright')[1])
exec("src=open(TESTS+'/entrenos.py'"+src.split("src=open(TESTS+'/entrenos.py'")[1].split("assert 'push_alta' in FAKE")[0])
HOY=datetime.date.today().isoformat()
EID='1b2c3d4e-0000-4000-8000-000000000001'
DATOS={'v':1,'equipo':'Alevín A','modalidad':'7','jugadores':[{'id':'j1','n':'Leo','d':'10'}],'partido':{'ref':HOY,'rival':'CD Sur','fecha':HOY,'hora':'10:00','cita':'9:15','lugar':'','nota':'','conv':['j1']},'entrenos':[],'videos':[]}
SEED={'futbol_personal_jugadores':[{'id':'p1','owner_id':'u1','modalidad':'7','nombre':'Leo','foto':'','dorsal':10}],
      'futbol_personal_partidos':[{'id':'m1','owner_id':'u1','modalidad':'7','rival':'CD Sur','fecha':HOY,'gf':2,'gc':1,'participaciones':[{'jugador_id':'p1','goles':2,'minutos':50}],'alineacion':{}}],
      'perfiles':[{'id':'u1','plan':'gratis'}],'entrenamientos':[],
      'espacios':[{'id':EID,'owner_id':'u1','modalidad':'7','equipo_id':'','datos':DATOS,'actualizado':HOY}]}
srv=http.server.ThreadingHTTPServer(('127.0.0.1',8869),functools.partial(type('Q',(http.server.SimpleHTTPRequestHandler,),{'log_message':lambda *a:None}),directory=APP));threading.Thread(target=srv.serve_forever,daemon=True).start()
URL='http://127.0.0.1:8869/index.html'
res=[];errs=[]
def check(n,c,x=''):res.append(bool(c));print(('OK   ' if c else 'FALLA'),n,x)
UA=lambda v:f'Mozilla/5.0 (iPhone; CPU iPhone OS {v} like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/{v.split("_")[0]}.0 Mobile/15E148 Safari/604.1'
# Lo que no tiene Safari de iPhone: avisos (salvo instalada e iOS 16.4+)
SINPUSH="try{delete window.PushManager;delete window.Notification}catch(e){};"
INSTALADA="Object.defineProperty(navigator,'standalone',{configurable:true,get:()=>true});"
PUSHOK="""window.__ps=[];Object.defineProperty(window,'Notification',{configurable:true,value:{permission:window.__perm||'default',requestPermission:async()=>window.__perm||'granted'}});window.PushManager=function(){};"""
def pagina(b,ua,extra=''):
    ctx=b.new_context(viewport={'width':390,'height':844},is_mobile=True,has_touch=True,user_agent=ua,service_workers='block')
    pg=ctx.new_page();pg.on('pageerror',lambda e:errs.append(str(e)));pg.on('dialog',lambda d:d.accept())
    pg.add_init_script('window.__seed='+json.dumps(SEED)+';'+extra+';try{localStorage.setItem("mf_tut_done","1");localStorage.setItem("mf_tut_visto","1");localStorage.setItem("mf_version_abierta","99");localStorage.setItem("mf_novedades_visto","99");["avisos","importar","porteros","prevencion","jugadas","jlink","enviar","mapa","campo","liga"].forEach(k=>localStorage.setItem("mf_ftut:"+k,"1"))}catch(e){}')
    pg.route('**/supabase.js',lambda r:r.fulfill(content_type='application/javascript',body=FAKE))
    return ctx,pg
def caja(pg):
    pg.goto(URL+'?equipo='+EID);pg.wait_for_selector('[data-eqyo="j1"]');pg.click('[data-eqyo="j1"]');pg.wait_for_selector('#eqPush');pg.wait_for_timeout(300)
    return pg.locator('#eqPush').inner_text()
with sync_playwright() as p:
    b=p.chromium.launch()
    # ---- Avisos al móvil en el enlace del equipo, según el iPhone ----
    ctx,pg=pagina(b,UA('15_3'),SINPUSH)
    t=caja(pg)
    check('iPhone con iOS 15 (no puede tener avisos): dice que hace falta iOS 16.4 y cómo actualizar','16.4' in t and 'Actualización de software' in t and 'pantalla de inicio' not in t and pg.locator('#eqPush [data-push]').count()==0,t)
    ctx.close()
    ctx,pg=pagina(b,UA('16_1'),SINPUSH+INSTALADA)
    t=caja(pg)
    check('iPhone con la app en la pantalla de inicio pero sin avisos (iOS < 16.4): pide actualizar, no volver a instalarla','16.4' in t and 'Actualización de software' in t and 'Añadir a pantalla de inicio' not in t,t)
    ctx.close()
    ctx,pg=pagina(b,UA('17_5'),SINPUSH)
    t=caja(pg)
    check('iPhone actual abierto en Safari: explica «Añadir a pantalla de inicio» y abrirlo en Safari si viene de otra app','Añadir a pantalla de inicio' in t and 'Abrir en Safari' in t,t)
    ctx.close()
    ctx,pg=pagina(b,UA('17_5'),"window.__perm='denied';"+PUSHOK+INSTALADA)
    t=caja(pg)
    check('iPhone con los avisos bloqueados: dice dónde activarlos en Ajustes del iPhone','Ajustes › Notificaciones' in t and 'Configuración del sitio' not in t,t)
    ctx.close()
    ctx,pg=pagina(b,'Mozilla/5.0 (Linux; Android 14; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0 Mobile Safari/537.36',"window.__perm='denied';"+PUSHOK)
    t=caja(pg)
    check('en Android, bloqueados: sigue diciendo los ajustes del navegador','Configuración del sitio' in t,t)
    ctx.close()
    # ---- Compartir cuando Safari pide un toque nuevo (preparar la imagen ha tardado) ----
    SHARE="""window.__sh=[];navigator.canShare=()=>true;navigator.share=async(d)=>{window.__sh.push(d.files?d.files[0].name:'txt');if(window.__sh.length===1){let e=new Error('The request is not allowed by the user agent');e.name='NotAllowedError';throw e}};"""
    ctx,pg=pagina(b,UA('15_3'),SINPUSH+SHARE)
    pg.goto(URL);pg.fill('input[name=email]','ana@x.es');pg.fill('input[name=password]','secreto12');pg.click('[data-auth=login]');pg.wait_for_selector('#app:not(.hidden)');pg.wait_for_timeout(700)
    while pg.locator('#info').is_visible():
        pg.click('#closeInfo');pg.wait_for_timeout(200)
    pg.evaluate("document.querySelector('[data-tab=resumen]').click()");pg.wait_for_timeout(400)
    pg.locator('[data-xl]').first.click();pg.wait_for_timeout(800)
    check('Excel: si Safari no deja abrir «Compartir», sale «Ya está listo» (no se descarga a escondidas)',pg.locator('#shToque').is_visible() and 'Ya está listo' in pg.locator('#shToque').inner_text(),pg.evaluate('window.__sh'))
    pg.screenshot(path=OUT+'/iphone_listo.png')
    pg.click('#shToque [data-sht=ya]');pg.wait_for_timeout(400)
    sh=pg.evaluate('window.__sh')
    check('al tocar «Compartir» se abre la hoja de compartir con el Excel',len(sh)==2 and sh[1].endswith('.xlsx') and pg.locator('#shToque').count()==0,sh)
    # Resumen del partido en imagen
    pg.evaluate("window.__sh=[]")
    pg.evaluate("document.querySelector('[data-tab=partidos]').click()");pg.wait_for_timeout(400)
    pg.evaluate("(document.querySelector('[data-rs=\"m1\"]')||{click(){}}).click()");pg.wait_for_timeout(500)
    if pg.locator('[data-rsx=img]').count():
        pg.click('[data-rsx=img]');pg.wait_for_timeout(1500)
        check('imagen del resumen: también sale «Ya está listo» y se comparte con un toque',pg.locator('#shToque').is_visible())
        pg.click('#shToque [data-sht=ya]');pg.wait_for_timeout(400)
        check('…y se comparte la imagen png',pg.evaluate('window.__sh').__len__()==2 and pg.evaluate('window.__sh')[1].endswith('.png'),pg.evaluate('window.__sh'))
    else:
        check('imagen del resumen: botón encontrado',False);check('…',False)
    pg.evaluate("window.__sh=[]");pg.evaluate("document.querySelector('#info')&&document.querySelector('#closeInfo').click()")
    ctx.close()
    # Si Safari sí deja compartir a la primera, no sale nada más
    ctx,pg=pagina(b,UA('17_5'),SINPUSH+"window.__sh=[];navigator.canShare=()=>true;navigator.share=async(d)=>{window.__sh.push(d.files[0].name)};")
    pg.goto(URL);pg.fill('input[name=email]','ana@x.es');pg.fill('input[name=password]','secreto12');pg.click('[data-auth=login]');pg.wait_for_selector('#app:not(.hidden)');pg.wait_for_timeout(700)
    while pg.locator('#info').is_visible():
        pg.click('#closeInfo');pg.wait_for_timeout(200)
    pg.evaluate("document.querySelector('[data-tab=resumen]').click()");pg.wait_for_timeout(400)
    pg.locator('[data-xl]').first.click();pg.wait_for_timeout(800)
    check('si se puede compartir a la primera, va directo (sin «Ya está listo»)',pg.evaluate('window.__sh').__len__()==1 and pg.locator('#shToque').count()==0)
    ctx.close()
    # Android: el error de permiso no cambia nada (se descarga como antes)
    ctx,pg=pagina(b,'Mozilla/5.0 (Linux; Android 14; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0 Mobile Safari/537.36',SHARE)
    ctx2=ctx
    pg.goto(URL);pg.fill('input[name=email]','ana@x.es');pg.fill('input[name=password]','secreto12');pg.click('[data-auth=login]');pg.wait_for_selector('#app:not(.hidden)');pg.wait_for_timeout(700)
    while pg.locator('#info').is_visible():
        pg.click('#closeInfo');pg.wait_for_timeout(200)
    pg.evaluate("document.querySelector('[data-tab=resumen]').click()");pg.wait_for_timeout(400)
    with pg.expect_download() as dl:pg.locator('[data-xl]').first.click()
    check('en Android sigue descargándose el Excel si no se puede compartir',dl.value.suggested_filename.endswith('.xlsx') and pg.locator('#shToque').count()==0)
    ctx.close()
    # Estilos: el buscador no se sale de la pantalla en iOS antiguos (sin dvh)
    css=open(REPO+'/styles.css',encoding='utf-8').read()
    check('buscador: alto máximo también para iOS sin «dvh»','max-height: calc(100vh - 40px);' in css)
    b.close()
check('sin errores de JavaScript',not errs,errs[:3])
print(f'\n{sum(res)}/{len(res)} correctas');sys.exit(0 if all(res) else 1)
