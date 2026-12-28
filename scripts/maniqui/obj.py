import numpy as np
from scipy.sparse import coo_matrix
from scipy.sparse.csgraph import connected_components
def leer(f):
    V=[];F=[]
    for l in open(f):
        if l.startswith("v "): V.append([float(x) for x in l.split()[1:4]])
        elif l.startswith("f "):
            idx=[int(t.split("/")[0])-1 for t in l.split()[1:]]
            for k in range(1,len(idx)-1): F.append([idx[0],idx[k],idx[k+1]])
    return np.array(V),np.array(F)

import numpy as np
from scipy.sparse import coo_matrix
from scipy.sparse.csgraph import connected_components
def cuerpo(f):
    V,F=leer(f); n=len(V)
    A=coo_matrix((np.ones(F.size),(F.ravel(),np.roll(F,1,axis=1).ravel())),shape=(n,n))
    k,lab=connected_components(A,directed=False)
    c=np.bincount(lab).argmax(); keep=lab==c
    idx=np.where(keep)[0]; mp=-np.ones(n,int); mp[idx]=np.arange(len(idx))
    F=mp[F[keep[F].all(1)]]; return V[idx],F
