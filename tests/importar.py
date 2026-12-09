# Importar jugadores desde Excel o CSV (v11.87): plantilla descargable, .xlsx comprimido (inflate propio),
# CSV con ; y acentos en Windows-1252, pegar celdas, vista previa con avisos, duplicados, límite gratis y Pro.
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
     else if(t==='futbol_personal_jugadores'&&window.__limSrv!=null&&rows.length+L.length>window.__limSrv)out={data:null,error:{message:'LIMITE_PLAN'}};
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
srv=http.server.ThreadingHTTPServer(('127.0.0.1',8879),functools.partial(type('Q',(http.server.SimpleHTTPRequestHandler,),{'log_message':lambda *a:None}),directory=APP));threading.Thread(target=srv.serve_forever,daemon=True).start()
URL='http://127.0.0.1:8879/index.html'
res=[];errs=[]
def check(n,c,x=''):res.append(bool(c));print(('OK   ' if c else 'FALLA'),n,x)
J=[{'id':'j1','owner_id':'u1','modalidad':'7','nombre':'Hugo García','dorsal':7,'foto':'','created_at':''},
   {'id':'j2','owner_id':'u1','modalidad':'7','nombre':'Leo Ruiz','dorsal':9,'foto':'','created_at':''}]
def abre(b,pro=False,extra='',modo='7'):
    sd={'futbol_personal_jugadores':J,'futbol_personal_partidos':[],'perfiles':[{'id':'u1','plan':'pro' if pro else 'gratis'}]}
    ctx=b.new_context(viewport={'width':390,'height':844},service_workers='block',accept_downloads=True)
    pg=ctx.new_page();pg.on('pageerror',lambda e:errs.append(str(e)))
    pg.add_init_script('window.__seed='+json.dumps(sd)+';'+extra)
    pg.add_init_script("try{localStorage.setItem('mf_version_abierta','99');localStorage.setItem('mf_tut_visto','1');localStorage.setItem('mf_tut_done','1');localStorage.setItem('mf_novedades_visto','99');localStorage.setItem('mf_ftut:importar','1');localStorage.setItem('mf_ftut:biblio','1')}catch(e){}")
    pg.route('**/supabase.js',lambda r:r.fulfill(content_type='application/javascript',body=FAKE))
    pg.goto(URL);pg.fill('input[name=email]','ana@x.es');pg.fill('input[name=password]','secreto12');pg.click('[data-auth=login]');pg.wait_for_selector('#app:not(.hidden)');pg.wait_for_timeout(900)
    while pg.locator('#info').is_visible():
        pg.click('#closeInfo');pg.wait_for_timeout(200)
    pg.evaluate("document.querySelector('[data-tab=plantilla]').click()");pg.wait_for_timeout(300)
    return ctx,pg
def jug(pg):return pg.evaluate("(window.__db.futbol_personal_jugadores||[]).map(r=>r)")
def nuevos(pg):return [r for r in jug(pg) if r['id'] not in ('j1','j2')]
D=tempfile.mkdtemp()
# Excel "de un club": columnas en otro orden, nombre y apellidos separados, fechas de verdad, posiciones escritas
import openpyxl
wb=openpyxl.Workbook();ws=wb.active;ws.title='Equipo'
ws.append(['Nº','Apellidos','Nombre','Demarcación','F. nacimiento','Pie'])
FILAS=[(1,'Pérez López','Iker','Portero',datetime.date(2014,3,15),'Diestro'),
       (4,'Sánchez','Álex','central',datetime.date(2014,7,2),'zurdo'),
       (9,'Martín','Nico','Delantero',datetime.date(2013,12,1),''),
       (9,'Gómez','Saúl','mediocentro','05/06/2014','A'),        # dorsal repetido en el archivo
       ('xx','Ruiz','Leo','Delantero','',''),                        # ya está en la plantilla
       (11,'Ortiz','Dani','líbero','32/13/2014','Derecho'),          # posición y fecha raras
       ('','', '', '', '', ''),                                      # fila vacía
       (5,'','','Defensa','',''),                                    # falta el nombre
       (3,'Vega','Pablo','Lateral izquierdo','2014-01-20','Z'),
       (8,'Torres','Mario','Extremo derecho',datetime.date(2014,2,2),'D'),
       (10,'Ramos','Bruno','Mediapunta',datetime.date(2014,4,4),'D'),
       (12,'Díaz','Raúl','Portero',datetime.date(2014,5,5),'D'),
       (14,'Gil','Teo','Central',datetime.date(2014,6,6),'D')]
