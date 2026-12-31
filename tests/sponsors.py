import sys,os;sys.path.insert(0,os.path.dirname(os.path.abspath(__file__)))
from paths import *
import http.server,threading,functools,json,time
from playwright.sync_api import sync_playwright
# Supabase simulado con lo que usa el directo: filtros eq, update/insert con .select(), rpc ver_directo
# y el disparador que pone la hora del servidor (desde / actualizado).
FAKE=r"""
window.__calls=[];
window.__db=window.__seed||{};
const NOW=()=>new Date().toISOString(),CP=(x)=>JSON.parse(JSON.stringify(x));
window.supabase={createClient:()=>{let cb=null,session=null;
 const q=(t)=>{let f=null,op='select',payload=null,sel=false;
  const o={select(){sel=true;return o},order(){return o},eq(c,v){f=[c,v];return o},insert(p){op='insert';payload=p;return o},update(p){op='update';payload=p;return o},delete(){op='delete';return o},
  then(res){let out;
   if(window.__noTable&&t==='directos')out={data:null,error:{message:'relation "public.directos" does not exist'}};
   else{let rows=window.__db[t]=window.__db[t]||[];
    if(op==='select')out={data:rows.filter(r=>!f||r[f[0]]===f[1]).map(CP),error:null};
    else if(op==='insert'){let r=CP(payload);if(t==='directos'){r.actualizado=NOW();if(r.desde)r.desde=NOW()}rows.push(r);window.__calls.push(['insert',t]);out={data:sel?[CP(r)]:null,error:null}}
    else if(op==='update'){let r=rows.find(r=>r[f[0]]===f[1]),p=CP(payload);
      if(t==='directos'){p.actualizado=NOW();if(p.desde&&p.desde!==r.desde)p.desde=NOW()}
      Object.assign(r,p);window.__calls.push(['update',t]);out={data:sel?[CP(r)]:null,error:null}}
    else{window.__db[t]=rows.filter(r=>r[f[0]]!==f[1]);window.__calls.push(['delete',t]);out={error:null}}}
   return Promise.resolve(out).then(res)}};return o};
 return{from:q,
  rpc:async(n,a)=>{window.__calls.push(['rpc',n]);if(n==='ver_directo'){let r=(window.__db.directos||[]).find(x=>x.id===a.codigo);return{data:r?{...CP(r),ahora:NOW()}:null,error:null}}return{error:null}},
  auth:{getSession:async()=>({data:{session}}),
   onAuthStateChange(c){cb=c;setTimeout(()=>c('INITIAL_SESSION',null),0);return{data:{subscription:{}}}},
   signInWithPassword:async()=>{session={user:{id:'u1',email:'ana@x.es'}};cb('SIGNED_IN',session);return{data:{session},error:null}},
   getUser:async()=>({data:{user:session&&session.user}}),signOut:async()=>{session=null;cb('SIGNED_OUT',null)}}}}};
"""
P=[{'id':f'p{i}','owner_id':'u1','modalidad':'7','nombre':f'J{i}','foto':'','created_at':''} for i in range(8)]
PART=[{'id':f'p{i}','nombre':f'J{i}','minutes':0,'goals':0,'starter':i<7} for i in range(8)]
SEED={'futbol_personal_jugadores':P,'futbol_personal_partidos':[{'id':'m1','owner_id':'u1','modalidad':'7','fecha':'2026-10-18','rival':'Los Pinos','participaciones':json.dumps(PART),'alineacion':'{}','created_at':''}],'perfiles':[{'id':'u1','plan':'gratis'}]}
class H(http.server.SimpleHTTPRequestHandler):
    def log_message(self,*a):pass
