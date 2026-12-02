import sys,os;sys.path.insert(0,os.path.dirname(os.path.abspath(__file__)))
from paths import *
import http.server,threading,functools,json,datetime
from playwright.sync_api import sync_playwright
# v11.88: avisos al móvil (notificaciones push): enlace del equipo, enlace del directo,
# entrenador (Mi cuenta) y el service worker que enseña el aviso.
src=open(TESTS+'/entrenos.py',encoding='utf-8').read();FAKE=src.split('FAKE=r"""')[1].split('"""')[0]
FAKE=FAKE.replace('order(){return o},','order(){return o},limit(){return o},',1)
FAKE=FAKE.replace("let r=CP(payload);","let r=CP(payload);if(t==='espacios'&&!r.id)r.id='1b2c3d4e-0000-4000-8000-000000000001';",1)
FAKE=FAKE.replace("rpc:async()=>({error:null})","""rpc:async(n,a)=>{let D=window.__db;window.__calls.push(['rpc',n,a]);
  D.push_subs=D.push_subs||JSON.parse(sessionStorage.getItem('__ps')||'[]');const G=()=>sessionStorage.setItem('__ps',JSON.stringify(D.push_subs));
  if(n==='push_clave_publica')return{data:window.__sinClave?null:'BEl62iUYgUivxIkv69yViEuiBIa-Ib9-SkvMeAtA3LFgDzkrxZJjSgSnfckjBJuBkr3qBUYIHBQFLXYp5Nksh8U',error:null};
  if(n==='push_alta'){D.push_subs=D.push_subs.filter(x=>!(x.endpoint===a.p_endpoint&&x.tipo===a.p_tipo&&x.ref===a.p_ref));D.push_subs.push({endpoint:a.p_endpoint,tipo:a.p_tipo,ref:a.p_ref,j:a.p_jugador||'',p256dh:a.p_p256dh,auth:a.p_auth});G();return{data:{ok:true},error:null}}
  if(n==='push_baja'){D.push_subs=D.push_subs.filter(x=>!(x.endpoint===a.p_endpoint&&(!a.p_tipo||x.tipo===a.p_tipo)&&(!a.p_ref||x.ref===a.p_ref)));G();return{data:{ok:true},error:null}}
  if(n==='push_mios')return{data:D.push_subs.filter(x=>x.endpoint===a.p_endpoint).map(x=>({tipo:x.tipo,ref:x.ref,j:x.j})),error:null};
  if(n==='push_resumen'){if(window.__sinPush)return{data:null,error:{message:'function push_resumen does not exist'}};let eq={};(D.espacios||[]).forEach(e=>eq[e.id]=D.push_subs.filter(x=>x.tipo==='equipo'&&x.ref===e.id).length+2);return{data:{usados:1,limite:4,equipos:eq,yo:0},error:null}}
  if(n==='ver_espacio'){let e=(D.espacios||[]).find(x=>x.id===a.codigo);if(!e)return{data:null,error:null};return{data:CP({datos:e.datos,actualizado:new Date().toISOString(),respuestas:[]}),error:null}}
  if(n==='ver_directo'){let r=(D.directos||[]).find(x=>x.id===a.codigo);return{data:r?{...CP(r),ahora:new Date().toISOString()}:null,error:null}}
  return{error:null}},
 storage:{from:()=>({upload:async()=>({error:null}),getPublicUrl:()=>({data:{publicUrl:''}}),remove:async()=>({error:null})})}""",1)
