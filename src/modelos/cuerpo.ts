import type { Malla } from "../geometria/aplanador";
import datos from "./cuerpo-base.json";
import { bytesDelCuerpo } from "./fuente";

/**
 * Cuerpo base: Reom (CharMorph; malla de ComplexAce y formas de Hope, CC-BY), subdividido una
 * vez, en centímetros y con los pies en y = 0, mirando a +Z. Si está el cuerpo de maniquí
 * (fuente.ts), es esta misma malla con la forma de los maniquíes.
 *
 * Hay dos mallas con los mismos triángulos en el mismo orden:
 *  - la soldada (`vertices`, `caras`): un vértice por punto de la piel. Es la que se selecciona,
 *    se corta y se mapea; una zona se guarda como lista de sus triángulos (ver «Documento de
 *    diseño», principio 1);
 *  - la de piel (`piel`): los vértices se parten en las costuras de las texturas, cada uno con
 *    su coordenada de textura y el vértice soldado del que sale. Solo sirve para verla.
 */
export interface Cuerpo extends Malla {
  altura: number;
  /** Complexión aplicada (ver formas.ts); sin ella, es la malla base sin deformar. */
  complexion?: import("./formas").Complexion;
  articulaciones: Record<string, [number, number, number]>;
  piel: Piel;
}

export interface Piel {
  /** Para cada vértice de piel, su vértice soldado. */
  vertice: Uint32Array;
  uv: Float32Array;
  /** Triángulos de piel (el triángulo i es el i de `caras`). */
  indices: Uint32Array;
}

export type Lado = "l" | "r";

/** Articulación: media ponderada de unos vértices (sigue al cuerpo al cambiar su forma). */
interface DefArticulacion {
  v: number[];
  w: number[];
}
const ARTICULACIONES = datos.articulaciones as Record<string, DefArticulacion>;

/** Posiciones de las articulaciones para unos vértices dados. */
export function calcularArticulaciones(vertices: ArrayLike<number>): Record<string, [number, number, number]> {
  const r: Record<string, [number, number, number]> = {};
  for (const [nombre, { v, w }] of Object.entries(ARTICULACIONES)) {
    let x = 0, y = 0, z = 0;
    for (let i = 0; i < v.length; i++) {
      x += vertices[3 * v[i]] * w[i];
      y += vertices[3 * v[i] + 1] * w[i];
      z += vertices[3 * v[i] + 2] * w[i];
    }
    r[nombre] = [x, y, z];
  }
  return r;
}

/** Lee el formato «DMC2» generado por scripts/convertir-reom.py. */
export function leerCuerpo(bytes: ArrayBuffer): Cuerpo {
  const vista = new DataView(bytes);
  const firma = String.fromCharCode(...new Uint8Array(bytes, 0, 4));
  if (firma !== "DMC2") throw new Error("Formato de malla desconocido");
  const nV = vista.getUint32(4, true);
  const nT = vista.getUint32(8, true);
  const nR = vista.getUint32(12, true);
  let p = 16;
  const tomar = <T>(Tipo: { new (b: ArrayBuffer, o: number, n: number): T; BYTES_PER_ELEMENT: number }, n: number): T => {
    const a = new Tipo(bytes.slice(p, p + n * Tipo.BYTES_PER_ELEMENT), 0, n);
    p += n * Tipo.BYTES_PER_ELEMENT;
    return a;
  };
  const posiciones = tomar(Float32Array, nV * 3);
  const caras = tomar(Uint32Array, nT * 3);
  const vertice = tomar(Uint32Array, nR);
  const uv = tomar(Float32Array, nR * 2);
  const indices = tomar(Uint32Array, nT * 3);
  const vertices = Float64Array.from(posiciones);
  return {
    vertices,
    caras: Int32Array.from(caras),
    altura: alturaDe(vertices),
    articulaciones: calcularArticulaciones(vertices),
    piel: { vertice, uv, indices },
  };
}

function alturaDe(v: Float64Array): number {
  let min = Infinity, max = -Infinity;
  for (let i = 1; i < v.length; i += 3) {
    if (v[i] < min) min = v[i];
    if (v[i] > max) max = v[i];
  }
  return max - min;
}

/** Carga el cuerpo base en el navegador (el de maniquí si está, ver fuente.ts). */
export async function cargarCuerpo(): Promise<Cuerpo> {
  return leerCuerpo(await bytesDelCuerpo("cuerpo-base", () => import("./cuerpo-base.bin?url")));
}

/** Eje del brazo: hombro → codo → muñeca. */
export function ejeDelBrazo(cuerpo: Cuerpo, lado: Lado): [number, number, number][] {
  const a = cuerpo.articulaciones;
  return [a[`${lado}-shoulder`], a[`${lado}-elbow`], a[`${lado}-hand`]];
}

/** Eje de la pierna: cadera → rodilla → tobillo. */
export function ejeDeLaPierna(cuerpo: Cuerpo, lado: Lado): [number, number, number][] {
  const a = cuerpo.articulaciones;
  return [a[`${lado}-upper-leg`], a[`${lado}-knee`], a[`${lado}-ankle`]];
}
