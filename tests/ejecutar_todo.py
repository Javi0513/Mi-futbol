"""Ejecuta todas las pruebas. Uso:  python tests/ejecutar_todo.py   (desde la carpeta del repositorio)"""
import subprocess, sys, os, re, time
T = os.path.dirname(os.path.abspath(__file__))
ORDEN = ['board','feat','dnd2','auth','modes','upd','sw','cap','vis','srch','eye','wl','pago','live','video','teams','papelera','tut','prueba','nov','actu','club','doblepago','supervisor','escudo','arbolsup','ayuda','entrenos','circuitos','carga','ejercicios','ejbib','grabaentreno','grabaguarda','videosolo','entrenodirecto','camext','sigue','anosigue','tripode','pantalla','llamada','giro','espectadores','pizarra2','pizarraabp','colores','jugadapublica','datos','categoria','estrategias','estadisticas','porteros','consejos','limites','equipo','esfuerzo','fases','anotador','tiros','enlaces','sesion','sinred','ventanas','resumen','finpro','bio','ficha','importar','importarpartidos','mapa','mapadespues','seguir','codigo','valora','valoramom','jornada','rjugador','informe','asistencia','inicio','pasos','intro','liga','ligabusca','ubicacion','ftut','push','iphone','barra','e2e','arranque','limav','ejemplo','pausafuera','minutoscambio','saque','pruebapro','copia','resumensemanal','zona14','individuales','ligero','sponsors','movil','videoiphone','derechos','inicial2','videoligero']
ESPERADO = {'board':30,'feat':12,'dnd2':24,'auth':31,'modes':27,'upd':4,'sw':8,'cap':2,'vis':5,'srch':9,'eye':7,'wl':4,'pago':11,'live':27,'video':26,'teams':18,'papelera':20,'tut':14,'prueba':7,'nov':78,'actu':6,'club':27,'doblepago':11,'supervisor':28,'escudo':33,'arbolsup':13,'ayuda':21,'entrenos':25,'circuitos':57,'carga':22,'ejercicios':31,'ejbib':20,'grabaentreno':10,'grabaguarda':19,'videosolo':22,'entrenodirecto':23,'camext':25,'sigue':26,'anosigue':16,'tripode':18,'pantalla':25,'llamada':24,'giro':24,'espectadores':11,'pizarra2':61,'pizarraabp':38,'colores':33,'jugadapublica':35,'datos':33,'categoria':15,'estrategias':36,'estadisticas':21,'porteros':21,'consejos':34,'limites':28,'equipo':42,'esfuerzo':43,'fases':39,'anotador':38,'tiros':29,'enlaces':22,'sesion':20,'sinred':29,'ventanas':46,'resumen':21,'finpro':16,'bio':25,'ficha':38,'importar':32,'importarpartidos':30,'mapa':34,'mapadespues':30,'seguir':28,'codigo':15,'valora':14,'valoramom':17,'jornada':12,'rjugador':29,'informe':19,'asistencia':25,'inicio':26,'pasos':19,'intro':14,'liga':45,'ligabusca':15,'ubicacion':29,'ftut':40,'push':33,'iphone':13,'barra':9,'e2e':5,'arranque':17,'limav':18,'ejemplo':28,'pausafuera':18,'minutoscambio':12,'saque':19,'pruebapro':19,'copia':27,'resumensemanal':28,'zona14':17,'individuales':36,'ligero':21,'sponsors':12,'movil':28,'videoiphone':9,'derechos':15,'inicial2':13,'videoligero':13}
malas = 0
for n in ORDEN:
    t = time.time()
    r = subprocess.run([sys.executable, os.path.join(T, n + '.py')], capture_output=True, text=True, encoding='utf-8', errors='replace')
    out = r.stdout + r.stderr
    ok = len(re.findall(r'^OK ', out, re.M)); fail = len(re.findall(r'^FALLA', out, re.M))
    bien = r.returncode == 0 and fail == 0 and ok >= ESPERADO[n]
    print(('✔' if bien else '✘'), n.ljust(6), f'{ok} ok, {fail} fallan  ({time.time()-t:.0f}s)')
    if not bien:
        malas += 1; print('\n'.join(l for l in out.splitlines() if l.startswith('FALLA') or 'Error' in l)[:1500])
print('\nTODO CORRECTO' if not malas else f'\n{malas} grupo(s) con problemas')
sys.exit(1 if malas else 0)
