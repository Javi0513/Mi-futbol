import sys,os;sys.path.insert(0,os.path.dirname(os.path.abspath(__file__)))
from paths import *
import http.server,threading,functools,json
from playwright.sync_api import sync_playwright
# Biblioteca de ejercicios con balón y sesiones ya hechas (v11.104), basado en ejercicios.py.
# Ejercicios sueltos en el entreno (v11.0): nombre, explicación y tiempo propio, sin circuito.
# Mis ejercicios guardados y «Llegó tarde» al pasar lista (v11.1).
# Mismo Supabase simulado que teams.py. Supabase simulado con filtros eq / is / in encadenados,
# borrado en cascada de jugadores y partidos al borrar su equipo, y la tabla equipos opcional.
FAKE=r"""
window.__calls=[];
window.__db=window.__seed||{};
const CP=(x)=>JSON.parse(JSON.stringify(x));
window.supabase={createClient:()=>{let cb=null,session=null;
 const q=(t)=>{let F=[],op='select',payload=null,sel=false;
  const ok=(r)=>F.every(([k,c,v])=>k==='eq'?r[c]===v:k==='is'?(r[c]==null)===(v===null):v.includes(r[c]));
  const o={select(c){sel=true;if(window.__noEj&&String(c||'').includes('ejercicios'))t='__falta';return o},order(){return o},limit(){return o},eq(c,v){F.push(['eq',c,v]);return o},is(c,v){F.push(['is',c,v]);return o},in(c,v){F.push(['in',c,v]);return o},
  insert(p){op='insert';payload=p;return o},update(p){op='update';payload=p;return o},delete(){op='delete';return o},
  then(res){let out;
   if((window.__noTeams&&t==='equipos')||t==='__falta'||(window.__noEg&&t==='ejercicios_guardados'))out={data:null,error:{message:'relation "public.equipos" does not exist'}};
   else{let rows=window.__db[t]=window.__db[t]||[];
    if(op==='select')out={data:rows.filter(ok).map(CP),error:null};
    else if(op==='insert'){let r=CP(payload);if(t==='equipos')r.created_at=new Date(Date.now()+rows.length).toISOString();rows.push(r);window.__calls.push(['insert',t,r]);out={data:sel?[CP(r)]:null,error:null}}
    else if(op==='update'){rows.filter(ok).forEach(r=>Object.assign(r,CP(payload)));window.__calls.push(['update',t,payload]);out={data:null,error:null}}
    else{let gone=rows.filter(ok).map(r=>r.id);window.__db[t]=rows.filter(r=>!ok(r));window.__calls.push(['delete',t]);
      if(t==='equipos')['futbol_personal_jugadores','futbol_personal_partidos'].forEach(k=>window.__db[k]=(window.__db[k]||[]).filter(r=>!gone.includes(r.equipo_id)));
      out={error:null}}}
   return Promise.resolve(out).then(res)}};return o};
 return{from:q,rpc:async()=>({error:null}),
  auth:{getSession:async()=>({data:{session}}),
   onAuthStateChange(c){cb=c;setTimeout(()=>c('INITIAL_SESSION',null),0);return{data:{subscription:{}}}},
   signInWithPassword:async()=>{session={user:{id:'u1',email:'ana@x.es'}};cb('SIGNED_IN',session);return{data:{session},error:null}},
   getUser:async()=>({data:{user:session&&session.user}}),signOut:async()=>{session=null;cb('SIGNED_OUT',null)}}}}};
"""

CP=lambda x:json.loads(json.dumps(x))
import datetime
HOY=datetime.date.today().isoformat()
P=[{'id':f'p{i}','owner_id':'u1','modalidad':'7','nombre':f'J{i}','foto':''} for i in range(4)]
class H(http.server.SimpleHTTPRequestHandler):
    def log_message(self,*a):pass
srv=http.server.ThreadingHTTPServer(('127.0.0.1',8851),functools.partial(H,directory=APP));threading.Thread(target=srv.serve_forever,daemon=True).start()
URL='http://127.0.0.1:8851/index.html'
res=[];errs=[]
def check(n,c,x=''):res.append(bool(c));print(('OK   ' if c else 'FALLA'),n,x)
def page(b,sd,extra=''):
    pg=b.new_context(viewport={'width':390,'height':844},service_workers='block').new_page()
    pg.on('pageerror',lambda e:errs.append('PAGEERR '+str(e)));pg.on('console',lambda m:errs.append(m.text) if m.type=='error' else None)
    pg.on('dialog',lambda d:d.accept())
    pg.route('**/supabase.js',lambda r:r.fulfill(content_type='application/javascript',body=FAKE))
    pg.add_init_script('window.__seed='+json.dumps(sd)+';'+extra)
    return pg
