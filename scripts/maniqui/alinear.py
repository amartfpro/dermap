import numpy as np, dm
from obj import cuerpo
from scipy.spatial import cKDTree
def maniqui(ruta, altura):
    """Maniquí (OBJ de 3ds Max en milímetros, con un fondo aparte) en cm, pies en y = 0,
    centrado como el cuerpo de Dermap y a la altura dada."""
    V, F = cuerpo(ruta); V = V / 10.0
    V[:, 1] -= V[:, 1].min()
    V[:, 0] -= (V[:, 0].min() + V[:, 0].max()) / 2
    h = V[:, 1].max(); t = (V[:, 1] > 0.55 * h) & (V[:, 1] < 0.75 * h) & (np.abs(V[:, 0]) < 8)
    V[:, 2] -= (V[t, 2].min() + V[t, 2].max()) / 2
    V *= altura / h
    return V, F
def reom(mujer):
    pos, caras, _, _ = dm.leer_dmc2()
    if mujer:
        cab, f = dm.leer_dmf1(); pos = pos + dm.denso(f["mujer"], len(pos)); pos[:, 1] -= pos[:, 1].min()
    return pos, caras
def chamfer(A, B, ta=None):
    ta = ta or cKDTree(A); tb = cKDTree(B)
    return ta.query(B)[0].mean() + tb.query(A)[0].mean()
def ajustar_pose(pos, M):
    tm = cKDTree(M[::3])
    mejor = None
    def coste(p):
        P, _, _ = dm.posar(pos, p)
        return tm.query(P[::2])[0].mean() + cKDTree(P[::2]).query(M[::3])[0].mean()
    pose = {"hombroL": -10, "hombroR": -10, "codoL": 0, "codoR": 0, "caderaL": 0, "caderaR": 0}
    pasos = {"hombro": 4, "codo": 6, "cadera": 3}
    c0 = coste(pose)
    for ronda in range(4):
        for k, paso in pasos.items():
            for s in (1, -1):
                while True:
                    q = dict(pose); q[k + "L"] += s * paso; q[k + "R"] += s * paso
                    c = coste(q)
                    if c < c0 - 1e-4: pose, c0 = q, c
                    else: break
        pasos = {k: v / 2 for k, v in pasos.items()}
    return pose, c0
