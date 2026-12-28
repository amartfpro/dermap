import { traducible } from "../i18n";
import { calcularArticulaciones, type Cuerpo } from "./cuerpo";
import { bytesDelCuerpo } from "./fuente";

/**
 * Complexión del cuerpo del proyecto (RF-12): sexo, musculatura y peso de 0 a 1 (0,5 = término
 * medio), la altura real en centímetros y medidas de −1 a 1 (0 = la del cuerpo base).
 */
export interface Complexion {
  /** 0 = mujer, 1 = hombre. */
  sexo: number;
  musculatura: number;
  /** Peso / volumen: 0 = delgada, 1 = robusta. */
  peso: number;
  altura: number;
  medidas?: Partial<Record<Medida, number>>;
}

export const COMPLEXION_INICIAL: Complexion = { sexo: 0, musculatura: 0.4, peso: 0.4, altura: 165 };

/** Medidas que se pueden ajustar al cliente, por zonas (cada una es una forma de Reom). */
export const MEDIDAS = {
  torso: {
    titulo: traducible("Torso"),
    medidas: { pecho: traducible("Pecho"), hombros: traducible("Hombros"), espalda: traducible("Espalda"), trapecio: traducible("Trapecio"), costillas: traducible("Costillas"), cadera: traducible("Cadera"), gluteos: traducible("Glúteos") },
  },
  brazos: {
    titulo: traducible("Brazos"),
    medidas: { biceps: traducible("Bíceps"), triceps: traducible("Tríceps"), antebrazo: traducible("Antebrazo"), manos: traducible("Manos") },
  },
  piernas: {
    titulo: traducible("Piernas"),
    medidas: { muslos: traducible("Muslos"), cuadriceps: traducible("Cuádriceps"), isquios: traducible("Isquiotibiales"), gemelos: traducible("Gemelos"), pies: traducible("Pies") },
  },
  cuello: {
    titulo: traducible("Cuello"),
    medidas: { cuello: traducible("Grosor"), largoCuello: traducible("Largo") },
  },
} as const;
type Grupos = typeof MEDIDAS;
export type Medida = { [G in keyof Grupos]: keyof Grupos[G]["medidas"] }[keyof Grupos];
export const NOMBRES_MEDIDAS = Object.values(MEDIDAS).flatMap((g) => Object.keys(g.medidas)) as Medida[];

export const ALTURA_MINIMA = 140;
export const ALTURA_MAXIMA = 210;

interface Forma {
  indices: Uint16Array;
  /** Desplazamientos en unidades de `escala` cm. */
  delta: Int16Array;
}

/** Formas del cuerpo (scripts/convertir-reom.py). */
export interface Formas {
  formas: Map<string, Forma>;
  articulaciones: string[];
  escala: number;
}

export function leerFormas(bytes: ArrayBuffer): Formas {
  const vista = new DataView(bytes);
  if (String.fromCharCode(...new Uint8Array(bytes, 0, 4)) !== "DMF1") throw new Error("Formato de formas desconocido");
  const largo = vista.getUint32(4, true);
  const cabecera = JSON.parse(new TextDecoder().decode(new Uint8Array(bytes, 8, largo))) as {
    formas: string[];
    articulaciones: string[];
    escala: number;
  };
  const alinear = (x: number) => (x + 3) & ~3;
  let p = alinear(8 + largo);
  const formas = new Map<string, Forma>();
  for (const nombre of cabecera.formas) {
    const n = vista.getUint32(p, true);
    p += 4;
    const indices = new Uint16Array(bytes, p, n);
    p = alinear(p + 2 * n);
    const delta = new Int16Array(bytes, p, 3 * n);
    p = alinear(p + 6 * n);
    formas.set(nombre, { indices, delta });
  }
  return { formas, articulaciones: cabecera.articulaciones, escala: cabecera.escala };
}

export async function cargarFormas(): Promise<Formas> {
  return leerFormas(await bytesDelCuerpo("cuerpo-formas", () => import("./cuerpo-formas.bin?url")));
}

/**
 * Cuerpo con la complexión pedida. Misma topología que la malla base (los lienzos se
 * guardan como triángulos de ella y la siguen al cambiar la complexión), pies en y = 0
 * y la altura exacta pedida. Las articulaciones se recalculan de los vértices.
 */
