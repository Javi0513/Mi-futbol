import sys,os;sys.path.insert(0,os.path.dirname(os.path.abspath(__file__)))
from paths import *
import http.server,threading,functools,json
from playwright.sync_api import sync_playwright
# v11.113 Copia de seguridad de cada usuario: elegir correo / móvil / Drive en «Mi cuenta › 💾 Copia de seguridad»,
# aviso el domingo, la copia lleva solo lo del usuario y «Recuperar desde una copia» vuelve a meter lo que falta.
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
   if(n==='copia_config'){(window.__db.perfiles[0]).copia_modo=a.p_modo||null;return{error:null,data:a.p_modo}}
   if(n==='copia_correo_ya'){if(window.__espera)return{error:{message:'COPIA_ESPERA'},data:null};return{error:null,data:new Date().toISOString()}}
   return{error:null,data:null}},
  auth:{getSession:async()=>({data:{session}}),
   onAuthStateChange(c){cb=c;setTimeout(()=>c('INITIAL_SESSION',null),0);return{data:{subscription:{}}}},
   signInWithPassword:async()=>{session={user:{id:'u1',email:'ana@x.es'}};cb('SIGNED_IN',session);return{data:{session},error:null}},
   getUser:async()=>({data:{user:session&&session.user}}),signOut:async()=>{session=null;cb('SIGNED_OUT',null)}}}}};
