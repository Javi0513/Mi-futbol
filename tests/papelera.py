import sys,os;sys.path.insert(0,os.path.dirname(os.path.abspath(__file__)))
from paths import *
import http.server,threading,functools,json
from playwright.sync_api import sync_playwright
# v11.98 Papelera de 24 horas: lo borrado se guarda (como hace el trigger de supabase-papelera.sql),
# sale el aviso con el tiempo que queda, «Restablecer» lo devuelve y «Borrar ya» avisa de que no hay vuelta atrás.
FAKE=r"""
window.__calls=[];window.__ng=0;
window.__db=window.__seed||{};
const CP=(x)=>JSON.parse(JSON.stringify(x));
window.supabase={createClient:()=>{let cb=null,session=null;
 const q=(t)=>{let F=[],op='select',payload=null,sel=false;
  const ok=(r)=>F.every(([k,c,v])=>k==='eq'?r[c]===v:k==='is'?(r[c]==null)===(v===null):v.includes(r[c]));
  const o={select(){sel=true;return o},order(){return o},gt(){return o},limit(){return o},eq(c,v){F.push(['eq',c,v]);return o},is(c,v){F.push(['is',c,v]);return o},in(c,v){F.push(['in',c,v]);return o},
  insert(p){op='insert';payload=p;return o},update(p){op='update';payload=p;return o},delete(){op='delete';return o},
  then(res){let out;
   if(window.__sinPap&&t==='papelera')out={data:null,error:{message:'relation "public.papelera" does not exist'}};
   else if(window.__noTeams&&t==='equipos')out={data:null,error:{message:'relation "public.equipos" does not exist'}};
   else{let rows=window.__db[t]=window.__db[t]||[];
    if(op==='select')out={data:rows.filter(ok).map(CP),error:null};
    else if(op==='insert'){let r=CP(payload);if(t==='equipos')r.created_at=new Date(Date.now()+rows.length).toISOString();rows.push(r);window.__calls.push(['insert',t,r]);out={data:sel?[CP(r)]:null,error:null}}
    else if(op==='update'){rows.filter(ok).forEach(r=>Object.assign(r,CP(payload)));window.__calls.push(['update',t,payload]);out={data:null,error:null}}
    else{let gone=rows.filter(ok);window.__db[t]=rows.filter(r=>!ok(r));window.__calls.push(['delete',t]);
      if(t!=='papelera'&&!window.__sinPap){const pap=window.__db.papelera=window.__db.papelera||[];const G=window.__grupo||(window.__grupo='g'+(++window.__ng));clearTimeout(window.__gt);window.__gt=setTimeout(()=>window.__grupo=null,1500);
        const guarda=(k,r)=>pap.push({grupo:G,tabla:k,borrado_en:new Date(Date.now()-(window.__hace||0)).toISOString(),nombre:r.nombre,rival:r.rival,fecha:r.fecha,fila:CP(r)});
        gone.forEach(r=>guarda(t,r));
        if(t==='equipos'){const ids=gone.map(r=>r.id);['futbol_personal_jugadores','futbol_personal_partidos'].forEach(k=>{(window.__db[k]||[]).filter(r=>ids.includes(r.equipo_id)).forEach(r=>guarda(k,r));window.__db[k]=(window.__db[k]||[]).filter(r=>!ids.includes(r.equipo_id))})}}
      else if(t==='equipos'){const ids=gone.map(r=>r.id);['futbol_personal_jugadores','futbol_personal_partidos'].forEach(k=>window.__db[k]=(window.__db[k]||[]).filter(r=>!ids.includes(r.equipo_id)))}
      out={error:null}}}
   return Promise.resolve(out).then(res)}};return o};
 return{from:q,rpc:async(n,a)=>{if(window.__sinPap&&n==='restaurar_papelera')return{error:{message:'function not found'},data:null};
   if(n!=='restaurar_papelera')return{error:null,data:null};let d=window.__db,ok=0;
   (d.papelera||[]).filter(r=>r.grupo===a.g).forEach(r=>{(d[r.tabla]=d[r.tabla]||[]).push(CP(r.fila));ok++});
   d.papelera=(d.papelera||[]).filter(r=>r.grupo!==a.g);window.__calls.push(['rpc',n,a.g]);return{error:null,data:{ok,mal:0}}},
  auth:{getSession:async()=>({data:{session}}),
   onAuthStateChange(c){cb=c;setTimeout(()=>c('INITIAL_SESSION',null),0);return{data:{subscription:{}}}},
   signInWithPassword:async()=>{session={user:{id:'u1',email:'ana@x.es'}};cb('SIGNED_IN',session);return{data:{session},error:null}},
   getUser:async()=>({data:{user:session&&session.user}}),signOut:async()=>{session=null;cb('SIGNED_OUT',null)}}}}};
"""
P=[{'id':f'p{i}','owner_id':'u1','modalidad':'7','nombre':f'J{i}','foto':'','equipo_id':'e1'} for i in range(8)]+[{'id':'pb','owner_id':'u1','modalidad':'7','nombre':'Benja Uno','foto':'','equipo_id':'e2'}]
EQ=[{'id':'e1','owner_id':'u1','modalidad':'7','nombre':'Alevín A','created_at':'2026-10-01T00:00:00Z'},{'id':'e2','owner_id':'u1','modalidad':'7','nombre':'Benjamín','created_at':'2026-10-02T00:00:00Z'}]
M=[{'id':'m2','owner_id':'u1','modalidad':'7','fecha':'2026-11-20','rival':'Los Pinos','participaciones':'[]','alineacion':'{}','equipo_id':'e2'}]
def seed():return {'futbol_personal_jugadores':CP(P),'futbol_personal_partidos':CP(M),'equipos':CP(EQ),'perfiles':[{'id':'u1','plan':'pro'}]}
CP=lambda x:json.loads(json.dumps(x))
class H(http.server.SimpleHTTPRequestHandler):
    def log_message(self,*a):pass
