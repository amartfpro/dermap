import { t } from "../i18n";
import { enTauri } from "../proyectos/sistema-archivos";
import { icono } from "./iconos";

export const TIPOS_IMAGEN = "image/png,image/jpeg,image/webp,image/gif";

/**
 * Zona para soltar imágenes (o hacer clic y elegirlas). Solo reacciona lo que cae dentro de ella,
 * no la columna entera. En el navegador llega el arrastre HTML; en la aplicación de escritorio
 * Tauri se queda con los archivos que se sueltan en la ventana y los da por ruta, así que hay un
 * único oyente que reparte cada soltado a la zona que está debajo del puntero.
 */
export function zonaSoltar(alArchivos: (archivos: File[]) => void, opciones: { texto?: string; compacta?: boolean } = {}): HTMLElement {
  const zona = document.createElement("div");
  zona.className = "zona-soltar" + (opciones.compacta ? " compacta" : "");
  zona.tabIndex = 0;
  zona.setAttribute("role", "button");
  const texto = document.createElement("span");
  texto.textContent = opciones.texto ?? t("Suelta aquí las imágenes o haz clic para elegirlas");
  const tipos = document.createElement("small");
  tipos.textContent = t("PNG, JPG, WebP o GIF");
  zona.append(icono("imagen", opciones.compacta ? 16 : 22), texto, tipos);

  const entrada = document.createElement("input");
  entrada.type = "file";
  entrada.accept = TIPOS_IMAGEN;
  entrada.multiple = true;
  entrada.hidden = true;
  entrada.addEventListener("change", () => {
    const archivos = Array.from(entrada.files ?? []);
    entrada.value = "";
    if (archivos.length) alArchivos(archivos);
  });
  zona.append(entrada);
  zona.addEventListener("click", () => entrada.click());
  zona.addEventListener("keydown", (e) => {
    if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      entrada.click();
    }
  });

  zona.addEventListener("dragover", (e) => {
    if (!e.dataTransfer?.types.includes("Files")) return;
    e.preventDefault();
    zona.classList.add("soltando");
  });
  zona.addEventListener("dragleave", (e) => {
    if (!zona.contains(e.relatedTarget as Node)) zona.classList.remove("soltando");
  });
  zona.addEventListener("drop", (e) => {
    zona.classList.remove("soltando");
    e.preventDefault();
    const archivos = soloImagenes(Array.from(e.dataTransfer?.files ?? []));
    if (archivos.length) alArchivos(archivos);
  });

  ZONAS.set(zona, alArchivos);
  void escucharEscritorio();
  return zona;
}

export function soloImagenes(archivos: File[]): File[] {
  return archivos.filter((f) => f.type.startsWith("image/") || tipoImagen(f.name).startsWith("image/"));
}

export function tipoImagen(nombre: string): string {
  const ext = nombre.slice(nombre.lastIndexOf(".") + 1).toLowerCase();
  return { png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", webp: "image/webp", gif: "image/gif" }[ext] ?? "application/octet-stream";
}

// ── Aplicación de escritorio ──────────────────────────────────────────────────

/** Zonas creadas; las que ya no están en la página se ignoran (y se olvidan). */
const ZONAS = new Map<HTMLElement, (archivos: File[]) => void>();
let escuchando = false;

function zonaEn(x: number, y: number): HTMLElement | null {
  const px = x / window.devicePixelRatio, py = y / window.devicePixelRatio;
  // La de encima: la última creada que contiene el punto (un diálogo va sobre la columna).
  let encontrada: HTMLElement | null = null;
  for (const zona of ZONAS.keys()) {
    if (!zona.isConnected) {
      ZONAS.delete(zona);
      continue;
    }
    const r = zona.getBoundingClientRect();
    if (r.width > 0 && px >= r.left && px <= r.right && py >= r.top && py <= r.bottom) {
      const arriba = document.elementFromPoint(px, py);
      if (arriba && zona.contains(arriba)) encontrada = zona;
    }
  }
  return encontrada;
}

async function escucharEscritorio(): Promise<void> {
  if (escuchando || !enTauri()) return;
  escuchando = true;
  const { getCurrentWebview } = await import("@tauri-apps/api/webview");
  await getCurrentWebview().onDragDropEvent((e) => {
    const d = e.payload;
    for (const zona of ZONAS.keys()) zona.classList.remove("soltando");
    if (d.type === "leave") return;
    const zona = zonaEn(d.position.x, d.position.y);
    if (!zona) return;
    if (d.type !== "drop") {
      zona.classList.add("soltando");
      return;
    }
    void leerRutas(d.paths).then((archivos) => archivos.length && ZONAS.get(zona)?.(archivos));
  });
}

async function leerRutas(rutas: string[]): Promise<File[]> {
  const { readFile } = await import("@tauri-apps/plugin-fs");
  const archivos: File[] = [];
  for (const ruta of rutas) {
    const nombre = ruta.split(/[\\/]/).pop() ?? ruta;
    const tipo = tipoImagen(nombre);
    if (!tipo.startsWith("image/")) continue;
    try {
      archivos.push(new File([(await readFile(ruta)) as BlobPart], nombre, { type: tipo }));
    } catch (error) {
      console.error("No se pudo leer el archivo soltado", ruta, error);
    }
  }
  return archivos;
}
