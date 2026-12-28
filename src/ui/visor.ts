import { t } from "../i18n";
import { sistemaArchivos } from "../proyectos/sistema-archivos";
import { botonIcono } from "./iconos";
import { tipoImagen } from "./zona-soltar";

/** Lo que se puede ver a pantalla completa: una imagen (su URL, que puede tardar) o un texto. */
export type ElementoVisor = { tipo: "imagen"; url: () => Promise<string | null> } | { tipo: "texto"; texto: string };

/**
 * Visor a pantalla completa, con flechas a los lados para pasar por los demás elementos
 * (también con ← y →). Esc, la X o un clic fuera lo cierran.
 */
export function abrirVisor(elementos: ElementoVisor[], inicial = 0): void {
  if (!elementos.length) return;
  let i = Math.max(0, Math.min(elementos.length - 1, inicial));

  const fondo = document.createElement("div");
  fondo.className = "fondo-modal visor-idea";
  const img = document.createElement("img");
  img.alt = "";
  img.draggable = false;
  const texto = document.createElement("div");
  texto.className = "texto-visor";
  const anterior = botonIcono("anterior", t("Anterior (←)"), () => mostrar(i - 1), { clase: "flecha-visor izquierda" });
  const siguiente = botonIcono("desplegar", t("Siguiente (→)"), () => mostrar(i + 1), { clase: "flecha-visor derecha" });
  const contador = document.createElement("div");
  contador.className = "contador-visor";
  const cerrarBoton = botonIcono("cerrar", t("Cerrar (Esc)"), () => cerrar(), { clase: "cerrar-visor" });
  fondo.append(img, texto, cerrarBoton);
  if (elementos.length > 1) fondo.append(anterior, siguiente, contador);

  let turno = 0;
  const mostrar = (n: number) => {
    if (n < 0 || n >= elementos.length) return;
    i = n;
    const pedido = ++turno;
    anterior.disabled = i === 0;
    siguiente.disabled = i === elementos.length - 1;
    contador.textContent = `${i + 1} / ${elementos.length}`;
    const actual = elementos[i];
    img.hidden = actual.tipo !== "imagen";
    texto.hidden = actual.tipo !== "texto";
    if (actual.tipo === "texto") {
      texto.textContent = actual.texto;
      texto.scrollTop = 0;
      img.removeAttribute("src");
      return;
    }
    void actual.url().then((url) => {
      if (pedido === turno && url) img.src = url;
    });
  };
  const cerrar = () => {
    fondo.remove();
    window.removeEventListener("keydown", tecla, true);
  };
  const tecla = (e: KeyboardEvent) => {
    if (e.key === "Escape") cerrar();
    else if (e.key === "ArrowLeft") mostrar(i - 1);
    else if (e.key === "ArrowRight") mostrar(i + 1);
    else return;
    e.preventDefault();
    e.stopImmediatePropagation();
  };
  fondo.addEventListener("click", (e) => {
    if (e.target === fondo) cerrar();
  });
  window.addEventListener("keydown", tecla, true);
  mostrar(i);
  document.body.append(fondo);
}

/**
 * URLs de imágenes guardadas en el proyecto, leídas una sola vez por ruta. `soltar()` las
 * libera cuando ya no se van a mostrar.
 */
export class CacheImagenes {
  private urls = new Map<string, Promise<string | null>>();

  url(ruta: string): Promise<string | null> {
    let url = this.urls.get(ruta);
    if (!url) {
      url = sistemaArchivos()
        .then((fs) => fs.leerBinario(ruta))
        .then((bytes) => URL.createObjectURL(new Blob([bytes as BlobPart], { type: tipoImagen(ruta) })))
        .catch(() => null);
      this.urls.set(ruta, url);
    }
    return url;
  }

  soltar(): void {
    for (const url of this.urls.values()) void url.then((u) => u && URL.revokeObjectURL(u));
    this.urls.clear();
  }
}
