import sys,os;sys.path.insert(0,os.path.dirname(os.path.abspath(__file__)))
# v11.80: enlace de la jugada para otros entrenadores (?jugada=<código>): se crea desde «Enviar»,
# sin nombres de jugadores, la página pública la enseña moviéndose sin cuenta y «Usar esta jugada
# en mi pizarra» la trae a la pizarra al entrar. Gratis 3 enlaces nuevos al mes; Pro ilimitado.
# Reutiliza el arranque de equipo.py (base de datos falsa, servidor y entrar) en otro puerto.
_src=open(os.path.join(os.path.dirname(os.path.abspath(__file__)),'equipo.py'),encoding='utf-8').read()
exec(_src.split('with sync_playwright() as p:')[0].replace('8853','8879'))
FAKE=FAKE.replace("if(n==='ver_espacio')","""if(n==='ver_jugada'){window.__calls.push(['rpc',n,a]);let j=(D.jugadas_publicas||[]).find(x=>x.id===a.codigo);if(!j)return{data:null,error:null};
    if(a.contar)j.vistas=(j.vistas||0)+1;return{data:CP({nombre:j.nombre,modalidad:j.modalidad,datos:j.datos,vistas:j.vistas||0,creado:j.creado||new Date().toISOString()}),error:null}}
  if(n==='ver_espacio')""",1)
assert 'ver_jugada' in FAKE
# Compartir falso (texto): guarda lo compartido en window.__shared; «táctil» con __tactil
SHARE="""(()=>{window.__shared=[];
 navigator.share=async(d)=>{window.__shared.push({title:d.title||'',text:d.text||''})};
 if(window.__tactil){const mm=window.matchMedia.bind(window);window.matchMedia=(q)=>/pointer:\\s*coarse/.test(q)?{matches:true,media:q,addListener(){},removeListener(){},addEventListener(){},removeEventListener(){}}:mm(q)}
})();"""
FT="".join('localStorage.setItem("mf_ftut:%s","1");'%k for k in ('campo','liga','mapa','entdir','anograb','camext','sigue','lente','enviar','porteros','prevencion','jugadas','jlink'))
def abre(b,plan,extra=None,tactil=True,url=None,login=True,w=390,h=844):
    ctx,pg=ctxpage(b,w,h)
    sd=seed(plan)
    if extra:sd.update(extra)
    pg.add_init_script(('window.__tactil=true;' if tactil else '')+SHARE)
    pg.add_init_script('window.__seed='+json.dumps(sd)+';try{localStorage.setItem("mf_tut_done","1");'+FT+'}catch(e){};')
    pg.goto(url or URL)
    if login:
        pg.fill('input[name=email]','ana@x.es');pg.fill('input[name=password]','secreto12');pg.click('[data-auth=login]');pg.wait_for_selector('#app:not(.hidden)');pg.wait_for_timeout(500)
        if pg.locator('#info:not(.hidden)').count():pg.click('#closeInfo')
        pg.click('[data-mode="fs"]');pg.wait_for_timeout(200)
        pg.click('[data-tab=pizarra]');pg.wait_for_selector('#bcanvas')
    return ctx,pg
def body(pg):return pg.text_content('#infoBody') if pg.locator('#info:not(.hidden)').count() else ''
def env(pg):pg.click('[data-b=env]');pg.wait_for_timeout(350)
def filas(pg):return pg.evaluate("(window.__db.jugadas_publicas||[]).map(x=>JSON.parse(JSON.stringify(x)))")
def jugada(pg,conos=0):
    pg.click('[data-b=add][data-v=ball]');pg.wait_for_timeout(80)
    for i in range(conos):pg.click('[data-b=add][data-v=cone]');pg.wait_for_timeout(60)