srv=http.server.ThreadingHTTPServer(('127.0.0.1',8851),functools.partial(H,directory=APP));threading.Thread(target=srv.serve_forever,daemon=True).start()
URL='http://127.0.0.1:8851/index.html'
res=[];errs=[]
def check(n,c,x=''):res.append(bool(c));print(('OK   ' if c else 'FALLA'),n,x)
def page(b,seed,extra=''):
    pg=b.new_context(viewport={'width':390,'height':844},service_workers='block').new_page()
    pg.on('pageerror',lambda e:errs.append('PAGEERR '+str(e)));pg.on('console',lambda m:errs.append(m.text) if m.type=='error' else None)
    pg.on('dialog',lambda d:d.accept())
    pg.route('**/supabase.js',lambda r:r.fulfill(content_type='application/javascript',body=FAKE))
    pg.add_init_script('window.__seed='+json.dumps(seed)+';'+extra)
    if SPON is not None:
        cfg=open(os.path.join(APP,'config.js'),encoding='utf-8').read()+';window.APP_CONFIG.sponsors='+json.dumps(SPON)+';window.APP_CONFIG.noInicio=false;'
        pg.route('**/config.js',lambda r:r.fulfill(content_type='application/javascript',body=cfg))
    return pg
def login(pg):
    pg.goto(URL);pg.fill('input[name=email]','ana@x.es');pg.fill('input[name=password]','secreto12');pg.click('[data-auth=login]');pg.wait_for_selector('#app:not(.hidden)');pg.wait_for_timeout(200)
