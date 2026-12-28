import { traducible } from "../i18n";
import { calcularArticulaciones, type Cuerpo } from "./cuerpo";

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
  const url = (await import("./cuerpo-formas.bin?url")).default;
  return leerFormas(await (await fetch(url)).arrayBuffer());
}

/**
 * Cuerpo con la complexión pedida. Misma topología que la malla base (los lienzos se
 * guardan como triángulos de ella y la siguen al cambiar la complexión), pies en y = 0
 * y la altura exacta pedida. Las articulaciones se recalculan de los vértices.
 */
export function aplicarComplexion(base: Cuerpo, formas: Formas, c: Complexion): Cuerpo {
  const v = Float64Array.from(base.vertices);
  const sumar = (nombre: string, peso: number) => {
    const f = formas.formas.get(nombre);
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
  sumar("mujer", 1 - c.sexo);
  sumar("musculo", tramo(c.musculatura, 0.4, 0.6, 1));
  sumar("grasa", tramo(c.peso, 0.4, 0.45, 1));
  for (const m of NOMBRES_MEDIDAS) sumar(m, Math.max(-1, Math.min(1, c.medidas?.[m] ?? 0)));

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

/** De un deslizador 0–1 al peso de una forma: `cero` es el cuerpo base; abajo llega a −`abajo`, arriba a `arriba`. */
function tramo(x: number, cero: number, abajo: number, arriba: number): number {
  return x < cero ? -abajo * (1 - x / cero) : (arriba * (x - cero)) / (1 - cero);
}
