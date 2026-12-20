# Vídeo sintético de prueba: campo de F7 (65x45) visto desde la banda, cámara fija.
import numpy as np, subprocess, json, math, sys
from PIL import Image, ImageDraw
W,H=640,360;FPS=25;DUR=float(sys.argv[2]) if len(sys.argv)>2 else 20
src=[(0,0),(65,0),(65,45),(0,45)];dst=[(120,90),(520,90),(680,340),(-40,340)]
def homo(a,b):
    M=[];v=[]
    for (x,y),(u,w) in zip(a,b):
        M.append([x,y,1,0,0,0,-u*x,-u*y]);v.append(u);M.append([0,0,0,x,y,1,-w*x,-w*y]);v.append(w)
    h=np.linalg.solve(np.array(M,float),np.array(v,float));return np.append(h,1).reshape(3,3)
Hm=homo(src,dst)
def ap(X,Y):
    p=Hm@np.array([X,Y,1.0]);return p[0]/p[2],p[1]/p[2]
def alto(X,Y):
    a=ap(X-0.5,Y);b=ap(X+0.5,Y);return 1.8*math.hypot(b[0]-a[0],b[1]-a[1])
# Trayectoria del jugador seguido (metros), suave
def obj(t):
    return 20+15*math.sin(t*0.35), 22+12*math.sin(t*0.5+0.6)
def otros(t):
    L=[]
    for i in range(8):
        cx=8+i*7;cy=8+(i*13)%30
        L.append((cx+4*math.sin(t*0.4+i),cy+3*math.cos(t*0.3+i*2),'b' if i%2 else 'r'))
    # uno azul que cruza cerca del seguido a mitad
    L.append((5+3.2*t,30,'b'))
    return L
fondo=Image.new('RGB',(W,H),(30,110,40));d=ImageDraw.Draw(fondo)
for k in range(0,65,5):
    a=[ap(k,0),ap(k+2.5,0),ap(k+2.5,45),ap(k,45)];d.polygon(a,fill=(36,124,46))
def ln(p,q,n=30):
    pts=[ap(p[0]+(q[0]-p[0])*i/n,p[1]+(q[1]-p[1])*i/n) for i in range(n+1)];d.line(pts,fill=(235,235,235),width=2)
for i in range(4):ln(src[i],src[(i+1)%4])
ln((32.5,0),(32.5,45))
def jug(dr,X,Y,col):
    h=alto(X,Y);w=h*0.42;x,y=ap(X,Y)
    cam={'r':(210,30,30),'b':(30,60,200)}[col]
    dr.rectangle([x-w/2,y-h*0.38,x+w/2,y],fill=(15,15,15))        # pantalón y piernas
    dr.rectangle([x-w/2,y-h*0.8,x+w/2,y-h*0.38],fill=cam)            # camiseta
    dr.ellipse([x-w*0.3,y-h,x+w*0.3,y-h*0.78],fill=(225,180,140))     # cabeza
N=int(DUR*FPS);verdad=[]
p=subprocess.Popen(['ffmpeg','-y','-loglevel','error','-f','rawvideo','-pix_fmt','rgb24','-s',f'{W}x{H}','-r',str(FPS),'-i','-','-c:v','libvpx','-b:v','700k','-pix_fmt','yuv420p',sys.argv[1]],stdin=subprocess.PIPE)
for f in range(N):
    t=f/FPS;im=fondo.copy();dr=ImageDraw.Draw(im)
    X,Y=obj(t);todos=otros(t)+[(X,Y,'r')]
    for (a,b,c) in sorted(todos,key=lambda z:z[1]):jug(dr,a,b,c)
    p.stdin.write(im.tobytes())
    if f%5==0:
        x,y=ap(X,Y);verdad.append({'t':t,'X':X,'Y':Y,'x':x,'y':y,'h':alto(X,Y)})
p.stdin.close();p.wait()
json.dump({'verdad':verdad,'esq':dst},open(sys.argv[1]+'.json','w'))
