#!/usr/bin/env python3
"""
Ajusta el cuerpo de Reom a la forma de dos maniquíes (hombre y mujer) sin cambiar su topología:
los lienzos guardados siguen valiendo y se conservan esqueleto, formas, posturas y topes.

Uso (lee el Reom de src/modelos, el que deja scripts/convertir-reom.py; solo necesita numpy y scipy):
    python scripts/maniqui/ajustar.py Mannequin_male.obj Mannequin_female.obj

Escribe src/modelos/privado/cuerpo-base.dmx y cuerpo-formas.dmx, que git ignora. Si están, la
aplicación usa este cuerpo (y va dentro del ejecutable al compilarla); si no, usa Reom tal cual.

Los maniquíes («Male mannequin» y «Female mannequin» de minusdegree-cho en CGTrader, Royalty
Free) NO están en el repositorio, ni el cuerpo que sale de ellos: su licencia no permite
redistribuirlos. Dentro de la aplicación sí pueden ir, mientras no se puedan sacar de ella como
modelo: por eso el cuerpo va mezclado (dm.cifrar) y no en un formato 3D estándar.

Pasos, para cada sexo:
  1. Se pone Reom en la postura del maniquí (hombros, codos, caderas) buscando la que menos
     distancia deja entre las dos superficies.
  2. Ajuste no rígido: la malla se pega al maniquí poco a poco (Laplaciano de los
     desplazamientos, con correspondencias en los dos sentidos). Las manos (y los pies de la
     mujer, que en el maniquí está de puntillas) no se ajustan: conservan la forma de Reom.
  3. Relajación tangencial sobre el maniquí (quita arrugas y triángulos aplastados).
  4. Vuelta a la postura base (inversa del skinning de cada vértice).
Después: simetría izquierda–derecha, ojos convertidos en piel que tapa los párpados, la forma
«mujer» nueva, músculo y grasa como inflado suave (uno por sexo) y las medidas suavizadas.
"""
import sys, json, argparse
from pathlib import Path
sys.path.insert(0, str(Path(__file__).parent))
import numpy as np, dm
from alinear import maniqui, reom, ajustar_pose
from envolver import envolver, normales
from relajar import relajar, vecinos
from collections import defaultdict
from scipy.spatial import cKDTree
from scipy.sparse import identity
from scipy.sparse.linalg import spsolve

ap = argparse.ArgumentParser()
ap.add_argument("hombre"); ap.add_argument("mujer")
args = ap.parse_args()

pos0, F, _, _ = dm.leer_dmc2(); F = F.astype(np.int64); nV = len(pos0)
cab, formas = dm.leer_dmf1()
grupos = json.load(open(dm.M / "piel/grupos.json"))["grupos"]
ojos_t = sum(c for g, s, c in grupos if g in ("Sclera_Cornea", "Iris", "Pupil")) // 3
ojos = np.zeros(nV, bool); ojos[np.unique(F[:ojos_t])] = True
mano = dm.peso_en([h["n"] for h in dm.HUESOS if h["n"].startswith(("wrist", "finger", "metacarpal"))])
pie = dm.peso_en([h["n"] for h in dm.HUESOS if h["n"].startswith(("foot", "toe"))])

res = {}
for s, ruta in (("male", args.hombre), ("female", args.mujer)):
    pos, _ = reom(s == "female")
    M, FM = maniqui(ruta, pos[:, 1].max())
    pose, c = ajustar_pose(pos, M); print(s, pose, round(c, 2))
    P, R, T = dm.posar(pos, pose)
    libre = np.clip(2 * mano, 0, 1)
    if s == "female": libre = np.maximum(libre, np.clip(2 * pie, 0, 1))
    libre = np.maximum(libre, ojos.astype(float))
    X = envolver(P, F, M, FM, libre)
    Y = relajar(X, F, M, FM, libre, 30)
    # Ojos: de momento siguen a la cara de alrededor (luego se convierten en piel, tapar_ojos).
    cara = (~ojos) & (P[:, 1] > P[:, 1].max() - 30)
    t = cKDTree(P[cara]); d, j = t.query(P[ojos], k=12)
    desp = (Y[cara] - P[cara])[j].mean(1)
    Y[ojos] = P[ojos] + desp + np.array([0, 0, -1.0])
    # Vuelta a la postura base (inversa del LBS de cada vértice).
    rest = np.einsum("vij,vj->vi", np.linalg.inv(R), Y - T)
    rest[:, 1] -= rest[:, 1].min()
    res[s] = rest

