# Jugadores individuales (v11.117; v11.118 PDF de cada partido): escuela de tecnificación. Jugadores sueltos (cada uno de su club),
# sus partidos (a mano y «Analizar en directo»), análisis, totales, PDF, WhatsApp, límite del plan gratis y papelera.
import sys,os;sys.path.insert(0,os.path.dirname(os.path.abspath(__file__)))
from paths import *
import http.server,threading,functools,json,re
from playwright.sync_api import sync_playwright
FAKE=r"""
window.__calls=[];
window.__db=window.__seed||{};
const CP=(x)=>JSON.parse(JSON.stringify(x));
window.supabase={createClient:()=>{let cb=null,session=null;
 const q=(t)=>{let F=[],op='select',payload=null,sel=false;
  const ok=(r)=>F.every(([k,c,v])=>k==='eq'?r[c]===v:k==='is'?(r[c]==null)===(v===null):v.includes(r[c]));
  const o={select(){sel=true;return o},order(){return o},eq(c,v){F.push(['eq',c,v]);return o},is(c,v){F.push(['is',c,v]);return o},in(c,v){F.push(['in',c,v]);return o},
  insert(p){op='insert';payload=p;return o},update(p){op='update';payload=p;return o},delete(){op='delete';return o},
  then(res){let out;
   if(window.__noInd&&/^ind_/.test(t))out={data:null,error:{message:'relation "public.'+t+'" does not exist',code:'42P01'}};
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
CFG="window.APP_CONFIG={supabaseUrl:'https://zsbygyahqtgxfvofplbl.supabase.co',supabaseAnonKey:'x',noTutorial:true,noInicio:true};"
class H(http.server.SimpleHTTPRequestHandler):
    def log_message(self,*a):pass
srv=http.server.ThreadingHTTPServer(('127.0.0.1',8871),functools.partial(H,directory=APP));threading.Thread(target=srv.serve_forever,daemon=True).start()
URL='http://127.0.0.1:8871/index.html'
res=[];errs=[]
def check(n,c,x=''):res.append(bool(c));print(('OK   ' if c else 'FALLA'),n,x)
def page(ctx,sd,extra=''):
    pg=ctx.new_page()
    pg.on('pageerror',lambda e:errs.append('PAGEERR '+str(e)));pg.on('console',lambda m:errs.append(m.text) if m.type=='error' and 'Failed to load resource' not in m.text else None)
    pg.on('dialog',lambda d:d.accept())
    pg.route('**/supabase.js',lambda r:r.fulfill(content_type='application/javascript',body=FAKE))
    pg.route('**/config.js',lambda r:r.fulfill(content_type='application/javascript',body=CFG))
    pg.add_init_script("if(!sessionStorage.getItem('sd')){sessionStorage.setItem('sd','1');localStorage.setItem('mf_version_abierta','99');localStorage.setItem('mf_novedades_visto','99');localStorage.setItem('mf_tut_visto','1');sessionStorage.setItem('db',JSON.stringify("+json.dumps(sd)+"))}window.__seed=JSON.parse(sessionStorage.getItem('db'));"+extra)
    return pg
def login(pg):
    pg.goto(URL);pg.fill('input[name=email]','ana@x.es');pg.fill('input[name=password]','secreto12');pg.click('[data-auth=login]');pg.wait_for_selector('#app:not(.hidden)');pg.wait_for_timeout(700)
    while pg.locator('#info').is_visible():
        pg.click('#closeInfo');pg.wait_for_timeout(200)
def db(pg,t):return pg.evaluate(f"window.__db[{json.dumps(t)}]||[]")
def guarda(pg):pg.evaluate("sessionStorage.setItem('db',JSON.stringify(window.__db))")
def view(pg):return pg.locator('#view').text_content()
def ss(pg,n):pg.screenshot(path=os.path.join(OUT,'ind-'+n+'.png'),full_page=True)
BASE={'perfiles':[{'id':'u1','plan':'gratis'}],'futbol_personal_jugadores':[{'id':'p1','owner_id':'u1','modalidad':'7','nombre':'Ana','foto':''}]}
with sync_playwright() as p:
    b=p.chromium.launch()
    ctx=b.new_context(viewport={'width':390,'height':844},service_workers='block',accept_downloads=True)
    pg=page(ctx,BASE);login(pg)
    check('la barra de equipos tiene el botón «🎯 Individuales»',pg.locator('#teams .ind-b').count()==1)
    pg.click('#teams .ind-b');pg.wait_for_timeout(400)
    t=view(pg)
    check('se abre la sección «Jugadores individuales» vacía',"Jugadores individuales" in t and 'Todavía no hay jugadores individuales' in t,t[:200])
    check('se ocultan la modalidad y los números del equipo',pg.locator('.switch.hidden').count()==1 and pg.locator('#stats.hidden').count()==1)
    check('aviso del plan gratuito (2 jugadores)','hasta 2 jugadores individuales' in t)
    ss(pg,'1-vacia')
    # Nuevo jugador
    pg.click('[data-ind=nuevo]');pg.wait_for_selector('#indJF')
    pg.fill('#indJF [name=nombre]','Lucas Espínola');pg.fill('#indJF [name=club]','Granada CF')
    pg.select_option('#indJF [name=cat]','Infantil');pg.select_option('#indJF [name=pos]','EI');pg.select_option('#indJF [name=pie]','Z')
    pg.fill('#indJF [name=obj]','Mejorar la pierna derecha y llegar más al área')
    pg.click('#indJF button.primary');pg.wait_for_timeout(400)
    J=db(pg,'ind_jugadores')
    check('se guarda el jugador con su club y datos',len(J)==1 and J[0]['nombre']=='Lucas Espínola' and J[0]['datos'].get('club')=='Granada CF' and J[0]['datos'].get('pos')=='EI' and J[0]['owner_id']=='u1',J)
    t=view(pg)
    check('se abre su ficha de análisis',"Análisis individual" in t and 'Granada CF' in t and 'Extremo izquierdo' in t and 'Zurdo' in t,t[:300])
    # Partido a mano
    pg.click('[data-ind=nuevop]');pg.wait_for_selector('#indPF')
    pg.fill('#indPF [name=fecha]','2026-12-13');pg.fill('#indPF [name=rival]','Real Jaén');pg.fill('#indPF [name=gf]','3');pg.fill('#indPF [name=gc]','1');pg.fill('#indPF [name=min]','60')
    pg.check('#indPF [name=tit]')
    for _ in range(2):pg.locator('#indPF [name=st_g]').locator('xpath=following-sibling::button').click()
    pg.fill('#indPF [name=st_per]','4');pg.fill('#indPF [name=st_pb]','18');pg.fill('#indPF [name=st_pm]','6')
    pg.fill('#indPF [name=val]','8');pg.fill('#indPF [name=fu]','Muy activo en el uno contra uno');pg.fill('#indPF [name=me]','Cerrar la diagonal al perder el balón')
    pg.click('#indPF button.primary');pg.wait_for_timeout(400)
    P=db(pg,'ind_partidos')
    check('se guarda el partido con sus datos y análisis',len(P)==1 and P[0]['jugador_id']==J[0]['id'] and P[0]['fecha']=='2026-12-13' and P[0]['datos']['st']=={'g':2,'per':4,'pb':18,'pm':6} and P[0]['datos']['min']==60 and P[0]['datos']['tit'] is True and P[0]['datos']['val']==8 and P[0]['datos']['gf']==3,P)
    t=view(pg)
    check('la ficha muestra partidos, minutos, goles y nota',re.search(r'1\s*Partidos',t) and re.search(r'60\s*Minutos',t) and re.search(r'2\s*Goles',t) and re.search(r'8\s*Nota media',t),t[:500])
    check('cada 90 minutos y porcentajes','cada 90' in t and 'Pases buenos' in t and '75%' in t,t)
    check('análisis: objetivos, lo que hizo bien y a mejorar','Objetivos' in t and 'uno contra uno' in t and 'Cerrar la diagonal' in t)
    check('evolución de la nota',pg.locator('.ind-evo > div').count()==1)
    check('el partido sale en la lista con victoria',pg.locator('[data-indp]').count()==1 and 'Victoria 3-1' in pg.locator('[data-indp]').inner_text())
    # Analizar en directo
    pg.click('[data-ind=vivo]');pg.wait_for_timeout(300)
    check('se abre «Analizar en directo» con dos relojes',pg.locator('.ind-vivo [data-indr]').count()==2 and pg.locator('.ind-bot').count()==16,pg.locator('.ind-bot').count())
    pg.click('[data-indv=run]');pg.wait_for_timeout(1300)
    pg.click('[data-indv=st][data-k=g]');pg.click('[data-indv=st][data-k=a]');pg.click('[data-indv=st][data-k=per]');pg.click('[data-indv=st][data-k=per]');pg.click('[data-indv=deshacer]')
    check('cuenta las acciones y «Deshacer» quita la última',pg.locator('[data-k=g] b').inner_text()=='1' and pg.locator('[data-k=per] b').inner_text()=='1')
    rel=pg.locator('[data-indr=el]').inner_text()
    check('el reloj del partido corre',rel!='00:00',rel)
    ss(pg,'2-directo')
    # Recargar: sigue donde estaba
    guarda(pg)
    pg.reload();pg.fill('input[name=email]','ana@x.es');pg.fill('input[name=password]','secreto12');pg.click('[data-auth=login]');pg.wait_for_selector('#app:not(.hidden)');pg.wait_for_timeout(600)
    while pg.locator('#info').is_visible():pg.click('#closeInfo');pg.wait_for_timeout(200)
    pg.click('#teams .ind-b');pg.wait_for_timeout(500)
    check('si se cierra la app, el análisis en directo sigue donde estaba',pg.locator('.ind-vivo').count()==1 and pg.locator('[data-k=g] b').inner_text()=='1' and pg.locator('[data-k=per] b').inner_text()=='1')
    pg.click('[data-indv=campo]');pg.wait_for_timeout(200)
    check('«Sale del campo» para el reloj de sus minutos','En el banquillo' in view(pg))
    pg.click('[data-indv=fin]');pg.wait_for_selector('#indPF')
    check('al terminar, el formulario viene relleno con lo apuntado',pg.input_value('#indPF [name=st_g]')=='1' and pg.input_value('#indPF [name=st_a]')=='1' and pg.input_value('#indPF [name=st_per]')=='1')
    pg.fill('#indPF [name=rival]','CD Maracena');pg.fill('#indPF [name=fecha]','2026-12-20');pg.fill('#indPF [name=min]','45');pg.fill('#indPF [name=val]','6.5')
    pg.click('#indPF button.primary');pg.wait_for_timeout(400)
    P=db(pg,'ind_partidos')
    check('se guarda el partido analizado en directo',len(P)==2 and any(x['datos'].get('rival')=='CD Maracena' and x['datos']['st']=={'g':1,'a':1,'per':1} and x['datos']['val']==6.5 for x in P),P)
    check('el análisis en directo se cierra',pg.locator('.ind-vivo').count()==0 and pg.evaluate("localStorage.getItem('mf_ind_vivo:u1')") is None)
    t=view(pg)
    check('los totales suman los dos partidos',re.search(r'3\s*Goles',t) and re.search(r'1\s*Asistencias',t) and re.search(r'105\s*Minutos',t) and '7,3' in t,t[:400])
    ss(pg,'3-ficha')
    # Ver un partido
    pg.locator('[data-indpver]').first.click();pg.wait_for_timeout(200)
    check('se puede ver cada partido',pg.locator('#info').is_visible() and 'CD Maracena' in pg.locator('#infoTitle').text_content())
    # v11.118: PDF de un partido (desde el partido y desde su fila)
    check('el partido tiene «PDF de este partido»',pg.locator('#infoBody [data-ind=pdfp]').count()==1)
    with pg.expect_download(timeout=20000) as dl: pg.click('#infoBody [data-ind=pdfp]')
    f=os.path.join(OUT,'ind-partido.pdf');dl.value.save_as(f);raw=open(f,'rb').read()
    info=pg.evaluate('window.__indPdfP')
    check('PDF del partido válido (1 hoja, nombre con jugador, rival y fecha)',raw.startswith(b'%PDF-1.4') and info['paginas']==1 and dl.value.suggested_filename=='partido-lucas-espinola-vs-cd-maracena-2026-12-20.pdf',(info,dl.value.suggested_filename))
    try:
        from pypdf import PdfReader
        r=PdfReader(f);check('pypdf abre el PDF del partido',len(r.pages)==1 and 'CD Maracena' in (r.metadata or {}).get('/Title',''))
    except ImportError:check('pypdf',True)
    pg.click('#closeInfo')
    check('cada fila de partido tiene su botón de PDF',pg.locator('.mrow [data-ind=pdfp]').count()==2)
    with pg.expect_download(timeout=20000) as dl: pg.locator('.mrow [data-ind=pdfp]').last.click()
    check('PDF desde la fila del partido',dl.value.suggested_filename.startswith('partido-lucas-espinola-'),dl.value.suggested_filename)
    # Análisis muy largo: pasa a una segunda hoja
    pid=pg.evaluate("(()=>{let p=window.__ind().P[0];p.datos=Object.assign({},p.datos,{fu:'Muy bien colocado. '.repeat(60),me:'Tiene que mejorar la pierna izquierda. '.repeat(40),no:'Nota. '.repeat(80)});return p.id})()")
    with pg.expect_download(timeout=20000) as dl: pg.locator(f'.mrow [data-ind=pdfp][data-id="{pid}"]').click()
    check('si el análisis es largo, va en una segunda hoja',pg.evaluate('window.__indPdfP.paginas')==2)
    # WhatsApp
    pg.click('[data-ind=wa]');pg.wait_for_timeout(200)
    tx=pg.locator('#infoBody pre').inner_text()
    check('resumen por WhatsApp con sus números',"Lucas Espínola" in tx and '3 goles' in tx and 'CD Maracena' in tx and pg.locator('#infoBody a[href^="https://wa.me/?text="]').count()==1,tx)
    pg.click('#closeInfo')
    # PDF
    with pg.expect_download(timeout=20000) as dl: pg.click('[data-ind=pdf]')
    f=os.path.join(OUT,'ind-analisis.pdf');dl.value.save_as(f);raw=open(f,'rb').read()
    info=pg.evaluate('window.__indPdf')
    check('informe en PDF válido con resumen, partidos y análisis (3 páginas)',raw.startswith(b'%PDF-1.4') and info['paginas']==3 and re.match(r'analisis-lucas-espinola-\d{4}-\d\d-\d\d\.pdf$',dl.value.suggested_filename),(info,dl.value.suggested_filename))
    try:
        from pypdf import PdfReader
        r=PdfReader(f);check('pypdf lo abre (A4, título)',len(r.pages)==3 and (r.metadata or {}).get('/Title','').startswith('Análisis individual'))
    except ImportError:check('pypdf',True)
    # Editar un partido
    pg.locator('[data-ind=editp]').first.click();pg.wait_for_selector('#indPF')
    pg.fill('#indPF [name=val]','7');pg.click('#indPF button.primary');pg.wait_for_timeout(300)
    check('se edita un partido',sorted(x['datos'].get('val') for x in db(pg,'ind_partidos'))==[7,8])
    # Límite del plan gratuito
    pg.click('[data-ind=lista]');pg.wait_for_timeout(200)
    pg.click('[data-ind=nuevo]');pg.fill('#indJF [name=nombre]','Mario');pg.click('#indJF button.primary');pg.wait_for_timeout(400)
    check('al llegar al tope sale «Has usado 2/2»','2/2 jugadores individuales' in pg.locator('#message').inner_text())
    pg.click('[data-ind=lista]');pg.wait_for_timeout(200)
    check('la lista tiene 2 jugadores (2 / 2)',pg.locator('[data-indj]').count()==2 and '2 / 2 jugadores' in view(pg))
    pg.click('[data-ind=nuevo]');pg.wait_for_timeout(300)
    check('el tercero pide el plan Pro',pg.locator('#info').is_visible() and 'jugadores individuales' in pg.locator('#infoBody').inner_text() and pg.locator('#indJF').count()==0)
    pg.click('#closeInfo')
    ss(pg,'4-lista')
    # Borrar
    pg.locator('[data-indj]').filter(has_text='Mario').locator('[data-ind=borraj]').click();pg.wait_for_timeout(300)
    check('se borra un jugador',len(db(pg,'ind_jugadores'))==1 and pg.locator('[data-indj]').count()==1)
    pg.locator('[data-indver]').first.click();pg.wait_for_timeout(200)
    pg.locator('[data-ind=borrap]').first.click();pg.wait_for_timeout(300)
    check('se borra un partido',len(db(pg,'ind_partidos'))==1)
    # Salir
    pg.click('[data-ind=salir]');pg.wait_for_timeout(200)
    check('«‹ Mis equipos» vuelve a la plantilla',pg.locator('.switch.hidden').count()==0 and 'Plantilla' in view(pg))
    pg.click('#teams .ind-b');pg.wait_for_timeout(300);pg.click('[data-tab=partidos]');pg.wait_for_timeout(200)
    check('los botones de abajo también salen de la sección','Partidos' in view(pg) and pg.locator('#teams .ind-b').count()==1)
    # Guía de uso y tutorial
    pg.click('#acct');pg.click('#info [data-info=ayuda]');pg.wait_for_selector('#info .ayuda')
    check('la guía de uso explica la sección',any('Jugadores individuales' in x for x in pg.locator('#info .ayuda summary').all_text_contents()))
    pg.click('#closeInfo')
    ctx.close()
    # Pro: sin límite
    ctx=b.new_context(viewport={'width':390,'height':844},service_workers='block')
    pg=page(ctx,{**BASE,'perfiles':[{'id':'u1','plan':'pro'}]});login(pg)
    pg.click('#teams .ind-b');pg.wait_for_timeout(300)
    for n in ('A','B','C'):
        pg.click('[data-ind=nuevo]');pg.fill('#indJF [name=nombre]',n);pg.click('#indJF button.primary');pg.wait_for_timeout(250);pg.click('[data-ind=lista]');pg.wait_for_timeout(150)
    check('Pro: jugadores individuales ilimitados',len(db(pg,'ind_jugadores'))==3 and 'Plan gratuito' not in view(pg))
    ctx.close()
    # Sin el SQL en el servidor
    ctx=b.new_context(viewport={'width':390,'height':844},service_workers='block')
    pg=page(ctx,BASE,'window.__noInd=1;');login(pg)
    pg.click('#teams .ind-b');pg.wait_for_timeout(400)
    check('sin el paso del servidor avisa, sin romperse','falta un paso en el servidor' in view(pg))
    ctx.close()
    # iPhone (WebKit) si está instalado: se abre y se apunta en directo
    try:
        wb=p.webkit.launch()
    except Exception as e:
        wb=None;print('(WebKit no instalado: se salta)')
    if wb:
        ctx=wb.new_context(viewport={'width':375,'height':812},service_workers='block')
        pg=page(ctx,BASE);login(pg);pg.click('#teams .ind-b');pg.wait_for_timeout(300)
        pg.click('[data-ind=nuevo]');pg.fill('#indJF [name=nombre]','Iker');pg.click('#indJF button.primary');pg.wait_for_timeout(300)
        pg.click('[data-ind=vivo]');pg.click('[data-indv=st][data-k=g]')
        check('WebKit (iPhone): crear jugador y analizar en directo',pg.locator('[data-k=g] b').inner_text()=='1')
        ctx.close();wb.close()
    b.close()
print('PASS' if all(res) and not errs else 'FAIL',sum(res),'/',len(res),errs)
sys.exit(0 if all(res) and not errs else 1)
