import { describe, expect, it } from "vitest";
import { ProyectoAbierto } from "../src/proyectos/proyecto";
import type { SistemaArchivos } from "../src/proyectos/sistema-archivos";

/** Sistema de archivos en memoria (rutas con «/»). */
function enMemoria(): SistemaArchivos & { archivos: Map<string, Uint8Array> } {
  const archivos = new Map<string, Uint8Array>();
  const carpetas = new Set<string>([""]);
  const codificar = new TextEncoder();
  const decodificar = new TextDecoder();
  return {
    archivos,
    escrituraAtomica: true,
    descripcion: async () => "memoria",
    existe: async (r) => archivos.has(r) || carpetas.has(r),
    leerTexto: async (r) => decodificar.decode(archivos.get(r)),
    escribirTexto: async (r, t) => void archivos.set(r, codificar.encode(t)),
    leerBinario: async (r) => archivos.get(r)!,
    escribirBinario: async (r, d) => void archivos.set(r, d),
    listar: async (r) => {
      const prefijo = r ? `${r}/` : "";
      const nombres = new Map<string, boolean>();
      for (const ruta of [...archivos.keys(), ...carpetas]) {
        if (!ruta.startsWith(prefijo) || ruta === r) continue;
        const resto = ruta.slice(prefijo.length);
        const nombre = resto.split("/")[0];
        nombres.set(nombre, (nombres.get(nombre) ?? false) || resto.includes("/") || carpetas.has(prefijo + nombre));
      }
      return [...nombres].map(([nombre, carpeta]) => ({ nombre, carpeta }));
    },
    crearCarpeta: async (r) => void carpetas.add(r),
    borrar: async (r) => {
      archivos.delete(r);
      carpetas.delete(r);
    },
    renombrar: async (de, a) => {
      archivos.set(a, archivos.get(de)!);
      archivos.delete(de);
    },
  };
}

describe("ideas del proyecto", () => {
  it("crea, edita, reordena y guarda ideas en proyecto.json", async () => {
    const fs = enMemoria();
    const p = await ProyectoAbierto.crear(fs, "Ana");
    const a = p.nuevaIdea("Rosa");
    const b = p.nuevaIdea("Golondrina");
    // La última, arriba.
    expect(p.ideas.map((i) => i.titulo)).toEqual(["Golondrina", "Rosa"]);
    p.moverIdea(a.id, b.id);
    expect(p.ideas.map((i) => i.titulo)).toEqual(["Rosa", "Golondrina"]);

    const t1 = p.añadirTexto(a.id, "Antebrazo")!;
    const t2 = p.añadirTexto(a.id, "Sin color")!;
    p.moverBloque(a.id, t2.id, t1.id);
    p.cambiarTexto(a.id, t1.id, "Antebrazo, 15 cm");
    p.renombrarIdea(b.id, "Golondrina tradicional");
    expect(p.idea(a.id)!.bloques.map((x) => (x.tipo === "texto" ? x.texto : ""))).toEqual(["Sin color", "Antebrazo, 15 cm"]);

    await p.guardar();
    const guardado = JSON.parse(await fs.leerTexto(`${p.carpeta}/proyecto.json`));
    expect(guardado.ideas.map((i: { titulo: string }) => i.titulo)).toEqual(["Rosa", "Golondrina tradicional"]);
    const reabierto = await ProyectoAbierto.abrir(fs, p.carpeta);
    expect(reabierto.idea(a.id)!.bloques).toHaveLength(2);
    p.cerrar();
    reabierto.cerrar();
  });

  it("al guardar borra las imágenes que ya no usa ninguna idea", async () => {
    const fs = enMemoria();
    const p = await ProyectoAbierto.crear(fs, "Ana");
    const idea = p.nuevaIdea("Rosa");
    // Imágenes ya en disco (añadirImagen necesita createImageBitmap, del navegador).
    await fs.crearCarpeta(`${p.carpeta}/ideas`);
    await fs.escribirBinario(`${p.carpeta}/ideas/usada.png`, new Uint8Array([1]));
    await fs.escribirBinario(`${p.carpeta}/ideas/suelta.png`, new Uint8Array([2]));
    idea.bloques.push({ tipo: "imagen", id: "usada", archivo: "usada.png", ancho: 1, alto: 1 });
    await p.guardar();
    expect(await fs.existe(`${p.carpeta}/ideas/usada.png`)).toBe(true);
    expect(await fs.existe(`${p.carpeta}/ideas/suelta.png`)).toBe(false);

    p.eliminarIdea(idea.id);
    await p.guardar();
    expect(await fs.existe(`${p.carpeta}/ideas/usada.png`)).toBe(false);
    p.cerrar();
  });

  it("las fotos de citas se conservan mientras la ficha está abierta y se limpian al soltarlas", async () => {
    const fs = enMemoria();
    const p = await ProyectoAbierto.crear(fs, "Ana");
    // Foto escrita por el diálogo de la ficha, aún sin guardar en la ficha.
    await fs.crearCarpeta(`${p.carpeta}/citas`);
    await fs.escribirBinario(`${p.carpeta}/citas/pendiente.png`, new Uint8Array([1]));
    (p as unknown as { imagenesPendientes: Set<string> }).imagenesPendientes.add("pendiente.png");
    await p.guardar();
    expect(await fs.existe(`${p.carpeta}/citas/pendiente.png`)).toBe(true);
    // Se cancela la ficha: la foto ya no se usa y se borra al guardar.
    p.soltarImagenesPendientes();
    p.cambiarFicha({ notas: "x" });
    await p.guardar();
    expect(await fs.existe(`${p.carpeta}/citas/pendiente.png`)).toBe(false);
    p.cerrar();
  });

  it("la antigua fecha de cita única pasa a ser la primera cita", async () => {
    const fs = enMemoria();
    const p = await ProyectoAbierto.crear(fs, "Ana");
    const ruta = `${p.carpeta}/proyecto.json`;
    await p.guardar();
    const datos = JSON.parse(await fs.leerTexto(ruta));
    delete datos.ficha.citas;
    datos.ficha.cita = "2027-01-12";
    await fs.escribirTexto(ruta, JSON.stringify(datos));
    p.cerrar();
    const r = await ProyectoAbierto.abrir(fs, p.carpeta);
    expect(r.citas.map((c) => c.fecha)).toEqual(["2027-01-12"]);
    expect("cita" in r.datos.ficha).toBe(false);
    r.cerrar();
  });
});