# ── Formas y escritura ──
j = cKDTree(pos0).query(pos0 * [-1, 1, 1])[1]
sim = lambda X: (X + X[j] * [-1, 1, 1]) / 2
# Bordes de las aberturas de los párpados: aristas de la malla sin ojos que solo tienen un triángulo.
sin_ojos = F[ojos_t:]
aristas = np.sort(np.concatenate([sin_ojos[:, [0, 1]], sin_ojos[:, [1, 2]], sin_ojos[:, [2, 0]]]), 1)
u, c = np.unique(aristas, axis=0, return_counts=True)
borde = u[c == 1]
ady = defaultdict(list)
for a, b in borde: ady[a].append(b); ady[b].append(a)
def lazos():
    vistos = set(); r = []
    for v0 in list(ady):
        if v0 in vistos: continue
        lazo = [v0]; vistos.add(v0); prev = None; v = v0
        while True:
            sig = [w for w in ady[v] if w != prev and (w not in vistos or (w == v0 and len(lazo) > 2))]
            if not sig: break
            w = sig[0]
            if w == v0: break
            lazo.append(w); vistos.add(w); prev, v = v, w
        r.append(np.array(lazo))
    return r
centros_ojo = [pos0[ojos & (pos0[:, 0] > 0)].mean(0), pos0[ojos & (pos0[:, 0] < 0)].mean(0)]
LAZOS = []
for co in centros_ojo:
    L = min(lazos(), key=lambda l: np.linalg.norm(pos0[l].mean(0) - co))
    LAZOS.append(L)
print("lazos de los párpados:", [len(l) for l in LAZOS])

def tapar_ojos(X):
    """La parte delantera de cada ojo se convierte en una membrana que cubre la abertura de los
    párpados: su borde llega justo al de la abertura y su altura sigue la curva de la cara."""
    X = X.copy()
    for lado, L in zip((pos0[:, 0] > 0, pos0[:, 0] < 0), LAZOS):
        ojo = np.where(ojos & lado)[0]
        aro = X[L]; c = aro.mean(0)
        # Marco local: n = normal media de la cara alrededor, (e1, e2) en el plano.
        cerca = np.where((~ojos) & (np.linalg.norm(X - c, axis=1) < 4))[0]
        Q = X[cerca] - c
        _, _, vt = np.linalg.svd(Q - Q.mean(0)); n = vt[2]
        if n[2] < 0: n = -n
        e1 = np.cross([0, 1, 0], n); e1 /= np.linalg.norm(e1); e2 = np.cross(n, e1)
        # Altura de la cara: superficie cuadrática ajustada a los vértices de alrededor.
        x, y, z = Q @ e1, Q @ e2, Q @ n
        A = np.stack([np.ones_like(x), x, y, x * x, x * y, y * y], 1)
        k = np.linalg.lstsq(A, z, rcond=None)[0]
        alto = lambda x, y: np.stack([np.ones_like(x), x, y, x * x, x * y, y * y], 1) @ k
        # Borde de la abertura en polares.
        ax, ay = (aro - c) @ e1, (aro - c) @ e2
        ang = np.arctan2(ay, ax); rad = np.hypot(ax, ay); o = np.argsort(ang)
        ang, rad = ang[o], rad[o]
        ang = np.concatenate([ang - 2 * np.pi, ang, ang + 2 * np.pi]); rad = np.tile(rad, 3)
        # Ojo (en la malla de Reom, sin ajustar): parte delantera en polares, desde su eje.
        p0 = pos0[ojo]; c0 = p0.mean(0)
        d0 = p0 - c0
        delante_ = d0[:, 2] > -0.2 * np.abs(d0).max()
        r0 = np.hypot(d0[:, 0], d0[:, 1]); rmax = r0[delante_].max()
        t = np.arctan2(d0[:, 1], d0[:, 0])
        # Ángulo del ojo → ángulo de la abertura (ejes x e y de Reom ≈ e1, e2 de la cara).
        s_ = np.clip(r0 / rmax, 0, 1) * 1.04
        R_ = np.interp(t, ang, rad)
        px, py = s_ * R_ * np.cos(t), s_ * R_ * np.sin(t)
        pz = alto(px, py) - 0.02
        P = c + px[:, None] * e1 + py[:, None] * e2 + pz[:, None] * n
        # La parte de atrás, dentro de la cabeza.
        atras = c - 1.5 * n + (d0 * 0.5)
        X[ojo] = np.where(delante_[:, None], P, atras)
    return X

