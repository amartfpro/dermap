/**
 * De dónde sale el cuerpo. Si existe src/modelos/privado (cuerpo de maniquí, generado con
 * scripts/maniqui/ajustar.py y fuera del repositorio por su licencia), se usa ese; si no, el
 * Reom del repositorio. Los dos tienen la misma malla: los lienzos valen con cualquiera.
 *
 * Los archivos privados van mezclados con una secuencia xorshift32 (la misma que
 * scripts/maniqui/dm.py): no es seguridad, es para que el cuerpo no quede dentro de la
 * aplicación como un modelo legible tal cual.
 */

const privados = import.meta.glob("./privado/*.dmx", { eager: true, query: "?url", import: "default" }) as Record<string, string>;

export type ArchivoCuerpo = "cuerpo-base" | "cuerpo-formas";

/** URL del archivo privado, si está. */
export function urlPrivada(nombre: ArchivoCuerpo): string | undefined {
  return privados[`./privado/${nombre}.dmx`];
}

export function descifrar(bytes: ArrayBuffer): ArrayBuffer {
  const n = bytes.byteLength;
  const a = new Uint8Array(Math.ceil(n / 4) * 4);
  a.set(new Uint8Array(bytes));
  const p = new Uint32Array(a.buffer);
  let x = 0x6d616e69; // «mani»
  for (let i = 0; i < p.length; i++) {
    x ^= x << 13;
    x ^= x >>> 17;
    x ^= x << 5;
    x >>>= 0;
    p[i] ^= x;
  }
  return a.buffer.slice(0, n);
}

/** Bytes de un archivo del cuerpo: el privado (descifrado) si está, si no el del repositorio. */
export async function bytesDelCuerpo(nombre: ArchivoCuerpo, publica: () => Promise<{ default: string }>): Promise<ArrayBuffer> {
  const privada = urlPrivada(nombre);
  if (privada) return descifrar(await (await fetch(privada)).arrayBuffer());
  return (await fetch((await publica()).default)).arrayBuffer();
}
