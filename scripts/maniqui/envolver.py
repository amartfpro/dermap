import numpy as np, dm, json, time
from scipy.spatial import cKDTree
from scipy.sparse import coo_matrix, diags, identity
from scipy.sparse.linalg import splu

def normales(V, F):
    n = np.cross(V[F[:, 1]] - V[F[:, 0]], V[F[:, 2]] - V[F[:, 0]])
    N = np.zeros_like(V)
    for k in range(3): np.add.at(N, F[:, k], n)
    return N / (np.linalg.norm(N, axis=1, keepdims=True) + 1e-12)

def laplaciano(nV, F):
    i = np.concatenate([F[:, 0], F[:, 1], F[:, 2], F[:, 1], F[:, 2], F[:, 0]])
    j = np.concatenate([F[:, 1], F[:, 2], F[:, 0], F[:, 0], F[:, 1], F[:, 2]])
    A = coo_matrix((np.ones(len(i)), (i, j)), shape=(nV, nV)).tocsr(); A.data[:] = 1
    g = np.asarray(A.sum(1)).ravel(); g[g == 0] = 1
    return identity(nV) - diags(1 / g) @ A

def envolver(X0, F, M, FM, libre, rondas=((30, 12, 3), (10, 8, 3), (4, 5, 3), (1.5, 3, 3), (0.6, 2, 4))):
    """X0: malla de Reom posada; M/FM: maniquí. libre: 1 = sin dato (sigue a sus vecinos)."""
    nV = len(X0); L = laplaciano(nV, F); LtL = (L.T @ L).tocsc()
    NM = normales(M, FM); tm = cKDTree(M)
    X = X0.copy(); dato = 1 - libre
    for alfa, umbral, iters in rondas:
        for _ in range(iters):
            NX = normales(X, F)
            # Reom → maniquí
            d, j = tm.query(X)
            ok = (d < umbral) & ((NX * NM[j]).sum(1) > 0.4)
            w = dato * ok
            C = np.where(ok[:, None], M[j], X)
            # maniquí → Reom (llena las zonas a las que no llega nadie)
            tx = cKDTree(X); d2, i2 = tx.query(M)
            ok2 = (d2 < umbral) & ((NM * NX[i2]).sum(1) > 0.4) & (dato[i2] > 0)
            acum = np.zeros((nV, 3)); cnt = np.zeros(nV)
            np.add.at(acum, i2[ok2], M[ok2]); np.add.at(cnt, i2[ok2], 1)
            w2 = (cnt > 0) * 0.5
            C2 = np.where(cnt[:, None] > 0, acum / np.maximum(cnt, 1)[:, None], X)
            eps = 1e-3
            A = alfa * LtL + diags(w + w2 + eps)
            B = alfa * (LtL @ X0) + w[:, None] * C + w2[:, None] * C2 + eps * X0
            lu = splu(A.tocsc())
            X = np.stack([lu.solve(B[:, k]) for k in range(3)], 1)
        print(f"  alfa {alfa}: dist media {tm.query(X[dato > 0])[0].mean():.2f} cm, máx {tm.query(X[dato > 0])[0].max():.1f}")
    return X
