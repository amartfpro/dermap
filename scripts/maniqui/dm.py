"""Lectura/escritura de los archivos de Dermap y esqueleto (LBS) en Python."""
import json, struct, base64, numpy as np
from pathlib import Path
M = Path(__file__).resolve().parents[2] / "src" / "modelos"

def leer_dmc2(ruta=M / "cuerpo-base.bin"):
    b = open(ruta, "rb").read()
    assert b[:4] == b"DMC2"
    nV, nT, nR = struct.unpack("<III", b[4:16])
    pos = np.frombuffer(b, np.float32, 3 * nV, 16).reshape(-1, 3).astype(np.float64)
    caras = np.frombuffer(b, np.uint32, 3 * nT, 16 + 12 * nV).reshape(-1, 3)
    return pos, caras, b, (nV, nT, nR)

def leer_dmf1(ruta=M / "cuerpo-formas.bin"):
    b = open(ruta, "rb").read()
    assert b[:4] == b"DMF1"
    largo = struct.unpack("<I", b[4:8])[0]
    cab = json.loads(b[8:8 + largo])
    al = lambda x: (x + 3) & ~3
    p = al(8 + largo)
    formas = {}
    for nombre in cab["formas"]:
        n = struct.unpack("<I", b[p:p + 4])[0]; p += 4
        idx = np.frombuffer(b, np.uint16, n, p).astype(np.int64); p = al(p + 2 * n)
        d = np.frombuffer(b, np.int16, 3 * n, p).reshape(-1, 3) * cab["escala"]; p = al(p + 6 * n)
        formas[nombre] = (idx, d)
    return cab, formas

def denso(forma, nV):
    idx, d = forma
    D = np.zeros((nV, 3)); D[idx] = d; return D

def escribir_dmf1(cab, densos, ruta):
    """densos: nombre → array (nV,3) en cm. Guarda solo los vértices que se mueven."""
    esc = cab["escala"]
    partes = [b"DMF1", struct.pack("<I", len(json.dumps(cab).encode())), json.dumps(cab).encode()]
    def alinear():
        n = sum(len(x) for x in partes)
        if n % 4: partes.append(b"\0" * (4 - n % 4))
    alinear()
    for nombre in cab["formas"]:
        D = densos[nombre]
        q = np.round(D / esc)
        assert np.abs(q).max() < 32767, nombre
        idx = np.where(np.abs(q).max(1) > 0)[0]
        partes.append(struct.pack("<I", len(idx)))
        partes.append(idx.astype(np.uint16).tobytes()); alinear()
        partes.append(q[idx].astype(np.int16).tobytes()); alinear()
    open(ruta, "wb").write(b"".join(partes))

ESQ = json.load(open(M / "esqueleto.json"))
BASE = json.load(open(M / "cuerpo-base.json"))
HUESOS = ESQ["huesos"]
NOMBRE = {h["n"]: i for i, h in enumerate(HUESOS)}
IDX = np.frombuffer(base64.b64decode(ESQ["indices"]), np.uint8).reshape(-1, 4).astype(np.int64)
PES = np.frombuffer(base64.b64decode(ESQ["pesos"]), np.uint8).reshape(-1, 4) / 255.0

def articulaciones(pos):
    a = {}
    for n, j in BASE["articulaciones"].items():
        v = np.array(j["v"]); w = np.array(j["w"])
        a[n] = (pos[v] * w[:, None]).sum(0) / w.sum()
    return a

def punto(a, r):
    if "c" in r: return a[r["c"]]
    return a[r["e"][0]] + r["t"] * (a[r["e"][1]] - a[r["e"][0]])

def huesos(pos):
    a = articulaciones(pos)
    return np.array([punto(a, h["cabeza"]) for h in HUESOS]), np.array([punto(a, h["cola"]) for h in HUESOS])

def peso_en(nombres):
    s = set(NOMBRE[n] for n in nombres)
    r = np.zeros(len(IDX))
    for k in range(4):
        m = np.isin(IDX[:, k], list(s)); r[m] += PES[m, k]
    return r

def rot(eje, ang):
    e = np.asarray(eje, float); e /= np.linalg.norm(e)
    K = np.array([[0, -e[2], e[1]], [e[2], 0, -e[0]], [-e[1], e[0], 0]])
    return np.eye(3) + np.sin(ang) * K + (1 - np.cos(ang)) * K @ K

def giros_pose(pos, pose):
    """Mismos giros que pose.ts (solo hombro, codo, cadera, rodilla) → {hueso: R propio}."""
    cab, col = huesos(pos)
    d = lambda n: (col[NOMBRE[n]] - cab[NOMBRE[n]]) / np.linalg.norm(col[NOMBRE[n]] - cab[NOMBRE[n]])
    g = {}
    def poner(n, eje, grados):
        if grados: g[NOMBRE[n]] = rot(eje, np.radians(grados)) @ g.get(NOMBRE[n], np.eye(3))
    for L in (True, False):
        s = ".L" if L else ".R"; sg = 1 if L else -1; k = "L" if L else "R"
        abd = pose.get("hombro" + k, 0); extra = max(0, abd - 30) * 0.35
        poner("shoulder01" + s, [0, 0, sg], extra)
        poner("upperarm01" + s, [0, 0, sg], abd - extra)
        poner("lowerarm01" + s, np.cross(d("upperarm02" + s), [0, 0, 1]), pose.get("codo" + k, 0))
        poner("upperleg01" + s, [0, 0, sg], pose.get("cadera" + k, 0))
        poner("lowerleg01" + s, np.cross(d("upperleg02" + s), [0, 0, -1]), pose.get("rodilla" + k, 0))
    return g, cab

def posar(pos, pose):
    """LBS: devuelve posiciones posadas y la matriz 3×4 de cada vértice."""
    g, cab = giros_pose(pos, pose)
    n = len(HUESOS); R = np.zeros((n, 3, 3)); T = np.zeros((n, 3))
    for b, h in enumerate(HUESOS):
        q = g.get(b, np.eye(3)); t = cab[b] - q @ cab[b]
        if h["p"] < 0: R[b], T[b] = q, t
        else:
            p = h["p"]; R[b] = R[p] @ q; T[b] = R[p] @ t + T[p]
    W = np.zeros((len(pos), n))
    for k in range(4): np.add.at(W, (np.arange(len(pos)), IDX[:, k]), PES[:, k])
    W /= W.sum(1, keepdims=True)
    Rv = np.einsum("vb,bij->vij", W, R); Tv = W @ T
    return np.einsum("vij,vj->vi", Rv, pos) + Tv, Rv, Tv

def cifrar(b: bytes) -> bytes:
    """Mezcla los bytes con una secuencia xorshift32 (la misma que src/modelos/fuente.ts). No es
    seguridad: es para que el cuerpo no quede en la aplicación en un formato legible tal cual."""
    a = np.frombuffer(b + b"\0" * (-len(b) % 4), np.uint32).copy()
    x = 0x6D61_6E69  # «mani»
    clave = np.empty(len(a), np.uint32)
    for i in range(len(a)):
        x ^= (x << 13) & 0xFFFFFFFF; x ^= x >> 17; x ^= (x << 5) & 0xFFFFFFFF
        clave[i] = x
    return (a ^ clave).tobytes()[:len(b)]
