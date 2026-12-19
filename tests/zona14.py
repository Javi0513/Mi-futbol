# Zona 14 (v11.115)
import sys,os;sys.path.insert(0,os.path.dirname(os.path.abspath(__file__)))
from paths import *
import http.server,threading,functools,json,time
from playwright.sync_api import sync_playwright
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
J=[{'id':f'p{i}','owner_id':'u1','modalidad':'7','nombre':n,'dorsal':i+1,'foto':'','created_at':''} for i,n in enumerate(['Hugo','Leo','Mario','Pablo','Dani','Álex','Iker','Nico'])]
PART=[{'id':f'p{i}','minutes':0,'goals':0,'starter':i<7} for i in range(8)]
def seed(plan='gratis',mod='7'):
    jj=[dict(j,modalidad=mod) for j in J]
    return {'futbol_personal_jugadores':jj,'futbol_personal_partidos':[{'id':'m1','owner_id':'u1','modalidad':mod,'fecha':'2026-11-08','rival':'Los Pinos','participaciones':json.dumps(PART),'alineacion':json.dumps({'formation':'2-3-1','slots':{str(i):f'p{i}' for i in range(7)}}),'created_at':''}],'perfiles':[{'id':'u1','plan':plan}]}
class H(http.server.SimpleHTTPRequestHandler):
    def log_message(self,*a):pass
srv=http.server.ThreadingHTTPServer(('127.0.0.1',8897),functools.partial(H,directory=APP));threading.Thread(target=srv.serve_forever,daemon=True).start()
URL='http://127.0.0.1:8897/index.html'
res=[];errs=[]
def check(n,c,x=''):res.append(bool(c));print(('OK   ' if c else 'FALLA'),n,x)
def page(b,sd,extra=''):
    ctx=b.new_context(viewport={'width':390,'height':844},service_workers='block',accept_downloads=True,device_scale_factor=2)
    pg=ctx.new_page()
    pg.on('pageerror',lambda e:errs.append('PAGEERR '+str(e)));pg.on('console',lambda m:errs.append(m.text) if m.type=='error' else None)
    pg.on('dialog',lambda d:d.accept())
    pg.route('**/supabase.js',lambda r:r.fulfill(content_type='application/javascript',body=FAKE))
    pg.add_init_script('window.__seed='+json.dumps(sd)+';'+extra)
    pg.add_init_script("try{localStorage.setItem('mf_version_abierta','99');localStorage.setItem('mf_tut_visto','1');localStorage.setItem('mf_novedades_visto','99')}catch(e){}")
    pg.goto(URL);pg.fill('input[name=email]','ana@x.es');pg.fill('input[name=password]','secreto12');pg.click('[data-auth=login]');pg.wait_for_selector('#app:not(.hidden)');pg.wait_for_timeout(600)
    while pg.locator('#info').is_visible():
        pg.click('#closeInfo');pg.wait_for_timeout(200)
    return pg

# Zona 14 (v11.115): recuadro amarillo delante del área rival en los mapas, bloque «Zona 14»
# con acciones, tiros y goles de ahí, quién más la pisa, filtro, Excel y texto de WhatsApp.
LOCS={'p3':[['gol',70,50,10],['tp',75,45,12],['tf',90,50,20],['rob',30,20,5]],'p1':[['rob',65,40,3],['asi',72,60,15]],'p2':[['per',50,50,7]]}
def seedz(mod='7'):
    s=seed('gratis',mod)
    P=[dict(x) for x in PART]
    for x in P:
        if x['id'] in LOCS:x['loc']=LOCS[x['id']]
    P[3]['goals']=1;P[3]['st']={'tp':1,'tf':1,'rob':1};P[1]['st']={'rob':1,'asi':1};P[2]['st']={'per':1}
    s['futbol_personal_partidos'][0]['participaciones']=json.dumps(P)
    s['futbol_personal_partidos'][0]['alineacion']=json.dumps({'formation':'2-3-1','slots':{str(i):f'p{i}' for i in range(7)},'resultado':{'gf':1,'gc':0}})
    return s
