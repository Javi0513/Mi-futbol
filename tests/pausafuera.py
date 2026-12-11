import sys,os,re;sys.path.insert(0,os.path.dirname(os.path.abspath(__file__)))
from paths import *
import http.server,threading,functools,json,datetime,struct
from playwright.sync_api import sync_playwright
# v11.107: al salir de la app grabando (p. ej. a WhatsApp a mandar el enlace del entreno), la grabación se pausa
# sola y sigue al volver la imagen: el vídeo guardado no lleva el cartel «Pausa». En iPhone/iPad «Enviar el enlace»
# con la cámara grabando usa la ventana de compartir (no se sale de la app).
FAKE=re.search(r'FAKE=r"""(.*?)"""',open(os.path.join(TESTS,'live.py'),encoding='utf-8').read(),re.S).group(1)
SFU=re.search(r'SFU=r"""(.*?)"""',open(os.path.join(TESTS,'video.py'),encoding='utf-8').read(),re.S).group(1)
HOY=datetime.date.today().isoformat()
P=[{'id':f'p{i}','owner_id':'u1','modalidad':'7','nombre':f'J{i}','foto':'','created_at':''} for i in range(4)]
T=[{'id':'t1','owner_id':'u1','modalidad':'7','fecha':HOY,'asistencia':{},'lugar':None}]
def seed():return{'futbol_personal_jugadores':P,'futbol_personal_partidos':[],'entrenamientos':json.loads(json.dumps(T)),'perfiles':[{'id':'u1','plan':'pro'}]}
HOOK=r"""
localStorage.setItem('mf_entrenos:u1','1');
window.__mr=[];const _MR=window.MediaRecorder;window.MediaRecorder=function(st,o){let r=new _MR(st,o);window.__mr.push(r);return r};window.MediaRecorder.isTypeSupported=(t)=>_MR.isTypeSupported(t);
window.__hid=false;Object.defineProperty(document,'hidden',{configurable:true,get:()=>window.__hid});Object.defineProperty(document,'visibilityState',{configurable:true,get:()=>window.__hid?'hidden':'visible'});
"""
IOS=r"""
Object.defineProperty(navigator,'userAgent',{get:()=>'Mozilla/5.0 (iPhone; CPU iPhone OS 15_7 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/15.6 Mobile/15E148 Safari/604.1'});
window.__sh=[];navigator.share=(d)=>{window.__sh.push(d);return Promise.resolve()};
"""
class H(http.server.SimpleHTTPRequestHandler):
    def log_message(self,*a):pass
srv=http.server.ThreadingHTTPServer(('127.0.0.1',8871),functools.partial(H,directory=APP));threading.Thread(target=srv.serve_forever,daemon=True).start()
URL='http://127.0.0.1:8871/index.html'
res=[];errs=[]
def check(n,c,x=''):res.append(bool(c));print(('OK   ' if c else 'FALLA'),n,x)
def page(b,extra=''):
    ctx=b.new_context(viewport={'width':844,'height':390},service_workers='block',accept_downloads=True,permissions=['camera','microphone'])
    pg=ctx.new_page()
    pg.on('pageerror',lambda e:errs.append('PAGEERR '+str(e)));pg.on('console',lambda m:errs.append(m.text) if m.type=='error' and 'directo_vist' not in m.text else None)
    pg.on('dialog',lambda d:d.accept())
    pg.route('**/supabase.js',lambda r:r.fulfill(content_type='application/javascript',body=FAKE))
    pg.add_init_script('window.__seed='+json.dumps(seed())+';'+SFU+HOOK+extra)
    return pg
def abre(pg):
    pg.goto(URL);pg.fill('input[name=email]','ana@x.es');pg.fill('input[name=password]','secreto12');pg.click('[data-auth=login]');pg.wait_for_selector('#app:not(.hidden)');pg.wait_for_timeout(300)
    pg.click('[data-tab=entrenos]');pg.wait_for_selector('#view [data-tr=emite]')
    pg.click('#view [data-tr=emite]');pg.wait_for_selector('.cam canvas')
    pg.wait_for_function("()=>document.querySelector('.cam canvas').width>0",timeout=5000)
    pg.wait_for_selector('.cam [data-cam-lnk]',timeout=5000)
