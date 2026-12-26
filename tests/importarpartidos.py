# Importar partidos anteriores (v11.123): plantilla con hojas Partidos y Jugadores, .xlsx de varias hojas,
# goleadores escritos a mano, jugadores por nombre/dorsal, duplicados, tope gratis (5 partidos) y Pro, CSV y pegar.
import sys,os;sys.path.insert(0,os.path.dirname(os.path.abspath(__file__)))
from paths import *
import http.server,threading,functools,json,datetime,tempfile
from playwright.sync_api import sync_playwright
FAKE=r"""
window.__calls=[];window.__db=window.__seed||{};
const CP=(x)=>JSON.parse(JSON.stringify(x));
window.supabase={createClient:()=>{let cb=null,session=null;
 const q=(t)=>{let f=null,op='select',payload=null;
  const o={select(){return o},order(){return o},eq(c,v){f=[c,v];return o},insert(p){op='insert';payload=p;return o},update(p){op='update';payload=p;return o},delete(){op='delete';return o},
  then(res){let out,rows=window.__db[t]=window.__db[t]||[];
   if(op==='select')out={data:rows.filter(r=>!f||r[f[0]]===f[1]).map(CP),error:null};
   else if(op==='insert'){let L=Array.isArray(payload)?payload:[payload];
     if(window.__sinFecha&&L.some(r=>'fecha_nacimiento' in r))out={data:null,error:{message:"Could not find the 'fecha_nacimiento' column of 'futbol_personal_jugadores' in the schema cache"}};
     else if(window.__limSrv!=null&&rows.length+L.length>window.__limSrv)out={data:null,error:{message:'LIMITE_PLAN'}};
     else{L.forEach(r=>rows.push(CP(r)));window.__calls.push(['insert',t,L.length]);out={data:null,error:null}}}
   else if(op==='update'){if(window.__sinFecha&&payload&&'fecha_nacimiento' in payload)out={data:null,error:{message:"Could not find the 'fecha_nacimiento' column"}};else{let r=rows.find(r=>r[f[0]]===f[1]);Object.assign(r,CP(payload));out={error:null}}}
   else{window.__db[t]=rows.filter(r=>r[f[0]]!==f[1]);out={error:null}}
   return Promise.resolve(out).then(res)}};return o};
 return{from:q,rpc:async()=>({error:null}),
  auth:{getSession:async()=>({data:{session}}),
   onAuthStateChange(c){cb=c;setTimeout(()=>c('INITIAL_SESSION',null),0);return{data:{subscription:{}}}},
   signInWithPassword:async()=>{session={user:{id:'u1',email:'ana@x.es'}};cb('SIGNED_IN',session);return{data:{session},error:null}},
   getUser:async()=>({data:{user:session&&session.user}}),signOut:async()=>{session=null;cb('SIGNED_OUT',null)}}}}};
"""
srv=http.server.ThreadingHTTPServer(('127.0.0.1',8893),functools.partial(type('Q',(http.server.SimpleHTTPRequestHandler,),{'log_message':lambda *a:None}),directory=APP));threading.Thread(target=srv.serve_forever,daemon=True).start()
URL='http://127.0.0.1:8893/index.html'
res=[];errs=[]
def check(n,c,x=''):res.append(bool(c));print(('OK   ' if c else 'FALLA'),n,x)
J=[{'id':'j1','owner_id':'u1','modalidad':'7','nombre':'Hugo García','dorsal':7,'foto':'','created_at':''},
   {'id':'j2','owner_id':'u1','modalidad':'7','nombre':'Leo Ruiz','dorsal':9,'foto':'','created_at':''},
   {'id':'j3','owner_id':'u1','modalidad':'7','nombre':'Pablo Martín','dorsal':10,'foto':'','created_at':''},
   {'id':'j4','owner_id':'u1','modalidad':'7','nombre':'Pablo Sanz','dorsal':4,'foto':'','created_at':''}]
