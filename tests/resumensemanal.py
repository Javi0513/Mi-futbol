import sys,os;sys.path.insert(0,os.path.dirname(os.path.abspath(__file__)))
from paths import *
import http.server,threading,functools,json
from playwright.sync_api import sync_playwright
# v11.114 Resumen semanal por correo: «Mi cuenta › 📬 Resumen semanal» (recibirlo o no, mandármelo ahora),
# baja con un toque desde el enlace del correo (?resumenbaja=<token>) sin entrar, guía de uso, tutorial y SQL.
FAKE=r"""
window.__calls=[];
window.__db=window.__seed||{};
const CP=(x)=>JSON.parse(JSON.stringify(x));
window.supabase={createClient:()=>{let cb=null,session=null;
 const q=(t)=>{let F=[],op='select',payload=null,sel=false;
  const ok=(r)=>F.every(([k,c,v])=>k==='eq'?r[c]===v:k==='is'?(r[c]==null)===(v===null):v.includes(r[c]));
  const o={select(){sel=true;return o},order(){return o},gt(){return o},gte(){return o},lt(){return o},lte(){return o},limit(){return o},range(){return o},single(){return o},maybeSingle(){return o},eq(c,v){F.push(['eq',c,v]);return o},is(c,v){F.push(['is',c,v]);return o},in(c,v){F.push(['in',c,v]);return o},
  insert(p){op='insert';payload=p;return o},upsert(p){op='insert';payload=p;return o},update(p){op='update';payload=p;return o},delete(){op='delete';return o},
  then(res){let out;let rows=window.__db[t]=window.__db[t]||[];
    if(window.__falla&&window.__falla===t&&op==='insert'){out={data:null,error:{message:'limite'}}}
    else if(op==='select')out={data:rows.filter(ok).map(CP),error:null};
    else if(op==='insert'){let L=Array.isArray(payload)?payload:[payload];L.forEach(r=>rows.push(CP(r)));window.__calls.push(['insert',t,L.length]);out={data:sel?CP(L):null,error:null}}
    else if(op==='update'){rows.filter(ok).forEach(r=>Object.assign(r,CP(payload)));out={data:null,error:null}}
    else{window.__db[t]=rows.filter(r=>!ok(r));out={error:null}}
   return Promise.resolve(out).then(res)}};return o};
 return{from:q,rpc:async(n,a)=>{window.__calls.push(['rpc',n,a||null]);
   if(n==='resumen_config'){(window.__db.perfiles[0]).resumen_no=!a.p_si;return{error:null,data:a.p_si}}
   if(n==='resumen_ahora'){if(window.__espera)return{error:{message:'RESUMEN_ESPERA'},data:null};return{error:null,data:1}}
   if(n==='resumen_baja'){return{error:null,data:/^0{8}-/.test(a.p_token)?'mal':'ok'}}
   if(n==='copia_config'){(window.__db.perfiles[0]).copia_modo=a.p_modo||null;return{error:null,data:a.p_modo}}
   if(n==='copia_correo_ya'){if(window.__espera)return{error:{message:'COPIA_ESPERA'},data:null};return{error:null,data:new Date().toISOString()}}
   return{error:null,data:null}},
  auth:{getSession:async()=>({data:{session}}),
   onAuthStateChange(c){cb=c;setTimeout(()=>c('INITIAL_SESSION',null),0);return{data:{subscription:{}}}},
   signInWithPassword:async()=>{session={user:{id:'u1',email:'ana@x.es'}};cb('SIGNED_IN',session);return{data:{session},error:null}},
   getUser:async()=>({data:{user:session&&session.user}}),signOut:async()=>{session=null;cb('SIGNED_OUT',null)}}}}};
"""
CP=lambda x:json.loads(json.dumps(x))
class H(http.server.SimpleHTTPRequestHandler):
    def log_message(self,*a):pass
