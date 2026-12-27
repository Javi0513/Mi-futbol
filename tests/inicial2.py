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
P=[{'id':f'p{i}','owner_id':'u1','modalidad':'7','nombre':f'J{i}','foto':'','created_at':''} for i in range(8)]
PART=[{'id':f'p{i}','nombre':f'J{i}','minutes':0,'goals':0,'starter':i<7} for i in range(8)]
SEED={'futbol_personal_jugadores':P,'futbol_personal_partidos':[{'id':'m1','owner_id':'u1','modalidad':'7','fecha':'2026-10-18','rival':'Los Pinos','participaciones':json.dumps(PART),'alineacion':'{}','created_at':''}],'perfiles':[{'id':'u1','plan':'gratis'}]}
class H(http.server.SimpleHTTPRequestHandler):
    def log_message(self,*a):pass
srv=http.server.ThreadingHTTPServer(('127.0.0.1',8892),functools.partial(H,directory=APP));threading.Thread(target=srv.serve_forever,daemon=True).start()
URL='http://127.0.0.1:8892/index.html'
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
# v11.125 (aviso de un entrenador de fútbol 7): en la 2ª parte se puede salir con otro 7 distinto del que acabó
# la 1ª. «Inicial de la 2ª parte» en el editor y minutos bien contados; los cambios de la prolongación de la
# 1ª parte (p:1, minuto > parte) ya no se cuentan después de los del descanso.
P=[{'id':f'p{i}','owner_id':'u1','modalidad':'7','nombre':f'J{i}','foto':'','created_at':''} for i in range(10)]
PART=[{'id':f'p{i}','nombre':f'J{i}','minutes':0,'goals':0,'starter':i<7} for i in range(10)]
SL={str(i):f'p{i}' for i in range(7)}
A1={'formation':'2-3-1','slots':SL,'parte':30,'cambios':[{'id':'c1','m':10,'sale':'p6','entra':'p7'},{'id':'c2','m':45,'sale':'p9','entra':'p5'}]}
A2={'formation':'2-3-1','slots':SL,'parte':30,'cambios':[{'id':'d1','m':30,'sale':'p7','entra':'p8','ds':1,'p':2,'lv':1},{'id':'d2','m':32,'sale':'p6','entra':'p7','p':1,'lv':1}]}
mk=lambda i,al:{'id':i,'owner_id':'u1','modalidad':'7','fecha':'2026-12-20','rival':'Rival '+i,'participaciones':json.dumps(PART),'alineacion':json.dumps(al),'created_at':''}
SEED={'futbol_personal_jugadores':P,'futbol_personal_partidos':[mk('m1',A1),mk('m2',A2)],'perfiles':[{'id':'u1','plan':'gratis'}]}
MIN=lambda pg:{f'p{i}':pg.input_value(f'[data-field=minutes][data-id=p{i}]') for i in range(10)}
with sync_playwright() as p:
    b=p.chromium.launch()
    pg=page(b,SEED);login(pg)
    pg.click('[data-tab=partidos]');pg.click('[data-action=edit-match][data-id=m1]');pg.wait_for_selector('.mdata')
    check('sale «Inicial de la 2ª parte» con todos los convocados',pg.locator('#ini2T').count()==1 and pg.locator('[data-ini2]:not([data-ini2=__no])').count()==10)
    check('sin marcar avisa de que se usan los que acabaron la 1ª','Sin marcar' in pg.inner_text('[data-ini2n]'))
    for i in (0,1,2,3,4,8):pg.click(f'[data-ini2=p{i}]')
    check('cuenta los marcados y avisa si faltan','6 de 7' in pg.inner_text('[data-ini2n]') and 'faltan 1' in pg.inner_text('[data-ini2n]'),pg.inner_text('[data-ini2n]'))
    pg.locator('[data-mdcalc]').first.click();pg.wait_for_timeout(200)
    check('al calcular con 6 avisa de que deberían ser 7','deberían ser 7' in pg.inner_text('body'))
    pg.click('[data-ini2=p9]')
    check('7 de 7 ✓','7 de 7' in pg.inner_text('[data-ini2n]') and pg.locator('[data-ini2=p9].selected').count()==1)
    pg.locator('[data-mdcalc]').first.click();pg.wait_for_timeout(200)
    m=MIN(pg)
    check('minutos con otro 7 en la 2ª parte',m=={'p0':'60','p1':'60','p2':'60','p3':'60','p4':'60','p5':'45','p6':'10','p7':'20','p8':'30','p9':'15'},m)
    pg.set_viewport_size({'width':390,'height':2600});pg.wait_for_timeout(200);pg.screenshot(path=OUT+'/inicial2_editor.png');pg.set_viewport_size({'width':390,'height':844})
    pg.click('[data-action=save]');pg.wait_for_selector('.mrow')
    al=pg.evaluate("JSON.parse(window.__db.futbol_personal_partidos.find(x=>x.id==='m1').alineacion)")
    pa=pg.evaluate("Object.fromEntries(JSON.parse(window.__db.futbol_personal_partidos.find(x=>x.id==='m1').participaciones).map(x=>[x.id,x.minutes]))")
    check('se guarda el inicial de la 2ª parte',sorted(al.get('ini2',[]))==['p0','p1','p2','p3','p4','p8','p9'],al.get('ini2'))
    check('y los minutos',pa['p5']==45 and pa['p8']==30 and pa['p7']==20,pa)
    pg.click('[data-action=edit-match][data-id=m1]');pg.wait_for_selector('.mdata')
    check('al volver a editar sigue marcado',pg.locator('[data-ini2].selected').count()==7)
    pg.click('[data-ini2=__no]')
    check('«Quitar el inicial de la 2ª parte» lo deja sin marcar',pg.locator('[data-ini2].selected').count()==0 and 'Sin marcar' in pg.inner_text('[data-ini2n]'))
    pg.click('[data-action=save]');pg.wait_for_selector('.mrow')
    al=pg.evaluate("JSON.parse(window.__db.futbol_personal_partidos.find(x=>x.id==='m1').alineacion)")
    check('quitado no queda guardado','ini2' not in al,al)
    # Cambio en la prolongación de la 1ª parte (minuto 32 de 30) y cambio del descanso (minuto 30)
    pg.click('[data-action=edit-match][data-id=m2]');pg.wait_for_selector('.mdata')
    pg.locator('[data-mdcalc]').first.click();pg.wait_for_timeout(200)
    m=MIN(pg)
    check('la prolongación de la 1ª va antes que el descanso',m['p6']=='30' and m['p7']=='0' and m['p8']=='30' and m['p0']=='60',m)
    check('nunca más de 7 en el campo (suma 420)',sum(int(v) for v in m.values())==420,m)
    b.close()
print('PASS' if all(res) and not errs else 'FAIL',sum(res),'/',len(res),errs)
if errs:print('\n'.join('FALLA consola: '+e for e in errs))
sys.exit(0 if all(res) and not errs else 1)