M0=[{'id':'m0','owner_id':'u1','modalidad':'7','fecha':'2026-09-20','rival':'CD Ya Está','participaciones':'[]','alineacion':'{}'}]
def abre(b,pro=False,extra='',modo='7',conM=True):
    sd={'futbol_personal_jugadores':J,'futbol_personal_partidos':M0 if conM else [],'perfiles':[{'id':'u1','plan':'pro' if pro else 'gratis'}]}
    ctx=b.new_context(viewport={'width':390,'height':844},service_workers='block',accept_downloads=True)
    pg=ctx.new_page();pg.on('pageerror',lambda e:errs.append(str(e)))
    pg.add_init_script('window.__seed='+json.dumps(sd)+';'+extra)
    pg.add_init_script("try{localStorage.setItem('mf_version_abierta','99');localStorage.setItem('mf_tut_visto','1');localStorage.setItem('mf_tut_done','1');localStorage.setItem('mf_novedades_visto','99');localStorage.setItem('mf_ftut:importar','1');localStorage.setItem('mf_ftut:ipa','1');localStorage.setItem('mf_ftut:biblio','1')}catch(e){}")
    pg.route('**/supabase.js',lambda r:r.fulfill(content_type='application/javascript',body=FAKE))
    pg.goto(URL);pg.fill('input[name=email]','ana@x.es');pg.fill('input[name=password]','secreto12');pg.click('[data-auth=login]');pg.wait_for_selector('#app:not(.hidden)');pg.wait_for_timeout(900)
    while pg.locator('#info').is_visible():
        pg.click('#closeInfo');pg.wait_for_timeout(200)
    pg.evaluate("document.querySelector('[data-tab=partidos]').click()");pg.wait_for_timeout(300)
    return ctx,pg
