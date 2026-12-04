import sys,os;sys.path.insert(0,os.path.dirname(os.path.abspath(__file__)))
from paths import *
import http.server,threading,functools,json
from playwright.sync_api import sync_playwright
from fake2 import FAKE2
# v11.97: quien ya paga su propio Pro y se une a un club (o lo crea) recibe el aviso «No pagues dos veces»
srv=http.server.ThreadingHTTPServer(('127.0.0.1',8814),functools.partial(type('Q',(http.server.SimpleHTTPRequestHandler,),{'log_message':lambda *a:None}),directory=APP));threading.Thread(target=srv.serve_forever,daemon=True).start()
res=[];errs=[]
def check(n,c,x=''):res.append(bool(c));print(('OK   ' if c else 'FALLA'),n,x)
CFG=open(os.path.join(APP,'config.js')).read().replace("window.APP_CONFIG = {","window.APP_CONFIG = {noTutorial:true,noInicio:true,portalUrl:'https://billing.stripe.com/p/login/test_x',")
SOCIO={'id':'c1','nombre':'CD Granada Norte','activo':True,'soy_admin':False}
ADMIN={'id':'c1','nombre':'CD Granada Norte','activo':False,'soy_admin':True,'codigo':'K7M2Q9XA4P','plazas':0,'usadas':1,'pagado':False,'miembros':[{'id':'u1','email':'ana@x.es','admin':True}]}
def abrir(b,club,perfil,android=False,extra=None):
    ctx=b.new_context(viewport={'width':390,'height':844},service_workers='block')
    ctx.add_init_script('window.__seed='+json.dumps({'futbol_personal_jugadores':[],'futbol_personal_partidos':[],'perfiles':[dict({'id':'u1','plan':'gratis'},**perfil)]}))
    if android: ctx.add_init_script("Object.defineProperty(document,'referrer',{get:()=>'android-app://com.monetizaplus.mifutbol'});")
    pg=ctx.new_page()
    pg.on('pageerror',lambda e:errs.append(str(e)));pg.on('dialog',lambda d:d.accept())
    pg.route('**/supabase.js',lambda r:r.fulfill(content_type='application/javascript',body=FAKE2))
    cfg=CFG.replace('window.APP_CONFIG = {','window.APP_CONFIG = {ocultarPagoAndroid:true,') if android else CFG
    pg.route('**/config.js*',lambda r:r.fulfill(content_type='application/javascript',body=cfg))
    pg.goto('http://127.0.0.1:8814/index.html')
    pg.evaluate("c=>{window.__club=c;window.__cfg.rpcData={mi_club:()=>window.__club}}",club)
    pg.fill('input[name=email]','ana@x.es');pg.fill('input[name=password]','secreto1');pg.click('[data-auth=login]');pg.wait_for_selector('#app:not(.hidden)')
    pg.wait_for_timeout(400)
    if pg.locator('#info').is_visible() and 'Novedades' in pg.locator('#infoTitle').inner_text(): pg.click('#closeInfo')
    if extra: pg.evaluate(extra)
    return ctx,pg
