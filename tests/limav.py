import sys,os;sys.path.insert(0,os.path.dirname(os.path.abspath(__file__)))
from paths import *
import http.server,threading,functools,json,datetime
from playwright.sync_api import sync_playwright
from fake2 import FAKE2
# v11.94: al llegar al tope gratis la app avisa «Has usado X/Y», la ventana del Pro enseña la cuenta con una barra,
# los botones de pago (solo web) y el código JV32PLAY (7 días de Pro gratis) mientras no caduque ni se haya usado.
srv=http.server.ThreadingHTTPServer(('127.0.0.1',8815),functools.partial(type('Q',(http.server.SimpleHTTPRequestHandler,),{'log_message':lambda *a:None}),directory=APP));threading.Thread(target=srv.serve_forever,daemon=True).start()
res=[];errs=[]
def check(n,c,x=''):res.append(bool(c));print(('OK   ' if c else 'FALLA'),n,x)
CFG=open(os.path.join(APP,'config.js')).read().replace("window.APP_CONFIG = {","window.APP_CONFIG = {noTutorial:true,noInicio:true,proUrl:'https://buy.stripe.com/anual',proUrlMes:'https://buy.stripe.com/mes',")
FIN=(datetime.datetime.utcnow()+datetime.timedelta(days=7)).strftime('%Y-%m-%dT%H:%M:%SZ')
RPC="""fin=>{window.__cfg.rpcData={revisar_prueba_pro:'',canjear_codigo:(a)=>{
  if(a.p_codigo==='JV32PLAY'){window.__db.perfiles[0].plan='pro';window.__db.perfiles[0].prueba_hasta=fin;return {r:'ok',hasta:fin,dias:7}}
  return {r:'no_existe'}}}}"""
