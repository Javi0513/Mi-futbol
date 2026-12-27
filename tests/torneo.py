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
P=[{'id':f'p{i}','owner_id':'u1','modalidad':'11','nombre':f'J{i}','foto':'','created_at':'','dorsal':i+1} for i in range(15)]
PART=[{'id':f'p{i}','nombre':f'J{i}','minutes':0,'goals':0,'starter':i<11} for i in range(15)]
P7=[{'id':f'q{i}','owner_id':'u1','modalidad':'7','nombre':f'K{i}','foto':'','created_at':''} for i in range(8)]
PART7=[{'id':f'q{i}','nombre':f'K{i}','minutes':0,'goals':0,'starter':i<7} for i in range(8)]
SEED={'futbol_personal_jugadores':P+P7,'futbol_personal_partidos':[{'id':'m1','owner_id':'u1','modalidad':'11','fecha':'2026-10-18','rival':'Los Pinos','participaciones':json.dumps(PART),'alineacion':'{}','created_at':'','equipo_id':'t11'},{'id':'m7','owner_id':'u1','modalidad':'7','fecha':'2026-10-19','rival':'Otro','participaciones':json.dumps(PART7),'alineacion':'{}','created_at':''}],'perfiles':[{'id':'u1','plan':'gratis'}],'equipos':[{'id':'t11','owner_id':'u1','modalidad':'11','nombre':'Juvenil A','categoria':'senior','created_at':''}]}
class H(http.server.SimpleHTTPRequestHandler):
    def log_message(self,*a):pass
srv=http.server.ThreadingHTTPServer(('127.0.0.1',8894),functools.partial(H,directory=APP));threading.Thread(target=srv.serve_forever,daemon=True).start()
URL='http://127.0.0.1:8894/index.html'
res=[];errs=[]
def check(n,c,x=''):res.append(bool(c));print(('OK   ' if c else 'FALLA'),n,x)
def page(b,seed,extra=''):
    pg=b.new_context(viewport={'width':390,'height':844},service_workers='block').new_page()
    pg.on('pageerror',lambda e:errs.append('PAGEERR '+str(e)));pg.on('console',lambda m:errs.append(m.text) if m.type=='error' else None)
    pg.on('dialog',lambda d:d.accept())
    pg.route('**/supabase.js',lambda r:r.fulfill(content_type='application/javascript',body=FAKE))
    pg.add_init_script('window.__seed='+json.dumps(seed)+';'+extra)
    return pg
def login(pg):
    pg.goto(URL);pg.fill('input[name=email]','ana@x.es');pg.fill('input[name=password]','secreto12');pg.click('[data-auth=login]');pg.wait_for_selector('#app:not(.hidden)');pg.wait_for_timeout(200)
D=lambda pg,js:pg.evaluate('(()=>{let d=(window.__db.directos||[])[0];return '+js+'})()')
M=lambda pg:pg.evaluate("(()=>{let m=window.__db.futbol_personal_partidos[0];return{r:JSON.parse(m.alineacion).resultado,g:Object.fromEntries(JSON.parse(m.participaciones).map(x=>[x.id,x.goals]))}})()")
wait=lambda pg,js:pg.wait_for_function('(()=>{let d=(window.__db.directos||[])[0];return '+js+'})()',timeout=4000)



