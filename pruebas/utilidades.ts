import { existsSync, readFileSync } from "node:fs";
import { descifrar } from "../src/modelos/fuente";
import { Aplanador } from "../src/geometria/aplanador";
import { leerCuerpo, type Cuerpo } from "../src/modelos/cuerpo";

let cuerpo: Cuerpo | null = null;
let aplanador: Promise<Aplanador> | null = null;

/**
 * Bytes de un archivo del cuerpo, como en la aplicación: el de maniquí (src/modelos/privado) si
 * está y DERMAP_CUERPO no es «reom»; si no, el Reom del repositorio.
 */
function archivoDelCuerpo(nombre: "cuerpo-base" | "cuerpo-formas"): ArrayBuffer {
  const privado = new URL(`../src/modelos/privado/${nombre}.dmx`, import.meta.url);
  if (process.env.DERMAP_CUERPO !== "reom" && existsSync(privado)) {
    const b = readFileSync(privado);
    return descifrar(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer);
  }
  const b = readFileSync(new URL(`../src/modelos/${nombre}.bin`, import.meta.url));
  return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer;
}

/** Cuerpo base (ver archivoDelCuerpo). */
export function cuerpoBase(): Cuerpo {
  cuerpo ??= leerCuerpo(archivoDelCuerpo("cuerpo-base"));
  return cuerpo;
}

/** Módulo de geometría en WebAssembly, el mismo que usa la aplicación. */
export function aplanadorReal(): Promise<Aplanador> {
  aplanador ??= Aplanador.crear(readFileSync(new URL("../src/geometria/dermap_geom.wasm", import.meta.url)));
  return aplanador;
}

let formas: import("../src/modelos/formas").Formas | null = null;
/** Formas del cuerpo (complexión, medidas), ver archivoDelCuerpo. */
export async function formasBase() {
  const { leerFormas } = await import("../src/modelos/formas");
  formas ??= leerFormas(archivoDelCuerpo("cuerpo-formas"));
  return formas;
}