for f in FILAS: ws.append(list(f))
XL=os.path.join(D,'club.xlsx');wb.save(XL)
CSV=os.path.join(D,'plantilla.csv')
open(CSV,'wb').write('Nombre;Dorsal;Posición;Fecha de nacimiento\nJosé Peña;6;Pívot;03/02/2015\nÓscar Núñez;"8";Cierre;3-2-15\n'.encode('cp1252'))
with sync_playwright() as p:
    b=p.chromium.launch()
    ctx,pg=abre(b)
    check('en Plantilla está «Importar desde Excel»',pg.locator('[data-imp=abrir]').count()==1)
    pg.click('[data-imp=abrir]');pg.wait_for_timeout(300)
    body=pg.locator('#infoBody').inner_text()
    check('se abre con los pasos y el límite gratis',pg.locator('#infoTitle').inner_text().lower()=='importar jugadores' and 'descargar la plantilla' in body.lower() and 'hasta 10 jugadores' in body and 'te quedan 8' in body,body[-200:])
    pg.screenshot(path=OUT+'/importar_pasos.png')
    with pg.expect_download() as dl:pg.click('[data-imp=plantilla]')
    pth=os.path.join(D,'plantilla.xlsx');dl.value.save_as(pth);wbt=openpyxl.load_workbook(pth)
    check('plantilla de Excel descargable con sus columnas',dl.value.suggested_filename=='plantilla-jugadores-f7.xlsx' and [c.value for c in wbt['Jugadores'][1]]==['Nombre','Dorsal','Posición','Fecha de nacimiento','Pie'],dl.value.suggested_filename)
    check('y una hoja que explica cómo rellenarla con las posiciones de la modalidad','Delantero centro' in str([c.value for r in wbt['Cómo rellenarla'].iter_rows() for c in r]))
    # la propia plantilla, rellenada y vuelta a importar (zip sin comprimir)
    wbt['Jugadores'].append(['Rellena Uno',2,'Lateral derecho','01/01/2014','Diestro']);P2=os.path.join(D,'p2.xlsx');wbt.save(P2)
    pg.set_input_files('[data-imp-file]',P2);pg.wait_for_timeout(500)
    check('la plantilla rellenada se lee',pg.locator('#infoTitle').inner_text().lower()=='vista previa' and 'Rellena Uno' in pg.locator('#infoBody').inner_text())
    pg.click('[data-imp=ini]');pg.wait_for_timeout(200)
    pg.set_input_files('[data-imp-file]',XL);pg.wait_for_timeout(600)
    body=pg.locator('#infoBody').inner_text()
    est=lambda e:pg.locator(f'#infoBody [data-imp-est={e}]').count()
    check('Excel comprimido (de Excel/openpyxl) leído: vista previa',pg.locator('#infoTitle').inner_text().lower()=='vista previa' and 'Iker Pérez López' in body,body[:200])
    check('reconoce las columnas por su título','reconocido las columnas' in body)
    check('ya está en la plantilla: no se duplica',est('ya')==1 and 'Ya está en tu plantilla' in body)
    check('sin nombre: error',est('err')==1 and 'Falta el nombre' in body)
    check('dorsal repetido y posición/fecha raras: avisos','dorsal 9 repetido' in body and 'posición «líbero» no reconocida' in body and 'fecha «32/13/2014» no válida' in body,body[:900])
    check('posiciones y fechas entendidas','Portero' in body and 'Central' in body and 'nació el 15/03/2014' in body and 'nació el 05/06/2014' in body)
    check('gratis: solo caben 8 (2 ya + 8 = 10), el resto 🔒',est('ok')+est('aviso')==8 and est('cap')==2 and 'No cabe en el plan gratuito' in body,(est('ok'),est('aviso'),est('cap')))
    check('ofrece Pro si no caben',pg.locator('#infoBody [data-info=pro], #infoBody .pro-btn, #infoBody [data-pro]').count()>=1 or 'plan Pro' in body)
    pg.screenshot(path=OUT+'/importar_vista.png')
    pg.click('[data-imp=ok]');pg.wait_for_timeout(800)
    N=nuevos(pg);iker=[r for r in N if r['nombre']=='Iker Pérez López']
    check('se importan 8 jugadores en una sola vez',len(N)==8 and pg.evaluate("window.__calls.filter(c=>c[0]=='insert').length")==1,len(N))
    check('con dorsal, posición, pie y fecha',iker and iker[0]['dorsal']==1 and iker[0]['posicion']=='POR' and iker[0]['pie']=='D' and iker[0]['fecha_nacimiento']=='2014-03-15' and iker[0]['modalidad']=='7',iker)
    dani=[r for r in N if r['nombre']=='Dani Ortiz']
    check('lo que no se entiende se deja sin poner',dani and dani[0].get('posicion') is None and dani[0].get('fecha_nacimiento') is None and dani[0]['dorsal']==11)
    check('se cierra, avisa y la plantilla tiene 10',pg.locator('#info').is_hidden() and '8 jugadores importados' in pg.locator('#message').inner_text() and pg.locator('#view .row[data-pid]').count()==10)
    pg.click(f'[data-pid="{iker[0]["id"]}"] .info');pg.wait_for_timeout(300)
    check('la ficha enseña la fecha de nacimiento y la edad','Nació el 15/03/2014' in pg.locator('#infoBody').inner_text() and 'años' in pg.locator('#infoBody').inner_text())
    pg.click('#closeInfo');pg.wait_for_timeout(200)
    pg.click(f'[data-action=edit-player][data-id="{iker[0]["id"]}"]');pg.wait_for_timeout(200)
    check('al editar sale su fecha de nacimiento',pg.input_value('#playerForm [name=nacimiento]')=='2014-03-15')
    pg.fill('#playerForm [name=nacimiento]','2014-03-16');pg.click('#playerForm .primary');pg.wait_for_timeout(500)
    check('y se puede cambiar a mano',[r for r in jug(pg) if r['id']==iker[0]['id']][0]['fecha_nacimiento']=='2014-03-16')
    pg.click('[data-imp=abrir]');pg.wait_for_timeout(200)
    pg.set_input_files('[data-imp-file]',XL);pg.wait_for_timeout(500)
    pg.click('#closeInfo');pg.wait_for_timeout(200);pg.screenshot(path=OUT+'/importar_plantilla.png');pg.click('[data-imp=abrir]');pg.wait_for_timeout(200);pg.set_input_files('[data-imp-file]',XL);pg.wait_for_timeout(500)
    check('importar otra vez el mismo archivo no duplica',est('ok')+est('aviso')==0 and est('ya')>=8 and pg.locator('[data-imp=ok]').count()==0)
    ctx.close()
    # Pro: todos, CSV con ; en Windows-1252, fútbol sala
    ctx,pg=abre(b,pro=True)
    pg.click('[data-imp=abrir]');pg.wait_for_timeout(200)
    check('Pro: sin límite',"todos los jugadores que quieras" in pg.locator('#infoBody').inner_text())
    pg.set_input_files('[data-imp-file]',XL);pg.wait_for_timeout(500)
    check('Pro: caben todos (10)',est('ok')+est('aviso')==10 and est('cap')==0)
    pg.click('[data-imp=ok]');pg.wait_for_timeout(800)
    check('Pro: 10 importados',len(nuevos(pg))==10)
    ctx.close()
    ctx,pg=abre(b,pro=True)
    pg.evaluate("document.querySelector('[data-mode=fs]')&&document.querySelector('[data-mode=fs]').click()");pg.wait_for_timeout(300)
    modo=pg.evaluate("document.querySelector('[data-mode=fs]')?'fs':'7'")
    pg.click('[data-imp=abrir]');pg.wait_for_timeout(200)
    pg.set_input_files('[data-imp-file]',CSV);pg.wait_for_timeout(500)
    body=pg.locator('#infoBody').inner_text()
    check('CSV con ; y acentos (Windows-1252)','José Peña' in body and 'Óscar Núñez' in body and est('ok')==2,body[:300])
    pg.click('[data-imp=ok]');pg.wait_for_timeout(700)
    jo=[r for r in nuevos(pg) if r['nombre']=='Óscar Núñez']
    check('fecha corta 3-2-15 → 2015-02-03 y dorsal entre comillas',jo and jo[0]['fecha_nacimiento']=='2015-02-03' and jo[0]['dorsal']==8)
    if modo=='fs':check('en fútbol sala entiende Pívot y Cierre',jo[0]['posicion']=='CIE' and jo[0]['modalidad']=='fs',jo)
    ctx.close()
    # Pegar celdas copiadas (tabuladores, sin cabecera) y servidor sin la columna nueva
    ctx,pg=abre(b,extra='window.__sinFecha=true;')
    pg.click('[data-imp=abrir]');pg.wait_for_timeout(200)
    pg.click('.imp-pega summary');pg.fill('[data-imp-txt]','Ana Mora\t5\tDelantero centro\t12/12/2014\nLuis Paz\t6\t\t\n')
    pg.click('[data-imp=pegar]');pg.wait_for_timeout(300)
    body=pg.locator('#infoBody').inner_text()
    check('pegar celdas sin títulos: se lee en orden','Sin fila de títulos' in body and 'Ana Mora' in body and est('ok')==2)
    pg.click('[data-imp=ok]');pg.wait_for_timeout(700)
    N=nuevos(pg)
    check('sin la columna en el servidor: importa el resto y avisa',len(N)==2 and all('fecha_nacimiento' not in r for r in N) and 'falta activarlo en el servidor' in pg.locator('#message').inner_text())
    ctx.close()
    # El servidor corta por el límite (otra pestaña añadió jugadores)
    ctx,pg=abre(b,extra='window.__limSrv=3;')
    pg.click('[data-imp=abrir]');pg.wait_for_timeout(200)
    pg.click('.imp-pega summary');pg.fill('[data-imp-txt]','Nombre\nUno\nDos\n')
    pg.click('[data-imp=pegar]');pg.wait_for_timeout(300);pg.click('[data-imp=ok]');pg.wait_for_timeout(700)
    check('si el servidor dice LIMITE_PLAN, se ofrece Pro',pg.locator('#info').is_visible() and 'Pro' in pg.locator('#infoTitle').inner_text()+pg.locator('#infoBody').inner_text())
    ctx.close()
    # .xls antiguo
    ctx,pg=abre(b)
    X=os.path.join(D,'viejo.xls');open(X,'wb').write(bytes([0xd0,0xcf,0x11,0xe0])+b'\0'*600)
    pg.click('[data-imp=abrir]');pg.wait_for_timeout(200);pg.set_input_files('[data-imp-file]',X);pg.wait_for_timeout(400)
    check('un .xls antiguo explica cómo guardarlo','.xlsx' in pg.locator('#message').inner_text())
    pg.screenshot(path=OUT+'/importar_inicio.png')
    ctx.close()
    check('sin errores de JavaScript',not errs,errs[:3])
    b.close()
srv.shutdown()
print(f'\n{sum(res)}/{len(res)} correctas');sys.exit(0 if all(res) else 1)
