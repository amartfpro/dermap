import type { Cuerpo, Lado } from "./cuerpo";
import {
  deltaMush,
  hueso,
  HUESO_DE_ARTICULACION,
  huesosAfectados,
  HUESOS,
  mascaraArticulaciones,
  moverConHueso,
  pesoEnHuesos,
  posar,
  posicionesHuesos,
  type GiroHueso,
} from "./esqueleto";

type P3 = [number, number, number];

/**
 * Postura del cuerpo (RF-13), en grados. 0 = la postura de la malla base (brazos en «A»).
 *  - hombro: + sube el brazo de lado hacia la «T», − lo baja hacia el costado.
 *  - brazo: + lleva el brazo hacia delante, − hacia atrás.
 *  - codo: flexión desde la postura base (que ya lo dobla unos 45°); − lo estira, hasta ~160°.
 *  - rodilla: flexión (0 = recta).
 *  - muneca: + dobla la mano hacia la palma.
 *  - dedos: + los cierra hacia la palma (0 = como en la malla base, casi estirados).
 *  - cadera: + abre la pierna, − la cierra.
 *  - pierna: + levanta la pierna hacia delante, − hacia atrás.
 *  - cabeza: giro a la izquierda (+) o a la derecha (−).
 * Se aplica con el esqueleto del cuerpo (esqueleto.ts). Solo cambia lo que se ve: los
 * lienzos se aplanan siempre en la postura base.
 */
export interface Pose {
  hombroL: number;
  hombroR: number;
  brazoL: number;
  brazoR: number;
  codoL: number;
  codoR: number;
  munecaL: number;
  munecaR: number;
  dedosL: number;
  dedosR: number;
  caderaL: number;
  caderaR: number;
  piernaL: number;
  piernaR: number;
  rodillaL: number;
  rodillaR: number;
  cabeza: number;
}

export const POSE_RECTA: Pose = {
  hombroL: 0,
  hombroR: 0,
  brazoL: 0,
  brazoR: 0,
  codoL: 0,
  codoR: 0,
  munecaL: 0,
  munecaR: 0,
  dedosL: 0,
  dedosR: 0,
  caderaL: 0,
  caderaR: 0,
  piernaL: 0,
  piernaR: 0,
  rodillaL: 0,
  rodillaR: 0,
  cabeza: 0,
};

/** Postura por defecto de los proyectos: brazos junto al cuerpo, codos casi rectos y manos relajadas. */
export const POSE_NATURAL: Pose = {
  ...POSE_RECTA,
  hombroL: -18,
  hombroR: -18,
  codoL: 8,
  codoR: 8,
  dedosL: 20,
  dedosR: 20,
  caderaL: -4,
  caderaR: -4,
};

/** Brazos en horizontal, para mangas y axilas. */
export const POSE_EN_T: Pose = { ...POSE_RECTA, hombroL: 55, hombroR: 55 };

export const mismaPose = (a: Pose, b: Pose) => (Object.keys(POSE_RECTA) as (keyof Pose)[]).every((k) => a[k] === b[k]);

/**
 * Límites de cada articulación (grados). Más allá, el skinning ya no da un cuerpo creíble: por
 * encima de 90° la ingle y el glúteo se aplastan, la rodilla por encima de 125° mete la pantorrilla
 * en el muslo de un cuerpo robusto y la cadera por encima de 30° es un espagat forzado.
 */
export const LIMITES_POSE: Record<keyof Pose, [number, number]> = {
  hombroL: [-45, 60],
  hombroR: [-45, 60],
  brazoL: [-30, 80],
  brazoR: [-30, 80],
  codoL: [-30, 90],
  codoR: [-30, 90],
  munecaL: [-60, 60],
  munecaR: [-60, 60],
  dedosL: [-10, 20],
  dedosR: [-10, 20],
  caderaL: [-10, 30],
  caderaR: [-10, 30],
  piernaL: [-30, 90],
  piernaR: [-30, 90],
  rodillaL: [0, 125],
  rodillaR: [0, 125],
  cabeza: [-70, 70],
};

/**
 * Postura guardada en un proyecto, completa y dentro de los límites. Los proyectos que no la
 * guardan (los anteriores a ella, o los nuevos) usan la natural.
 */
export function poseDe(guardada: Partial<Pose> | undefined): Pose {
  if (!guardada) return { ...POSE_NATURAL };
  const p = { ...POSE_RECTA };
  for (const k of Object.keys(POSE_RECTA) as (keyof Pose)[]) {
    const v = Number(guardada[k]);
    const [min, max] = LIMITES_POSE[k];
    p[k] = Number.isFinite(v) ? Math.min(max, Math.max(min, Math.round(v))) : 0;
  }
  return p;
}

