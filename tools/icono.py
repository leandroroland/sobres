# Genera los íconos de la app (PNG). Uso: python3 tools/icono.py  (necesita Pillow)
from PIL import Image, ImageDraw, ImageFilter
S=1024
def lerp(a,b,t): return tuple(int(a[i]+(b[i]-a[i])*t) for i in range(len(a)))
def bg(rounded):
    g=Image.new('RGBA',(S,S))
    top=(88,100,232); bot=(44,52,168)
    d=ImageDraw.Draw(g)
    for y in range(S): d.line((0,y,S,y), fill=lerp(top,bot,y/S)+(255,))
    # brillo suave arriba
    hl=Image.new('RGBA',(S,S),(0,0,0,0)); ImageDraw.Draw(hl).ellipse((-S*0.3,-S*0.6,S*0.9,S*0.45), fill=(255,255,255,30))
    g=Image.alpha_composite(g, hl.filter(ImageFilter.GaussianBlur(S*0.18)))
    if rounded:
        m=Image.new('L',(S,S),0); ImageDraw.Draw(m).rounded_rectangle((0,0,S-1,S-1), radius=int(S*0.225), fill=255)
        out=Image.new('RGBA',(S,S),(0,0,0,0)); out.paste(g,(0,0),m); return out
    return g
def layer(): return Image.new('RGBA',(S,S),(0,0,0,0))
def shadow(shape_layer, off, blur, alpha):
    a=shape_layer.split()[3].point(lambda v: v*alpha//255)
    sh=Image.new('RGBA',(S,S),(20,18,60,0)); sh.putalpha(a)
    sh=sh.filter(ImageFilter.GaussianBlur(blur)); s2=layer(); s2.paste(sh,(0,off),sh); return s2
def envelope(scale):
    w=int(S*scale); h=int(w*0.66); cx=S//2; cy=S//2+int(w*0.12)
    x0=cx-w//2; y0=cy-h//2; r=int(w*0.09)
    # sobre de atrás (otro sobre: varios sobres)
    back=layer(); db=ImageDraw.Draw(back)
    bw=int(w*0.86); bh=int(h*0.9); bx=cx-bw//2; by=y0-int(h*0.34)
    db.rounded_rectangle((bx,by,bx+bw,by+bh), radius=r, fill=(178,186,250,255))
    back=back.rotate(7, resample=Image.BICUBIC, center=(cx,cy))
    # billete
    bill=layer(); dl=ImageDraw.Draw(bill)
    lw_=int(w*0.70); lx=cx-lw_//2; ly=y0-int(h*0.24)
    dl.rounded_rectangle((lx,ly,lx+lw_,ly+int(h*0.6)), radius=int(r*0.5), fill=(110,201,140,255))
    cr=int(h*0.10); ccy=ly+int(h*0.17)
    dl.ellipse((cx-cr,ccy-cr,cx+cr,ccy+cr), fill=(70,160,100,255))
    bill=bill.rotate(-5, resample=Image.BICUBIC, center=(cx,cy))
    # frente
    front=layer(); df=ImageDraw.Draw(front)
    df.rounded_rectangle((x0,y0,x0+w,y0+h), radius=r, fill=(247,234,210,255))
    flap=layer(); dfl=ImageDraw.Draw(flap)
    dfl.polygon([(x0,y0),(x0+w,y0),(cx,y0+int(h*0.56))], fill=(226,197,150,255))
    m=Image.new('L',(S,S),0); ImageDraw.Draw(m).rounded_rectangle((x0,y0,x0+w,y0+h), radius=r, fill=255)
    fl2=layer(); fl2.paste(flap,(0,0),Image.composite(flap.split()[3], Image.new('L',(S,S),0), m))
    front=Image.alpha_composite(front, fl2)
    # punto de cierre (sello)
    sr=int(w*0.045); sy=y0+int(h*0.50)
    ImageDraw.Draw(front).ellipse((cx-sr,sy-sr,cx+sr,sy+sr), fill=(62,76,207,255))
    out=layer()
    out=Image.alpha_composite(out, shadow(back,int(S*0.012),S*0.02,90)); out=Image.alpha_composite(out, back)
    out=Image.alpha_composite(out, shadow(bill,int(S*0.01),S*0.015,70)); out=Image.alpha_composite(out, bill)
    out=Image.alpha_composite(out, shadow(front,int(S*0.02),S*0.03,120)); out=Image.alpha_composite(out, front)
    return out
def make(size, rounded, scale, rgb=False):
    im=Image.alpha_composite(bg(rounded), envelope(scale))
    im=im.resize((size,size), Image.LANCZOS)
    return im.convert('RGB') if rgb else im
import os; out=os.path.join(os.path.dirname(os.path.abspath(__file__)),'..')+'/'
make(512,True,0.66).save(out+'icon-512.png')
make(192,True,0.66).save(out+'icon-192.png')
make(512,False,0.56,True).save(out+'icon-maskable-512.png')
make(192,False,0.56,True).save(out+'icon-maskable-192.png')
make(180,False,0.60,True).save(out+'apple-touch-icon.png')
# vista previa: máscaras círculo / squircle / tamaño real
pv=Image.new('RGB',(1200,420),(240,240,240))
mk=make(360,False,0.56)
for i,kind in enumerate(['circle','squircle','rounded']):
    m=Image.new('L',(360,360),0); d=ImageDraw.Draw(m)
    if kind=='circle': d.ellipse((0,0,359,359),fill=255)
    elif kind=='squircle': d.rounded_rectangle((0,0,359,359),radius=130,fill=255)
    else: d.rounded_rectangle((0,0,359,359),radius=60,fill=255)
    pv.paste(mk,(30+i*390,30),m)
pv.save('/tmp/preview.png')
small=Image.new('RGB',(400,120),(30,30,30))
for i,s in enumerate([48,72,96]):
    t=make(s,False,0.56); m=Image.new('L',(s,s),0); ImageDraw.Draw(m).ellipse((0,0,s-1,s-1),fill=255); small.paste(t,(20+i*120,10),m)
small.save('/tmp/small.png')