srv=http.server.ThreadingHTTPServer(('127.0.0.1',8831),functools.partial(H,directory=APP));threading.Thread(target=srv.serve_forever,daemon=True).start()
URL='http://127.0.0.1:8831/index.html'
CFG=open(os.path.join(APP,'config.js')).read().replace("window.APP_CONFIG = {","window.APP_CONFIG = {noTutorial:true,noInicio:true,")
res=[];errs=[];DLG=[]
def check(n,c,x=''):res.append(bool(c));print(('OK   ' if c else 'FALLA'),n,x)
def page(b,extra='',acepta=True):
    pg=b.new_context(viewport={'width':390,'height':844},service_workers='block').new_page()
    pg.on('pageerror',lambda e:errs.append('PAGEERR '+str(e)));pg.on('console',lambda m:errs.append(m.text) if m.type=='error' else None)
    def dlg(d):
        DLG.append(d.message)
        d.accept() if acepta or 'PARA SIEMPRE' not in d.message else d.dismiss()
    pg.on('dialog',dlg)
    pg.route('**/supabase.js',lambda r:r.fulfill(content_type='application/javascript',body=FAKE))
    pg.route('**/config.js*',lambda r:r.fulfill(content_type='application/javascript',body=CFG))
    pg.add_init_script('window.__seed='+json.dumps(seed())+';'+extra)
    pg.goto(URL);pg.fill('input[name=email]','ana@x.es');pg.fill('input[name=password]','secreto12');pg.click('[data-auth=login]');pg.wait_for_selector('#app:not(.hidden)');pg.wait_for_timeout(400)
    if pg.locator('#info').is_visible(): pg.click('#closeInfo')
    return pg