body=lambda pg:pg.locator('#infoBody').inner_text()
PAGA={'plan':'pro','stripe_customer':'cus_1','stripe_estado':'active'}
with sync_playwright() as p:
    b=p.chromium.launch()
    # 1) Paga su Pro y se une a un club pagado: aviso al unirse y en «Mi club»
    ctx,pg=abrir(b,None,PAGA,extra="window.__cfg.rpcData.unirse_club=a=>{window.__club={id:'c1',nombre:'CD Granada Norte',activo:true,soy_admin:false};return 'CD Granada Norte'}")
    pg.click('#acct');pg.click('#info [data-info=club]');pg.wait_for_timeout(200)
    check('sin club no sale el aviso',pg.locator('#info [data-doble-pago]').count()==0,pg.locator('#infoTitle').inner_text()+' | '+body(pg)[:300])
    pg.fill('#clubCod','K7M2Q9XA4P');pg.check('#clubAcepto');pg.click('#info [data-acct=club-unirse]');pg.wait_for_timeout(600)
    m=pg.locator('#message').inner_text()
    check('al unirse el mensaje recuerda cancelar el Pro personal','pagar dos veces' in m and 'Tienes el plan Pro' in m,m)
    t=body(pg)
    check('«Mi club» enseña «No pagues dos veces»','No pagues dos veces' in t and 'Ya tienes el plan Pro gratis gracias a tu club' in t and 'Cancélala' in t,t[:300])
    a=pg.locator('#info [data-doble-pago-btn]')
    check('con el botón «Cancelar mi Pro personal» al portal de Stripe',a.count()==1 and 'billing.stripe.com' in a.get_attribute('href') and 'ana%40x.es' in a.get_attribute('href'))
    pg.screenshot(path=OUT+'/doblepago_club.png')
    pg.click('#closeInfo');pg.click('#acct');pg.wait_for_timeout(200);t=body(pg)
    check('Mi cuenta también lo recuerda (sin repetir el botón)','No pagues dos veces' in t and pg.locator('#info [data-doble-pago-btn]').count()==0 and pg.locator('#info [data-pro-portal]').count()==1,t[:300])
    pg.screenshot(path=OUT+'/doblepago_cuenta.png')
    ctx.close()
    # 2) Ya la canceló: no hay aviso y dice que sigue con el Pro del club
    ctx,pg=abrir(b,SOCIO,dict(PAGA,pro_hasta='2027-03-01T00:00:00Z'))
    pg.click('#acct');pg.wait_for_timeout(200);t=body(pg)
    check('cancelada: sin aviso y «sigues con el plan Pro gracias a tu club»','No pagues dos veces' not in t and 'sigues con el plan Pro gracias a tu club' in t and 'pasarás al plan gratuito' not in t,t[:300])
    ctx.close()
    # 3) Pro del club sin pago propio: nada
    ctx,pg=abrir(b,SOCIO,{'plan':'pro'})
    pg.click('#acct');pg.click('#info [data-info=club]');pg.wait_for_timeout(200)
    check('sin suscripción propia no sale el aviso',pg.locator('#info [data-doble-pago]').count()==0)
    ctx.close()
    # 4) Encargado que crea el club y aún no lo ha pagado: aviso de cancelarlo cuando el club esté pagado
    ctx,pg=abrir(b,None,PAGA,extra="window.__cfg.rpcData.crear_club=a=>{window.__club=%s;return 'c1'}"%json.dumps(ADMIN))
    pg.click('#acct');pg.click('#info [data-info=club]');pg.wait_for_timeout(200)
    pg.fill('#clubNom','CD Granada Norte');pg.click('#info [data-acct=club-crear]');pg.wait_for_timeout(600)
    m=pg.locator('#message').inner_text();t=body(pg)
    check('al crear el club el mensaje lo recuerda','cancela tu Pro personal' in m,m)
    check('encargado sin pagar: «Cuando el club esté pagado, cancélala»','No pagues dos veces' in t and 'Cuando el club esté pagado, cancélala' in t,t[:300])
    ctx.close()
    # 5) Android: el aviso sale, pero sin enlace de pago (se cancela desde el navegador)
    ctx,pg=abrir(b,SOCIO,PAGA,android=True)
    pg.click('#acct');pg.click('#info [data-info=club]');pg.wait_for_timeout(200);t=body(pg)
    check('Android: aviso con «desde el navegador» y sin botón','No pagues dos veces' in t and 'desde el navegador' in t and pg.locator('#info [data-doble-pago-btn]').count()==0,t[:300])
    ctx.close()
    b.close()
check('sin errores de JavaScript',not errs,errs[:3])
print(sum(res),'/',len(res));sys.exit(0 if all(res) else 1)
