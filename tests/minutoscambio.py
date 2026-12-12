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
srv=http.server.ThreadingHTTPServer(('127.0.0.1',8873),functools.partial(H,directory=APP));threading.Thread(target=srv.serve_forever,daemon=True).start()
URL='http://127.0.0.1:8873/index.html'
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


# v11.108/v11.109 Minutos (y segundos, en vivo) jugados de cada jugador al hacer un cambio (campo y banquillo), calculados con el reloj y los cambios
EV=lambda pg:pg.evaluate("(window.__db.directos[0].eventos||[]).filter(e=>e.t==='s')")
def sg(v):
    a,b=v.split(':');return int(a)*60+int(b)
def mins(pg,attr):
    return pg.evaluate("(a)=>Object.fromEntries([...document.querySelectorAll('.lv-pick [data-'+a+']')].map(b=>[b.getAttribute('data-'+a),(b.querySelector('.lvmin')||{}).textContent||'']))",attr)
with sync_playwright() as p:
    b=p.chromium.launch()
    pg=page(b,SEED)
    pg.clock.install()
    login(pg)
    pg.click('[data-mode="7"]');pg.wait_for_timeout(200)
    pg.click('[data-tab=partidos]');pg.click('[data-action=live][data-id=m7]');pg.wait_for_selector('.lv-board')
    pg.click('[data-live=start]');wait(pg,"d.estado==='1T'")
    pg.click('[data-live=sub]');pg.wait_for_selector('.lv-multi')
    o=mins(pg,'lvso');i=mins(pg,'lvsi')
    check('al empezar: todos con 0 minutos (campo y banquillo)',len(o)==7 and len(i)==1 and all(sg(v)<=3 for v in o.values()) and i.get('q7')=="0:00",(o,i))
    check('el texto explica los minutos','minutos y segundos que lleva jugados' in pg.text_content('.lv-multi .hint'))
    pg.click('[data-live=nopick]')
    pg.clock.fast_forward('10:05');pg.wait_for_timeout(300)
    pg.click('[data-live=sub]');pg.wait_for_selector('.lv-multi')
    o=mins(pg,'lvso');i=mins(pg,'lvsi')
    check('a los 10 min: los titulares llevan 10\' y el suplente 0\'',all(605<=sg(v)<=615 for v in o.values()) and len(set(o.values()))==1 and i.get('q7')=="0:00",(o,i))
    pg.click('[data-lvso=q0]');pg.click('[data-lvsi=q7]');pg.click('[data-live=subok]')
    pg.wait_for_function("(window.__db.directos[0].eventos||[]).some(e=>e.t==='s')",timeout=4000)
    e=EV(pg)[0]
    check('el cambio guarda el segundo exacto',605000<=e.get('ms',-1)<=615000,e.get('ms'))
    pg.clock.fast_forward('15:00');pg.wait_for_timeout(300)
    pg.click('[data-live=sub]');pg.wait_for_selector('.lv-multi')
    o=mins(pg,'lvso');i=mins(pg,'lvsi')
    check('tras el cambio: el que salió se queda con lo que jugó (banquillo)',sg(i.get('q0'))==e['ms']//1000,(i,e['ms']))
    check('el que entró cuenta desde el segundo del cambio',abs(sg(o.get('q7'))+sg(i.get('q0'))-sg(o.get('q1')))<=1,(o.get('q7'),i.get('q0'),o.get('q1')))
    check('los que siguen en el campo llevan más de 25 min',1505<=sg(o.get('q1'))<=1520,o.get('q1'))
    pg.clock.run_for(3000);pg.wait_for_timeout(200)
    o2=mins(pg,'lvso');i2=mins(pg,'lvsi')
    check('con la pantalla abierta los del campo siguen contando',sg(o2.get('q1'))-sg(o.get('q1'))>=3 and sg(o2.get('q7'))-sg(o.get('q7'))>=3,o2)
    check('y los del banquillo no',i2.get('q0')==i.get('q0'),i2)
    st=pg.evaluate("(()=>{let e=document.querySelector('.lv-pick .lvmin');let s=getComputedStyle(e);return [s.display,s.fontWeight]})()")
    check('la etiqueta se ve (estilo)',st[0]=='inline-block',st)
    pg.click('[data-live=nopick]')
    pg.close()
    b.close()
src=open(os.path.join(APP,'app.js'),encoding='utf-8').read()
check('guía de uso: apartado de minutos al hacer un cambio','Minutos jugados al hacer un cambio' in src)
check('el anotador también los ve','lvMinTag(mins, id)' in src and 'anCampo(),\n      mins =' in src)
print('PASS' if all(res) and not errs else 'FAIL',sum(res),'/',len(res),errs)
sys.exit(0 if all(res) and not errs else 1)
