"""
Convierte el personaje Reom de CharMorph (malla de ComplexAce, formas y texturas de Hope;
licencia CC-BY) al formato de Dermap.

  pip install bpy numpy scipy pillow     (bpy es Blender como módulo de Python; Python 3.11)
  git clone --depth 1 https://github.com/Upliner/CharMorph-db  /ruta/CharMorph-db
  python3.11 scripts/convertir-reom.py /ruta/CharMorph-db

Pasos:
  1. Lee la malla (topología y UVs) del .blend y quita lo que no se ve: dientes, encías y lengua.
  2. La subdivide una vez (Catmull-Clark) como operador lineal S: así las formas, los pesos del
     esqueleto y las articulaciones se subdividen igual que la malla.
  3. Pasa a centímetros, con Y hacia arriba, mirando a +Z y con los pies en y = 0.
  4. Escribe en src/modelos/:
       cuerpo-base.bin    «DMC2»: malla soldada (para seleccionar, cortar y mapear) y malla de piel
                          (vértices partidos en las costuras de UV, para las texturas)
       cuerpo-base.json   altura y articulaciones (conjuntos de vértices con peso)
       cuerpo-formas.bin  «DMF1»: las formas del cuerpo (sexo, peso, músculo, medidas…)
       esqueleto.json     huesos (nombres de Dermap) y 4 pesos por vértice
       piel/*.jpg         texturas de piel clara y oscura (2K) y de los ojos
"""
import json, struct, sys
from pathlib import Path
import numpy as np
import scipy.sparse as sp
from PIL import Image

DB = Path(sys.argv[1] if len(sys.argv) > 1 else "/home/claude/charmorph/db")
R = DB / "characters" / "reom"
SALIDA = Path(__file__).resolve().parent.parent / "src" / "modelos"

# Materiales de Reom (orden de config.yaml) y qué hacemos con cada uno.
MATERIALES = ["Sclera_Cornea", "Iris", "Pupil", "Face", "Torso", "Arms", "Legs", "Mouth", "Tongue", "Gums", "Teeth"]
QUITAR = {"Tongue", "Gums", "Teeth"}

# Formas que usa Dermap: nombre en Dermap → archivo de Reom.
FORMAS = {
    "mujer": "Body_FemaleNew", "grasa": "Body_ReomFat", "musculo": "Body_ReomMuscle", "altura": "Body_Height",
    "edad": "Body_Age", "pecho": "Chest_Breast Size", "hombros": "Shoulders_ShoulderWidth", "espalda": "Shoulders_ShoulderBladeWidth",
    "trapecio": "Shoulders_TrapeziusSize", "costillas": "Torso_RibsWidth", "cadera": "Waist_HipWidth", "gluteos": "Waist_GluteSize",
    "biceps": "Arms_BicepSize", "triceps": "Arms_TricepSize", "antebrazo": "Arms_ForearmGirth", "manos": "Hands_Handsize",
    "muslos": "Legs_ThighSize", "cuadriceps": "Legs_QuadsSize", "isquios": "Legs_HamstringSize", "gemelos": "Legs_CalvesSize",
    "pies": "Legs_FeetSize", "cuello": "Neck_Girth", "largoCuello": "Neck_Length", "ombligo": "Stomach_NavelPortrusion ",
}

# ── 1. Malla ────────────────────────────────────────────────────────────────────
import bpy  # noqa: E402

bpy.ops.wm.open_mainfile(filepath=str(R / "char.blend"))
me = bpy.data.objects["cm_reom"].data
base = np.load(R / "morphs/L1/Default.npy").astype(np.float64)  # (n, 3) m, Z arriba
caras_orig, uv_orig, mat_orig = [], [], []
uvd = me.uv_layers.active.data
for p in me.polygons:
    if MATERIALES[p.material_index] in QUITAR:
        continue
    caras_orig.append(list(p.vertices))
    uv_orig.append([tuple(uvd[l].uv) for l in p.loop_indices])
    mat_orig.append(p.material_index)

usados = sorted({v for c in caras_orig for v in c})
viejo_a_nuevo = -np.ones(len(base), np.int64)
viejo_a_nuevo[usados] = np.arange(len(usados))
caras = [[int(viejo_a_nuevo[v]) for v in c] for c in caras_orig]
nV = len(usados)
print(f"Malla: {nV} vértices, {len(caras)} caras (sin boca interior)")

