import sys,os;sys.path.insert(0,os.path.dirname(os.path.abspath(__file__)))
from paths import *
import http.server,threading,functools,json,datetime
from playwright.sync_api import sync_playwright
from fake2 import FAKE2
# v11.111: desde el 1-1-2027 (JV32PLAY caducado) la prueba del Pro sigue a un toque y sin código:
# «Probar Pro gratis 7 días» en la ventana del Pro (topes) y en Mi cuenta, una vez por cuenta (RPC empezar_prueba_pro).
srv=http.server.ThreadingHTTPServer(('127.0.0.1',8833),functools.partial(type('Q',(http.server.SimpleHTTPRequestHandler,),{'log_message':lambda *a:None}),directory=APP));threading.Thread(target=srv.serve_forever,daemon=True).start()
res=[];errs=[]
def check(n,c,x=''):res.append(bool(c));print(('OK   ' if c else 'FALLA'),n,x)
CFG=open(os.path.join(APP,'config.js')).read().replace("window.APP_CONFIG = {","window.APP_CONFIG = {noTutorial:true,noInicio:true,proUrl:'https://buy.stripe.com/anual',proUrlMes:'https://buy.stripe.com/mes',")
FIN='2027-01-09T10:00:00Z'
RPC="""fin=>{window.__cfg.rpcData={revisar_prueba_pro:'',empezar_prueba_pro:()=>{
  if(window.__yaProbado)return {r:'ya_probado'};
  window.__db.perfiles[0].plan='pro';window.__db.perfiles[0].prueba_hasta=fin;return {r:'ok',hasta:fin,dias:7}}}}"""
def seed(nj,nm,plan='gratis',extra=None):
    J=[{'id':f'j{i}','owner_id':'u1','user_id':'u1','nombre':f'Jugador {i}','dorsal':i+1,'modalidad':'7'} for i in range(nj)]
    M=[{'id':f'm{i}','owner_id':'u1','user_id':'u1','modalidad':'7','rival':f'Rival {i}','fecha':'2026-10-0%d'%(i+1),'jugadores':'[]','alineacion':'{}'} for i in range(nm)]
    return {'futbol_personal_jugadores':J,'futbol_personal_partidos':M,'perfiles':[dict({'id':'u1','plan':plan},**(extra or {}))]}
def abrir(b,sd,android=False,ls=None,hoy=None):
    ctx=b.new_context(viewport={'width':390,'height':844},service_workers='block')
    ini='window.__seed='+json.dumps(sd)+';'
    if android:ini+="Object.defineProperty(document,'referrer',{get:()=>'android-app://com.monetizaplus.mifutbol'});"
    if ls:ini+="try{"+"".join("localStorage.setItem(%r,%r);"%kv for kv in ls.items())+"}catch(e){};"
    if hoy:ini+="(()=>{const R=Date,T=R.parse(%r);class D extends R{constructor(...a){super(...(a.length?a:[T]))}static now(){return T}};window.Date=D})();"%hoy
    ctx.add_init_script(ini)
    pg=ctx.new_page()
    pg.on('pageerror',lambda e:errs.append(str(e)));pg.on('console',lambda m:errs.append(m.text) if m.type=='error' else None)
    pg.route('**/supabase.js',lambda r:r.fulfill(content_type='application/javascript',body=FAKE2))
    pg.route('**/config.js*',lambda r:r.fulfill(content_type='application/javascript',body=CFG.replace('noTutorial:true,','noTutorial:true,ocultarPagoAndroid:true,') if android else CFG))
    pg.goto('http://127.0.0.1:8833/index.html')
    pg.evaluate(RPC,FIN)
    pg.fill('input[name=email]','ana@x.es');pg.fill('input[name=password]','secreto1');pg.click('[data-auth=login]');pg.wait_for_selector('#app:not(.hidden)')
    pg.wait_for_timeout(400)
    if pg.locator('#info').is_visible():pg.click('#closeInfo')
    pg.click('[data-mode="7"]');pg.wait_for_timeout(150)
    return pg
def body(pg):return pg.locator('#infoBody').inner_text() if pg.locator('#info').is_visible() else ''
def nuevo_jugador(pg,n):
    pg.click('[data-tab=plantilla]');pg.click('[data-action=add-player]');pg.wait_for_timeout(150)
    if pg.locator('#playerForm').is_visible():
        pg.fill('#playerForm input[name=nombre]',n);pg.click('#playerForm .primary');pg.wait_for_timeout(700)
HOY='2027-01-02T10:00:00Z'
def tope(pg):
    pg.click('[data-tab=partidos]');pg.click('[data-action=add-match]');pg.wait_for_timeout(250)
def cuenta(pg):
    if pg.locator('#info').is_visible():pg.click('#closeInfo')
    pg.click('#acct');pg.wait_for_timeout(250)