def seed(nj,nm,plan='gratis'):
    J=[{'id':f'j{i}','owner_id':'u1','user_id':'u1','nombre':f'Jugador {i}','dorsal':i+1,'modalidad':'7'} for i in range(nj)]
    M=[{'id':f'm{i}','owner_id':'u1','user_id':'u1','modalidad':'7','rival':f'Rival {i}','fecha':'2026-10-0%d'%(i+1),'jugadores':'[]','alineacion':'{}'} for i in range(nm)]
    return {'futbol_personal_jugadores':J,'futbol_personal_partidos':M,'perfiles':[{'id':'u1','plan':plan}]}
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
    pg.goto('http://127.0.0.1:8815/index.html')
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
with sync_playwright() as p:
    b=p.chromium.launch()
    # 1) Jugador nº 10 de 10 en F7: aviso justo al llegar
    pg=abrir(b,seed(9,2))
    nuevo_jugador(pg,'Décimo')
    m=pg.locator('#message').inner_text()
    check('al guardar el 10º jugador sale el aviso «Has usado 10/10 jugadores»','Has usado 10/10 jugadores' in m and 'plan Pro' in m,m)
    check('el aviso tiene «Ver Pro»',pg.locator('#message [data-limav]').count()==1)
    pg.screenshot(path=OUT+'/limav-aviso.png')
    pg.click('#message [data-limav]');pg.wait_for_timeout(200)
    t=body(pg)
    check('«Ver Pro» abre el plan Pro con el medidor 10/10',pg.locator('#info .lim-uso.lleno').count()==1 and '10/10' in t and 'jugadores' in t,t[:160])
    check('con los botones de pago anual y mensual',pg.locator('#info [data-pro-pay]').count()==2)
    check('y el código JV32PLAY con su fecha de fin',pg.locator('#info .promo-cod').count()==1 and 'JV32PLAY' in t and '31 de diciembre de 2026' in t and 'probar pro gratis 7 días' in t.lower(),t)
    check('sin el botón repetido «Tengo un código promocional»',pg.locator('#info [data-info=codigo]').count()==0)
    pg.screenshot(path=OUT+'/limav-ventana.png');pg.locator('#info .promo-cod').scroll_into_view_if_needed();pg.screenshot(path=OUT+'/limav-codigo.png')
    pg.click('#closeInfo')
    # el aviso no se repite: borrar y volver a llegar al 10 no vuelve a avisar
    check('el aviso queda guardado para no repetirlo',pg.evaluate("Object.keys(localStorage).some(k=>k.startsWith('mf_limav:'))"))
    # 2) Intentar el 11º: ventana del Pro con la cuenta
    nuevo_jugador(pg,'Once')
    t=body(pg)
    check('11º jugador: ventana Pro con «Has usado 10/10 jugadores»','Has usado 10/10' in t and 'Has llegado al límite' in t,t[:200])
    check('no se guarda el 11º',pg.evaluate("window.__db.futbol_personal_jugadores.length")==10)
    # 3) Canjear el código desde la ventana
    pg.click('#info [data-acct=promo-canjear]');pg.wait_for_timeout(500)
    check('«Probar Pro gratis 7 días» canjea JV32PLAY sin escribirlo',pg.evaluate("window.__calls.some(c=>c[0]==='rpc'&&c[1]==='canjear_codigo'&&c[2].p_codigo==='JV32PLAY')"))
    check('y queda en Pro (modo prueba)','Pro · modo prueba' in body(pg),body(pg)[:120])
    check('se recuerda que ya lo usó',pg.evaluate("Object.keys(localStorage).some(k=>k.startsWith('mf_promo_usado:'))"))
    pg.context.close()
    # 4) Partidos 5/5: la ventana dice partidos
    pg=abrir(b,seed(3,5))
    pg.click('[data-tab=partidos]');pg.click('[data-action=add-match]');pg.wait_for_timeout(200)
    t=body(pg)
    check('6º partido: ventana Pro con «Has usado 5/5 partidos»','Has usado 5/5' in t and 'partidos del plan gratuito' in t,t[:200])
    pg.context.close()
    # 5) Ya usó el código: no se ofrece, sale «Tengo un código promocional»
    pg=abrir(b,seed(3,5),ls={'mf_promo_usado:u1':'1'})
    pg.click('[data-tab=partidos]');pg.click('[data-action=add-match]');pg.wait_for_timeout(200)
    check('si ya usó JV32PLAY no se ofrece otra vez',pg.locator('#info .promo-cod').count()==0 and pg.locator('#info [data-info=codigo]').count()==1)
    pg.context.close()
    # 6) Pasado el 31-12-2026 el código ya no sale
    pg=abrir(b,seed(3,5),hoy='2027-01-02T10:00:00Z')
    pg.click('[data-tab=partidos]');pg.click('[data-action=add-match]');pg.wait_for_timeout(200)
    check('después del 31-12-2026 ya no sale el código (sale la prueba sin código, v11.111)',pg.locator('#info .promo-cod:not(.prueba-pro)').count()==0 and 'JV32PLAY' not in body(pg) and 'Has usado 5/5' in body(pg))
    pg.context.close()
    # 7) Android (Google Play): sin pago, pero con el código
    pg=abrir(b,seed(3,5),android=True)
    pg.click('[data-tab=partidos]');pg.click('[data-action=add-match]');pg.wait_for_timeout(200)
    check('Android: sin botones de pago',pg.locator('#info [data-pro-pay]').count()==0)
    check('Android: sí el medidor y el código',pg.locator('#info .lim-uso').count()==1 and pg.locator('#info .promo-cod').count()==1)
    pg.context.close()
    # 8) Pro: ni aviso ni nada
    pg=abrir(b,seed(9,2,'pro'))
    nuevo_jugador(pg,'Décimo')
    check('con Pro no hay aviso de tope',pg.locator('#message .lim-av').count()==0)
    pg.context.close()
    # 9) v11.103: el aviso no quita el «Guardado» y se va solo (no tapa «Editar partido» ni otros botones)
    pg=abrir(b,seed(9,2))
    nuevo_jugador(pg,'Décimo')
    m=pg.locator('#message').inner_text()
    check('v11.103 el «Guardado» sigue en el mismo aviso',pg.locator('#message .message.ok.lim-av .lim-ok').count()==1 and 'guardado' in m.lower() and 'Has usado 10/10' in m,m)
    pg.wait_for_timeout(8400)
    check('v11.103 el aviso se va solo a los 8 s',pg.locator('#message .lim-av').count()==0)
    pg.context.close()
    b.close()
print('PASS' if all(res) and not errs else 'FAIL',sum(res),'/',len(res),errs)