export function aplicarComplexion(base: Cuerpo, formas: Formas, c: Complexion): Cuerpo {
  const v = Float64Array.from(base.vertices);
  const sumar = (nombre: string, peso: number) => {
    // Las formas «…Mujer» solo están en el cuerpo de maniquí; con Reom vale la común.
    const f = formas.formas.get(nombre) ?? formas.formas.get(nombre.replace(/Mujer$/, ""));
    if (!f || Math.abs(peso) < 1e-4) return;
    const k = peso * formas.escala;
    for (let i = 0; i < f.indices.length; i++) {
      const o = 3 * f.indices[i];
      v[o] += f.delta[3 * i] * k;
      v[o + 1] += f.delta[3 * i + 1] * k;
      v[o + 2] += f.delta[3 * i + 2] * k;
    }
  };
  // El cuerpo base de Reom es un hombre delgado y atlético: el 0,4 de musculatura y peso es él
  // tal cual; por debajo se adelgaza (la forma en negativo) y por encima se gana volumen.
  const pesos = pesosDeFormas(c);
  for (const [nombre, peso] of Object.entries(pesos)) sumar(nombre, peso);

  // Altura: primero la forma de altura (cambia las proporciones, no solo el tamaño) y luego
  // un escalado uniforme hasta la altura exacta.
  const medir = () => {
    let min = Infinity, max = -Infinity;
    for (let i = 1; i < v.length; i += 3) {
      if (v[i] < min) min = v[i];
      if (v[i] > max) max = v[i];
    }
    return { min, alto: max - min };
  };
  const alto0 = medir().alto;
  // La forma «altura» da unos ±20 cm; se usa la parte que corresponda, el resto lo hace la escala.
  sumar("altura", Math.max(-1, Math.min(1, (c.altura - alto0) / 40)));
  const { min, alto } = medir();
  const escala = c.altura / alto;
  for (let i = 0; i < v.length; i += 3) {
    v[i] *= escala;
    v[i + 1] = (v[i + 1] - min) * escala;
    v[i + 2] *= escala;
  }
  return { ...base, vertices: v, altura: c.altura, articulaciones: calcularArticulaciones(v), complexion: { ...c, medidas: { ...c.medidas } } };
}

/**
 * Límites de cada medida, en peso de su forma de Reom: el deslizador va de −100 a 100 y se
 * reparte entre `[min, max]`. Medidos a ojo con los extremos de cada forma: fuera de ellos
 * la malla se pliega (cuello) o deja de parecer un cuerpo (pecho de hombre, muslos).
 * `hombre` sustituye a los de mujer cuando el cuerpo es de hombre.
 */
export const LIMITES_MEDIDAS: Record<Medida, { mujer: [number, number]; hombre?: [number, number] }> = {
  pecho: { mujer: [-0.8, 0.9], hombre: [-0.3, 0.35] },
  hombros: { mujer: [-0.8, 0.8] },
  espalda: { mujer: [-0.8, 0.8] },
  trapecio: { mujer: [-0.8, 0.6], hombre: [-0.8, 0.9] },
  costillas: { mujer: [-0.8, 0.8] },
  cadera: { mujer: [-0.8, 0.9], hombre: [-0.8, 0.7] },
  gluteos: { mujer: [-0.8, 0.85], hombre: [-0.8, 0.7] },
  biceps: { mujer: [-0.8, 0.7], hombre: [-0.8, 0.9] },
  triceps: { mujer: [-0.8, 0.7], hombre: [-0.8, 0.9] },
  antebrazo: { mujer: [-0.8, 0.8] },
  manos: { mujer: [-0.6, 0.6] },
  muslos: { mujer: [-0.8, 0.7] },
  cuadriceps: { mujer: [-0.8, 0.8] },
  isquios: { mujer: [-0.8, 0.8] },
  gemelos: { mujer: [-0.8, 0.8] },
  pies: { mujer: [-0.6, 0.6] },
  cuello: { mujer: [-0.3, 0.3] },
  largoCuello: { mujer: [-0.5, 0.8] },
};

/**
 * Musculatura y peso: el cuerpo base de Reom (0,4 en los dos deslizadores) ya es delgado y
 * atlético, y por debajo de él se vuelve esquelético muy pronto, así que hacia abajo se deja
 * poco recorrido. Hacia arriba la mujer gana menos músculo que el hombre.
 */