DB=lambda pg,js:pg.evaluate('(()=>{let d=window.__db;return '+js+'})()')
pap=lambda pg:pg.locator('#papelera')
chips=lambda pg:pg.locator('#teams .team-chips button').all_inner_texts()
def elige(pg,n):pg.click(f'#teams .team-chips button:has-text("{n}")');pg.wait_for_timeout(200)
with sync_playwright() as p:
    b=p.chromium.launch()
    pg=page(b)
    check('sin nada borrado no sale el aviso de la papelera',not pap(pg).is_visible())
    elige(pg,'Benjamín');DLG.clear()
    pg.click('[data-teamact=del]');pg.wait_for_function("document.querySelectorAll('#teams .team-chips button').length===1")
    check('al borrar el equipo avisa de que se guarda 24 horas',any('24 horas en la papelera' in m and 'Benjamín' in m for m in DLG),DLG[-1:])
    check('el mensaje dice que se puede restablecer',('restablecerlo durante 24 h' in pg.locator('#message').inner_text()),pg.locator('#message').inner_text())
    t=pap(pg).inner_text()
    check('sale el aviso «Papelera» con el equipo, lo que tenía y el tiempo',pap(pg).is_visible() and 'Benjamín' in t and '1 jugador y 1 partido' in t and 'Se borra para siempre en 2' in t and ' h ' in t,t)
    check('con los botones Restablecer y Borrar ya',pap(pg).locator('[data-pap=rest]').count()==1 and pap(pg).locator('[data-pap=ya]').count()==1)
    pg.screenshot(path=OUT+'/papelera_aviso.png')
    pap(pg).locator('[data-pap=rest]').click();pg.wait_for_function("document.querySelectorAll('#teams .team-chips button').length===2")
    check('«Restablecer» devuelve el equipo con su jugador y su partido',DB(pg,"d.equipos.length===2&&d.futbol_personal_jugadores.some(r=>r.nombre==='Benja Uno')&&d.futbol_personal_partidos.length===1"))
    check('y el aviso desaparece',not pap(pg).is_visible() and 'Restablecido' in pg.locator('#message').inner_text())
    elige(pg,'Benjamín')
    check('el equipo restablecido enseña su plantilla',pg.locator('#view .row strong').count()==1)
    # jugador suelto
    elige(pg,'Alevín A');DLG.clear()
    pg.locator('[data-action=delete-player]').first.click();pg.wait_for_timeout(500)
    check('borrar un jugador: avisa de la papelera',any('¿Borrar este jugador?' in m and '24 horas' in m for m in DLG),DLG[-1:])
    t=pap(pg).inner_text()
    check('el aviso nombra al jugador',"el jugador «J0»" in t.replace('El jugador','el jugador'),t)
    pg.context.close()
    # Algo borrado hace 5 h: quedan unas 19 h. «Borrar ya» cancelado no borra; aceptado sí, con aviso de que no hay vuelta atrás.
    VIEJO="window.__seed.papelera=[{grupo:'gx',tabla:'futbol_personal_partidos',borrado_en:new Date(Date.now()-5*3600e3).toISOString(),rival:'Los Pinos',fecha:'2026-11-20',fila:{id:'mz',owner_id:'u1',modalidad:'7',fecha:'2026-11-20',rival:'Los Pinos',participaciones:'[]',alineacion:'{}',equipo_id:'e1'}},{grupo:'gy',tabla:'directos',borrado_en:new Date().toISOString(),fila:{}},{grupo:'gz',tabla:'futbol_personal_jugadores',borrado_en:new Date(Date.now()-25*3600e3).toISOString(),nombre:'Caducado',fila:{}}];"
    DLG.clear();pg=page(b,VIEJO,acepta=False)
    t=pap(pg).inner_text()
    check('lo borrado hace 5 h dice que quedan 18-19 h',('en 18 h' in t or 'en 19 h' in t) and 'partido contra Los Pinos' in t,t)
    check('no enseña directos sueltos ni lo de hace más de 24 h',pap(pg).locator('.pap-g').count()==1 and 'Caducado' not in t)
    pap(pg).locator('[data-pap=ya]').click();pg.wait_for_timeout(300)
    check('«Borrar ya» avisa de que no hay vuelta atrás',any('PARA SIEMPRE' in m and 'No hay vuelta atrás' in m for m in DLG),DLG[-1:])
    check('si cancela, sigue en la papelera',DB(pg,"d.papelera.some(r=>r.grupo==='gx')") and pap(pg).is_visible())
    pg.context.close()
    DLG.clear();pg=page(b,VIEJO,acepta=True)
    pap(pg).locator('[data-pap=ya]').click();pg.wait_for_timeout(400)
    check('si acepta, se borra para siempre y el aviso se va',not DB(pg,"d.papelera.some(r=>r.grupo==='gx')") and not pap(pg).is_visible() and 'para siempre' in pg.locator('#message').inner_text(),pg.locator('#message').inner_text())
    pg.context.close()
    # Sin el SQL de la papelera: todo como antes, sin prometer nada
    DLG.clear();pg=page(b,'window.__sinPap=true;')
    elige(pg,'Benjamín');pg.click('[data-teamact=del]');pg.wait_for_function("document.querySelectorAll('#teams .team-chips button').length===1")
    check('sin el SQL: el aviso dice «No se puede deshacer» y no sale la papelera',any('No se puede deshacer' in m for m in DLG) and not any('papelera' in m for m in DLG) and not pap(pg).is_visible(),DLG[-1:])
    pg.context.close()
    # Supervisor de club mirando a otro entrenador: no ve ni toca su papelera
    pg=page(b,"window.__seed.papelera=[{grupo:'gq',tabla:'futbol_personal_jugadores',borrado_en:new Date().toISOString(),nombre:'X',fila:{}}];")
    check('con algo en la papelera sale el aviso',pap(pg).is_visible())
    pg.evaluate("document.body.classList.add('presenting')")
    check('se oculta al presentar en pantalla grande',not pap(pg).is_visible())
    pg.context.close()
    # Guía de uso
    pg=page(b)
    pg.click('#acct');pg.click('#info [data-info=ayuda]');pg.wait_for_timeout(200)
    pg.locator('#info .ayuda summary',has_text='Papelera').click();pg.wait_for_timeout(150)
    t=pg.locator('#info .ayuda details[open]').inner_text()
    check('la guía explica la papelera de 24 horas','24 horas en la papelera' in t and 'Restablecer' in t and 'no hay vuelta atrás' in t,t[:200])
    check('y la copia de seguridad semanal (v11.112)','Copia de seguridad semanal' in t and 'últimas 6 semanas' in t,t[-300:])
    pg.context.close()
    b.close()
errs=[e for e in errs if 'favicon' not in e]
print('PASS' if all(res) and not errs else 'FAIL',sum(res),'/',len(res),errs)
sys.exit(0 if all(res) and not errs else 1)
