import numpy as np
from scipy.spatial import cKDTree
from scipy.sparse import coo_matrix, diags
from envolver import normales
def vecinos(nV, F):
    i = np.concatenate([F[:, 0], F[:, 1], F[:, 2], F[:, 1], F[:, 2], F[:, 0]])
    j = np.concatenate([F[:, 1], F[:, 2], F[:, 0], F[:, 0], F[:, 1], F[:, 2]])
    A = coo_matrix((np.ones(len(i)), (i, j)), shape=(nV, nV)).tocsr(); A.data[:] = 1
    g = np.asarray(A.sum(1)).ravel(); g[g == 0] = 1
    return diags(1 / g) @ A
def relajar(X, F, M, FM, fijo, iters=30, paso=0.5):
    """Desliza los vértices por la superficie del maniquí hacia el centro de sus vecinos (quita
    arrugas y triángulos aplastados) y los vuelve a pegar a ella. `fijo` (0–1): cuánto se quedan quietos."""
    W = vecinos(len(X), F); NM = normales(M, FM); tm = cKDTree(M)
    mov = (1 - fijo)[:, None]
    for _ in range(iters):
        N = normales(X, F)
        D = W @ X - X
        D -= (D * N).sum(1, keepdims=True) * N
        Y = X + paso * D
        _, j = tm.query(Y)
        Y = Y - ((Y - M[j]) * NM[j]).sum(1, keepdims=True) * NM[j]
        X = X + mov * (Y - X)
    return X