m = sim(tapar_ojos(res["male"])); f = sim(tapar_ojos(res["female"]))
m[:, 1] -= m[:, 1].min(); f[:, 1] -= f[:, 1].min()
D = {n: dm.denso(formas[n], nV) for n in cab["formas"]}
D["mujer"] = f - m
W = vecinos(nV, F)
def suavizar(X, k):
    for _ in range(k): X = X + 0.5 * (W @ X - X)
    return X
# Músculo y grasa: solo como inflado perpendicular a la piel del maniquí (volumen sin el relieve
# ni los pezones o pliegues propios de Reom). El inflado de Reom se mide con sus normales y se
# suaviza; luego se aplica con las de la forma nueva. La mujer usa las suyas.
def difundir(h, t):
    """Suavizado amplio (difusión implícita): reparte el volumen sin escalones."""
    L = identity(nV) - W
    return spsolve((identity(nV) + t * L).tocsc(), h)
# Para la mujer, formas propias de músculo y grasa: inflar el pecho con las normales del de
# hombre (plano) lo deja en punta.
mujer_reom = dm.denso(formas["mujer"], nV)
cab["formas"] = cab["formas"] + ["musculoMujer", "grasaMujer"]
for sufijo, base, reom_ in (("", m, pos0), ("Mujer", f, pos0 + mujer_reom)):
    N0_ = normales(reom_, F)
    Nb = normales(base, F)
    Nb = np.stack([difundir(Nb[:, k], 30.0) for k in range(3)], 1)
    Nb /= np.linalg.norm(Nb, axis=1, keepdims=True)
    for n in ("musculo", "grasa"):
        orig = dm.denso(formas[n], nV)
        h = (orig * N0_).sum(1)
        # La grasa no hunde la piel: en Reom el pliegue bajo la barriga sí, y en un maniquí se ve
        # como una costura.
        if n == "grasa": h = np.maximum(h, 0)
        h = difundir(h, 60.0 if n == "grasa" else 20.0)
        D[n + sufijo] = sim(h[:, None] * Nb)
for n in cab["formas"]:
    if n in ("mujer", "altura", "edad", "musculo", "grasa", "musculoMujer", "grasaMujer"): continue
    D[n] = suavizar(D[n], 15)
# Se escribe en src/modelos/privado (fuera del repositorio), mezclado: ver dm.cifrar.
import tempfile, struct
PRIV = dm.M / "privado"; PRIV.mkdir(exist_ok=True)
with tempfile.TemporaryDirectory() as tmp:
    tmp = Path(tmp)
    dm.escribir_dmf1(cab, D, tmp / "formas.bin")
    (PRIV / "cuerpo-formas.dmx").write_bytes(dm.cifrar((tmp / "formas.bin").read_bytes()))
base = bytearray((dm.M / "cuerpo-base.bin").read_bytes())
assert struct.unpack("<I", base[4:8])[0] == nV
base[16:16 + 12 * nV] = m.astype(np.float32).tobytes()
(PRIV / "cuerpo-base.dmx").write_bytes(dm.cifrar(bytes(base)))
print("Cuerpo de maniquí en", PRIV, "· altura", round(float(m[:, 1].max()), 2), "cm")