export const esRecta = (p: Pose) => (Object.keys(POSE_RECTA) as (keyof Pose)[]).every((k) => !p[k]);

const rad = (g: number) => (g * Math.PI) / 180;

/** Giros de los huesos del esqueleto para una postura. */
export function girosDePose(cuerpo: Cuerpo, pose: Pose): GiroHueso[] {
  const { cabezas, colas } = posicionesHuesos(cuerpo);
  const dir = (b: number): P3 => normalizar(restar(colas[b], cabezas[b]));
  const giros: GiroHueso[] = [];
  const g = (nombre: string, eje: P3, grados: number | undefined) => {
    if (grados) giros.push({ hueso: hueso(nombre), eje, angulo: rad(grados) });
  };
  for (const lado of ["l", "r"] as Lado[]) {
    const L = lado === "l";
    const s = L ? ".L" : ".R";
    const signo = L ? 1 : -1;
    const v = (k: string) => (pose as unknown as Record<string, number>)[k + (L ? "L" : "R")] ?? 0;
    // Hombro: abrir/cerrar en el plano frontal y adelantar/atrasar en el sagital. Por encima de
    // la horizontal, parte del movimiento lo hace la clavícula (como en el cuerpo real).
    const abd = v("hombro");
    const extra = Math.max(0, abd - 30) * 0.35;
    g(`shoulder01${s}`, [0, 0, signo], extra);
    g(`upperarm01${s}`, [0, 0, signo], abd - extra);
    // Adelante/atrás en el plano del brazo y «delante» (no de lado, aunque el brazo esté en «A»).
    // Parte la hace la escápula (hombro01), como en el cuerpo real; así el deltoides no se abulta.
    const brazoRaiz = dir(hueso(`upperarm01${s}`));
    const ejeFlex = normalizar(cruz(brazoRaiz, [0, 0, 1]));
    g(`shoulder01${s}`, ejeFlex, v("brazo") * 0.25);
    g(`upperarm01${s}`, ejeFlex, v("brazo") * 0.75);
    // Codo: perpendicular al brazo y a «delante», en la postura base.
    const brazo = dir(hueso(`upperarm02${s}`));
    g(`lowerarm01${s}`, normalizar(cruz(brazo, [0, 0, 1])), v("codo"));
    // Normal de la palma, sacada de la propia mano: perpendicular al eje de la mano y a la línea de
    // nudillos (índice → meñique), hacia el lado al que ya se curvan los dedos en la malla base.
    const cab = (n: string) => cabezas[hueso(n + s)];
    const ejeMano = normalizar(restar(cab("finger3-1"), cab("wrist")));
    const nudillos = restar(cab("finger2-1"), cab("finger5-1"));
    let palma = normalizar(cruz(ejeMano, nudillos));
    const curva = restar(normalizar(restar(colas[hueso(`finger3-3${s}`)], cab("finger3-1"))), ejeMano);
    if (punto(palma, curva) < 0) palma = [-palma[0], -palma[1], -palma[2]];
    // Muñeca: hacia la palma.
    const antebrazo = dir(hueso(`lowerarm02${s}`));
    g(`wrist${s}`, normalizar(cruz(antebrazo, palma)), v("muneca"));
    // Dedos: cada falange gira hacia la palma; la del medio algo más, como al relajar la mano.
    const dedos = v("dedos");
    if (dedos) {
      // Los dedos también se juntan un poco (en la malla base están muy separados).
      const corazon = dir(hueso(`finger3-1${s}`));
      for (const f of [2, 4, 5]) {
        const d = dir(hueso(`finger${f}-1${s}`));
        const separacion = (Math.acos(Math.min(1, punto(d, corazon))) * 180) / Math.PI;
        if (dedos > 0) g(`finger${f}-1${s}`, normalizar(cruz(d, corazon)), Math.min(separacion * 0.7, dedos * 0.3));
      }
      for (const f of [2, 3, 4, 5])
        for (const [k, parte] of [[1, 0.8], [2, 1], [3, 0.7]] as const) {
          const b = hueso(`finger${f}-${k}${s}`);
          g(`finger${f}-${k}${s}`, normalizar(cruz(dir(b), palma)), dedos * parte);
        }
      // Pulgar: se acerca al índice (en la malla base está muy abierto) y se curva un poco.
      const pulgar = hueso(`finger1-1${s}`);
      const haciaIndice = restar(cab("finger2-1"), cab("finger1-1"));
      g(`finger1-1${s}`, normalizar(cruz(dir(pulgar), haciaIndice)), Math.max(-10, dedos) * 1.1);
      for (const k of [2, 3]) {
        const b = hueso(`finger1-${k}${s}`);
        g(`finger1-${k}${s}`, normalizar(cruz(dir(b), palma)), dedos * 0.4);
      }
    }
    // Cadera.
    g(`upperleg01${s}`, [0, 0, signo], v("cadera"));
    g(`upperleg01${s}`, [1, 0, 0], -v("pierna"));
    // Rodilla: hacia atrás.
    const muslo = dir(hueso(`upperleg02${s}`));
    g(`lowerleg01${s}`, normalizar(cruz(muslo, [0, 0, -1])), v("rodilla"));
  }
  // Cabeza: el giro se reparte entre las vértebras para que no se pliegue.
  for (const n of ["neck01", "neck02", "head"]) g(n, [0, 1, 0], pose.cabeza / 3);
  return giros;
}