def login(pg):
    pg.goto(URL);pg.fill('input[name=email]','ana@x.es');pg.fill('input[name=password]','secreto12');pg.click('[data-auth=login]');pg.wait_for_selector('#app:not(.hidden)');pg.wait_for_timeout(300)
DB=lambda pg,js:pg.evaluate('(()=>{let d=window.__db;return '+js+'})()')
ON="localStorage.setItem('mf_entrenos:u1','1');"
def sd(ej=None,plan='pro',mod='7'):
    return {'futbol_personal_jugadores':CP(P),'futbol_personal_partidos':[],'perfiles':[{'id':'u1','plan':plan}],
      'entrenamientos':[{'id':'t1','owner_id':'u1','modalidad':mod,'fecha':HOY,'asistencia':{},'circuito':None,'ejercicios':ej}],'circuitos':[]}
def mmss(pg,m,s_):
    pg.fill('#infoBody [data-ejm=m]',str(m));pg.fill('#infoBody [data-ejm=s]',str(s_))

def cierra(pg):pg.evaluate("document.getElementById('info').classList.add('hidden')")
def abre(pg):
    pg.click('[data-tab=entrenos]');pg.wait_for_selector('.trs')
    pg.click('.trs [data-ej=nuevo]');pg.wait_for_selector('#info:not(.hidden)')