const MUSCULO = { cero: 0.4, abajo: 0.25, mujer: 0.9, hombre: 0.95 };
const GRASA = { cero: 0.4, abajo: 0.2, arriba: 0.85 };
/** Músculo y grasa a la vez se suman (y la piel se pliega): su suma no pasa de aquí. */
const MAXIMO_VOLUMEN = 1.15;

/**
 * Peso de cada forma de Reom para una complexión, con todos los límites aplicados:
 *  - cada medida dentro de su rango (que depende del sexo);
 *  - músculo y grasa con poco recorrido por debajo del cuerpo base y un tope conjunto;
 *  - las medidas que añaden volumen se moderan cuando el cuerpo ya es muy grande (si no,
 *    unos bíceps al máximo sobre un culturista al máximo se salen de lo humano).
 * Los deslizadores guardan siempre el valor relativo (−1 a 1, 0 a 1): los límites se aplican
 * aquí, así que cambiar de sexo o de complexión nunca deja una combinación imposible.
 */
export function pesosDeFormas(c: Complexion): Record<string, number> {
  const hombre = c.sexo >= 0.5;
  const r: Record<string, number> = {};
  r.mujer = 1 - c.sexo;
  let musculo = tramo(c.musculatura, MUSCULO.cero, MUSCULO.abajo, hombre ? MUSCULO.hombre : MUSCULO.mujer);
  let grasa = tramo(c.peso, GRASA.cero, GRASA.abajo, GRASA.arriba);
  const volumen = Math.max(0, musculo) + Math.max(0, grasa);
  if (volumen > MAXIMO_VOLUMEN) {
    const k = MAXIMO_VOLUMEN / volumen;
    if (musculo > 0) musculo *= k;
    if (grasa > 0) grasa *= k;
  }
  // Delgadez: tampoco se suman sin tope (sin músculo y sin grasa no queda cuerpo).
  const delgadez = Math.min(0, musculo) + Math.min(0, grasa);
  if (delgadez < -0.35) {
    const k = -0.35 / delgadez;
    musculo = musculo < 0 ? musculo * k : musculo;
    grasa = grasa < 0 ? grasa * k : grasa;
  }
  // Músculo y grasa tienen versión de hombre y de mujer (inflan cada cuerpo según su forma).
  r.musculo = musculo * c.sexo;
  r.grasa = grasa * c.sexo;
  r.musculoMujer = musculo * (1 - c.sexo);
  r.grasaMujer = grasa * (1 - c.sexo);
  // Cuanto más volumen tiene ya el cuerpo, menos se puede añadir con las medidas.
  const moderar = 1 - 0.35 * Math.min(1, Math.max(0, musculo) + Math.max(0, grasa));
  for (const m of NOMBRES_MEDIDAS) {
    const v = Math.max(-1, Math.min(1, Number(c.medidas?.[m]) || 0));
    if (!v) continue;
    const [min, max] = (hombre && LIMITES_MEDIDAS[m].hombre) || LIMITES_MEDIDAS[m].mujer;
    r[m] = v < 0 ? -v * min : v * max * moderar;
  }
  return r;
}

/** Tipos de cuerpo de partida (valen para mujer y hombre): fijan peso y musculatura y quitan las medidas. */
export const TIPOS_DE_CUERPO: { nombre: string; peso: number; musculatura: number }[] = [
  { nombre: traducible("Delgado"), peso: 0.15, musculatura: 0.3 },
  { nombre: traducible("Medio"), peso: 0.45, musculatura: 0.4 },
  { nombre: traducible("Atlético"), peso: 0.35, musculatura: 0.7 },
  { nombre: traducible("Fuerte"), peso: 0.6, musculatura: 0.85 },
  { nombre: traducible("Robusto"), peso: 0.8, musculatura: 0.35 },
];

/** De un deslizador 0–1 al peso de una forma: `cero` es el cuerpo base; abajo llega a −`abajo`, arriba a `arriba`. */
function tramo(x: number, cero: number, abajo: number, arriba: number): number {
  return x < cero ? -abajo * (1 - x / cero) : (arriba * (x - cero)) / (1 - cero);
}