assert 'push_alta' in FAKE and 'limit()' in FAKE
# El navegador de pruebas no tiene servicio de avisos: se simula PushManager y el permiso
PUSHMOCK=r"""
window.__push={perm:sessionStorage.getItem('__perm')||window.__permIni||'default',sub:null,pide:0};
const __mkSub=()=>({endpoint:'https://fcm.googleapis.com/fcm/send/prueba1',toJSON(){return{endpoint:this.endpoint,keys:{p256dh:'BPp256dhDePrueba',auth:'autDePrueba'}}},unsubscribe:async()=>{window.__push.sub=null;sessionStorage.removeItem('__sub');window.__push.baja=1;return true}});
if(sessionStorage.getItem('__sub'))window.__push.sub=__mkSub();
Object.defineProperty(window,'Notification',{configurable:true,value:{get permission(){return window.__push.perm},requestPermission:async()=>{window.__push.pide++;window.__push.perm=window.__respPerm||'granted';sessionStorage.setItem('__perm',window.__push.perm);return window.__push.perm}}});
if(!window.__sinPushManager){window.PushManager=function(){};}else{try{delete window.PushManager}catch(e){}}
const __reg={active:{},pushManager:{getSubscription:async()=>window.__push.sub,subscribe:async(o)=>{window.__push.key=o.applicationServerKey&&o.applicationServerKey.length;window.__push.sub=__mkSub();sessionStorage.setItem('__sub','1');return window.__push.sub}}};
if(!window.__sinPushManager)Object.defineProperty(navigator,'serviceWorker',{configurable:true,value:{getRegistration:async()=>__reg,register:async()=>__reg,ready:Promise.resolve(__reg),getRegistrations:async()=>[]}});
"""
HOY=datetime.date.today().isoformat()
EID='1b2c3d4e-0000-4000-8000-000000000001';DID='2b2c3d4e-0000-4000-8000-000000000002'
DATOS={'v':1,'equipo':'Alevín A','modalidad':'7','jugadores':[{'id':'j1','n':'Leo','d':'10'},{'id':'j2','n':'Ana','d':'7'}],'partido':{'ref':HOY,'rival':'CD Sur','fecha':HOY,'hora':'10:00','cita':'9:15','lugar':'','nota':'','conv':['j1']},'entrenos':[],'videos':[]}
def seed(plan,esp=True):
    return {'futbol_personal_jugadores':[{'id':'p1','owner_id':'u1','modalidad':'7','nombre':'Leo','foto':'','dorsal':10}],'futbol_personal_partidos':[],'perfiles':[{'id':'u1','plan':plan}],'entrenamientos':[],
            'espacios':[{'id':EID,'owner_id':'u1','modalidad':'7','equipo_id':'','datos':DATOS,'actualizado':HOY}] if esp else [],
            'directos':[{'id':DID,'owner_id':'u1','partido_id':'m1','modalidad':'7','equipo':'Alevín A','rival':'CD Sur','gf':0,'gc':0,'estado':'pre','parte_min':25,'acum_ms':0,'desde':None,'eventos':[]}]}
class H(http.server.SimpleHTTPRequestHandler):
    def log_message(self,*a):pass
srv=http.server.ThreadingHTTPServer(('127.0.0.1',8873),functools.partial(H,directory=APP));threading.Thread(target=srv.serve_forever,daemon=True).start()
URL='http://127.0.0.1:8873/index.html'
res=[];errs=[]
def check(n,c,x=''):res.append(bool(c));print(('OK   ' if c else 'FALLA'),n,x)
IPHONE='Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1'
def pagina(b,sd,extra='',ua=None):
    ctx=b.new_context(viewport={'width':390,'height':844},service_workers='block',**({'user_agent':ua} if ua else {}));pg=ctx.new_page()
    pg.on('pageerror',lambda e:errs.append('PAGEERR '+str(e)));pg.on('console',lambda m:errs.append(m.text) if m.type=='error' and '404' not in m.text else None)
    pg.on('dialog',lambda d:d.accept())
    pg.add_init_script('window.__seed='+json.dumps(sd)+';'+extra+';try{localStorage.setItem("mf_tut_done","1");["avisos","importar","porteros","prevencion","jugadas","jlink","enviar","sigue","lente","camext","anograb","entdir","mapa","campo","liga"].forEach(k=>localStorage.setItem("mf_ftut:"+k,"1"))}catch(e){};'+PUSHMOCK)
    pg.route('**/supabase.js',lambda r:r.fulfill(content_type='application/javascript',body=FAKE))
    return ctx,pg