# Aplanar a la nueva numeración: matriz de compactación C (nV × n original).
C = sp.csr_matrix((np.ones(nV), (np.arange(nV), usados)), shape=(nV, len(base)))

# ── 2. Catmull-Clark como operador lineal ───────────────────────────────────────
aristas: dict[tuple[int, int], list[int]] = {}
for f, c in enumerate(caras):
    for i in range(len(c)):
        a, b = c[i], c[(i + 1) % len(c)]
        aristas.setdefault((min(a, b), max(a, b)), []).append(f)
lista_aristas = list(aristas)
indice_arista = {e: i for i, e in enumerate(lista_aristas)}
nE, nF = len(lista_aristas), len(caras)
# Nuevos vértices: [vértices originales | puntos de arista | puntos de cara].
filas, cols, vals = [], [], []
def poner(fila, col, val):
    filas.append(fila); cols.append(col); vals.append(val)

# Puntos de cara: media de sus vértices.
def fila_cara(f):
    c = caras[f]
    return {v: 1 / len(c) for v in c}
FP = [fila_cara(f) for f in range(nF)]

borde_vecinos: dict[int, list[int]] = {}
for (a, b), fs in aristas.items():
    if len(fs) == 1:
        borde_vecinos.setdefault(a, []).append(b)
        borde_vecinos.setdefault(b, []).append(a)

for e, ((a, b), fs) in enumerate(aristas.items()):
    fila = nV + e
    if len(fs) == 2:
        poner(fila, a, 0.25); poner(fila, b, 0.25)
        for f in fs:
            for v, w in FP[f].items():
                poner(fila, v, 0.25 * w)
    else:
        poner(fila, a, 0.5); poner(fila, b, 0.5)
for f in range(nF):
    for v, w in FP[f].items():
        poner(nV + nE + f, v, w)

caras_de_v: dict[int, list[int]] = {}
aristas_de_v: dict[int, list[tuple[int, int]]] = {}
for f, c in enumerate(caras):
    for v in c:
        caras_de_v.setdefault(v, []).append(f)
for (a, b) in lista_aristas:
    aristas_de_v.setdefault(a, []).append((a, b)); aristas_de_v.setdefault(b, []).append((a, b))
for v in range(nV):
    if v in borde_vecinos and len(borde_vecinos[v]) == 2:
        # Vértice de borde: 3/4 él y 1/8 cada vecino de borde.
        poner(v, v, 0.75)
        for u in borde_vecinos[v]:
            poner(v, u, 0.125)
        continue
    fs, es = caras_de_v[v], aristas_de_v[v]
    n = len(es)
    # (Q + 2R + (n − 3)P) / n; Q = media de puntos de cara, R = media de puntos medios de arista.
    for f in fs:
        for u, w in FP[f].items():
            poner(v, u, w / len(fs) / n)
    for (a, b) in es:
        poner(v, a, 0.5 * 2 / len(es) / n); poner(v, b, 0.5 * 2 / len(es) / n)
    poner(v, v, (n - 3) / n)
S = sp.csr_matrix((vals, (filas, cols)), shape=(nV + nE + nF, nV))
nS = S.shape[0]
print(f"Subdividida: {nS} vértices")
assert nS < 65536, "Los índices de las formas son de 16 bits"

# Caras nuevas (cuadriláteros → dos triángulos), con UVs por esquina y material.
tri, tri_uv, tri_mat = [], [], []
for f, c in enumerate(caras):
    k = len(c)
    uv = uv_orig[f]
    centro_uv = tuple(np.mean(uv, axis=0))
    pc = nV + nE + f
    for i in range(k):
        a, b, z = c[i], c[(i + 1) % k], c[i - 1]
        ea = nV + indice_arista[(min(a, b), max(a, b))]
        ez = nV + indice_arista[(min(z, a), max(z, a))]
        uva, uvb, uvz = uv[i], uv[(i + 1) % k], uv[i - 1]
        uv_ea = tuple((np.array(uva) + uvb) / 2)
        uv_ez = tuple((np.array(uvz) + uva) / 2)
        quad = [a, ea, pc, ez]
        quv = [uva, uv_ea, centro_uv, uv_ez]
        for t in ((0, 1, 2), (0, 2, 3)):
            tri.append([quad[j] for j in t]); tri_uv.append([quv[j] for j in t]); tri_mat.append(mat_orig[f])

M = (S @ C).tocsr()  # de la malla original de Reom a la subdividida