srv=http.server.ThreadingHTTPServer(('127.0.0.1',8847),functools.partial(H,directory=APP));threading.Thread(target=srv.serve_forever,daemon=True).start()
BASE='http://127.0.0.1:8847/index.html'
CFG=open(os.path.join(APP,'config.js')).read().replace("window.APP_CONFIG = {","window.APP_CONFIG = {noTutorial:true,noInicio:true,").replace("window.APP_CONFIG={","window.APP_CONFIG={noTutorial:true,noInicio:true,")
res=[];errs=[]
def check(n,c,x=''):res.append(bool(c));print(('OK   ' if c else 'FALLA'),n,x)
TOK='11111111-1111-1111-1111-111111111111.'+'a'*32
def page(b,perf=None,extra='',q='',login=True):
    ctx=b.new_context(viewport={'width':390,'height':844},service_workers='block')
    pg=ctx.new_page()
    pg.on('pageerror',lambda e:errs.append('PAGEERR '+str(e)));pg.on('console',lambda m:errs.append(m.text) if m.type=='error' and 'Failed to load resource' not in m.text else None)
    pg.route('**/supabase.js',lambda r:r.fulfill(content_type='application/javascript',body=FAKE))
    pg.route('**/config.js*',lambda r:r.fulfill(content_type='application/javascript',body=CFG))
    pf=dict({'id':'u1','plan':'gratis'},**(perf if perf is not None else {'resumen_no':False,'resumen_ultimo':None}))
    pg.add_init_script('window.__seed='+json.dumps({'perfiles':[pf],'futbol_personal_jugadores':[],'futbol_personal_partidos':[]})+';'+extra)
    pg.goto(BASE+q)
    if login:
        pg.fill('input[name=email]','ana@x.es');pg.fill('input[name=password]','secreto12');pg.click('[data-auth=login]');pg.wait_for_selector('#app:not(.hidden)');pg.wait_for_timeout(500)
    return pg
info=lambda pg:pg.locator('#infoBody').inner_text() if pg.locator('#info').is_visible() else ''
calls=lambda pg,n:[c for c in pg.evaluate('window.__calls') if c[0]=='rpc' and c[1]==n]
def abre(pg):
    if pg.locator('#info').is_visible(): pg.evaluate("document.getElementById('info').classList.add('hidden')")
    pg.click('#acct');pg.wait_for_timeout(200)