with sync_playwright() as p:
    b=p.chromium.launch()
    # 1) 2-1-2027, 5/5 partidos: la ventana del Pro ofrece la prueba a un toque, sin código
    pg=abrir(b,seed(3,5),hoy=HOY)
    tope(pg);t=body(pg)
    check('1-1-2027 en adelante: al tope sale «Probar Pro gratis 7 días»',pg.locator('#info .prueba-pro [data-acct=prueba-pro]').count()==1 and 'probar pro gratis 7 días' in t.lower(),t[-300:])
    check('sin código (ya no sale JV32PLAY)','JV32PLAY' not in t and pg.locator('#info [data-acct=promo-canjear]').count()==0)
    check('dice sin tarjeta y que vuelve solo al gratuito','sin tarjeta' in t and 'vuelves solo al plan gratuito' in t)
    check('sigue con el medidor 5/5','Has usado 5/5' in t)
    pg.locator('#info .prueba-pro').scroll_into_view_if_needed();pg.screenshot(path=OUT+'/pruebapro-tope.png')
    pg.click('#info [data-acct=prueba-pro]');pg.wait_for_timeout(600)
    check('un toque llama a empezar_prueba_pro',pg.evaluate("window.__calls.some(c=>c[0]==='rpc'&&c[1]==='empezar_prueba_pro')"))
    check('y queda en Pro (modo prueba) con su fecha','Pro · modo prueba' in body(pg) and 'quedan 7 días' in body(pg),body(pg)[:200])
    check('sale el aviso «Ya tienes el plan Pro gratis»','Ya tienes el plan Pro gratis' in pg.locator('#message').inner_text())
    check('se recuerda que ya la usó',pg.evaluate("localStorage.getItem('mf_prueba_usada:u1')")=='1')
    pg.screenshot(path=OUT+'/pruebapro-hecha.png')
    check('ya en Pro no se vuelve a ofrecer',pg.locator('#info .prueba-pro').count()==0)
    pg.context.close()
    # 2) Mi cuenta (plan gratuito) también la ofrece
    pg=abrir(b,seed(3,1),hoy=HOY)
    cuenta(pg)
    check('Mi cuenta (gratis) ofrece «Probar Pro gratis 7 días»',pg.locator('#info .prueba-pro [data-acct=prueba-pro]').count()==1)
    pg.screenshot(path=OUT+'/pruebapro-cuenta.png')
    # 3) El servidor dice que ya la probó: lo explica y no la vuelve a ofrecer
    pg.evaluate("window.__yaProbado=true")
    pg.click('#info [data-acct=prueba-pro]');pg.wait_for_timeout(500)
    m=pg.locator('#codMsg').inner_text()
    check('si ya probó el Pro, lo dice («una vez por cuenta»)','una vez por cuenta' in m,m)
    check('y sigue en el plan gratuito','Gratuito' in body(pg))
    cuenta(pg)
    check('después ya no se ofrece',pg.locator('#info .prueba-pro').count()==0)
    pg.context.close()
    # 4) Antes del 1-1-2027: sigue JV32PLAY, no la prueba sin código
    pg=abrir(b,seed(3,5),hoy='2026-12-20T10:00:00Z')
    tope(pg);t=body(pg)
    check('hasta el 31-12 sigue el código JV32PLAY','JV32PLAY' in t and pg.locator('#info .prueba-pro').count()==0)
    pg.context.close()
    # 5) Quien ya canjeó JV32PLAY en este móvil no la ve
    pg=abrir(b,seed(3,5),hoy=HOY,ls={'mf_promo_usado:u1':'1'})
    tope(pg)
    check('quien ya usó JV32PLAY no ve la prueba',pg.locator('#info .prueba-pro').count()==0 and pg.locator('#info [data-info=codigo]').count()==1)
    pg.context.close()
    # 6) Quien ya pagó alguna vez (cliente de Stripe) no la ve
    pg=abrir(b,seed(3,5,extra={'stripe_customer':'cus_1'}),hoy=HOY)
    tope(pg)
    check('quien pagó alguna vez no ve la prueba',pg.locator('#info .prueba-pro').count()==0)
    pg.context.close()
    # 7) Android (Google Play): sin pago, pero con la prueba (no es un pago)
    pg=abrir(b,seed(3,5),android=True,hoy=HOY)
    tope(pg)
    check('Android: sin botones de pago',pg.locator('#info [data-pro-pay]').count()==0)
    check('Android: sí la prueba gratis',pg.locator('#info .prueba-pro').count()==1)
    pg.context.close()
    # 8) Pro: nada
    pg=abrir(b,seed(3,5,'pro'),hoy=HOY)
    cuenta(pg)
    check('con Pro no sale la prueba',pg.locator('#info .prueba-pro').count()==0)
    pg.context.close()
    b.close()
print('PASS' if all(res) and not errs else 'FAIL',sum(res),'/',len(res),errs)