with sync_playwright() as p:
    b=p.chromium.launch()
    # Pro, fútbol 7
    pg=page(b,sd(),ON);login(pg);abre(pg)
    bt=pg.locator('#infoBody [data-ej=bib]')
    check('en «Añadir ejercicio» sale el botón de la biblioteca',bt.count()==1 and 'Biblioteca de ejercicios' in bt.text_content())
    check('dice cuántos ejercicios y sesiones hay de tu modalidad',' ejercicios · ' in bt.text_content() and 'sesiones' in bt.text_content(),bt.text_content())
    bt.click();pg.wait_for_timeout(150)
    check('abre la biblioteca con las sesiones ya hechas',pg.locator('#infoTitle').text_content()=='Biblioteca de ejercicios' and pg.locator('#infoBody [data-ej=bibses]').count()>=5)
    t=pg.locator('#infoBody').inner_text()
    check('en fútbol 7 no salen las sesiones de sala',not 'Fútbol sala: ataque' in t and 'Salida de balón' in t)
    check('salen las categorías',all(w in t for w in ('Rondos y posesión','Finalización','Porteros','Defensa')))
    check('con Pro no sale la nota del plan gratuito',pg.locator('.ejb-nota').count()==0)
    pg.screenshot(path=OUT+'/ejb_sesiones.png')
    pg.click('#infoBody [data-ej=bibcat][data-c=ron]');pg.wait_for_timeout(100)
    its=pg.locator('#infoBody [data-ej=bibusar]')
    check('la categoría rondos enseña sus ejercicios con explicación',its.count()>=5 and 'Rondo 4 contra 1' in pg.locator('#infoBody').inner_text() and 'Clave' in pg.locator('#infoBody').inner_text())
    check('en fútbol 7 no sale el rondo de sala',not 'Rondo de rombo en sala' in pg.locator('#infoBody').inner_text())
    pg.screenshot(path=OUT+'/ejb_rondos.png')
    pg.click('#infoBody [data-ej=bibusar][data-b=r2]');pg.wait_for_timeout(250)
    L=DB(pg,"d.entrenamientos[0].ejercicios")
    check('tocar uno lo pone en el entreno con tiempo y fase',len(L)==1 and L[0]['n']=='Rondo 5 contra 2' and L[0]['t']==720 and L[0].get('f')=='at',str(L)[:120])
    check('se cierra la ventana y se ve en el entreno',pg.locator('#info.hidden').count()==1 and pg.locator('.ej-it').count()==1)
    pg.click('.trs [data-ej=nuevo]');pg.wait_for_selector('#info:not(.hidden)');pg.click('#infoBody [data-ej=bib]');pg.wait_for_timeout(100)
    pg.click('#infoBody [data-ej=bibcat][data-c=ses]');pg.click('#infoBody [data-ej=bibses][data-b=s3]');pg.wait_for_timeout(250)
    L=DB(pg,"d.entrenamientos[0].ejercicios")
    check('una sesión pone todos sus ejercicios en orden',len(L)==6 and [x['n'] for x in L[1:]]==['Conducción libre con órdenes','Slalom de conducción','Tiro tras pared','Centro y remate','2 contra 1 con finalización'],str([x['n'] for x in L]))
    pg.click('.trs [data-ej=nuevo]');pg.wait_for_selector('#info:not(.hidden)');pg.click('#infoBody [data-ej=bib]');pg.wait_for_timeout(100)
    pg.click('#infoBody [data-ej=bibvolver]');pg.wait_for_timeout(100)
    check('«Escribir uno a mi manera» vuelve al formulario',pg.locator('#infoBody [data-ejf=n]').count()==1)
    pg.close()
    # Gratis, fútbol 7
    pg=page(b,sd(plan='free'),ON);login(pg);abre(pg);pg.click('#infoBody [data-ej=bib]');pg.wait_for_timeout(100)
    check('gratis: nota con TOP y sesión de iniciación',pg.locator('.ejb-nota').count()==1 and 'TOP' in pg.locator('.ejb-nota').inner_text())
    check('gratis: marcas TOP y Pro',pg.locator('#infoBody .ejb-top').count()>=1 and pg.locator('#infoBody .ejb-pro').count()>=1)
    pg.click('#infoBody [data-ej=bibses][data-b=s2]');pg.wait_for_timeout(200)
    check('gratis: una sesión Pro abre el plan Pro y no añade nada',pg.locator('#infoTitle').text_content()=='Plan Pro' and not DB(pg,"d.entrenamientos[0].ejercicios"))
    cierra(pg);pg.click('.trs [data-ej=nuevo]');pg.wait_for_selector('#info:not(.hidden)');pg.click('#infoBody [data-ej=bib]');pg.wait_for_timeout(100)
    pg.click('#infoBody [data-ej=bibses][data-b=s1]');pg.wait_for_timeout(250)
    L=DB(pg,"d.entrenamientos[0].ejercicios")
    check('gratis: la sesión de iniciación sí (3 ejercicios)',L and len(L)==3,str(L)[:80])
    pg.click('.trs [data-ej=nuevo]');pg.wait_for_timeout(200)
    check('gratis: con 3 ejercicios ya no deja más (tope por entreno)',pg.locator('#infoTitle').text_content()=='Plan Pro')
    pg.evaluate("window.__db.entrenamientos[0].ejercicios=null");pg.close()
    pg=page(b,sd(plan='free'),ON);login(pg);abre(pg);pg.click('#infoBody [data-ej=bib]');pg.click('#infoBody [data-ej=bibcat][data-c=ron]');pg.wait_for_timeout(100)
    pg.click('#infoBody [data-ej=bibusar][data-b=r3]');pg.wait_for_timeout(200)
    check('gratis: un ejercicio no TOP pide Pro',pg.locator('#infoTitle').text_content()=='Plan Pro' and not DB(pg,"d.entrenamientos[0].ejercicios"))
    cierra(pg);pg.click('.trs [data-ej=nuevo]');pg.wait_for_selector('#info:not(.hidden)');pg.click('#infoBody [data-ej=bib]');pg.click('#infoBody [data-ej=bibcat][data-c=ron]');pg.wait_for_timeout(100)
    pg.click('#infoBody [data-ej=bibusar][data-b=r1]');pg.wait_for_timeout(250)
    check('gratis: un ejercicio TOP se añade',(DB(pg,"d.entrenamientos[0].ejercicios") or [{}])[0].get('n')=='Rondo 4 contra 1')
    pg.close()
    # Pro, fútbol sala
    pg=page(b,sd(mod='fs'),ON);login(pg);pg.click('[data-mode="fs"]');pg.wait_for_timeout(150);abre(pg)
    pg.click('#infoBody [data-ej=bib]');pg.wait_for_timeout(100)
    t=pg.locator('#infoBody').inner_text()
    check('en sala salen las sesiones de sala y no las de campo',('Fútbol sala: ataque posicional' in t and 'Salida de balón' not in t),t[:200])
    pg.close()
    b.close()
srv.shutdown()
print('PASS' if all(res) and not errs else 'FAIL',sum(res),'/',len(res),errs)