export function aplicarPose(cuerpo: Cuerpo, pedida: Pose): Cuerpo {
  if (esRecta(pedida)) return cuerpo;
  const pose = sinChoques(cuerpo, pedida);
  const giros = girosDePose(cuerpo, pose);
  const r = posar(cuerpo, giros);
  // Delta Mush en las zonas de articulación (hombros, axilas, caderas, codos…).
  const mascara = mascaraArticulaciones(cuerpo.caras, cuerpo.vertices.length / 3, huesosAfectados(giros));
  r.vertices = deltaMush(cuerpo.vertices, r.vertices, cuerpo.caras, mascara);
  const articulaciones: Record<string, P3> = {};
  for (const [nombre, pos] of Object.entries(cuerpo.articulaciones)) {
    const b = HUESO_DE_ARTICULACION.get(nombre);
    articulaciones[nombre] = b === undefined ? pos : moverConHueso(r, b, pos);
  }
  return { ...cuerpo, vertices: r.vertices, articulaciones };
}

// ── Brazos que no atraviesan el cuerpo ────────────────────────────────────────────

/** Huesos del antebrazo y la mano de un lado (los que pueden chocar con cadera y muslos). */
const ANTEBRAZO_Y_MANO = (s: string) => HUESOS.map((h) => h.n).filter((n) => n.endsWith(s) && /^(lowerarm|wrist|metacarpal|finger)/.test(n));
const BRAZO_ENTERO = (s: string) => HUESOS.map((h) => h.n).filter((n) => n.endsWith(s) && /^(shoulder|upperarm|lowerarm|wrist|metacarpal|finger)/.test(n));
let pesosBrazos: { mano: Float32Array; brazo: Float32Array }[] | undefined;

/** Separación mínima entre la mano o el antebrazo y el resto del cuerpo (cm). */
const HOLGURA = 0.6;

/**
 * La postura pedida, con los hombros algo más abiertos si hace falta para que el antebrazo y la
 * mano no se metan en la cadera o los muslos. Pasa con los cuerpos anchos (mucha grasa o mucho
 * músculo, caderas de mujer) y los brazos bajados: el ángulo que vale para un cuerpo delgado
 * mete la mano en el muslo de uno robusto. Solo se abre lo justo, de grado en grado.
 */
