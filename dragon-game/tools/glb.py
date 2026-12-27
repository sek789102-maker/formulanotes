import json,struct,numpy as np
CT={5120:np.int8,5121:np.uint8,5122:np.int16,5123:np.uint16,5125:np.uint32,5126:np.float32}
NC={'SCALAR':1,'VEC2':2,'VEC3':3,'VEC4':4,'MAT4':16}
class G:
    def __init__(s,p):
        b=open(p,'rb').read();l=struct.unpack('<I',b[12:16])[0]
        s.j=json.loads(b[20:20+l]);s.bin=b[20+l+8:]
    def acc(s,i):
        a=s.j['accessors'][i];v=s.j['bufferViews'][a['bufferView']]
        o=v.get('byteOffset',0)+a.get('byteOffset',0);n=NC[a['type']]
        r=np.frombuffer(s.bin,CT[a['componentType']],a['count']*n,o)
        return r.reshape(-1,n).copy() if n>1 else r.copy()
    def mesh(s,name):
        for m in s.j['meshes']:
            if m['name']==name:
                p=m['primitives'][0];A=p['attributes']
                return dict(P=s.acc(A['POSITION']).astype(float),N=s.acc(A['NORMAL']).astype(float),UV=s.acc(A['TEXCOORD_0']).astype(float),I=s.acc(p['indices']).reshape(-1,3).astype(int),mat=p['material'])
    def image(s,i):
        im=s.j['images'][i];v=s.j['bufferViews'][im['bufferView']];o=v.get('byteOffset',0)
        return im['name'],s.bin[o:o+v['byteLength']]
def comps(P,I):
    from scipy.sparse import coo_matrix
    from scipy.sparse.csgraph import connected_components
    _,w=np.unique(np.round(P,4),axis=0,return_inverse=True);w=w.ravel()
    J=w[I];n=w.max()+1
    e=np.concatenate([J[:,[0,1]],J[:,[1,2]]])
    c,l=connected_components(coo_matrix((np.ones(len(e)),(e[:,0],e[:,1])),(n,n)),directed=False)
    return c,l[w]
