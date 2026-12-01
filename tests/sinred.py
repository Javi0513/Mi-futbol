import sys,os;sys.path.insert(0,os.path.dirname(os.path.abspath(__file__)))
from paths import *
import http.server,threading,functools,json,time
from playwright.sync_api import sync_playwright
# v11.86: el Directo funciona sin cobertura (se guarda en el móvil y se envía al volver la conexión).
FAKE=r"""
window.__calls=[];window.__out=()=>window.__cb('SIGNED_OUT',null);
window.__db=window.__seed||{};
const NOW=()=>new Date().toISOString(),CP=(x)=>JSON.parse(JSON.stringify(x));
window.supabase={createClient:()=>{let cb=null,session=null;
 const q=(t)=>{let f=null,op='select',payload=null,sel=false;
  const o={select(){sel=true;return o},order(){return o},eq(c,v){f=[c,v];return o},insert(p){op='insert';payload=p;return o},update(p){op='update';payload=p;return o},delete(){op='delete';return o},
  then(res){let out;
   if(window.__red){window.__calls.push(['red',t,op]);out={data:null,error:{message:'TypeError: Failed to fetch',details:'',hint:'',code:''}}}
   else if(window.__noTable&&t==='directos')out={data:null,error:{message:'relation "public.directos" does not exist'}};
   else{let rows=window.__db[t]=window.__db[t]||[];
    if(op==='select')out={data:rows.filter(r=>!f||r[f[0]]===f[1]).map(CP),error:null};
    else if(op==='insert'){let r=CP(payload);if(t==='directos'){r.actualizado=NOW();if(r.desde)r.desde=NOW()}rows.push(r);window.__calls.push(['insert',t]);out={data:sel?[CP(r)]:null,error:null}}
    else if(op==='update'){let r=rows.find(r=>r[f[0]]===f[1]),p=CP(payload);
      if(t==='directos'){p.actualizado=NOW();if(p.desde&&p.desde!==r.desde)p.desde=NOW()}
      Object.assign(r,p);window.__calls.push(['update',t]);out={data:sel?[CP(r)]:null,error:null}}
    else{window.__db[t]=rows.filter(r=>r[f[0]]!==f[1]);window.__calls.push(['delete',t]);out={error:null}}}
   return Promise.resolve(out).then(res)}};return o};
 return{from:q,
  rpc:async(n,a)=>{window.__calls.push(['rpc',n]);if(window.__red)return{data:null,error:{message:'TypeError: Failed to fetch'}};if(n==='ver_directo'){let r=(window.__db.directos||[]).find(x=>x.id===a.codigo);return{data:r?{...CP(r),ahora:NOW()}:null,error:null}}return{error:null}},
  auth:{getSession:async()=>({data:{session}}),
   onAuthStateChange(c){cb=c;window.__cb=c;if(window.__autoSes)session={user:{id:'u1',email:'ana@x.es'},refresh_token:'rt1'};setTimeout(()=>c('INITIAL_SESSION',session),0);return{data:{subscription:{}}}},
   refreshSession:async(a)=>{window.__calls.push(['refresh',a&&a.refresh_token]);let m=window.__ref||'ok';
    if(m==='red')return{data:{session:null},error:{name:'AuthRetryableFetchError',status:0,message:'Failed to fetch'}};
    if(m==='caducada')return{data:{session:null},error:{name:'AuthApiError',status:400,code:'refresh_token_not_found',message:'Invalid Refresh Token'}};
    session={user:{id:'u1',email:'ana@x.es'},refresh_token:'rt2'};cb('TOKEN_REFRESHED',session);return{data:{session},error:null}},
   signInWithPassword:async()=>{session={user:{id:'u1',email:'ana@x.es'},refresh_token:'rt1'};cb('SIGNED_IN',session);return{data:{session},error:null}},
   getUser:async()=>({data:{user:session&&session.user}}),signOut:async()=>{session=null;cb('SIGNED_OUT',null)}}}}};
"""

P=[{'id':f'p{i}','owner_id':'u1','modalidad':'7','nombre':f'J{i}','foto':'','created_at':''} for i in range(8)]
PART=[{'id':f'p{i}','nombre':f'J{i}','minutes':0,'goals':0,'starter':i<7} for i in range(8)]
SEED={'futbol_personal_jugadores':P,'futbol_personal_partidos':[{'id':'m1','owner_id':'u1','modalidad':'7','fecha':'2026-10-18','rival':'Los Pinos','participaciones':json.dumps(PART),'alineacion':'{}','created_at':''},{'id':'m2','owner_id':'u1','modalidad':'7','fecha':'2026-10-25','rival':'El Olivo','participaciones':json.dumps(PART),'alineacion':'{}','created_at':''}],'perfiles':[{'id':'u1','plan':'gratis'}]}
class H(http.server.SimpleHTTPRequestHandler):
    def log_message(self,*a):pass