with sync_playwright() as p:
    b=p.chromium.launch()
    pg=page(b,seedz())
    pg.click('[data-tab=partidos]');pg.click('[data-rs=m1]');pg.wait_for_selector('#info:not(.hidden)')
    body=pg.inner_text('#infoBody')
    check('el resumen tiene el apartado «Zona 14»','ZONA 14' in body.upper())
    check('el mapa de calor dibuja la zona 14 con su «14»',pg.locator('#infoBody #mapaHeat .cp-z14').count()==1 and pg.locator('#infoBody #mapaHeat .cp-z14t').text_content()=='14')
    check('el campograma también la dibuja',pg.locator('#infoBody svg.cg .cp-z14').count()==1)
    r=pg.evaluate("(()=>{let e=document.querySelector('#infoBody #mapaHeat .cp-z14');return [+e.getAttribute('x'),+e.getAttribute('width'),+e.getAttribute('y'),+e.getAttribute('height')]})()")
    check('fútbol 7: delante del área (52 m) y en el carril central',abs(r[0]+r[1]-52)<0.1 and abs(r[1]-65/6)<0.1 and abs(r[2]-15)<0.1 and abs(r[3]-15)<0.1,r)
    n=[pg.locator('#infoBody .z14-n b').nth(i).inner_text() for i in range(3)]
    check('4 acciones, 2 tiros y 1 gol en la zona 14',n==['4','2','1'],n)
    check('porcentajes: 57 % de las marcadas, 67 % de los tiros, 100 % de los goles',all(t in body for t in ('57 % de las marcadas','67 % de los tiros','100 % de los goles')),body)
    j=pg.inner_text('#infoBody .z14-j')
    check('quién más la pisa: Leo y Pablo con 2, sin Mario','Leo: 2' in j and 'Pablo: 2' in j and 'Mario' not in j,j)
    pg.click('#infoBody [data-mapk=z14]')
    check('botón «Zona 14»: el mapa enseña solo esas 4',pg.locator('#infoBody #mapaHeat svg.mc[data-n="4"]').count()==1 and pg.locator('#infoBody [data-mapk=z14].on').count()==1)
    pg.set_viewport_size({'width':390,'height':3200});pg.wait_for_timeout(300)
    pg.locator('#infoBody').screenshot(path=os.path.join(OUT,'zona14-resumen-partido.png'))
    pg.set_viewport_size({'width':390,'height':844});pg.wait_for_timeout(200)
    # Resumen de Pablo: texto de WhatsApp
    pg.click('#infoBody [data-rj="m1|p3"]');pg.wait_for_timeout(400)
    import urllib.parse
    t=urllib.parse.unquote(pg.get_attribute('#infoBody a[data-rjx=wa]','href'))
    check('el resumen del jugador para WhatsApp dice sus acciones en la zona 14','Zona 14 (delante del área rival): 2 acciones' in t,t[-200:])
    pg.click('#closeInfo')
    # Ficha de Pablo
    pg.click('[data-tab=plantilla]');pg.click('[data-pid=p3] .info');pg.wait_for_selector('#info:not(.hidden)')
    body=pg.inner_text('#infoBody')
    n=[pg.locator('#infoBody .z14-n b').nth(i).inner_text() for i in range(3)]
    check('ficha de Pablo: 2 acciones (50 %), 2 tiros, 1 gol',n==['2','2','1'] and '50 % de las marcadas' in body,n)
    check('en la ficha no sale «quién más la pisa»',pg.locator('#infoBody .z14-j').count()==0)
    # Excel: columna «Zona 14»
    with pg.expect_download() as dl: pg.click('#infoBody [data-xl]')
    f=os.path.join(OUT,'zona14.xlsx');dl.value.save_as(f)
    import openpyxl
    rows=list(openpyxl.load_workbook(f)['Mapa'].values)
    check('hoja «Mapa» con la columna «Zona 14»',rows[0][15]=='Zona 14',rows[0])
    si=sorted((r[7],r[5]) for r in rows[1:] if r[15]=='Sí')
    check('marca Sí justo las 4 acciones de la zona 14',si==[('Leo','Asistencia'),('Leo','Robo'),('Pablo','Gol'),('Pablo','Tiro a puerta')] and sum(1 for r in rows[1:] if r[15]=='No')==3,si)
    pg.click('#closeInfo')
    # Guía de uso y novedades
    pg.click('#acct');pg.click('#info [data-info=ayuda]');pg.wait_for_timeout(300)
    check('la guía explica la zona 14','espacio central justo delante del área del rival' in pg.text_content('#infoBody'))
    pg.context.close()
    VER=json.load(open(os.path.join(APP,'version.json'),encoding='utf-8'))
    check('novedad de la zona 14 para todos',any(x['v']=='11.115' and 'Zona 14' in x['texto'] and x['texto'].startswith('✅ PARA TODOS') for x in VER['novedades']))
    # Fútbol 11 y sala: también delante del área
    for mod,w,ar in (('11',105,16.5),('fs',40,6)):
        pg=page(b,seedz(mod))
        pg.click(f'[data-mode="{mod}"]');pg.wait_for_timeout(200)
        pg.click('[data-tab=partidos]');pg.click('[data-rs=m1]');pg.wait_for_selector('#info:not(.hidden)')
        r=pg.evaluate("(()=>{let e=document.querySelector('#infoBody #mapaHeat .cp-z14');return e?[+e.getAttribute('x'),+e.getAttribute('width')]:null})()")
        check(f'modalidad {mod}: zona 14 acaba en el borde del área',r and abs(r[0]+r[1]-(w-ar))<0.1 and abs(r[1]-w/6)<0.1,r)
        pg.context.close()
    b.close()
print('PASS' if all(res) and not errs else 'FAIL',sum(res),'/',len(res),errs)
if errs:print('\n'.join('FALLA consola: '+e for e in errs))
sys.exit(0 if all(res) and not errs else 1)