def vis(pg,h):pg.evaluate(f"window.__hid={'true' if h else 'false'};document.dispatchEvent(new Event('visibilitychange'))")
ST="window.__mr[window.__mr.length-1].state"
txt=lambda pg:pg.locator('body').inner_text()
with sync_playwright() as p:
    b=p.chromium.launch(args=['--use-fake-device-for-media-stream','--use-fake-ui-for-media-stream','--autoplay-policy=no-user-gesture-required'])
    # 1) Android: grabando, «Enviar el enlace» abre WhatsApp; fuera de la app la grabación se pausa sola
    pg=page(b);abre(pg)
    check('antes de grabar el consejo dice que la grabación se pausa sola si sales a WhatsApp','se pausa sola' in pg.locator('.cam-ui').inner_text())
    pg.click('.cam [data-cam=rec]');pg.wait_for_selector('.cam [data-cam=stop]');pg.wait_for_timeout(1500)
    check('grabando',pg.evaluate(ST)=='recording')
    href=pg.locator('.cam [data-cam-lnk]').get_attribute('href')
    check('en Android «Enviar el enlace» sigue abriendo WhatsApp',href.startswith('https://wa.me/'))
    with pg.context.expect_page() as pp:pg.click('.cam [data-cam-lnk]')
    pp.value.close()
    vis(pg,True);pg.wait_for_timeout(300)
    check('al salir de la app la grabación se pausa sola',pg.evaluate(ST)=='paused',pg.evaluate(ST))
    check('y la cámara muestra «Sin imagen: sigue sola» (no «Reanudar»)',pg.locator('.cam [data-cam-pauto]').count()==1 and pg.locator('.cam [data-cam=resume]').count()==0)
    t1=pg.evaluate("document.querySelector('.cam [data-camt]').textContent");pg.wait_for_timeout(2200)
    t2=pg.evaluate("document.querySelector('.cam [data-camt]').textContent")
    check('el tiempo grabado no corre mientras estás fuera',t1==t2,(t1,t2))
    vis(pg,False);pg.wait_for_function(f"()=>{ST}==='recording'",timeout=5000)
    check('al volver la grabación sigue sola',pg.evaluate(ST)=='recording' and pg.locator('.cam [data-cam=pause]').count()==1)
    check('y avisa de que el vídeo no tendrá cortes de «Pausa»','De vuelta en la cámara' in txt(pg) and 'cortes' in txt(pg))
    check('es un solo vídeo (no se crea otra grabación)',pg.evaluate('window.__mr.length')==1)
    # 2) Pausa a mano: salir y volver no la quita
    pg.click('.cam [data-cam=pause]');pg.wait_for_selector('.cam [data-cam=resume]')
    vis(pg,True);pg.wait_for_timeout(300);vis(pg,False);pg.wait_for_timeout(1500)
    check('si la pausaste tú, al volver sigue en pausa',pg.evaluate(ST)=='paused' and pg.locator('.cam [data-cam=resume]').count()==1)
    pg.click('.cam [data-cam=resume]');pg.wait_for_selector('.cam [data-cam=pause]')
    check('«Reanudar» sigue grabando',pg.evaluate(ST)=='recording')
    # 3) Parar estando fuera (pausada sola): sale el vídeo para guardar
    vis(pg,True);pg.wait_for_timeout(300);vis(pg,False)
    pg.click('.cam [data-cam=stop]');pg.wait_for_selector('.cam .cam-fin',timeout=15000)
    check('al parar sale el vídeo listo para guardar',pg.locator('.cam .cam-fin').count()==1)
    # v11.107: el MP4 lleva su duración en la cabecera (si no, WhatsApp solo manda los 3 primeros segundos)
    pg.wait_for_timeout(800)
    with pg.expect_download() as dl:pg.click('.cam [data-cam=save]')
    d=open(dl.value.path(),'rb').read()
    def caja(d,o,e,ty):
        while o+8<=e:
            sz=struct.unpack('>I',d[o:o+4])[0];t=d[o+4:o+8]
            if sz<8:return None
            if t==ty:return (o,sz)
            o+=sz
    if dl.value.suggested_filename.endswith('.mp4'):
        mo=caja(d,0,len(d),b'moov');mh=caja(d,mo[0]+8,mo[0]+mo[1],b'mvhd');mx=caja(d,mo[0]+8,mo[0]+mo[1],b'mvex')
        q=mh[0]+8;v=d[q]
        ts,du=(struct.unpack('>IQ',d[q+20:q+32]) if v==1 else struct.unpack('>II',d[q+12:q+20]))
        segs=du/ts if ts else 0
        ui=re.search(r'(\d+):(\d\d)',pg.locator('.cam .cam-fin').inner_text());us=int(ui.group(1))*60+int(ui.group(2))
        check('el vídeo guardado dice en su cabecera lo que dura (no 0), igual que «Vídeo listo»',segs>1 and abs(segs-us)<=1.5,(segs,us))
        check('y lleva la caja mehd con la duración total',caja(d,mx[0]+8,mx[0]+mx[1],b'mehd') is not None)
    else:check('(este navegador graba webm: sin cabecera MP4 que arreglar)',True,dl.value.suggested_filename)
    pg.context.close()
    # 4) iPhone: con la cámara grabando, «Enviar el enlace» usa la ventana de compartir (no sale de la app)
    pg=page(b,IOS);abre(pg)
    pg.click('.cam [data-cam=rec]');pg.wait_for_selector('.cam [data-cam=stop]');pg.wait_for_timeout(800)
    n=len(pg.context.pages)
    pg.click('.cam [data-cam-lnk]');pg.wait_for_timeout(500)
    sh=pg.evaluate('window.__sh')
    check('en iPhone se abre la ventana de compartir con el enlace del entreno',len(sh)==1 and '?directo=' in sh[0].get('text',''),sh)
    check('y no se abre WhatsApp aparte',len(pg.context.pages)==n)
    check('la grabación no se para',pg.evaluate(ST)=='recording')
    pg.context.close()
    b.close()
srv.shutdown()
e=[x for x in errs if 'favicon' not in x]
check('sin errores en la consola',not e,e[:3])
print('TODO CORRECTO' if all(res) else 'HAY FALLOS')
sys.exit(0 if all(res) else 1)
