# v11.116 «📍 Seguir a un jugador» en el vídeo: se marcan las 4 esquinas del campo, se toca al jugador
# y la app lo sigue sola con el vídeo; sale su mapa de calor y se guarda en el partido (e.seg).
# Vídeo de prueba sintético (tests/seguir-video.webm, hecho con tests/seguir_crear_video.py): campo de F7
# visto desde la banda con el móvil fijo; tests/seguir-video.json trae dónde está de verdad el jugador.
import sys,os,math;sys.path.insert(0,os.path.dirname(os.path.abspath(__file__)))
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
PART=[{'id':f'p{i}','minutes':40,'goals':0,'starter':i<7} for i in range(8)]
def seed(plan='gratis'):
    return {'futbol_personal_jugadores':J,'futbol_personal_partidos':[{'id':'m1','owner_id':'u1','modalidad':'7','fecha':'2026-11-08','rival':'Los Pinos','participaciones':json.dumps(PART),'alineacion':json.dumps({'formation':'2-3-1','slots':{str(i):f'p{i}' for i in range(7)}}),'created_at':''}],'perfiles':[{'id':'u1','plan':plan}]}
class H(http.server.SimpleHTTPRequestHandler):
    def log_message(self,*a):pass
srv=http.server.ThreadingHTTPServer(('127.0.0.1',8897),functools.partial(H,directory=APP));threading.Thread(target=srv.serve_forever,daemon=True).start()
URL='http://127.0.0.1:8897/index.html'
VID=os.path.join(TESTS,'seguir-video.webm');V=json.load(open(os.path.join(TESTS,'seguir-video.json')))
res=[];errs=[]
SHOT=os.environ.get('SHOT')  # carpeta: guarda capturas para la guía y el dossier
def foto(pg,n):
    if SHOT:pg.screenshot(path=os.path.join(SHOT,n+'.png'))
def check(n,c,x=''):res.append(bool(c));print(('OK   ' if c else 'FALLA'),n,x)
def page(b,sd):
    ctx=b.new_context(viewport={'width':390,'height':844},service_workers='block',device_scale_factor=2 if SHOT else 1)
    pg=ctx.new_page()
    pg.on('pageerror',lambda e:errs.append('PAGEERR '+str(e)))
    pg.on('dialog',lambda d:d.accept())
    pg.route('**/supabase.js',lambda r:r.fulfill(content_type='application/javascript',body=FAKE))
    pg.add_init_script('window.__seed='+json.dumps(sd)+';')
    pg.add_init_script("try{localStorage.setItem('mf_version_abierta','99');localStorage.setItem('mf_tut_visto','1');localStorage.setItem('mf_novedades_visto','99')}catch(e){}")
    pg.goto(URL);pg.fill('input[name=email]','ana@x.es');pg.fill('input[name=password]','secreto12');pg.click('[data-auth=login]');pg.wait_for_selector('#app:not(.hidden)');pg.wait_for_timeout(600)
    while pg.locator('#info').is_visible():
        pg.click('#closeInfo');pg.wait_for_timeout(200)
    return pg
S=lambda pg,js:pg.evaluate("(()=>{let s=window.__mfSeg();return "+js+"})()")
def pant(pg,x,y):
    """px del vídeo (640 de ancho) → px de la pantalla"""
    b=S(pg,"[s.box,s.ph,document.getElementById('segC').getBoundingClientRect().left,document.getElementById('segC').getBoundingClientRect().top]")
    bx,ph,l,t=b
    return l+bx[0]+x/640*bx[2],t+bx[1]+y/ph*bx[3]
def verdad(t):
    L=V['verdad'];i=min(range(len(L)),key=lambda k:abs(L[k]['t']-t));return L[i]
def toca_jugador(pg):
    t=S(pg,'s.v.currentTime');z=verdad(t)
    x,y=pant(pg,z['x'],z['y']-z['h']/2);pg.mouse.click(x,y)
def espera(pg,js,ms=8000):
    t=time.time()
    while time.time()-t<ms/1000:
        if pg.evaluate("(()=>"+js+")()"):return True
        pg.wait_for_timeout(100)
    return False
def abre(pg):
    pg.click('#acct');pg.click('#info [data-info=videos]');pg.wait_for_selector('#infoBody [data-seg-elige]')
    with pg.expect_file_chooser() as fc:pg.click('#infoBody [data-seg-elige]')
    fc.value.set_files(VID)
    espera(pg,"!!(window.__mfSeg()&&window.__mfSeg().box&&window.__mfSeg().v.readyState>=2)")
    pg.wait_for_timeout(400)