"""
P=[{'id':f'p{i}','owner_id':'u1','modalidad':'7','nombre':f'J{i}','foto':'','equipo_id':'e1'} for i in range(4)]+[{'id':'px','owner_id':'otro','modalidad':'7','nombre':'Ajeno','foto':'','equipo_id':'ex'}]
EQ=[{'id':'e1','owner_id':'u1','modalidad':'7','nombre':'Alevín A','created_at':'2026-10-01T00:00:00Z'}]
M=[{'id':'m1','owner_id':'u1','modalidad':'7','fecha':'2026-11-20','rival':'Los Pinos','participaciones':'[]','alineacion':'{}','equipo_id':'e1'}]
CP=lambda x:json.loads(json.dumps(x))
def seed(perf=None):
    pf={'id':'u1','plan':'gratis','copia_modo':None,'copia_ultima':None}
    if perf is not None: pf=dict({'id':'u1','plan':'gratis'},**perf)
    return {'futbol_personal_jugadores':CP(P),'futbol_personal_partidos':CP(M),'equipos':CP(EQ),'perfiles':[pf]}
class H(http.server.SimpleHTTPRequestHandler):
    def log_message(self,*a):pass
srv=http.server.ThreadingHTTPServer(('127.0.0.1',8843),functools.partial(H,directory=APP));threading.Thread(target=srv.serve_forever,daemon=True).start()
URL='http://127.0.0.1:8843/index.html'
CFG=open(os.path.join(APP,'config.js')).read().replace("window.APP_CONFIG = {","window.APP_CONFIG = {noTutorial:true,noInicio:true,")
res=[];errs=[]
def check(n,c,x=''):res.append(bool(c));print(('OK   ' if c else 'FALLA'),n,x)
DOM='2026-12-20T10:00:00'; MIE='2026-12-23T10:00:00'
def page(b,perf=None,dia=MIE,extra='',ls=None):
    ctx=b.new_context(viewport={'width':390,'height':844},service_workers='block',accept_downloads=True)
    pg=ctx.new_page()
    pg.clock.set_fixed_time(dia)
    pg.on('pageerror',lambda e:errs.append('PAGEERR '+str(e)));pg.on('console',lambda m:errs.append(m.text) if m.type=='error' else None)
    pg.on('dialog',lambda d:d.accept())
    pg.route('**/supabase.js',lambda r:r.fulfill(content_type='application/javascript',body=FAKE))
    pg.route('**/config.js*',lambda r:r.fulfill(content_type='application/javascript',body=CFG))
    pg.add_init_script('window.__seed='+json.dumps(seed(perf))+';'+extra+(';'.join("localStorage.setItem(%s,%s)"%(json.dumps(k),json.dumps(v)) for k,v in (ls or {}).items())))
    pg.goto(URL);pg.fill('input[name=email]','ana@x.es');pg.fill('input[name=password]','secreto12');pg.click('[data-auth=login]');pg.wait_for_selector('#app:not(.hidden)');pg.wait_for_timeout(500)
    return pg
info=lambda pg:pg.locator('#infoBody').inner_text() if pg.locator('#info').is_visible() else ''
def abre(pg):
    if pg.locator('#info').is_visible(): pg.click('#closeInfo')
    pg.click('#acct');pg.wait_for_timeout(200);pg.click('#info [data-info=copia]');pg.wait_for_timeout(200)
calls=lambda pg,n:[c for c in pg.evaluate('window.__calls') if c[0]=='rpc' and c[1]==n]
with sync_playwright() as p:
    b=p.chromium.launch()
    # 1) Mi cuenta › Copia de seguridad, elegir «En este móvil» y hacer la copia
    pg=page(b)
    check('un miércoles no sale el aviso del domingo','domingo' not in info(pg).lower())
    pg.click('#acct');pg.wait_for_timeout(200)
    check('Mi cuenta tiene «💾 Copia de seguridad»',pg.locator('#info [data-info=copia]').count()==1)
    pg.click('#info [data-info=copia]');pg.wait_for_timeout(200)
    t=info(pg)
    check('el panel explica la copia y ofrece las 3 opciones',all(w.lower() in t.lower() for w in ('Cada domingo','A mi correo','En este móvil','En Google Drive','Aún no has hecho ninguna copia','Recuperar desde una copia')),t[:200])
    pg.click('#info [data-cp-modo=movil]');pg.wait_for_timeout(300)
    check('elegir «En este móvil» se guarda en tu perfil',calls(pg,'copia_config')[-1][2]=={'p_modo':'movil'} and pg.locator('#info [data-cp-modo=movil][aria-pressed=true]').count()==1)
    with pg.expect_download() as dl: pg.click('#info [data-cp=ya]')
    d=dl.value;path=d.path();cop=json.load(open(path,encoding='utf-8'))
    check('se descarga «mi-futbol-copia-AAAA-MM-DD.json»',d.suggested_filename=='mi-futbol-copia-2026-12-23.json',d.suggested_filename)
    check('la copia lleva solo lo tuyo (4 jugadores, 1 equipo, 1 partido; nada de otra cuenta)',cop['tipo']=='copia-usuario' and cop['uid']=='u1' and len(cop['datos']['futbol_personal_jugadores'])==4 and len(cop['datos']['equipos'])==1 and len(cop['datos']['futbol_personal_partidos'])==1 and 'Ajeno' not in json.dumps(cop))
    pg.wait_for_timeout(300)
    check('apunta que hiciste la copia (para no recordártelo)',len(calls(pg,'copia_hecha'))==1)
    abre(pg)
    check('y el panel enseña la fecha de tu última copia','Tu última copia' in info(pg),info(pg)[:300])
    # 2) Recuperar: se borran un jugador y el partido y vuelven desde la copia
    pg.evaluate("window.__db.futbol_personal_jugadores=window.__db.futbol_personal_jugadores.filter(r=>r.id!=='p2');window.__db.futbol_personal_partidos=[]")
    pg.set_input_files('#info [data-cp-file]',path);pg.wait_for_timeout(500)
    t=info(pg)
    check('al elegir la copia dice lo que falta (1 jugador y 1 partido)','1 jugador' in t and '1 partido' in t and 'no se toca' in t,t[:250])
    pg.click('#info [data-cp=recupera]');pg.wait_for_timeout(700)
    n=pg.evaluate("[window.__db.futbol_personal_jugadores.filter(r=>r.owner_id==='u1').length,window.__db.futbol_personal_partidos.length,window.__db.equipos.length]")
    check('«Recuperar» vuelve a meter solo lo que faltaba',n==[4,1,1],n)
    check('y avisa de lo recuperado','Recuperado' in pg.locator('.toasts').inner_text(),pg.locator('.toasts').inner_text())
    abre(pg);pg.set_input_files('#info [data-cp-file]',path);pg.wait_for_timeout(500)
    check('con todo ya en la app dice que no falta nada','No te falta nada' in info(pg))
    otra=dict(cop,uid='otro',email='pepe@x.es');open(os.path.join(OUT,'copia-otra.json'),'w').write(json.dumps(otra))
    abre(pg);pg.set_input_files('#info [data-cp-file]',os.path.join(OUT,'copia-otra.json'));pg.wait_for_timeout(400)
    check('una copia de otra cuenta no se recupera','otra cuenta' in info(pg) and 'pepe@x.es' in info(pg))
    open(os.path.join(OUT,'no-copia.json'),'w').write('{"hola":1}')
    abre(pg);pg.set_input_files('#info [data-cp-file]',os.path.join(OUT,'no-copia.json'));pg.wait_for_timeout(400)
    check('un archivo que no es copia avisa','no es una copia' in info(pg))
    # 3) A mi correo
    abre(pg);pg.click('#info [data-cp-modo=correo]');pg.wait_for_timeout(300)
    check('con «A mi correo» el botón es «Mandármela al correo ahora»',pg.locator('#info [data-cp=ya]').inner_text().strip().lower()=='📧 mandármela al correo ahora')
    pg.click('#info [data-cp=ya]');pg.wait_for_timeout(300)
    check('pide la copia por correo y dice a qué email llega',len(calls(pg,'copia_correo_ya'))==1 and 'ana@x.es' in pg.locator('.toasts').inner_text())
    pg.evaluate('window.__espera=true');abre(pg);pg.click('#info [data-cp=ya]');pg.wait_for_timeout(300)
    check('si la pidió hace poco, que espere una hora','espera una hora' in pg.locator('.toasts').inner_text())
    pg.context.close()
    # 4) Domingo: aviso para quien no ha hecho la copia
    pg=page(b,dia=DOM,extra='window.__probarCopia=true;')
    t=info(pg)
    check('el domingo sale «Es domingo: haz tu copia de seguridad» con las 3 opciones',pg.locator('#infoTitle').inner_text().lower().startswith('💾 es domingo') and pg.locator('#info [data-cp-modo]').count()==3 and 'Ahora no' in t,pg.locator('#infoTitle').inner_text())
    with pg.expect_download() as dl: pg.click('#info [data-cp-modo=movil]')
    check('elegir «En este móvil» en el aviso guarda la opción y hace la copia',dl.value.suggested_filename.startswith('mi-futbol-copia-') and calls(pg,'copia_config')[-1][2]=={'p_modo':'movil'})
    pg.context.close()
    pg=page(b,perf={'copia_modo':'drive','copia_ultima':None},dia=DOM,extra='window.__probarCopia=true;')
    check('con Drive elegido el aviso tiene un solo botón «Hacer la copia en Google Drive»','hacer la copia en google drive' in info(pg).lower() and pg.locator('#info [data-cp-modo]').count()==0)
    pg.click('#info [data-cp=no]');pg.wait_for_timeout(200)
    check('«Ahora no» lo cierra',not pg.locator('#info').is_visible())
    pg.reload();pg.wait_for_timeout(800)
    check('y ese domingo ya no vuelve a salir','domingo' not in (pg.locator('#infoTitle').inner_text() if pg.locator('#info').is_visible() else '').lower())
    pg.context.close()
    pg=page(b,perf={'copia_modo':'correo','copia_ultima':None},dia=DOM,extra='window.__probarCopia=true;')
    check('con «A mi correo» no sale el aviso (le llega sola)','domingo' not in (pg.locator('#infoTitle').inner_text() if pg.locator('#info').is_visible() else '').lower())
    pg.context.close()
    pg=page(b,perf={'copia_modo':'movil','copia_ultima':'2026-12-18T10:00:00Z'},dia=DOM,extra='window.__probarCopia=true;')
    check('si ya hizo la copia esta semana no sale','domingo' not in (pg.locator('#infoTitle').inner_text() if pg.locator('#info').is_visible() else '').lower())
    pg.context.close()
    # 5) Sin el SQL (perfiles sin copia_modo): no hay correo; móvil y Drive funcionan
    pg=page(b,perf={})
    abre(pg)
    check('sin el SQL no se ofrece «A mi correo»',pg.locator('#info [data-cp-modo=correo]').count()==0 and pg.locator('#info [data-cp-modo]').count()==2)
    pg.click('#info [data-cp-modo=drive]');pg.wait_for_timeout(200)
    check('y la opción se recuerda en el móvil',pg.evaluate("localStorage.getItem('mf_copia_modo_u1')")=='drive' and not calls(pg,'copia_config'))
    # 6) Guía de uso
    pg.click('#closeInfo');pg.click('#acct');pg.click('#info [data-info=ayuda]');pg.wait_for_timeout(200)
    pg.locator('#info .ayuda summary',has_text='copia de seguridad').first.click();pg.wait_for_timeout(150)
    t=pg.locator('#info .ayuda details[open]').inner_text()
    check('la guía explica la copia y cómo recuperarla','Copia de seguridad' in t and 'Recuperar desde una copia' in t and 'Google Drive' in t,t[-400:])
    pg.context.close()
    b.close()
errs=[e for e in errs if 'favicon' not in e and 'Failed to load resource' not in e]
print('PASS' if all(res) and not errs else 'FAIL',sum(res),'/',len(res),errs)