def par(pg):return pg.evaluate("(window.__db.futbol_personal_partidos||[]).map(r=>r)")
def nuevos(pg):return [dict(r,P=json.loads(r['participaciones']),A=json.loads(r['alineacion'])) for r in par(pg) if r['id']!='m0']
D=tempfile.mkdtemp()
import openpyxl
wb=openpyxl.Workbook();ws=wb.active;ws.title='Partidos'
ws.append(['Fecha','Rival','GF','GC','Competición','Jornada','Goleadores','Asistencias'])
ws.append([datetime.date(2026,9,13),'UD Norte',3,1,'Liga',1,'Hugo 2, Pablo Martín','Leo'])
ws.append(['20/09/2026','CD Ya Está',1,1,'Liga',2,'',''])            # ya está en la app
ws.append(['27/09/2026','Atlético Sur','','','Copa','Octavos','',''])  # sin resultado + jugadores en la otra hoja
ws.append(['04/10/2026','Racing Este',2,0,'amistoso','','#9, Pablo, Zacarías',''])  # Pablo ambiguo, Zacarías no está
ws.append(['','Sin Fecha',1,0,'','','',''])                            # error
ws.append(['11/10/2026','UD Norte','4-2','','Liga',5,'',''])           # GF con texto raro -> aviso
ws.append(['18/10/2026','Club Seis',1,0,'Liga',6,'',''])
ws.append(['25/10/2026','Club Siete',0,0,'Liga',7,'',''])
ws.append(['01/11/2026','Club Ocho',0,3,'Liga',8,'',''])
ws.append(['13/09/2026','UD Norte',3,1,'Liga',1,'',''])               # repetido en el archivo
wj=wb.create_sheet('Jugadores')
wj.append(['Fecha','Rival','Jugador','Titular','Minutos','Goles','Asistencias','Amarillas','Rojas'])
wj.append([datetime.date(2026,9,27),'Atlético Sur','Hugo García','Sí',50,1,0,1,0])
wj.append([datetime.date(2026,9,27),'Atlético Sur','Leo','No',20,0,1,0,0])
wj.append([datetime.date(2026,9,27),'Atlético Sur','10','Sí',50,0,0,2,0])   # por dorsal: Pablo Martín, 2 amarillas -> roja
wj.append([datetime.date(2026,9,27),'Atlético Sur','Fulano','Sí',50,0,0,0,0])
ws2=wb.create_sheet('Cómo rellenarla');ws2.append(['Hoja','Qué'])
XL=os.path.join(D,'temporada.xlsx');wb.save(XL)
CSV=os.path.join(D,'partidos.csv')
open(CSV,'wb').write('Fecha;Rival;Resultado;Goleadores\n06/09/2026;Peña Ñ;2-2;Hugo García x2\n'.encode('cp1252'))
with sync_playwright() as p:
    b=p.chromium.launch()
    ctx,pg=abre(b)
    check('en Partidos está «Importar partidos anteriores»',pg.locator('#view [data-ipa=abrir]').count()==1)
    pg.click('#view [data-ipa=abrir]');pg.wait_for_timeout(300)
    body=pg.locator('#infoBody').inner_text()
    check('se abre con los pasos y el límite gratis',pg.locator('#infoTitle').inner_text().lower()=='importar partidos anteriores' and 'hasta 5 partidos' in body and 'te quedan 4' in body,body[-250:])
    with pg.expect_download() as dl:pg.click('[data-ipa=plantilla]')
    pth=os.path.join(D,'pl.xlsx');dl.value.save_as(pth);wbt=openpyxl.load_workbook(pth)
    check('plantilla de Excel con hojas Partidos y Jugadores',dl.value.suggested_filename=='partidos-anteriores-f7.xlsx' and [c.value for c in wbt['Partidos'][1]][:4]==['Fecha','Rival','Goles a favor','Goles en contra'] and [c.value for c in wbt['Jugadores'][1]][2]=='Jugador' and 'Cómo rellenarla' in wbt.sheetnames,dl.value.suggested_filename)
    wbt['Partidos'].append(['05/09/2026','Plantilla FC',2,1,'Liga',1,'Leo','']);P2=os.path.join(D,'p2.xlsx');wbt.save(P2)
    pg.set_input_files('[data-ipa-file]',P2);pg.wait_for_timeout(500)
    check('la plantilla rellenada se lee',pg.locator('#infoTitle').inner_text().lower()=='vista previa' and 'Plantilla FC' in pg.locator('#infoBody').inner_text())
    pg.click('[data-ipa=ini]');pg.wait_for_timeout(200)
    pg.set_input_files('[data-ipa-file]',XL);pg.wait_for_timeout(600)
    body=pg.locator('#infoBody').inner_text()
    est=lambda e:pg.locator(f'#infoBody [data-ipa-est={e}]').count()
    check('Excel de varias hojas: lee partidos y jugadores','hoja de jugadores' in body and 'UD Norte' in body,body[:200])
    check('ya está en la app: no se duplica',est('ya')==2 and 'Ya está en tus partidos' in body and 'Repetido en el archivo' in body)
    check('sin fecha: error',est('err')==1 and 'Falta la fecha' in body)
    check('avisa de jugadores que no están y del resultado raro','Zacarías' in body and 'Fulano' in body and 'no está en tu plantilla' in body and 'sin resultado' in body,body[:1500])
    check('gratis: caben 4 (1 ya + 4 = 5), el resto 🔒',est('ok')+est('aviso')==4 and est('cap')==3 and 'No cabe en el plan gratuito' in body,(est('ok'),est('aviso'),est('cap')))
    check('goleadores y jornada en la vista previa','⚽ Hugo 2, Pablo' in body and 'Jornada 1' in body)
    pg.screenshot(path=OUT+'/ipa_vista.png')
    pg.click('[data-ipa=ok]');pg.wait_for_timeout(800)
    N=nuevos(pg);by={r['rival']+r['fecha']:r for r in N}
    check('se importan 4 partidos',len(N)==4 and pg.evaluate("window.__calls.filter(c=>c[0]=='insert').length")==1,len(N))
    a=by.get('UD Norte2026-09-13')
    check('resultado, jornada y marca de importado',a and a['A']['resultado']=={'gf':3,'gc':1} and a['A']['jornada']=={'t':'liga','n':'1'} and a['A']['importado']==1 and a['modalidad']=='7',a and a['A'])
    gp={e['id']:e for e in (a['P'] if a else [])}
    check('goleadores por nombre de pila y nombre completo, asistencia',gp.get('j1',{}).get('goals')==2 and gp.get('j3',{}).get('goals')==1 and gp.get('j2',{}).get('st')=={'asi':1},gp)
    c=by.get('Atlético Sur2026-09-27')
    cp={e['id']:e for e in (c['P'] if c else [])}
    check('hoja Jugadores: titulares, minutos, goles, por dorsal',c and cp['j1']['starter'] and cp['j1']['minutes']==50 and cp['j1']['goals']==1 and not cp['j2']['starter'] and cp['j2']['minutes']==20 and 'j3' in cp,cp)
    check('tarjetas: amarilla y doble amarilla con roja',c and sorted((t['pid'],t['c']) for t in c['A']['tarjetas'])==[('j1','a'),('j3','a'),('j3','a'),('j3','r')] and 'resultado' not in c['A'],c and c['A'])
    r=by.get('Racing Este2026-10-04')
    rp={e['id']:e for e in (r['P'] if r else [])}
    check('dorsal #9 = Leo; «Pablo» ambiguo no se cuenta',rp.get('j2',{}).get('goals')==1 and 'j3' not in rp and 'j4' not in rp and r['A']['jornada']['t']=='amistoso',rp)
    check('se cierra, avisa y salen en Partidos',pg.locator('#info').is_hidden() and '4 partidos importados' in pg.locator('#message').inner_text() and pg.locator('#view .mrow').count()==5)
    pg.screenshot(path=OUT+'/ipa_partidos.png')
    pg.evaluate("document.querySelector('[data-tab=plantilla]').click()");pg.wait_for_timeout(300)
    hugo=pg.locator('#view .row[data-pid=j1]').inner_text()
    check('cuentan en la plantilla y estadísticas (Hugo: 2 partidos, 3 goles, 50 min)','2partidos' in hugo.replace('\n','') and '3goles' in hugo.replace('\n','') and '50min' in hugo.replace('\n',''),repr(hugo))
    pg.evaluate("document.querySelector('[data-tab=partidos]').click()");pg.wait_for_timeout(300)
    # editar un partido importado sin titulares completos se puede guardar
    pg.click(f'[data-action=edit-match][data-id="{a["id"]}"]');pg.wait_for_timeout(400)
    pg.fill('#rival','UD Norte B');pg.click('[data-action=save]');pg.wait_for_timeout(600)
    check('un partido importado se puede editar y guardar sin 7 titulares',[x for x in par(pg) if x['id']==a['id']][0]['rival']=='UD Norte B',pg.locator('#message').inner_text())
    pg.click('#view [data-ipa=abrir]');pg.wait_for_timeout(200);pg.set_input_files('[data-ipa-file]',XL);pg.wait_for_timeout(500)
    check('importar otra vez el mismo archivo no duplica lo ya importado',est('ya')>=4)
    ctx.close()
    # Pro: todos; CSV con ; y Resultado 2-2 en Windows-1252
    ctx,pg=abre(b,pro=True)
    pg.click('#view [data-ipa=abrir]');pg.wait_for_timeout(200)
    check('Pro: sin límite','todos los partidos que quieras' in pg.locator('#infoBody').inner_text())
    pg.set_input_files('[data-ipa-file]',XL);pg.wait_for_timeout(500)
    check('Pro: caben los 7 válidos',est('ok')+est('aviso')==7 and est('cap')==0,(est('ok'),est('aviso')))
    pg.click('[data-ipa=ok]');pg.wait_for_timeout(800)
    check('Pro: 7 importados',len(nuevos(pg))==7)
    pg.click('#view [data-ipa=abrir]');pg.wait_for_timeout(200);pg.set_input_files('[data-ipa-file]',CSV);pg.wait_for_timeout(500)
    body=pg.locator('#infoBody').inner_text()
    check('CSV con ;, Resultado 2-2 y acentos','Peña Ñ' in body and est('ok')==1,body[:300])
    pg.click('[data-ipa=ok]');pg.wait_for_timeout(600)
    x=[r for r in nuevos(pg) if r['rival']=='Peña Ñ']
    check('CSV: resultado y goleador «x2»',x and x[0]['A']['resultado']=={'gf':2,'gc':2} and x[0]['P'][0]['goals']==2,x)
    ctx.close()
    # Pegar celdas sin títulos y equipo sin partidos (botón en la lista vacía)
    ctx,pg=abre(b,conM=False)
    check('con la lista vacía sale el botón de importar',pg.locator('#view .ej-vacio [data-ipa=abrir]').count()==1)
    pg.click('#view .ej-vacio [data-ipa=abrir]');pg.wait_for_timeout(200)
    pg.click('.imp-pega summary');pg.fill('[data-ipa-txt]','13/09/2026\tUD Norte\t3\t1\n20/09/2026\tCD Sur\t0\t2\n')
    pg.click('[data-ipa=pegar]');pg.wait_for_timeout(300)
    check('pegar celdas sin títulos: se lee en orden',est('ok')==2,pg.locator('#infoBody').inner_text()[:300])
    pg.click('[data-ipa=ok]');pg.wait_for_timeout(700)
    check('pegado: 2 importados',len(nuevos(pg))==2)
    ctx.close()
    # El servidor corta por el límite
    ctx,pg=abre(b,extra='window.__limSrv=1;')
    pg.click('#view [data-ipa=abrir]');pg.wait_for_timeout(200)
    pg.click('.imp-pega summary');pg.fill('[data-ipa-txt]','Fecha\tRival\n01/10/2026\tUno\n')
    pg.click('[data-ipa=pegar]');pg.wait_for_timeout(300);pg.click('[data-ipa=ok]');pg.wait_for_timeout(700)
    check('si el servidor dice LIMITE_PLAN, se ofrece Pro',pg.locator('#info').is_visible() and 'Pro' in pg.locator('#infoTitle').inner_text()+pg.locator('#infoBody').inner_text())
    ctx.close()
    check('sin errores de JavaScript',not errs,errs[:3])
    b.close()
srv.shutdown()
print(f'\n{sum(res)}/{len(res)} correctas');sys.exit(0 if all(res) else 1)
