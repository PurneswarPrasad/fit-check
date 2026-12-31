# Builds public/data/body.json, the figure's mesh and its shape controls, from MakeHuman's CC0 files.
#   python3 tools/body/pack.py PACKS TARGETS OUT
# PACKS: folder with base.pack and targets.pack (MakeHuman's base mesh, skeleton and skin weights in a compact form).
# TARGETS: MakeHuman's own makehuman/data/targets folder. OUT: where to write body.json. To add a shape control, add its target to `names`.
# Kept as a record of how the file was made. The current body.json was not rebuilt with this copy.
import gzip,struct,json,numpy as np
import sys
P=sys.argv[1].rstrip('/')+'/'
T=dict(Uint32Array='<u4',Uint16Array='<u2',Int16Array='<i2',Uint8Array='u1',Float32Array='<f4',Int8Array='i1',Int32Array='<i4')
def load(f):
    b=gzip.open(P+f).read(); n=struct.unpack('<I',b[4:8])[0]; h=json.loads(b[8:8+n]); o=8+n
    return h['meta'],{a['name']:np.frombuffer(b,T[a['type']],a['length'],o+a['offset']) for a in h['arrays']}

import base64,numpy as np,json,gzip,struct,glob,os,sys
OUT=sys.argv[3].rstrip('/')+'/';os.makedirs(OUT,exist_ok=True)
bm,b=load('base.pack'); tm,t=load('targets.pack'); N=19158
q=lambda lo,hi:(lo.astype('u2')|(hi.astype('u2')<<8)).view('<i2')
raw={'xlo':0}
def packtarget(k):
    s,n,sc=tm['targets'][k]; sl=slice(s,s+n)
    idx=t['idx'][sl]
    # decode check: idx may be delta coded
    d=np.stack([q(t[c+'lo'][sl],t[c+'hi'][sl]) for c in 'xyz'],1)
    return idx,d,sc
def dense(k):
    i,d,sc=packtarget(k); D=np.zeros((N,3),'f4'); D[i]=d*sc; return D
def dtxt(path):
    D=np.zeros((N,3),'f4')
    for l in open(path):
        p=l.split()
        if p and not l.startswith('#'): D[int(p[0])]=[float(x) for x in p[1:4]]
    return D
if __name__=='__main__':
    # validate decoding against the original text targets
    MH=sys.argv[2].rstrip('/')+'/'
    for k in ['macrodetails/universal-female-young-averagemuscle-averageweight','stomach/stomach-tone-incr']:
        a,bb=dense(k),dtxt(MH+k+'.target'); print(k,abs(a-bb).max(),abs(bb).max())
    names=[]
    for g in('female','male'):
        for r in('african','asian','caucasian'): names.append(('race',f'macrodetails/{r}-{g}-young'))
        for m in('min','average','max'):
            for w in('min','average','max'):
                names.append(('u',f'macrodetails/universal-{g}-young-{m}muscle-{w}weight'))
        for w in('min','average','max'):
            for h in('min','max'): names.append(('h',f'macrodetails/height/{g}-young-averagemuscle-{w}weight-{h}height'))
        names.append(('p',f'macrodetails/proportions/{g}-young-averagemuscle-averageweight-idealproportions'))
    for c in('mincup-averagefirmness','maxcup-averagefirmness','averagecup-maxfirmness','averagecup-minfirmness'):
        names.append(('b',f'breast/female-young-averagemuscle-averageweight-{c}'))
    for f in sorted(glob.glob(MH+'measure/*.target')):
        names.append(('m','measure/'+os.path.basename(f)[:-7]))
    for k in ['stomach/stomach-tone-decr','stomach/stomach-tone-incr','stomach/stomach-pregnant-incr','buttocks/buttocks-volume-decr','buttocks/buttocks-volume-incr','torso/torso-vshape-decr','torso/torso-vshape-incr','breast/breast-volume-vert-down','breast/breast-volume-vert-up','head/head-age-incr','head/head-age-decr','mouth/mouth-angles-up','head/head-oval','eyes/l-eye-scale-incr','eyes/r-eye-scale-incr']:
        names.append(('x',k))
    arrs=[];off=0;man={'arrays':{},'targets':{}}
    def add(name,a):
        global off
    blobs=[]
    pos=0
    def put(a):
        global pos
        a=np.ascontiguousarray(a); by=a.tobytes(); pad=(-len(by))%4; o=pos; blobs.append(by+b'\0'*pad); pos+=len(by)+pad; return o
    def arr(n,a,ty): man['arrays'][n]=[ty,put(a),a.size]
    arr('pos',b['positions'].astype('<f4'),'f4')
    arr('faces',b['faceVerts'].astype('<u2'),'u2'); arr('fuv',b['faceUVs'].astype('<u2'),'u2')
    arr('uv',b['uvs'].astype('<f4'),'f4')
    # top-4 skin weights
    wi=np.zeros((N,4),'u1');wv=np.zeros((N,4),'f4')
    for v in range(N):
        s,e=b['wOff'][v],b['wOff'][v+1]; o=np.argsort(-b['wVal'][s:e])[:4]
        wi[v,:len(o)]=b['wBone'][s:e][o]; wv[v,:len(o)]=b['wVal'][s:e][o]
    wv/=np.maximum(wv.sum(1,keepdims=True),1e-9)
    arr('wi',wi,'u1');arr('wv',wv.astype('<f4'),'f4')
    man['bones']=bm['bones'];man['joints']=bm['joints']
    for kind,k in names:
        D=dtxt(MH+k+'.target')
        i=np.nonzero(abs(D).max(1)>4e-4)[0]
        d=np.round(D[i]/.001).clip(-32767,32767).astype('<i2')
        s=k.split('/')[-1].replace('measure-','').replace('averagemuscle-averageweight-','') if kind in'mb' else k.split('/')[-1]
        man['targets'][s]=[put(np.diff(i,prepend=0).astype('<u2')),put(np.ascontiguousarray(d.T)),len(i)]
    h=json.dumps(man,separators=(',',':')).encode(); h+=b' '*((-len(h))%4)
    out=struct.pack('<I',len(h))+h+b''.join(blobs)
    z=gzip.compress(out,9); json.dump({'gz':base64.b64encode(z).decode()},open(OUT+'body.json','w')); print(len(out),len(z),len(names)); print(list(man['targets']))
