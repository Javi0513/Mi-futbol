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
    else if(window.__noSaque&&t==='directos'&&(op==='insert'||op==='update')&&payload&&('saque' in payload))out={data:null,error:{code:'PGRST204',message:"Could not find the 'saque' column of 'directos' in the schema cache"}};
    else if(op==='insert'){let r=CP(payload);if(t==='directos'){r.actualizado=NOW();if(r.desde)r.desde=NOW()}rows.push(r);window.__calls.push(['insert',t]);out={data:sel?[CP(r)]:null,error:null}}
    else if(op==='update'){let r=rows.find(r=>r[f[0]]===f[1]),p=CP(payload);
      if(t==='directos'){p.actualizado=NOW();if(p.desde&&p.desde!==r.desde)p.desde=NOW()}
      Object.assign(r,p);window.__calls.push(['update',t]);out={data:sel?[CP(r)]:null,error:null}}
    else{window.__db[t]=rows.filter(r=>r[f[0]]!==f[1]);window.__calls.push(['delete',t]);out={error:null}}}
   return Promise.resolve(out).then(res)}};return o};
 return{from:q,
  rpc:async(n,a)=>{window.__calls.push(['rpc',n]);if(n==='ver_directo'){let r=(window.__db.directos||[]).find(x=>x.id===a.codigo);return{data:r?{...CP(r),ahora:NOW()}:null,error:null}}
   const AN=(c)=>(window.__db.directos||[]).find(x=>x.anotador===c),VA=(d)=>d?{...CP(d),jugadores:d.anot_jug||[],ahora:NOW()}:null;
   if(n==='ver_anotador')return{data:VA(AN(a.codigo)),error:null};
   if(n==='anotar_saque'){let d=AN(a.codigo);if(!d)return{error:{message:'NO_EXISTE'}};if(!['n','r',''].includes(a.q))return{error:{message:'DATOS'}};d.saque=a.q||null;d.actualizado=NOW();window.__calls.push(['rpc',n,a.q]);return{data:VA(d),error:null}}
   return{error:null}},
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
srv=http.server.ThreadingHTTPServer(('127.0.0.1',8874),functools.partial(H,directory=APP));threading.Thread(target=srv.serve_forever,daemon=True).start()
URL='http://127.0.0.1:8874/index.html'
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



# v11.110 Saque inicial: quién saca de centro (1.ª parte); la 2.ª la saca el otro. Directo, anotador y familia.
SQ=lambda pg:pg.evaluate("(window.__db.directos||[])[0].saque")
with sync_playwright() as p:
    b=p.chromium.launch()
    pg=page(b,SEED)
    login(pg)
    pg.click('[data-mode="7"]');pg.wait_for_timeout(200)
    pg.click('[data-tab=partidos]');pg.click('[data-action=live][data-id=m7]');pg.wait_for_selector('.lv-board')
    check('el directo nuevo se crea con la columna saque vacía','saque' in pg.evaluate("window.__db.directos[0]") and SQ(pg) is None)
    check('antes de empezar sale «¿Quién hace el saque inicial?»','¿Quién hace el saque inicial?' in (pg.text_content('.lv-saque') or ''))
    bt=pg.locator('.lv-sq-b [data-saque]').all_inner_texts()
    check('dos botones: mi equipo y el rival',len(bt)==2 and bt[1]=='Otro',bt)
    pg.click('[data-saque=r]');wait(pg,"d.saque==='r'")
    check('tocar el rival lo guarda (r) y queda marcado',pg.locator('[data-saque=r].on').count()==1 and pg.locator('[data-saque=n].on').count()==0)
    pg.click('[data-saque=n]');wait(pg,"d.saque==='n'")
    check('tocar mi equipo lo cambia (n)',pg.locator('[data-saque=n].on').count()==1)
    pg.click('[data-saque=n]');wait(pg,"d.saque===null")
    check('tocar otra vez el marcado lo quita',pg.locator('.lv-sq-b .on').count()==0)
    pg.click('[data-saque=n]');wait(pg,"d.saque==='n'")
    pg.click('[data-live=start]');wait(pg,"d.estado==='1T'")
    check('en la 1.ª parte se sigue viendo y se puede corregir',pg.locator('[data-saque=n].on').count()==1 and 'Saque inicial' in pg.text_content('.lv-saque'))
    check('el saque no se pierde al guardar el reloj',SQ(pg)=='n')
    pg.click('[data-live=half]');wait(pg,"d.estado==='DES'")
    t=pg.text_content('.lv-saque')
    check('en el descanso recuerda que la 2.ª parte saca el rival','2.ª parte: saca Otro' in t,t)
    st=pg.evaluate("(()=>{let e=document.querySelector('[data-saque=n]');let s=getComputedStyle(e);return [s.display,parseFloat(s.minHeight)]})()")
    check('botón visible y fácil de tocar',st[0]!='none' and st[1]>=40,st)
    did=pg.evaluate("window.__db.directos[0].id")
    db=pg.evaluate("window.__db")
    pg.close()
    # Familia (enlace del directo): solo lo ve, no lo toca
    fam=page(b,db);fam.goto(URL+'?directo='+did);fam.wait_for_selector('.lv-board')
    fam.wait_for_selector('.lv-saque-t')
    check('la familia ve quién saca la 2.ª parte','2.ª parte: saca Otro' in fam.text_content('.lv-saque-t'))
    check('la familia no tiene botones de saque',fam.locator('[data-saque]').count()==0)
    fam.close()
    # Anotador: lo ve y lo elige
    code='11111111-2222-4333-8444-555555555555'
    db2={**db,'directos':[{**db['directos'][0],'anotador':code,'estado':'pre','acum_ms':0,'desde':None,'saque':None}]}
    an=page(b,db2);an.goto(URL+'?anotar='+code);an.wait_for_selector('#anData .lv-board')
    an.wait_for_selector('#anData [data-saque]')
    check('el anotador tiene los botones de saque inicial',an.locator('#anData [data-saque]').count()==2)
    an.click('#anData [data-saque=r]');an.wait_for_function("window.__db.directos[0].saque==='r'",timeout=4000)
    an.wait_for_selector('#anData [data-saque=r].on')
    check('el anotador lo elige (rpc anotar_saque) y queda marcado',['rpc','anotar_saque','r'] in an.evaluate("window.__calls"))
    an.close()
    # Sin el paso de Supabase (sin columna): el Directo funciona igual y no sale el saque
    pg=page(b,SEED,'window.__noSaque=true;')
    login(pg)
    pg.click('[data-mode="7"]');pg.wait_for_timeout(200)
    pg.click('[data-tab=partidos]');pg.click('[data-action=live][data-id=m7]');pg.wait_for_selector('.lv-board')
    check('sin columna: el directo se crea igual (sin saque)',pg.evaluate("(window.__db.directos||[]).length")==1 and 'saque' not in pg.evaluate("window.__db.directos[0]"))
    check('sin columna: no sale el saque inicial',pg.locator('.lv-saque').count()==0)
    pg.click('[data-live=start]');wait(pg,"d.estado==='1T'")
    check('sin columna: el reloj se guarda bien',D(pg,'d.estado')=='1T')
    pg.close()
    b.close()
src=open(os.path.join(APP,'app.js'),encoding='utf-8').read()
check('guía de uso: apartado del saque inicial','<b>⚽ Saque inicial</b>' in src)
check('SQL del saque en el repo',os.path.exists(os.path.join(APP,'supabase-saque.sql')) and 'anotar_saque' in open(os.path.join(APP,'supabase-saque.sql'),encoding='utf-8').read())
print('PASS' if all(res) and not errs else 'FAIL',sum(res),'/',len(res),errs)
sys.exit(0 if all(res) and not errs else 1)