with sync_playwright() as p:
    b=p.chromium.launch(args=['--autoplay-policy=no-user-gesture-required'])
    pg=page(b,seed())
    pg.click('#acct');pg.click('#info [data-info=videos]');pg.wait_for_selector('#infoBody [data-seg-elige]')
    check('«Mis vídeos» explica «📍 Seguir a un jugador» y deja usar un vídeo del móvil','Seguir a un jugador' in pg.locator('#infoBody').inner_text() and pg.locator('#infoBody [data-seg-elige]').count()==1)
    pg.click('#closeInfo')
    abre(pg)
    check('se abre la pantalla de seguir, tapando «Mis vídeos»',pg.locator('#segHost').is_visible() and pg.locator('#info').is_hidden())
    check('paso 1: marcar el campo',S(pg,'s.paso')=='campo' and '1. Marca el campo' in pg.locator('#segPie').inner_text())
    # Arrastra las 4 esquinas a su sitio (2 quedan fuera de la imagen)
    for i,(ex,ey) in enumerate(V['esq']):
        q=S(pg,'s.q[%d]'%i);x0,y0=pant(pg,q[0]*640,q[1]*S(pg,'s.ph'));x1,y1=pant(pg,ex,ey)
        pg.mouse.move(x0,y0);pg.mouse.down();pg.mouse.move((x0+x1)/2,(y0+y1)/2,steps=3);pg.mouse.move(x1,y1,steps=3);pg.mouse.up()
    q=S(pg,'s.q');ok=all(abs(q[i][0]*640-V['esq'][i][0])<4 and abs(q[i][1]*360-V['esq'][i][1])<4 for i in range(4))
    check('las 4 esquinas se arrastran (también fuera de la imagen)',ok,q)
    check('se guardan para la próxima vez',pg.evaluate("JSON.parse(localStorage.getItem('mf_seg_campo')).q.length")==4)
    # Comprueba la homografía con el centro del campo (32,5 x 22,5 m)
    c=S(pg,'(()=>{let h=s.H,X=[320,0],p=null;return [h[0],h[8]]})()')
    foto(pg,'1-marcar-campo')
    pg.click('[data-seg=campo-ok]');pg.wait_for_timeout(300)
    check('paso 2: elegir partido y jugador',S(pg,'s.paso')=='jugador' and pg.locator('[data-seg-mid]').input_value()=='m1')
    check('salen los convocados con su dorsal',pg.locator('[data-seg-pid] option').count()==8 and '7 · Iker' in pg.locator('[data-seg-pid]').inner_text())
    pg.select_option('[data-seg-pid]','p6');pg.wait_for_timeout(200)
    check('«Seguirlo» espera a que lo toques',pg.locator('[data-seg=empieza]').is_disabled())
    # Se busca un momento en que se le vea solo (como dice la pantalla)
    S(pg,'(s.v.currentTime=2,0)');pg.wait_for_timeout(500)
    toca_jugador(pg);pg.wait_for_timeout(200)
    check('al tocarlo sale el punto con su dorsal y «Seguirlo» se activa',S(pg,'!!(s.pos&&s.T)') and pg.locator('[data-seg=empieza]').is_enabled())
    foto(pg,'2-tocar-jugador')
    pg.click('[data-seg=empieza]')
    pg.wait_for_timeout(3500);foto(pg,'3-siguiendo')
    perd=0;t0=time.time()
    while time.time()-t0<60:
        pg.wait_for_timeout(250)
        st=S(pg,'[s.paso,s.corre,!!s.perdido]')
        if st[0]=='fin':break
        if not st[1] and st[2]:
            perd+=1;toca_jugador(pg);pg.wait_for_timeout(150)
            if perd>8:break
    check('sigue al jugador hasta el final del vídeo',S(pg,'s.paso')=='fin',S(pg,'s.paso'))
    check('casi sin pedir ayuda (≤ 2 veces «No le encuentro»)',perd<=2,perd)
    pts=S(pg,'s.pts')
    err=[]
    for x,y,t in pts:
        z=verdad(t);err.append(math.hypot((x-z['X']/65*100)*0.65,(y-z['Y']/45*100)*0.45))
    err.sort()
    med=err[len(err)//2] if err else 99;p90=err[int(len(err)*0.9)] if err else 99
    check('posiciones con poco error (mediana < 2 m)',med<2,'mediana %.2f m'%med)
    check('y el 90 %% de ellas a menos de 4 m',p90<4,'p90 %.2f m'%p90)
    seg=S(pg,'s.pts.length?s.pts[s.pts.length-1][2]-s.pts[0][2]:0')
    check('cubre casi todo el vídeo',seg>13,seg)
    fin=pg.locator('#segPie').inner_text()
    check('al final, su mapa de calor y las zonas',pg.locator('#segPie svg.mc').count()==1 and all(w in fin for w in ('Defensa','Medio','Ataque','Recorrido aprox.')),fin[:200])
    foto(pg,'4-mapa')
    pg.locator('#segPie').evaluate('e=>e.scrollTop=e.scrollHeight');foto(pg,'5-zonas')
    check('dice cuánto queda del plan gratuito','Plan gratuito' in fin)
    pg.click('[data-seg=guarda-cambia]');pg.wait_for_timeout(400)
    P=pg.evaluate("JSON.parse(window.__db.futbol_personal_partidos[0].participaciones)")
    e=[x for x in P if x['id']=='p6'][0]
    check('se guarda en el partido, en su convocado (seg)',len(e.get('seg',[]))==len(pts) and all(len(z)==3 for z in e['seg']))
    check('sin tocar sus estadísticas ni sus marcas',not e.get('loc') and not e.get('st') and e['minutes']==40)
    check('aviso de guardado','guardado' in pg.locator('#message').inner_text().lower())
    check('ya guardado: ofrece añadir otra parte o sustituir',pg.locator('[data-seg=guarda-suma]').count()==1 and pg.locator('[data-seg=guarda-cambia]').count()==1)
    pg.click('[data-seg=guarda-suma]');pg.wait_for_timeout(300)
    P=pg.evaluate("JSON.parse(window.__db.futbol_personal_partidos[0].participaciones)")
    check('«Añadir» suma (mismo jugador y partido no gasta otro)',len([x for x in P if x['id']=='p6'][0]['seg'])==2*len(pts) and pg.locator('#info').is_hidden())
    # Plan gratuito: 1 jugador al mes
    S(pg,"(s.pid='p1',s.pts=[[50,50,1],[52,50,1.2]],0)")
    pg.click('[data-seg=seguir-mas]');pg.click('[data-seg=fin]');pg.wait_for_timeout(200)
    pg.click('[data-seg=guarda-cambia]');pg.wait_for_timeout(300)
    check('plan gratuito: otro jugador pide Pro (aviso por encima)',pg.locator('#info').is_visible() and 'seguimiento en el vídeo' in pg.locator('#infoBody').inner_text())
    P=pg.evaluate("JSON.parse(window.__db.futbol_personal_partidos[0].participaciones)")
    check('y no se guarda',not [x for x in P if x['id']=='p1'][0].get('seg'))
    pg.click('#closeInfo');pg.click('[data-seg=cerrar]');pg.wait_for_timeout(400)
    check('al cerrar vuelve a «Mis vídeos»',pg.locator('#segHost').count()==0 and pg.locator('#infoTitle').text_content()=='🎥 Mis vídeos')
    pg.click('#closeInfo')
    # Ficha del jugador
    pg.click('[data-tab=resumen]');pg.wait_for_timeout(300)
    pg.evaluate("(()=>{let b=[...document.querySelectorAll('[data-ficha]')].find(x=>x.dataset.ficha==='p6');b&&b.click()})()");pg.wait_for_timeout(400)
    fi=pg.locator('#infoBody').text_content()
    check('la ficha enseña «Dónde se mueve (seguido en el vídeo)»','Dónde se mueve' in fi and pg.locator('#infoBody .sgj-mapa svg.mc').count()==1,fi[:120])
    if SHOT:pg.locator('#infoBody .sgj-mapa').scroll_into_view_if_needed();pg.wait_for_timeout(200);foto(pg,'6-ficha')
    pg.click('#closeInfo')
    # Editar el partido no borra el seguimiento
    pg.click('[data-tab=partidos]');pg.click('[data-action=edit-match][data-id=m1]');pg.wait_for_selector('.md-loc');pg.click('[data-action=save]');pg.wait_for_selector('.mrow')
    P=pg.evaluate("JSON.parse(window.__db.futbol_personal_partidos[0].participaciones)")
    check('guardar «Editar partido» lo mantiene',len([x for x in P if x['id']=='p6'][0].get('seg',[]))==2*len(pts))
    # Guía de uso
    pg.click('#acct');pg.click('#info [data-info=ayuda]');pg.wait_for_timeout(300)
    check('la Guía de uso lo explica','Seguir a un jugador' in pg.locator('#infoBody').text_content())
    check('sin errores en la página',not errs,errs[:3])
    b.close()
print('\nRESULTADO:',sum(res),'/',len(res),'TODO CORRECTO' if all(res) else 'HAY FALLOS')
sys.exit(0 if all(res) else 1)