D=lambda pg,js:pg.evaluate('(()=>{let d=(window.__db.directos||[])[0];return '+js+'})()')
M=lambda pg:pg.evaluate("(()=>{let m=window.__db.futbol_personal_partidos[0];return{r:JSON.parse(m.alineacion).resultado,g:Object.fromEntries(JSON.parse(m.participaciones).map(x=>[x.id,x.goals]))}})()")
wait=lambda pg,js:pg.wait_for_function('(()=>{let d=(window.__db.directos||[])[0];return '+js+'})()',timeout=4000)
SPON=[]
# Prueba v11.120: logos de los patrocinadores en el Directo (entrenador y enlace de las familias)
with sync_playwright() as p:
    b=p.chromium.launch()
    # 1) Sin patrocinadores: no sale ningún recuadro vacío
    pg=page(b,SEED);login(pg)
    pg.click('[data-tab=partidos]');pg.click('[data-action=live][data-id=m1]');pg.wait_for_selector('.lv-board')
    check('sin patrocinadores no sale el recuadro en tu Directo',pg.locator('.spon').count()==0)
    did=D(pg,'d.id');db=pg.evaluate('window.__db')
    pub=page(b,db);pub.goto(URL+'?directo='+did);pub.wait_for_selector('#pub .lv-board')
    check('ni en el enlace de las familias',pub.locator('.spon').count()==0 and pub.locator('#pubSpon').count()==1)
    pg.context.close();pub.context.close()
    # 2) Con patrocinadores en config.js
    SPON=[{'nombre':'Bar Pepe','logo':'icon-192.png','url':'https://www.barpepe.es'},{'nombre':'Frutería Ana','logo':'favicon.png'},{'nombre':'Malo','logo':'https://evil.example/x.png'},{'nombre':'Ruta','logo':'../x.png'},{'nombre':'XSS','logo':'icon-512.png','url':'javascript:alert(1)'}]
    pg=page(b,SEED);login(pg)
    pg.click('[data-tab=partidos]');pg.click('[data-action=live][data-id=m1]');pg.wait_for_selector('.lv-board')
    check('tu Directo enseña los logos debajo del marcador',pg.locator('.live .spon img').count()==3 and pg.evaluate("(()=>{let b=document.querySelector('.lv-board'),s=document.querySelector('.live .spon');return !!(b.compareDocumentPosition(s)&Node.DOCUMENT_POSITION_FOLLOWING)})()"),pg.locator('.live .spon img').count())
    check('con su texto «Gracias a nuestros patrocinadores»','patrocinadores' in pg.locator('.live .spon-t').inner_text().lower())
    check('los logos de fuera o con rutas raras no salen',pg.locator('.live .spon img[src*="evil"],.live .spon img[src*=".."]').count()==0)
    check('el logo con web abre su web en otra pestaña',pg.locator('.live .spon a[href="https://www.barpepe.es"][target=_blank][rel*=noopener]').count()==1)
    check('un enlace javascript: no se convierte en enlace',pg.locator('.live .spon a[href^=javascript]').count()==0)
    pg.wait_for_function("[...document.querySelectorAll('.live .spon img')].every(i=>i.complete&&i.naturalWidth>0)",timeout=4000)
    check('los logos cargan (sin bloqueo de la CSP)',True)
    pg.click('[data-live=start]');wait(pg,"d.estado==='1T'")
    pg.click('[data-live=gf]');pg.wait_for_selector('.lv-pick');pg.click('.lv-pick [data-scorer="p2"]');wait(pg,"d.gf===1")
    check('siguen ahí tras marcar un gol',pg.locator('.live .spon img').count()==3)
    pg.screenshot(path=OUT+'/spon_entrenador.png',full_page=False)
    did=D(pg,'d.id')
    db=pg.evaluate('window.__db')
    pub=page(b,db);pub.goto(URL+'?directo='+did);pub.wait_for_selector('#pub .lv-board')
    pub.wait_for_selector('#pubSpon .spon img')
    check('el enlace de las familias enseña los logos debajo del marcador',pub.locator('#pubSpon .spon img').count()==3 and pub.evaluate("(()=>{let b=document.querySelector('#pubTop'),s=document.querySelector('#pubSpon');return b.nextElementSibling===s})()"))
    pub.evaluate("document.querySelector('#pubSpon img').dataset.marca='1'")
    pub.wait_for_timeout(10800)
    check('no se vuelven a pintar cada 10 s (no parpadean)',pub.locator('#pubSpon img[data-marca="1"]').count()==1)
    pub.screenshot(path=OUT+'/spon_familias.png',full_page=False)
    # v11.129: móvil girado con vídeo: logo pequeño abajo a la derecha
    vid=lambda pg:pg.evaluate("document.querySelector('#pubVid').classList.remove('hidden')")
    spon_vis=lambda pg:pg.locator('.pub-vid-spon').is_visible()
    vid(pub)
    check('en vertical no sale el logo sobre el vídeo',not spon_vis(pub))
    pub.set_viewport_size({'width':844,'height':390});pub.wait_for_timeout(300)
    r=pub.evaluate("(()=>{let q=s=>document.querySelector(s).getBoundingClientRect(),a=q('.pub-vid-spon');return{x:a.left,y:a.top,r:a.right,b:a.bottom,z:+getComputedStyle(document.querySelector('.pub-vid-spon')).zIndex}})()")
    check('girado sale pequeño abajo a la derecha, encima del vídeo',spon_vis(pub) and r['x']>600 and r['y']>250 and r['r']<=844 and r['b']<=345 and r['r']-r['x']<=115 and r['z']>300,r)
    check('solo se ve uno a la vez (se turnan)',pub.locator('.pub-vid-spon img:visible').count()==1)
    pub.wait_for_timeout(8300)
    check('a los 8 s cambia al siguiente',pub.evaluate("[...document.querySelectorAll('.pub-vid-spon img')].findIndex(i=>i.classList.contains('on'))")!=0)
    # v11.129: pantalla de acceso y animación de inicio
    acc=page(b,SEED,'window.__probarIntro=true;');acc.goto(URL);acc.wait_for_selector('#intro')
    check('la animación de inicio lleva el patrocinador',acc.locator('#intro .in-spon img').count()==3)
    acc.wait_for_timeout(1600);acc.screenshot(path=OUT+'/spon_intro.png')
    acc.wait_for_selector('#intro',state='detached',timeout=5000)
    check('la pantalla de entrar y crear cuenta lo enseña debajo del formulario',acc.locator('#login .panel + .spon img').count()==3)
    acc.click('[data-am=signup]')
    check('también en «Crear cuenta»',acc.locator('#login .spon').is_visible())
    acc.context.close()
    SPON=[]
    acc=page(b,SEED,'window.__probarIntro=true;');acc.goto(URL);acc.wait_for_selector('#intro')
    check('sin patrocinadores no sale nada al abrir ni al crear cuenta',acc.locator('.in-spon, #login .spon').count()==0)
    acc.context.close()
    # v11.129: Inicio (anuncio en gratis, logo discreto en Pro), enlaces y config real
    real=open(os.path.join(REPO,'config.js'),encoding='utf-8').read()
    check('config.js trae a El Placer de Ser Libres y su logo está en la app',all(w in real for w in ("nombre:'El Placer de Ser Libres'","logo:'patrocinador-psl.png'")) and os.path.isfile(os.path.join(REPO,'patrocinador-psl.png')))
    SPON=[{'nombre':'El Placer de Ser Libres','logo':'patrocinador-psl.png','url':'https://elplacerdeserlibres.com','anuncio':'Equipaciones deportivas personalizadas.'}]
    g=page(b,SEED);login(g);g.click('[data-tab=inicio]');g.wait_for_selector('.ini-anun')
    check('en plan gratis sale el anuncio marcado «Publicidad»',g.locator('.ini-anun').inner_text().lower().startswith('publicidad') and g.locator('.ini-anun a[href="https://elplacerdeserlibres.com"]').count()==1)
    check('con anuncio no se repite el recuadro del logo',g.locator('.ini .spon').count()==0)
    g.wait_for_function("document.querySelector('.ini-anun img').naturalWidth>0",timeout=4000)
    g.locator('.ini-anun').scroll_into_view_if_needed();g.screenshot(path=OUT+'/spon_anuncio.png')
    g.click('.ini-anun-x');g.wait_for_timeout(200)
    check('la ✕ lo quita y queda el logo discreto',g.locator('.ini-anun').count()==0 and g.locator('.ini .spon img').count()==1)
    g.context.close()
    g=page(b,dict(SEED,perfiles=[{'id':'u1','plan':'pro'}]));login(g);g.click('[data-tab=inicio]');g.wait_for_selector('.ini .spon')
    check('con Pro no hay anuncio, solo el logo',g.locator('.ini-anun').count()==0)
    g.context.close()
    g=page(b,SEED);g.goto(URL+'?equipo=00000000-0000-0000-0000-000000000000');g.wait_for_selector('#pub .spon img')
    check('el enlace del equipo lleva el logo',True)
    g.goto(URL+'?anotar=00000000-0000-0000-0000-000000000000');g.wait_for_selector('#pub .spon img')
    check('y el del anotador',True)
    g.context.close()
    SPON=[{'nombre':'Bar Pepe','logo':'icon-192.png'}]
    # 3) Aviso a todos: novedad y guía
    pg.click('#acct');pg.click('#info [data-acct=novedades]');pg.wait_for_timeout(400)
    t=pg.locator('#infoBody').inner_text()
    if 'buscamos patrocinadores' not in t and pg.locator('#info [data-acct=novedades-todas]').count():  # ya no es la última versión: está en el historial
        pg.click('#info [data-acct=novedades-todas]');pg.wait_for_timeout(400);t=pg.locator('#infoBody').inner_text()
    check('la novedad avisa de que se buscarán patrocinadores','buscamos patrocinadores' in t and 'plan gratuito sigue siendo gratis' in t,t[:200])
    b.close()
srv.shutdown()
errs=[e for e in errs if 'favicon' not in e and 'evil.example' not in e and 'x.png' not in e]
print('PASS' if all(res) and not errs else 'FAIL',sum(res),'/',len(res),errs)