with sync_playwright() as p:
    b=p.chromium.launch()
    pg=page(b)
    abre(pg)
    check('Mi cuenta tiene «📬 Resumen semanal»',pg.locator('#info [data-info=resumen]').count()==1)
    pg.click('#info [data-info=resumen]');pg.wait_for_timeout(200)
    t=info(pg)
    check('explica qué llega cada lunes',all(w in t for w in ('lunes','resultado y goleadores','asistencia','menos minutos','próximo partido')),t[:200])
    check('dice a qué correo llega','ana@x.es' in t)
    check('dice que solo llega con actividad y que es gratis','Solo llega si esa semana' in t and 'Gratis para todos' in t)
    check('estado: lo recibe','Lo recibes cada lunes' in t)
    pg.click('#info [data-rs=ahora]');pg.wait_for_timeout(300)
    check('«Mandármelo ahora» llama a resumen_ahora',len(calls(pg,'resumen_ahora'))==1)
    check('y avisa de que llega en un minuto','en un minuto te llega' in pg.locator('#message').inner_text())
    check('y enseña cuándo le llegó el último','El último te llegó' in info(pg))
    pg.evaluate('window.__espera=true');pg.click('#info [data-rs=ahora]');pg.wait_for_timeout(300)
    check('si lo pidió hace poco, avisa de que espere','espera unas horas' in pg.locator('#message').inner_text(),pg.locator('#message').inner_text())
    pg.click('#info [data-rs=no]');pg.wait_for_timeout(300)
    check('«No quiero el resumen» lo guarda',calls(pg,'resumen_config')[-1][2]=={'p_si':False} and pg.evaluate('window.__db.perfiles[0].resumen_no')==True)
    t=info(pg)
    check('ahora dice que no lo recibe y ofrece volver a recibirlo','No lo recibes' in t and pg.locator('#info [data-rs=si]').count()==1 and pg.locator('#info [data-rs=ahora]').count()==0)
    pg.click('#info [data-rs=si]');pg.wait_for_timeout(300)
    check('«Quiero recibirlo» lo vuelve a activar',calls(pg,'resumen_config')[-1][2]=={'p_si':True} and 'Lo recibes cada lunes' in info(pg))
    pg.click('#info [data-info=account]');pg.wait_for_timeout(200)
    check('«Volver» lleva a Mi cuenta',pg.locator('#info [data-info=resumen]').count()==1)
    pg.close()
    # Al entrar con un perfil que ya no lo quiere
    pg=page(b,perf={'resumen_no':True,'resumen_ultimo':'2026-12-14T07:00:00Z'})
    abre(pg);pg.click('#info [data-info=resumen]');pg.wait_for_timeout(200)
    check('lee del perfil que no lo quiere','No lo recibes' in info(pg))
    pg.close()
    # Sin el SQL (perfiles sin resumen_no): no rompe nada
    pg=page(b,perf={})
    abre(pg);pg.click('#info [data-info=resumen]');pg.wait_for_timeout(200)
    check('sin el SQL dice que llegará pronto y no hay botones','Muy pronto' in info(pg) and pg.locator('#info [data-rs]').count()==0)
    pg.close()
    # Baja con un toque desde el correo, sin entrar
    pg=page(b,q='?resumenbaja='+TOK,login=False);pg.wait_for_timeout(800)
    t=info(pg)
    check('el enlace del correo da de baja sin entrar','Listo: ya no te llegará' in t,t[:120])
    check('manda el token a resumen_baja',calls(pg,'resumen_baja')==[['rpc','resumen_baja',{'p_token':TOK}]])
    check('y quita el token de la dirección','resumenbaja' not in pg.url,pg.url)
    pg.close()
    pg=page(b,q='?resumenbaja=00000000-0000-0000-0000-000000000000.'+'b'*32,login=False);pg.wait_for_timeout(800)
    check('un enlace mal hecho no da de baja y explica cómo hacerlo','No se ha podido dar de baja' in info(pg) and 'Mi cuenta' in info(pg))
    pg.close()
    pg=page(b,q='?resumenbaja=hola',login=False);pg.wait_for_timeout(500)
    check('un token sin formato ni se envía',not pg.evaluate('window.__calls').__len__() or not calls(pg,'resumen_baja'))
    pg.close()
    # Guía de uso
    pg=page(b)
    abre(pg);pg.click('#info [data-info=ayuda]');pg.wait_for_timeout(300)
    t=pg.locator('#infoBody').text_content()
    check('la Guía de uso explica el resumen semanal','Resumen semanal por correo' in t and 'Darme de baja' in t and 'Mandármelo ahora para verlo' in t)
    check('y tiene su tutorial paso a paso',pg.locator('#infoBody .ayuda-tut [data-ftut=resumen]').count()==1)
    pg.close()
    b.close()
sql=open(os.path.join(APP,'supabase-resumen-semanal.sql'),encoding='utf-8').read()
check('SQL: cron de los lunes (y martes/miércoles si quedan)',"cron.schedule('resumen-semanal', '0 7 * * 1,2,3'" in sql)
check('SQL: tope de 50 al día por el plan gratis de Resend','least(p_max, 50)' in sql)
check('SQL: baja firmada (nadie puede dar de baja a otro)','hmac(' in sql and 'resumen_token(u) <> p_token' in sql)
check('SQL: cabecera List-Unsubscribe en cada correo','List-Unsubscribe' in sql)
check('SQL: solo a quien tiene actividad','if not p_forzar then return null' in sql)
check('sin errores en la consola',not errs,errs[:3])
print('%d/%d'%(sum(res),len(res)))
sys.exit(0 if all(res) else 1)