# ── 3. Unidades y ejes ─────────────────────────────────────────────────────────
def a_dermap(x: np.ndarray) -> np.ndarray:
    """Blender (m, Z arriba, mirando a −Y) → Dermap (cm, Y arriba, mirando a +Z)."""
    return np.stack([x[:, 0], x[:, 2], -x[:, 1]], 1) * 100

pos = a_dermap(M @ base)
suelo = pos[:, 1].min()
pos[:, 1] -= suelo
# Centrado: x = 0 en el plano de simetría y z = 0 en la profundidad media del tronco (las
# vistas de cámara de Dermap miran al centro del cuerpo).
tronco = (pos[:, 1] > 0.55 * pos[:, 1].max()) & (pos[:, 1] < 0.75 * pos[:, 1].max()) & (np.abs(pos[:, 0]) < 8)
pos[:, 2] -= (pos[tronco, 2].min() + pos[tronco, 2].max()) / 2
altura = float(pos[:, 1].max())
print(f"Altura base: {altura:.1f} cm")

# ── 4a. Malla de piel: vértices partidos por UV, triángulos ordenados por material ─────────
orden = sorted(range(len(tri)), key=lambda t: tri_mat[t])
clave_a_render: dict[tuple[int, float, float], int] = {}
render_geo, render_uv, render_idx = [], [], []
grupos: list[list] = []  # [material, primer índice, número de índices]
for t in orden:
    m = MATERIALES[tri_mat[t]]
    if not grupos or grupos[-1][0] != m:
        grupos.append([m, len(render_idx), 0])
    for v, uv in zip(tri[t], tri_uv[t]):
        k = (v, round(uv[0], 5), round(uv[1], 5))
        if k not in clave_a_render:
            clave_a_render[k] = len(render_geo); render_geo.append(v); render_uv.append(uv)
        render_idx.append(clave_a_render[k])
    grupos[-1][2] += 3
# Triángulos de la malla soldada, en el mismo orden (el triángulo i de piel es el i soldado).
geo_idx = np.array([tri[t] for t in orden], np.uint32).ravel()
nR = len(render_geo)
print(f"Piel: {nR} vértices de render, {len(render_idx) // 3} triángulos, grupos {[(g[0], g[2] // 3) for g in grupos]}")

with open(SALIDA / "cuerpo-base.bin", "wb") as f:
    nT = len(geo_idx) // 3
    f.write(b"DMC2" + struct.pack("<III", nS, nT, nR))
    f.write(pos.astype(np.float32).tobytes())
    f.write(geo_idx.tobytes())
    f.write(np.array(render_geo, np.uint32).tobytes())
    uv = np.array(render_uv, np.float32)
    f.write(uv.tobytes())
    # render_idx es el mismo orden de triángulos que geo_idx: basta guardar el de piel.
    f.write(np.array(render_idx, np.uint32).tobytes())

# ── 4b. Articulaciones (conjuntos de vértices con peso de CharMorph) ─────────────────
def leer_npz_nombres(ruta):
    d = np.load(ruta)
    nombres = d["names"].tobytes().decode().split("\0")
    cnt, idx, w = d["cnt"], d["idx"], d["weights"]
    out, p = {}, 0
    for n, c in zip(nombres, cnt):
        out[n] = (idx[p:p + c].astype(np.int64), w[p:p + c].astype(np.float64)); p += c
    return out

juntas = leer_npz_nombres(R / "joints/rigify.npz")
def junta_sub(nombre):
    """Vértices y pesos de una articulación en la malla subdividida (los originales conservan su índice)."""
    idx, w = juntas[nombre]
    nuevo = viejo_a_nuevo[idx]
    ok = nuevo >= 0
    return nuevo[ok].tolist(), (w[ok] / w[ok].sum()).round(5).tolist()

# Huesos del metarig (cuerpo), en orden padre → hijo, y su nombre en Dermap.
def lados(nombre_mr, nombre_dm):
    return [(nombre_mr.format(L=L), nombre_dm.format(s=s)) for L, s in (("L", ".L"), ("R", ".R"))]
CADENA = [("spine", "spine05", None), ("spine.001", "spine04", "spine"), ("spine.002", "spine03", "spine.001"),
          ("spine.003", "spine02", "spine.002"), ("spine.004", "neck01", "spine.003"), ("spine.005", "neck02", "spine.004"),
          ("spine.006", "head", "spine.005")]