# v11.128 (petición de un entrenador): partidos de torneo de 30 minutos (2×15' o a una parte), minutos bien contados y aviso de tiempo cumplido
AL=lambda pg,i:pg.evaluate("(i)=>JSON.parse(window.__db.futbol_personal_partidos.find(m=>m.id===i).alineacion||'{}')",i)
PA=lambda pg,i:pg.evaluate("(i)=>Object.fromEntries(JSON.parse(window.__db.futbol_personal_partidos.find(m=>m.id===i).participaciones).map(x=>[x.id,x.minutes]))",i)
with sync_playwright() as p:
    b=p.chromium.launch()
    pg=page(b,SEED)
    pg.clock.install()
    login(pg)
    pg.click('[data-mode="7"]');pg.wait_for_timeout(200)
    pg.click('[data-tab=partidos]');pg.click('[data-action=live][data-id=m7]');pg.wait_for_selector('.lv-board')
    ch=pg.locator('.lv-durchips [data-dur]').all_inner_texts()
    check('antes de empezar salen las duraciones de torneo',"2×15'" in ch and "30' 1 parte" in ch,ch)
    pg.click('.lv-durchips [data-dur="30"][data-durp="1"]');pg.wait_for_timeout(300)
    check('al tocar «30\' 1 parte»: 30 minutos y 1 parte',pg.input_value('#lvDur')=='30' and pg.input_value('#lvPartes')=='1' and "30' a una parte" in pg.inner_text('.lv-durtot'))
    pg.wait_for_function("JSON.parse(window.__db.futbol_personal_partidos.find(m=>m.id==='m7').alineacion||'{}').partes===1",timeout=4000)
    al=AL(pg,'m7')
    check('se guarda en el partido (parte 30, partes 1)',al.get('parte')==30 and al.get('partes')==1,al)
    pg.click('[data-live=start]');wait(pg,"d.estado==='1T'")
    check('a una parte: no hay botón «Descanso», sí «Terminar partido»',pg.locator('[data-live=half]').count()==0 and pg.locator('[data-live=end]').count()==1)
    check('el marcador dice «Parte única»','Parte única'.upper() in pg.inner_text('.lv-st').upper(),pg.inner_text('.lv-st'))
    check('aún no sale «Tiempo cumplido»',pg.locator('[data-lvcum]').is_hidden())
    pg.clock.fast_forward('10:05');pg.wait_for_timeout(300)
    pg.click('[data-live=sub]');pg.wait_for_selector('.lv-multi')
    pg.click('[data-lvso=q0]');pg.click('[data-lvsi=q7]');pg.click('[data-live=subok]')
    pg.wait_for_function("(window.__db.directos[0].eventos||[]).some(e=>e.t==='s')",timeout=4000)
    pg.clock.fast_forward('20:00');pg.wait_for_timeout(1500)
    check('a los 30 minutos sale «⏱ Tiempo cumplido · toca terminar el partido»',pg.locator('[data-lvcum]').is_visible() and 'terminar el partido' in pg.inner_text('[data-lvcum]'),pg.inner_text('.lv-clock'))
    pg.click('[data-live=end]');wait(pg,"d.estado==='FIN'")
    pg.wait_for_function("Object.values(Object.fromEntries(JSON.parse(window.__db.futbol_personal_partidos.find(m=>m.id==='m7').participaciones).map(x=>[x.id,x.minutes]))).some(v=>v>0)",timeout=4000)
    mi=PA(pg,'m7')
    check('minutos sobre 30 (no 60): los que jugaron todo, 30',mi['q1']==30 and mi['q6']==30,mi)
    check('el que salió y el que entró suman 30',mi['q0']+mi['q7']==30 and 9<=mi['q0']<=11,mi)
    check('terminado: sale «Reabrir partido»',pg.evaluate("document.querySelector('[data-live=reopen]')!==null"))
    pg.click('[data-live=reopen]');wait(pg,"d.estado==='1T'")
    check('«Reabrir partido» vuelve a la parte única (no a la 2ª)',D(pg,'d.estado')=='1T')
    pg.click('[data-live=end]');wait(pg,"d.estado==='FIN'")
    pg.click('[data-live=close]');pg.wait_for_timeout(300)
    pg.click('[data-action=edit-match][data-id=m7]');pg.wait_for_selector('#mdParte')
    check('al editar: 30 minutos, 1 parte',pg.input_value('#mdParte')=='30' and pg.input_value('#mdPartes')=='1')
    check('a una parte no sale «Inicial de la 2ª parte»',pg.locator('#ini2T').count()==0)
    pg.select_option('#mdPartes','2');pg.wait_for_timeout(200)
    check('al poner 2 partes vuelve «Inicial de la 2ª parte»',pg.locator('#ini2T').count()==1 and "60' (2×30')" in pg.inner_text('.mdata .lv-durtot'))
    pg.click('.mdata [data-dur="15"][data-durp="2"]');pg.wait_for_timeout(200)
    check('en el editor también hay botones de torneo (2×15\')',pg.input_value('#mdParte')=='15' and pg.input_value('#mdPartes')=='2')
    pg.close()
    # Fútbol 11 con categoría (45'): 2×15' se respeta aunque se cierre y se abra el Directo
    pg=page(b,SEED)
    pg.clock.install()
    login(pg)
    pg.click('[data-mode="11"]');pg.wait_for_timeout(200)
    pg.click('[data-tab=partidos]');pg.click('[data-action=live][data-id=m1]');pg.wait_for_selector('.lv-board')
    check('sin tocar nada: la de la categoría (45)',pg.input_value('#lvDur')=='45' and pg.input_value('#lvPartes')=='2')
    pg.click('.lv-durchips [data-dur="15"][data-durp="2"]');pg.wait_for_timeout(300)
    pg.click('[data-live=close]');pg.wait_for_timeout(300)
    pg.click('[data-action=live][data-id=m1]');pg.wait_for_selector('.lv-board')
    check('al volver a abrir el Directo sigue en 2×15\' (no vuelve a la categoría)',pg.input_value('#lvDur')=='15' and D(pg,'d.parte_min')==15)
    pg.click('[data-live=start]');wait(pg,"d.estado==='1T'")
    check('a dos partes: botón «Descanso»',pg.locator('[data-live=half]').count()==1)
    pg.clock.fast_forward('15:01');pg.wait_for_timeout(1500)
    check('a los 15\': «Tiempo cumplido · toca descanso»','toca descanso' in pg.inner_text('[data-lvcum]') and pg.locator('[data-lvcum]').is_visible())
    pg.close()
    b.close()
src=open(os.path.join(APP,'app.js'),encoding='utf-8').read()
sql=open(os.path.join(APP,'supabase-partes.sql'),encoding='utf-8').read()
check('guía de uso: partidos de torneo','Partidos de torneo (30 minutos y otros)' in src)
check('el anotador termina sin descanso si es a una parte','st === "1T" && lvPartes(x) === 2 ? R("half"' in src)
check('SQL: columna partes, la ven familia y anotador, y el anotador termina desde la 1ª',"add column if not exists partes" in sql and sql.count("'partes', partes")==2 and "(d.estado = '1T' and d.partes = 1)" in sql)
print('PASS' if all(res) and not errs else 'FAIL',sum(res),'/',len(res),errs)
sys.exit(0 if all(res) and not errs else 1)