def subs(pg):return pg.evaluate("window.__db.push_subs||[]")
def box(pg,sel):return pg.locator(sel).inner_text() if pg.locator(sel).count() else ''
with sync_playwright() as p:
    b=p.chromium.launch()
    # ============ Enlace del equipo (jugadores y familias, sin cuenta) ============
    ctx,pg=pagina(b,seed('gratis'))
    pg.goto(URL+'?equipo='+EID);pg.wait_for_selector('[data-eqyo]')
    check('sin elegir nombre todavía no sale la caja de avisos',pg.locator('#eqPush').count()==0)
    pg.click('[data-eqyo="j1"]');pg.wait_for_selector('#eqPush [data-push=on]')
    t=box(pg,'#eqPush')
    check('al elegir nombre sale «¿Te avisamos al móvil?» con lo que se avisa','Te avisamos' in t and 'convocatoria' in t and 'directo' in t,t)
    check('el permiso no se pide hasta que lo toca',pg.evaluate('window.__push.pide')==0)
    pg.click('#eqPush [data-push=on]');pg.wait_for_selector('#eqPush .push-box.on')
    S=subs(pg)
    check('«Activar avisos» pide permiso y apunta el móvil al enlace del equipo con su jugador',pg.evaluate('window.__push.pide')==1 and len(S)==1 and S[0]['tipo']=='equipo' and S[0]['ref']==EID and S[0]['j']=='j1' and S[0]['p256dh']=='BPp256dhDePrueba',S)
    check('se suscribe con la clave pública del servidor (65 bytes)',pg.evaluate('window.__push.key')==65)
    check('dice que están activados',"Avisos activados" in box(pg,'#eqPush'))
    pg.click('[data-eqyo=""]');pg.wait_for_selector('[data-eqyo="j2"]');pg.click('[data-eqyo="j2"]');pg.wait_for_timeout(500)
    S=subs(pg)
    check('si cambia de nombre, sus avisos pasan al jugador nuevo',len(S)==1 and S[0]['j']=='j2',S)
    pg.reload();pg.wait_for_selector('#eqPush');pg.wait_for_timeout(600)
    check('al volver a entrar recuerda que tiene avisos (los pregunta al servidor)','Avisos activados' in box(pg,'#eqPush'))
    pg.click('#eqPush [data-push=off]');pg.wait_for_selector('#eqPush [data-push=on]')
    check('«Quitar los avisos» lo borra del servidor y quita la suscripción del navegador',subs(pg)==[] and pg.evaluate('window.__push.sub')==None)
    ctx.close()
    # Permiso bloqueado
    ctx,pg=pagina(b,seed('gratis'),"window.__permIni='denied';localStorage.setItem('mf_eq_yo:"+EID+"','j1');")
    pg.goto(URL+'?equipo='+EID);pg.wait_for_selector('#eqPush');pg.wait_for_timeout(300)
    check('con los avisos bloqueados explica cómo activarlos en el navegador','bloqueados' in box(pg,'#eqPush').lower() and pg.locator('#eqPush [data-push]').count()==0,box(pg,'#eqPush'))
    ctx.close()
    # Dice que no al permiso
    ctx,pg=pagina(b,seed('gratis'),"window.__respPerm='default';localStorage.setItem('mf_eq_yo:"+EID+"','j1');")
    pg.goto(URL+'?equipo='+EID);pg.wait_for_selector('#eqPush [data-push=on]');pg.click('#eqPush [data-push=on]');pg.wait_for_timeout(400)
    check('si no da permiso no se apunta nada',subs(pg)==[] and pg.locator('#eqPush [data-push=on]').count()==1)
    ctx.close()
    # Servidor sin la clave (SQL sin pegar)
    ctx,pg=pagina(b,seed('gratis'),"window.__sinClave=1;localStorage.setItem('mf_eq_yo:"+EID+"','j1');")
    pg.goto(URL+'?equipo='+EID);pg.wait_for_selector('#eqPush [data-push=on]');pg.click('#eqPush [data-push=on]');pg.wait_for_timeout(400)
    check('si el servidor aún no tiene los avisos, lo dice y no rompe nada','activando en el servidor' in pg.locator('#message').inner_text() and subs(pg)==[],pg.locator('#message').inner_text())
    ctx.close()
    # iPhone sin añadir a la pantalla de inicio (Safari no tiene PushManager)
    ctx,pg=pagina(b,seed('gratis'),"window.__sinPushManager=1;localStorage.setItem('mf_eq_yo:"+EID+"','j1');",ua=IPHONE)
    pg.goto(URL+'?equipo='+EID);pg.wait_for_selector('#eqPush')
    t=box(pg,'#eqPush')
    check('en iPhone explica «Añadir a pantalla de inicio» (iOS 16.4)','Añadir a pantalla de inicio' in t and '16.4' in t and pg.locator('#eqPush [data-push]').count()==0,t)
    ctx.close()
    # ============ Enlace del directo ============
    ctx,pg=pagina(b,seed('gratis'))
    pg.goto(URL+'?directo='+DID);pg.wait_for_selector('#pubPush [data-push=on]')
    check('antes del partido: «¿Te avisamos al móvil?» en cuanto empiece','empiece el partido' in box(pg,'#pubPush'),box(pg,'#pubPush'))
    pg.click('#pubPush [data-push=on]');pg.wait_for_selector('#pubPush .push-box.on')
    S=subs(pg)
    check('«Activar avisos» apunta el móvil a ese directo',len(S)==1 and S[0]['tipo']=='directo' and S[0]['ref']==DID,S)
    pg.evaluate("window.__db.directos[0].estado='1T';window.__db.directos[0].desde=new Date().toISOString()")
    pg.evaluate("document.dispatchEvent(new Event('visibilitychange'))");pg.wait_for_timeout(800)
    check('cuando el partido empieza la caja desaparece',pg.locator('#pubPush.hidden').count()==1)
    ctx.close()
    # ============ Entrenador ============
    ctx,pg=pagina(b,seed('gratis'))
    pg.goto(URL);pg.fill('input[name=email]','ana@x.es');pg.fill('input[name=password]','secreto12');pg.click('[data-auth=login]');pg.wait_for_selector('#app:not(.hidden)');pg.wait_for_timeout(600)
    if pg.locator('#info:not(.hidden)').count():pg.click('#closeInfo')
    pg.click('[data-mode="7"]');pg.wait_for_timeout(200)
    pg.click('#acct');pg.wait_for_selector('#info [data-info=avisos]')
    check('Mi cuenta tiene «🔔 Avisos en este móvil»',pg.locator('#info [data-info=avisos]').count()==1)
    pg.click('#info [data-info=avisos]');pg.wait_for_selector('#info .lim-q')
    t=box(pg,'#infoBody')
    check('plan gratuito: los avisos para el entrenador son Pro y dice el límite de 4 al mes','plan Pro' in t and '4 avisos' in t and pg.locator('#info [data-push=on]').count()==0,t[:300])
    check('dice cuántos lleva este mes (1 de 4)','1 de 4' in t)
    pg.click('#closeInfo');pg.wait_for_timeout(100)
    pg.click('#teams [data-esp=abrir]');pg.wait_for_selector('#info .esp-push')
    t=box(pg,'#infoBody')
    check('el enlace del equipo tiene «Avisos al móvil» con los móviles apuntados','avisos al móvil' in t.lower() and '2 móviles tienen' in t,t[t.find('AVISOS AL'):t.find('AVISOS AL')+400])
    check('gratis: no promete el recordatorio de la tarde antes (es Pro)','la tarde antes</b>' not in pg.inner_html('#infoBody') and 'Con Pro, sin límite' in t)
    pg.click('#info [data-esp=avisos]');pg.wait_for_timeout(800)
    E=pg.evaluate("window.__db.espacios[0].datos")
    check('el interruptor deja de mandar avisos a ese equipo (datos.avisos = false)',E.get('avisos') is False,E.get('avisos'))
    check('y lo explica','no les llega ningún aviso' in box(pg,'#infoBody'))
    pg.click('#info [data-esp=avisos]');pg.wait_for_timeout(800)
    check('y se vuelve a encender',pg.evaluate("window.__db.espacios[0].datos.avisos")==True)
    ctx.close()
    # Pro
    ctx,pg=pagina(b,seed('pro'))
    pg.goto(URL);pg.fill('input[name=email]','ana@x.es');pg.fill('input[name=password]','secreto12');pg.click('[data-auth=login]');pg.wait_for_selector('#app:not(.hidden)');pg.wait_for_timeout(600)
    if pg.locator('#info:not(.hidden)').count():pg.click('#closeInfo')
    pg.click('#acct');pg.click('#info [data-info=avisos]');pg.wait_for_selector('#info [data-push=on]')
    t=box(pg,'#infoBody')
    check('Pro: explica qué le llega (va o no puede ir, tarde antes) y puede activarlos','no puede ir' in t and 'tarde antes' in t and 'no tienen límite' in t,t[:300])
    pg.click('#info [data-push=on]');pg.wait_for_selector('#info .push-box.on')
    S=subs(pg)
    check('se apunta como entrenador con su cuenta',len(S)==1 and S[0]['tipo']=='entrenador' and S[0]['ref']=='u1',S)
    pg.click('#info [data-push=off]');pg.wait_for_selector('#info [data-push=on]')
    check('y los puede quitar',subs(pg)==[])
    ctx.close()
    # Servidor sin el SQL
    ctx,pg=pagina(b,seed('pro'),"window.__sinPush=1;")
    pg.goto(URL);pg.fill('input[name=email]','ana@x.es');pg.fill('input[name=password]','secreto12');pg.click('[data-auth=login]');pg.wait_for_selector('#app:not(.hidden)');pg.wait_for_timeout(600)
    if pg.locator('#info:not(.hidden)').count():pg.click('#closeInfo')
    pg.click('[data-mode="7"]');pg.wait_for_timeout(200)
    pg.click('#teams [data-esp=abrir]');pg.wait_for_selector('#info .esp-url');pg.wait_for_timeout(200)
    check('sin el SQL de avisos, el enlace del equipo funciona y dice que se están activando','se están activando' in box(pg,'#infoBody'))
    ctx.close()
    # ============ Guía, tutorial y archivos ============
    js=open(APP+'/app.js',encoding='utf-8').read()
    check('Guía de uso: apartado «Avisos al móvil»','t: "Avisos al móvil",\n      p: [' in js and 'iOS 16.4' in js)
    check('tutorial paso a paso «avisos»','avisos: {\n      t: "Avisos al móvil",' in js)
    man=json.load(open(APP+'/manifest.webmanifest',encoding='utf-8'))
    check('manifest sin start_url (iPhone abre el enlace que se añadió) y con id fijo','start_url' not in man and man.get('id')=='./',man)
    # ============ Service worker: enseña el aviso y lo abre ============
    # el «headless shell» no tiene notificaciones: para esto, el Chromium completo
    try:b2=p.chromium.launch(channel='chromium')
    except Exception:b2=b
    ctx=b2.new_context(service_workers='allow');pg=ctx.new_page()
    pg.route('**/supabase.js',lambda r:r.fulfill(content_type='application/javascript',body=FAKE))
    ctx.grant_permissions(['notifications'],origin='http://localhost:8873')
    pg.goto('http://localhost:8873/index.html');pg.wait_for_function("navigator.serviceWorker.ready.then(()=>true)",timeout=10000);pg.wait_for_timeout(800)
    cdp=ctx.new_cdp_session(pg);regs=[]
    cdp.on('ServiceWorker.workerRegistrationUpdated',lambda e:regs.extend(e['registrations']))
    cdp.send('ServiceWorker.enable');pg.wait_for_timeout(500)
    rid=[r['registrationId'] for r in regs if not r.get('isDeleted')]
    msg={'t':'📋 Convocatoria · Alevín A','b':'✅ Estás convocado. vs CD Sur','u':'/?equipo='+EID,'g':'conv-x'}
    try:
        cdp.send('ServiceWorker.deliverPushMessage',{'origin':'http://localhost:8873','registrationId':rid[0],'data':json.dumps(msg)})
        pg.wait_for_timeout(800)
        N=pg.evaluate("navigator.serviceWorker.ready.then(r=>r.getNotifications()).then(L=>L.map(n=>({t:n.title,b:n.body,tag:n.tag,u:n.data&&n.data.u})))")
    except Exception as e:N=str(e)
    check('el service worker enseña el aviso con título, texto y enlace',isinstance(N,list) and len(N)==1 and N[0]['t']==msg['t'] and N[0]['b']==msg['b'] and N[0]['tag']=='conv-x' and N[0]['u']=='http://localhost:8873/?equipo='+EID,N)
    sw=open(APP+'/sw.js',encoding='utf-8').read()
    check('al tocar el aviso abre la app en ese enlace','notificationclick' in sw and 'openWindow(u)' in sw and 'navigate(u)' in sw)
    ctx.close()
    if b2 is not b:b2.close()
    b.close()
print('PASS' if all(res) and not errs else 'FAIL',sum(res),'/',len(res),errs)
sys.exit(0 if all(res) and not errs else 1)