for L in "LR":
    s = "." + L
    CADENA += [(f"pelvis.{L}", f"pelvis{s}", "spine"), (f"breast.{L}", f"breast{s}", "spine.003"),
               (f"shoulder.{L}", f"shoulder01{s}", "spine.003"), (f"upper_arm.{L}", f"upperarm{s}", f"shoulder.{L}"),
               (f"forearm.{L}", f"lowerarm{s}", f"upper_arm.{L}"), (f"hand.{L}", f"wrist{s}", f"forearm.{L}")]
    for k in range(1, 5):
        CADENA.append((f"palm.0{k}.{L}", f"metacarpal{k}{s}", f"hand.{L}"))
    for f_mr, f_dm, palma in (("thumb", 1, 1), ("f_index", 2, 1), ("f_middle", 3, 2), ("f_ring", 4, 3), ("f_pinky", 5, 4)):
        padre = f"palm.0{palma}.{L}"
        for k in range(1, 4):
            CADENA.append((f"{f_mr}.0{k}.{L}", f"finger{f_dm}-{k}{s}", padre)); padre = f"{f_mr}.0{k}.{L}"
    CADENA += [(f"thigh.{L}", f"upperleg{s}", "spine"), (f"shin.{L}", f"lowerleg{s}", f"thigh.{L}"),
               (f"foot.{L}", f"foot{s}", f"shin.{L}"), (f"toe.{L}", f"toe{s}", f"foot.{L}")]

# Articulaciones con los nombres que usa el código de Dermap (ejes del brazo y la pierna).
ALIAS = {}
for L, l in (("L", "l"), ("R", "r")):
    ALIAS.update({f"joint_upper_arm.{L}_head": f"{l}-shoulder", f"joint_upper_arm.{L}_tail": f"{l}-elbow",
                  f"joint_forearm.{L}_tail": f"{l}-hand", f"joint_thigh.{L}_head": f"{l}-upper-leg",
                  f"joint_thigh.{L}_tail": f"{l}-knee", f"joint_shin.{L}_tail": f"{l}-ankle"})

articulaciones: dict[str, dict] = {}
def articulacion(nombre_junta):
    nombre = ALIAS.get(nombre_junta, nombre_junta.removeprefix("joint_"))
    if nombre not in articulaciones:
        v, w = junta_sub(nombre_junta)
        articulaciones[nombre] = {"v": v, "w": w}
    return nombre

cabeza_de, cola_de = {}, {}
for mr, dm, padre in CADENA:
    cola_de[mr] = articulacion(f"joint_{mr}_tail")
    cabeza_de[mr] = articulacion(f"joint_{mr}_head") if f"joint_{mr}_head" in juntas else cola_de[padre]

# Huesos de Dermap: los segmentos de brazo y pierna van partidos en dos (como en rigify, para
# que el giro del antebrazo se reparta) y los «.001» cuelgan del primero.
huesos, indice_dm = [], {}
def anadir(n, padre, cabeza, cola):
    indice_dm[n] = len(huesos)
    huesos.append({"n": n, "p": indice_dm[padre] if padre else -1, "cabeza": cabeza, "cola": cola})
nombre_dm = {mr: dm for mr, dm, _ in CADENA}
PARTIDOS = {"upperarm", "lowerarm", "upperleg", "lowerleg"}
ultimo_de = {}
for mr, dm, padre in CADENA:
    p = ultimo_de.get(padre) if padre else None
    cab, col = {"c": cabeza_de[mr]}, {"c": cola_de[mr]}
    base_dm, lado = dm.rsplit(".", 1) if "." in dm else (dm, "")
    if base_dm in PARTIDOS:
        medio = {"e": [cabeza_de[mr], cola_de[mr]], "t": 0.5}
        anadir(f"{base_dm}01.{lado}", p, cab, medio)
        anadir(f"{base_dm}02.{lado}", f"{base_dm}01.{lado}", medio, col)
        ultimo_de[mr] = f"{base_dm}02.{lado}"
    else:
        anadir(dm, p, cab, col)
        ultimo_de[mr] = dm

# Pesos de los huesos DEF de rigify → huesos de Dermap. Los de la cara, los ojos y la boca pasan a la cabeza.
pesos_def = leer_npz_nombres(R / "weights/rigify.npz")
def destino(def_nombre):
    n = def_nombre.removeprefix("DEF-")
    for mr, dm, _ in CADENA:
        b = dm.rsplit(".", 1)[0] if "." in dm else dm
        lado = dm.rsplit(".", 1)[1] if "." in dm else ""
        if n == mr:
            return f"{b}01.{lado}" if b in PARTIDOS else dm
        if b in PARTIDOS and n == mr.replace(f".{lado}", f".{lado}.001"):
            return f"{b}02.{lado}"
    if n == "corrective_smooth_inv":
        return None
    return "head"