srv=http.server.ThreadingHTTPServer(('127.0.0.1',8873),functools.partial(H,directory=APP));threading.Thread(target=srv.serve_forever,daemon=True).start()
URL='http://127.0.0.1:8873/index.html'
res=[];errs=[]
def check(n,c,x=''):res.append(bool(c));print(('OK   ' if c else 'FALLA'),n,x)
def page(ctx,seed,extra=''):
    pg=ctx.new_page()
    pg.on('pageerror',lambda e:errs.append('PAGEERR '+str(e)))
    pg.on('dialog',lambda d:d.accept())
    pg.route('**/supabase.js',lambda r:r.fulfill(content_type='application/javascript',body=FAKE))
    pg.add_init_script('window.__seed='+json.dumps(seed)+';'+extra)
    return pg
def login(pg):
    pg.goto(URL);pg.fill('input[name=email]','ana@x.es');pg.fill('input[name=password]','secreto12');pg.click('[data-auth=login]');pg.wait_for_selector('#app:not(.hidden)');pg.wait_for_timeout(200)
DIR=lambda pg,pid,js:pg.evaluate('(()=>{let d=(window.__db.directos||[]).find(z=>z.partido_id==="'+pid+'");return '+js+'})()')
wait=lambda pg,pid,js:pg.wait_for_function('(()=>{let d=(window.__db.directos||[]).find(z=>z.partido_id==="'+pid+'");return '+js+'})()',timeout=6000)
GOL=lambda pg,mid,pid:pg.evaluate("(()=>{let m=window.__db.futbol_personal_partidos.find(z=>z.id==='"+mid+"');let e=JSON.parse(m.participaciones).find(x=>x.id==='"+pid+"');return e&&e.goals})()")
AL=lambda pg,mid:pg.evaluate("JSON.parse(window.__db.futbol_personal_partidos.find(z=>z.id==='"+mid+"').alineacion)")
vis=lambda pg,sel:pg.locator(sel).count()>0 and pg.locator(sel).first.is_visible()
sc=lambda pg:pg.locator('.lv-score').inner_text().replace('\n','')
PEND=lambda pg:json.loads(pg.evaluate("localStorage.getItem('mf_dir_pend')") or '{}')
red=lambda pg,on:pg.evaluate("window.__red=%s;window.dispatchEvent(new Event('%s'))"%('true' if on else 'false','offline' if on else 'online'))
with sync_playwright() as p:
    b=p.chromium.launch()
    ctx=b.new_context(viewport={'width':390,'height':844},service_workers='block')
    pg=page(ctx,SEED);login(pg)
    check('al entrar se guarda una copia de los datos en el móvil',json.loads(pg.evaluate("localStorage.getItem('mf_copia_datos')") or '{}').get('u')=='u1')
    pg.click('[data-tab=partidos]');pg.click('[data-action=live][data-id=m1]');pg.wait_for_selector('.lv-board')
    check('con cobertura no sale ningún aviso',not vis(pg,'#pendRed'))
    pg.click('[data-live=start]');wait(pg,'m1',"d&&d.estado==='1T'&&!!d.desde")
    pg.click('[data-live=gf]');pg.click('.lv-pick [data-scorer="p2"]');wait(pg,'m1',"d.gf===1")
    pg.wait_for_timeout(300)
    check('con cobertura no queda nada pendiente',PEND(pg)=={})
    # Se va la cobertura
    red(pg,True);pg.wait_for_timeout(200)
    check('sin cobertura sale «Sin conexión» en el Directo',vis(pg,'#pendRed') and 'Sin conexión' in pg.locator('#pendRed').inner_text())
    pg.click('[data-live=gf]');pg.click('.lv-pick [data-scorer="p3"]');pg.wait_for_timeout(300)
    pg.click('[data-live=gc]');pg.wait_for_timeout(300)
    check('se sigue apuntando: el marcador cambia en el móvil',sc(pg)=='2-1',sc(pg))
    check('en el servidor aún no está',DIR(pg,'m1','d.gf===1&&d.gc===0'))
    t=pg.locator('#pendRed').evaluate('e=>e.outerHTML')
    check('el aviso dice cuántos cambios faltan por enviar','pendientes de enviar' in t and 'Enviar ahora' in t,t)
    pd=PEND(pg)
    check('lo apuntado queda guardado en el móvil',bool(pd.get('m1',{}).get('d')) and pd['m1']['d']['gf']==2 and pd['m1']['d']['gc']==1)
    check('sin errores en pantalla por falta de red',not pg.locator('#toast, .toast').filter(has_text='fetch').count())
    # Vuelve la cobertura
    red(pg,False);wait(pg,'m1',"d.gf===2&&d.gc===1");pg.wait_for_timeout(500)
    check('al volver la cobertura se envía solo',DIR(pg,'m1','d.gf===2&&d.gc===1&&d.eventos.length===3'))
    check('los goles pasan al jugador',GOL(pg,'m1','p3')==1 and GOL(pg,'m1','p2')==1)
    check('y el resultado al partido',AL(pg,'m1').get('resultado')=={'gf':2,'gc':1},AL(pg,'m1').get('resultado'))
    check('no queda nada pendiente',PEND(pg)=={})
    check('sale «Todo enviado»',vis(pg,'#pendRed') and 'Todo enviado' in pg.locator('#pendRed').inner_text())
    # Sin cobertura y la app se cierra: al abrirla con cobertura se envía
    red(pg,True);pg.wait_for_timeout(100)
    pg.click('[data-live=gf]');pg.click('.lv-pick [data-scorer="p4"]');pg.wait_for_timeout(300)
    srv_db=pg.evaluate('window.__db')
    check('(sin enviar) el servidor sigue 2-1',[d for d in srv_db['directos'] if d['partido_id']=='m1'][0]['gf']==2)
    pg.close()
    pg2=page(ctx,srv_db,'window.__autoSes=true;')
    pg2.goto(URL);pg2.wait_for_selector('#app:not(.hidden)');wait(pg2,'m1',"d.gf===3");pg2.wait_for_timeout(500)
    check('al abrir la app otra vez se envía lo que quedó pendiente',DIR(pg2,'m1','d.gf===3') and GOL(pg2,'m1','p4')==1)
    check('y vuelve al directo con todo',vis(pg2,'.lv-board') and sc(pg2)=='3-1',sc(pg2) if vis(pg2,'.lv-score') else '')
    check('ya no queda nada pendiente',PEND(pg2)=={})
    srv_db=pg2.evaluate('window.__db')
    pg2.close()
    # Abrir la app SIN cobertura: usa la copia del móvil y se puede llevar el Directo
    pg3=page(ctx,srv_db,'window.__autoSes=true;window.__red=true;')
    pg3.goto(URL);pg3.wait_for_selector('.lv-board',timeout=6000)
    check('sin cobertura la app abre el directo con la copia del móvil',sc(pg3)=='3-1',sc(pg3))
    check('y avisa de que no hay conexión','Sin conexión' in pg3.locator('#pendRed').inner_text())
    pg3.click('[data-live=gc]');pg3.wait_for_timeout(300)
    check('se puede apuntar',sc(pg3)=='3-2')
    pg3.click('[data-live=close]');pg3.wait_for_timeout(200)
    check('fuera del Directo se recuerda lo pendiente',vis(pg3,'#pendAviso') and 'pendiente' in pg3.locator('#pendAviso').inner_text())
    # Directo nuevo sin cobertura (otro partido): se crea en el móvil con el reloj en marcha
    pg3.click('[data-tab=partidos]');pg3.click('[data-action=live][data-id=m2]');pg3.wait_for_selector('.lv-board')
    pg3.click('[data-live=start]');pg3.wait_for_timeout(200)
    pg3.click('[data-live=gf]');pg3.click('.lv-pick [data-scorer="p1"]');pg3.wait_for_timeout(1500)
    check('el directo nuevo aún no está en el servidor',DIR(pg3,'m2','!d'))
    red(pg3,False);wait(pg3,'m2',"d&&d.gf===1");wait(pg3,'m1',"d.gc===2");pg3.wait_for_timeout(600)
    check('al volver la cobertura se crea el directo nuevo con su gol',DIR(pg3,'m2',"d.estado==='1T'&&d.gf===1&&d.eventos.length===1") and GOL(pg3,'m2','p1')==1)
    ac=DIR(pg3,'m2','Number(d.acum_ms)||0')
    check('el reloj no pierde el tiempo jugado sin cobertura',ac>=1200,ac)
    check('y el gol del otro partido también',DIR(pg3,'m1','d.gc===2'))
    check('no queda nada pendiente',PEND(pg3)=={} and not vis(pg3,'#pendAviso'))
    # Cerrar sesión con cambios sin enviar: lo pregunta
    if vis(pg3,'[data-lvloc-no]'):pg3.click('[data-lvloc-no]')
    red(pg3,True);pg3.click('[data-tab=partidos]');pg3.click('[data-action=live][data-id=m2]');pg3.wait_for_selector('.lv-board')
    pg3.click('[data-live=gc]');pg3.wait_for_timeout(300)
    msgs=[]
    pg3.evaluate("window.__conf=[];window.confirm=(m)=>{window.__conf.push(m);return false}")
    pg3.evaluate("document.querySelector('#logout').click()");pg3.wait_for_timeout(300);msgs=pg3.evaluate('window.__conf')
    check('al cerrar sesión con cambios sin enviar avisa',any('sin enviar' in (m or '') for m in msgs),msgs)
    check('y si dices que no, no se cierra',pg3.locator('#login').is_hidden())
    b.close()
print('PASS' if all(res) and not errs else 'FAIL',sum(res),'/',len(res),errs)
if errs:print('\n'.join('FALLA consola: '+e for e in errs))
sys.exit(0 if all(res) and not errs else 1)