with sync_playwright() as p:
    b=p.chromium.launch()
    # ================= Entrenador, plan gratuito =================
    ctx,pg=abre(b,'gratis')
    pg.click('[data-b=add][data-v=own]');pg.wait_for_timeout(100);pg.click('[data-b=addp][data-v=p0]');pg.wait_for_timeout(100)
    jugada(pg);pg.click('[data-b=addstep]');pg.wait_for_timeout(100)
    env(pg);t=body(pg)
    check('«Enviar la jugada» trae «Enlace para otros entrenadores»','Enlace para otros entrenadores' in t and 'sin cuenta' in t and 'solo el dorsal' in t,t[-400:])
    check('botón «Crear el enlace de la jugada» y quedan 3 de 3',pg.locator('[data-jl=crear]').count()==1 and 'te quedan 3 de 3 enlaces' in t)
    pg.click('[data-jl=crear]');pg.wait_for_timeout(500)
    F=filas(pg)
    check('crea una jugada pública en el servidor',len(F)==1 and F[0]['modalidad']=='fs' and F[0]['datos']['steps']==2,F[:1])
    js=json.dumps(F[0]['datos'],ensure_ascii=False) if F else ''
    check('sin nombres de jugadores: solo el dorsal',F and 'Pablo' not in js and all(i['pid']=='' for i in F[0]['datos']['items']) and any(i['k']=='own' and i['n']=='1' for i in F[0]['datos']['items']),js[:300])
    ID=F[0]['id'] if F else ''
    check('enseña el enlace ?jugada= con «Enviar» y «Copiar»',pg.input_value('#infoBody .jl-url').endswith('?jugada='+ID) and pg.locator('[data-jl=wa]').count()==1 and pg.locator('[data-jl=copiar]').count()==1)
    check('y cuántas veces se ha abierto','Abierta 0 veces' in body(pg))
    pg.click('[data-jl=wa]');pg.wait_for_timeout(400)
    S=pg.evaluate('window.__shared')
    check('«Enviar el enlace por WhatsApp» comparte el texto con el enlace',len(S)==1 and ('?jugada='+ID) in S[0]['text'] and 'Mi Fútbol JV32' in S[0]['text'],S)
    pg.click('#closeInfo');env(pg)
    check('volver a abrir la misma jugada: mismo enlace, no crea otro',len(filas(pg))==1 and pg.input_value('#infoBody .jl-url').endswith(ID))
    PUBROW=filas(pg)[0]
    for i in range(2):
        pg.click('#closeInfo');jugada(pg,1);env(pg);pg.click('[data-jl=crear]');pg.wait_for_timeout(400)
    check('3 jugadas distintas: 3 enlaces',len(filas(pg))==3)
    pg.click('#closeInfo');jugada(pg,1);env(pg)
    check('ya no quedan en el plan gratuito','te quedan 0 de 3' in body(pg))
    pg.click('[data-jl=crear]');pg.wait_for_timeout(400)
    check('4º en gratis: ventana Pro y no se crea',pg.text_content('#infoTitle')=='Plan Pro' and '3 enlaces de jugadas al mes' in body(pg) and len(filas(pg))==3)
    pg.click('#closeInfo');pg.click('[data-b=undo]');pg.wait_for_timeout(100);pg.click('[data-b=undo]');pg.wait_for_timeout(100);env(pg)
    check('la jugada de antes sigue con su enlace',pg.locator('[data-jl=quitar]').count()==1)
    pg.click('[data-jl=quitar]');pg.wait_for_timeout(400)
    check('«Quitar el enlace» lo borra',len(filas(pg))==2 and pg.locator('[data-jl=crear]').count()==1)
    pg.screenshot(path=OUT+'/jugada_enlace_entrenador.png')
    ctx.close()
    # ================= Ordenador: abre WhatsApp con el texto =================
    ctx,pg=abre(b,'gratis',tactil=False,w=1280,h=800);jugada(pg);env(pg);pg.click('[data-jl=crear]');pg.wait_for_timeout(400)
    with pg.expect_popup() as pop:pg.click('[data-jl=wa]')
    check('ordenador: abre WhatsApp con el enlace','wa.me' in pop.value.url and 'jugada%3D' in pop.value.url,pop.value.url[:120])
    ctx.close()
    # ================= Pro: ilimitado =================
    ctx,pg=abre(b,'pro')
    for i in range(5):
        jugada(pg,1);env(pg)
        if i==0:check('Pro: sin aviso de límite','te quedan' not in body(pg))
        pg.click('[data-jl=crear]');pg.wait_for_timeout(350);pg.click('#closeInfo')
    check('Pro: 5 enlaces sin ventana Pro',len(filas(pg))==5)
    ctx.close()
    # ================= Página pública (sin cuenta) =================
    EST=dict(PUBROW,id='2b2c3d4e-0000-4000-8000-000000000002',nombre='Córner al primer palo',datos=dict(PUBROW['datos'],s=['Colocación en el córner','Pase al primer palo'],k=['Saca rápido']))
    extra={'jugadas_publicas':[dict(PUBROW,nombre='Salida de presión',vistas=4),EST]}
    ctx,pg=abre(b,'gratis',extra=extra,url=URL+'?jugada='+PUBROW['id'],login=False)
    pg.wait_for_selector('#jgpCanvas');pg.wait_for_timeout(600)
    check('se ve sin cuenta: sin login ni app',pg.locator('#pub.jgp').is_visible() and pg.locator('#login').is_hidden() and pg.locator('#app').is_hidden())
    t=pg.text_content('#pub')
    check('nombre, modalidad y vistas','Salida de presión' in t and 'Fútbol sala' in t and '5 veces vista' in t,t[:200])
    check('suma una vista al abrirla',[c for c in pg.evaluate('window.__calls') if c[0]=='rpc' and c[1]=='ver_jugada'][0][2]['contar'] is True)
    px=pg.evaluate("(()=>{let c=document.querySelector('#jgpCanvas');let d=c.getContext('2d').getImageData(c.width/2,c.height/2,1,1).data;return [c.width,c.height,d[3]]})()")
    check('dibuja el campo con la jugada',px[0]==720 and px[1]>800 and px[2]>0,px)
    check('la jugada se mueve sola (botón «Parar» mientras se ve)','Parar' in pg.text_content('#jgpPlay'))
    pg.wait_for_timeout(3500)
    check('al terminar queda en el último paso y se puede ver otra vez','Paso 2 / 2' in pg.text_content('#jgpN') and 'Ver la jugada' in pg.text_content('#jgpPlay'))
    pg.click('[data-jgp=prev]');pg.wait_for_timeout(100)
    check('pasos adelante y atrás','Paso 1 / 2' in pg.text_content('#jgpN'))
    check('invita a probar la app: «Usar esta jugada en mi pizarra»',pg.locator('[data-jgp=usar]').count()==1 and 'Eres entrenador' in t and 'gratis' in t)
    check('en un móvil que no es Android no sale Google Play',pg.locator('#pub a[href*="play.google.com"]').count()==0)
    pg.screenshot(path=OUT+'/jugada_publica.png',full_page=True)
    pg.click('[data-jgp=usar]');pg.wait_for_selector('#login:not(.hidden)')
    check('«Usar esta jugada» lleva a entrar y la recuerda',pg.evaluate("localStorage.getItem('mf_jugada_pend')")==PUBROW['id'])
    pg.fill('input[name=email]','ana@x.es');pg.fill('input[name=password]','secreto12');pg.click('[data-auth=login]');pg.wait_for_selector('#app:not(.hidden)');pg.wait_for_timeout(1500)
    st=pg.evaluate("JSON.parse(localStorage.getItem('mf_pizarra_v1')||'{}').fs||{}")
    check('al entrar, la jugada está en su pizarra (fútbol sala) con su nombre',pg.locator('#bcanvas').count()==1 and len(st.get('items',[]))==len(PUBROW['datos']['items']) and st.get('jn')=='Salida de presión' and st.get('steps')==2,st.get('jn'))
    check('y ya no la vuelve a traer',pg.evaluate("localStorage.getItem('mf_jugada_pend')") is None)
    check('traerla no suma vista',[c for c in pg.evaluate('window.__calls') if c[0]=='rpc' and c[1]=='ver_jugada'][-1][2]['contar'] is False)
    ctx.close()
    # Estrategia con explicación + Android con Google Play
    AND='Mozilla/5.0 (Linux; Android 13; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0 Mobile Safari/537.36'
    ctx=b.new_context(viewport={'width':390,'height':844},service_workers='block',user_agent=AND);pg=ctx.new_page()
    pg.on('pageerror',lambda e:errs.append('PAGEERR '+str(e)))
    pg.route('**/supabase.js',lambda r:r.fulfill(content_type='application/javascript',body=FAKE))
    sd=seed('gratis');sd.update(extra);pg.add_init_script('window.__seed='+json.dumps(sd)+';')
    pg.goto(URL+'?jugada='+EST['id']);pg.wait_for_selector('#jgpCanvas');pg.wait_for_timeout(500)
    check('estrategia: enseña la explicación del paso',pg.locator('#jgpStep').inner_text().startswith('Paso'),pg.locator('#jgpStep').inner_text())
    check('y las claves','Saca rápido' in pg.text_content('#pub .est-claves'))
    check('Android: botón de Google Play',pg.locator('#pub a[href*="play.google.com/store/apps/details?id=com.monetizaplus.mifutbol"]').count()==1)
    pg.goto(URL+'?jugada=2b2c3d4e-0000-4000-8000-0000000000ff');pg.wait_for_timeout(800)
    check('código que no existe: «Jugada no disponible»','Jugada no disponible' in pg.text_content('#pub'))
    ctx.close()
    # ================= Guía de uso =================
    ctx,pg=abre(b,'gratis');pg.click('[data-tab=partidos]');pg.wait_for_timeout(200)
    pg.click('#acct');pg.click('#info [data-info=ayuda]');pg.wait_for_selector('#info .ayuda')
    pg.evaluate("document.querySelectorAll('#info .ayuda details').forEach(d=>d.open=true)")
    t=pg.inner_text('#info .ayuda')
    check('Guía de uso: explica el enlace de la jugada y el límite',all(w in t for w in ('Enlace de la jugada para otros entrenadores','Crear el enlace de la jugada','Usar esta jugada en mi pizarra','3 enlaces nuevos al mes','3 enlaces de jugadas al mes')))
    check('tutorial paso a paso «jlink» en la guía',pg.locator('#infoBody .ayuda-tut [data-ftut=jlink]').count()==1)
    ctx.close()
    b.close()
print('PASS' if all(res) and not errs else 'FAIL',sum(res),'/',len(res),errs)