W = sp.lil_matrix((len(base), len(huesos)))
sin_destino = set()
for n, (idx, w) in pesos_def.items():
    d = destino(n)
    if d is None:
        sin_destino.add(n); continue
    j = indice_dm[d]
    for i, x in zip(idx, w):
        W[i, j] += x
Wsub = (M @ W.tocsr()).toarray()
indices = np.zeros((nS, 4), np.uint8); pesos = np.zeros((nS, 4), np.uint8)
for i in range(nS):
    fila = Wsub[i]
    top = np.argsort(-fila)[:4]
    w = np.clip(fila[top], 0, None)
    if w.sum() <= 0:
        top, w = np.array([indice_dm["spine05"], 0, 0, 0]), np.array([1.0, 0, 0, 0])
    w = w / w.sum()
    q = np.floor(w * 255).astype(int); q[0] += 255 - q.sum()
    indices[i], pesos[i] = top, q
import base64
json.dump({
    "fuente": "Reom (CharMorph): malla de ComplexAce, formas y texturas de Hope, CC-BY. Rig rigify de CharMorph.",
    "huesos": huesos,
    "indices": base64.b64encode(indices.tobytes()).decode(),
    "pesos": base64.b64encode(pesos.tobytes()).decode(),
}, open(SALIDA / "esqueleto.json", "w"))
print(f"Esqueleto: {len(huesos)} huesos")

json.dump({"origen": "Reom (CharMorph), CC-BY", "unidades": "cm", "altura": round(altura, 2), "articulaciones": articulaciones},
          open(SALIDA / "cuerpo-base.json", "w"), separators=(",", ":"))

# ── 4c. Formas ───────────────────────────────────────────────────────────────────
def forma(archivo):
    p = R / "morphs/L2" / archivo
    if (p.with_suffix(".npy")).exists():
        d = np.load(p.with_suffix(".npy")).astype(np.float64)
    else:
        z = np.load(str(p) + ".npz"); d = np.zeros_like(base); d[z["idx"]] = z["delta"]
    return a_dermap(M @ d)
ESCALA = 0.002  # cm por unidad
cab = json.dumps({"formas": list(FORMAS), "articulaciones": [], "escala": ESCALA}).encode()
partes = [b"DMF1", struct.pack("<I", len(cab)), cab]
def alinear():
    largo = sum(len(x) for x in partes)
    if largo % 4: partes.append(b"\0" * (4 - largo % 4))
alinear()
for nombre, archivo in FORMAS.items():
    d = forma(archivo)
    idx = np.nonzero(np.abs(d).max(1) > 0.004)[0]
    q = np.round(d[idx] / ESCALA)
    assert np.abs(q).max() < 32767, nombre
    partes.append(struct.pack("<I", len(idx))); partes.append(idx.astype(np.uint16).tobytes()); alinear()
    partes.append(q.astype(np.int16).tobytes()); alinear()
    print(f"  forma {nombre}: {len(idx)} vértices, máx {np.abs(d).max():.1f} cm")
open(SALIDA / "cuerpo-formas.bin", "wb").write(b"".join(partes))

# ── 4d. Texturas ─────────────────────────────────────────────────────────────────
T = R / "textures/4K"
piel = SALIDA / "piel"; piel.mkdir(exist_ok=True)
for tono in ("Light", "Dark"):
    for zona in ("Face", "Torso", "Arms", "Legs"):
        Image.open(T / f"{tono}Skin_{zona}_BaseColor.jpg").convert("RGB").resize((2048, 2048), Image.LANCZOS) \
            .save(piel / f"{tono.lower()}-{zona.lower()}.jpg", quality=86, optimize=True, progressive=True)
for origen, destino_ in (("Iris_BaseColor_Edit.jpg", "iris.jpg"), ("EyeSclera_BaseColor.jpg", "esclerotica.jpg")):
    Image.open(T / origen).convert("RGB").resize((1024, 1024), Image.LANCZOS).save(piel / destino_, quality=86, optimize=True)
json.dump({"grupos": grupos}, open(piel / "grupos.json", "w"))
print("Listo")
