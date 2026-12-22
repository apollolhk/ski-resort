"""Compare the shipped Blender pack with the HD pack. Exit 1 on any failed requirement."""
import os, sys, json, struct, io, zipfile
from pathlib import Path
import numpy as np
from PIL import Image
W=Path(os.environ.get('HD_WORK',Path(__file__).resolve().parents[4]/'naeba-hd'))

def load(path):
    raw=path.read_bytes();n=struct.unpack('<I',raw[:4])[0];meta=json.loads(raw[4:4+n]);out={}
    for k,(s,v,c,st) in meta.items():
        a=4+n+s
        row=np.frombuffer(raw,'u1',v*st,a).reshape(v,st)
        idx=np.frombuffer(raw,'<u4',c,a+v*st)
        out[k]=dict(pos=row[:,:12].copy().view('<f4').reshape(v,3),nor=row[:,12:15].view('i1')/127,
            col=row[:,16:20],uv=row[:,20:24].copy().view('<u2').reshape(v,2)/65535 if st==24 else None,idx=idx,stride=st,tri=c//3,v=v)
    return out

LIMIT={'Prince':450000,'concourse':600000,'twin':300000,'station':60000,'visitor':9000,'seated':9000,'staff':25000,
       'car':25000,'inside':25000,'lamp':12000,'cannon':12000,'rack':12000,'door':12000,'elevator':12000,'tower':12000,'sheave':12000}
def limit(k,old):
    if k.startswith('low') or k=='stem' or k.startswith('smallSheave'):return int(old*1.3)
    return next(v for p,v in LIMIT.items() if k.startswith(p))

def lighting(m,path):
    """Area-weighted irradiance seen by the visible surface (sampled at triangle centroids)."""
    im=np.asarray(Image.open(path),float)/255;L=im**2*3.22;size=L.shape[0]
    tri=m['idx'].reshape(-1,3);p=m['pos'][tri]
    area=np.linalg.norm(np.cross(p[:,1]-p[:,0],p[:,2]-p[:,0]),axis=1)
    uv=m['uv'][tri].mean(1)
    xy=np.clip((uv*size).astype(int),0,size-1)
    val=L[xy[:,1],xy[:,0]];sel=val[:,1]>.001
    val=val[sel];area=area[sel];res=[]
    for c in range(3):
        o=np.argsort(val[:,c]);cum=np.cumsum(area[o])/area.sum()
        res.append(np.interp([.1,.25,.5,.75,.9],cum,val[o,c]))
    return np.array(res).T,1-sel.mean()

def main():
    old=load(W/'assets'/'blender.bin');path=W/'out'/'blender-hd.bin';new=load(path);fail=[]
    want=[k for k in old if not k.startswith('tree')]
    if set(want)!=set(new):fail.append('names differ: missing %s extra %s'%(set(want)-set(new),set(new)-set(want)))
    print('%-12s %8s %8s %8s  %6s %6s %5s %s'%('name','old','new','limit','dmin','dmax','flip%','notes'))
    for k in want:
        if k not in new:continue
        a,b=old[k],new[k];notes=[]
        lim=limit(k,a['tri'])
        d0=np.abs(b['pos'].min(0)-a['pos'].min(0)).max();d1=np.abs(b['pos'].max(0)-a['pos'].max(0)).max()
        ln=np.linalg.norm(b['nor'],axis=1)
        tri=b['idx'].reshape(-1,3);p=b['pos'][tri].astype(float)
        fn=np.cross(p[:,1]-p[:,0],p[:,2]-p[:,0]);area=np.linalg.norm(fn,axis=1)
        flip=((fn*b['nor'][tri].mean(1)).sum(1)<0)&(area>1e-6)
        flipped=100*area[flip].sum()/area.sum()
        if b['tri']>lim:notes.append('OVER')
        if not np.isfinite(b['pos']).all():notes.append('NAN')
        if ln.min()<.95 or ln.max()>1.05:notes.append('NORMAL %.2f..%.2f'%(ln.min(),ln.max()))
        if max(d0,d1)>=.15:notes.append('BBOX')
        if b['stride']!=a['stride']:notes.append('STRIDE')
        if b['idx'].max()>=b['v']:notes.append('INDEX')
        if flipped>.5:notes.append('FLIPPED')
        if b['uv'] is not None and not(b['uv'].min()>=0 and b['uv'].max()<=1):notes.append('UV')
        if notes:fail.append(k+': '+','.join(notes))
        print('%-12s %8d %8d %8d  %6.3f %6.3f %5.2f %s'%(k,a['tri'],b['tri'],lim,d0,d1,flipped,' '.join(notes)))
    z=io.BytesIO()
    with zipfile.ZipFile(z,'w',zipfile.ZIP_DEFLATED,compresslevel=9) as f:f.write(path,'blender.bin')
    print('total triangles',sum(m['tri'] for m in new.values()))
    print('bin %.2f MB, zipped %.2f MB'%(path.stat().st_size/1e6,z.tell()/1e6))
    if z.tell()>16e6:fail.append('zip too large')
    total=0
    for key,size in (('concourse',4096),('twin',3072)):
        jpg=W/'out'/('light-%s.jpg'%key)
        if not jpg.exists():fail.append('missing '+jpg.name);continue
        total+=jpg.stat().st_size
        im=Image.open(jpg)
        print(jpg.name,im.size,'%.2f MB'%(jpg.stat().st_size/1e6))
        if im.size!=(size,size):fail.append(jpg.name+' size')
        stamp=[(W/'out'/('uv-%s-%s.txt'%(key,w))) for w in ('bake','export')]
        if not all(s.exists() for s in stamp) or stamp[0].read_text()!=stamp[1].read_text():fail.append(key+' UV unwrap of bake and bin differ')
        else:print('  unwrap hash bake == export',stamp[0].read_text()[:12])
        o,ob=lighting(old[key],W/'assets'/jpg.name);n,nb=lighting(new[key],jpg)
        print('  irradiance percentiles 10/25/50/75/90 (RGB, area weighted); black share old %.3f new %.3f'%(ob,nb))
        for q,x,y in zip((10,25,50,75,90),o,n):print('   p%d old %s new %s'%(q,np.round(x,3),np.round(y,3)))
    print('light maps %.2f MB'%(total/1e6))
    if total>9e6:fail.append('light maps too large')
    print('FAIL:\n '+'\n '.join(fail) if fail else 'PASS')
    sys.exit(bool(fail))
if __name__=='__main__':main()