export function sinChoques(cuerpo: Cuerpo, pose: Pose): Pose {
  const giros = girosDePose(cuerpo, pose);
  if (!giros.length) return pose;
  const r = posar(cuerpo, giros);
  const v = r.vertices;
  const nv = v.length / 3;
  pesosBrazos ??= [".L", ".R"].map((s) => ({ mano: pesoEnHuesos(ANTEBRAZO_Y_MANO(s)), brazo: pesoEnHuesos(BRAZO_ENTERO(s)) }));
  const [izq, der] = pesosBrazos;
  // Resto del cuerpo (sin ningún brazo), con sus normales, en una rejilla de celdas de 3 cm.
  const normales = normalesDeVertices(v, cuerpo.caras);
  const celda = 3;
  const rejilla = new Map<string, number[]>();
  const clave = (x: number, y: number, z: number) => `${Math.floor(x / celda)},${Math.floor(y / celda)},${Math.floor(z / celda)}`;
  for (let i = 0; i < nv; i++) {
    if (izq.brazo[i] > 0.05 || der.brazo[i] > 0.05) continue;
    const k = clave(v[3 * i], v[3 * i + 1], v[3 * i + 2]);
    const l = rejilla.get(k);
    if (l) l.push(i);
    else rejilla.set(k, [i]);
  }
  // ¿Cuántos puntos de la mano y el antebrazo quedan dentro (o casi) del cuerpo?
  const choques = (puntos: Float64Array): number => {
    let n = 0;
    for (let a = 0; a < puntos.length; a += 3) {
      const x = puntos[a], y = puntos[a + 1], z = puntos[a + 2];
      const cx = Math.floor(x / celda), cy = Math.floor(y / celda), cz = Math.floor(z / celda);
      let mejor = Infinity, j = -1;
      for (let dx = -1; dx <= 1; dx++)
        for (let dy = -1; dy <= 1; dy++)
          for (let dz = -1; dz <= 1; dz++) {
            const l = rejilla.get(`${cx + dx},${cy + dy},${cz + dz}`);
            if (!l) continue;
            for (const b of l) {
              const d = (v[3 * b] - x) ** 2 + (v[3 * b + 1] - y) ** 2 + (v[3 * b + 2] - z) ** 2;
              if (d < mejor) (mejor = d), (j = b);
            }
          }
      if (j < 0) continue;
      const lado = (x - v[3 * j]) * normales[3 * j] + (y - v[3 * j + 1]) * normales[3 * j + 1] + (z - v[3 * j + 2]) * normales[3 * j + 2];
      if (lado < HOLGURA) n++;
    }
    return n;
  };
  const resultado = { ...pose };
  for (const [lado, pesos] of [["L", izq], ["R", der]] as const) {
    const indices: number[] = [];
    for (let i = 0; i < nv; i++) if (pesos.mano[i] >= 0.5) indices.push(i);
    const puntos = new Float64Array(indices.length * 3);
    indices.forEach((i, k) => puntos.set([v[3 * i], v[3 * i + 1], v[3 * i + 2]], 3 * k));
    // Unos pocos puntos rozando (la punta de un dedo) no cuentan.
    const tolerancia = Math.max(3, indices.length * 0.002);
    if (choques(puntos) <= tolerancia) continue;
    // Giro alrededor de la cabeza del brazo (ya posada), en el plano frontal, hacia fuera.
    const b = hueso(`upperarm01.${lado}`);
    const centro = moverConHueso(r, b, posicionesHuesos(cuerpo).cabezas[b]);
    const signo = lado === "L" ? 1 : -1;
    const clave = `hombro${lado}` as keyof Pose;
    const tope = LIMITES_POSE[clave][1] - pose[clave];
    const girados = new Float64Array(puntos.length);
    let extra = 0;
    for (let grados = 1; grados <= Math.min(40, tope); grados++) {
      const a = rad(grados) * signo, c = Math.cos(a), sn = Math.sin(a);
      for (let k = 0; k < puntos.length; k += 3) {
        const x = puntos[k] - centro[0], y = puntos[k + 1] - centro[1];
        girados[k] = centro[0] + c * x - sn * y;
        girados[k + 1] = centro[1] + sn * x + c * y;
        girados[k + 2] = puntos[k + 2];
      }
      extra = grados;
      if (choques(girados) <= tolerancia) break;
    }
    resultado[clave] = pose[clave] + extra;
  }
  return resultado;
}

function normalesDeVertices(v: Float64Array, caras: ArrayLike<number>): Float32Array {
  const n = new Float32Array(v.length);
  for (let t = 0; t < caras.length; t += 3) {
    const a = 3 * caras[t], b = 3 * caras[t + 1], c = 3 * caras[t + 2];
    const ux = v[b] - v[a], uy = v[b + 1] - v[a + 1], uz = v[b + 2] - v[a + 2];
    const wx = v[c] - v[a], wy = v[c + 1] - v[a + 1], wz = v[c + 2] - v[a + 2];
    const nx = uy * wz - uz * wy, ny = uz * wx - ux * wz, nz = ux * wy - uy * wx;
    for (const i of [a, b, c]) {
      n[i] += nx;
      n[i + 1] += ny;
      n[i + 2] += nz;
    }
  }
  for (let i = 0; i < n.length; i += 3) {
    const l = Math.hypot(n[i], n[i + 1], n[i + 2]) || 1;
    n[i] /= l;
    n[i + 1] /= l;
    n[i + 2] /= l;
  }
  return n;
}

const restar = (a: P3, b: P3): P3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const punto = (a: P3, b: P3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cruz = (a: P3, b: P3): P3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
function normalizar(a: P3): P3 {
  const l = Math.hypot(...a) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
}
