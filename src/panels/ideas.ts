import type { IContentRenderer } from "dockview-core";
import { plural, t } from "../i18n";
import { app } from "../estado";
import { confirmar } from "../dialogos";
import type { BloqueIdea, Idea } from "../proyectos/modelo";
import type { ProyectoAbierto } from "../proyectos/proyecto";
import { enTauri, sistemaArchivos } from "../proyectos/sistema-archivos";
import { botonIcono, icono } from "../ui/iconos";
import { panelLienzoActual } from "./lienzo";

type BloqueImagen = Extract<BloqueIdea, { tipo: "imagen" }>;

const TIPOS_IMAGEN = "image/png,image/jpeg,image/webp,image/gif";

/**
 * Panel Ideas: lo que el cliente quiere y las referencias para el diseño. Un proyecto tiene
 * varias ideas; cada una es un título y bloques de texto o imagen, en orden. La lista muestra
 * todas; al pulsar una se abre para editarla. Las imágenes se añaden con el botón, pegándolas
 * (Ctrl+V) o soltándolas encima, y se pueden llevar al lienzo como capa nueva.
 */
export class PanelIdeas implements IContentRenderer {
  readonly element: HTMLElement;
  private cuerpo: HTMLElement;
  private pie: HTMLElement;
  private archivo: HTMLInputElement;
  private proyecto: ProyectoAbierto | null = null;
  /** Idea abierta (null: la lista). */
  private abierta: string | null = null;
  /** URLs de las imágenes ya leídas del disco (ruta → URL), para no leerlas en cada repintado. */
  private urls = new Map<string, Promise<string | null>>();
  private ignorarClic = false;

  private alCambiarProyecto = () => {
    this.proyecto?.removeEventListener("ideas", this.alCambiarIdeas);
    if (this.proyecto !== app.proyecto) {
      this.abierta = null;
      this.soltarUrls();
    }
    this.proyecto = app.proyecto;
    this.proyecto?.addEventListener("ideas", this.alCambiarIdeas);
    this.pintar();
  };
  private alCambiarIdeas = (e: Event) => {
    if ((e as CustomEvent<{ repintar: boolean }>).detail?.repintar !== false) this.pintar();
  };

  constructor() {
    this.element = document.createElement("div");
    this.element.className = "panel panel-ideas";
    this.cuerpo = document.createElement("div");
    this.cuerpo.className = "cuerpo-ideas";
    this.pie = document.createElement("div");
    this.pie.className = "pie-iconos pie-ideas";

    this.archivo = document.createElement("input");
    this.archivo.type = "file";
    this.archivo.accept = TIPOS_IMAGEN;
    this.archivo.multiple = true;
    this.archivo.hidden = true;
    this.archivo.addEventListener("change", () => {
      const archivos = Array.from(this.archivo.files ?? []);
      this.archivo.value = "";
      this.archivo.blur();
      void this.añadirImagenes(archivos);
    });

    this.element.append(this.cuerpo, this.pie, this.archivo);
    this.element.addEventListener("dragover", (e) => {
      if (!this.proyecto || !e.dataTransfer?.types.includes("Files")) return;
      e.preventDefault();
      this.element.classList.add("soltando");
    });
    this.element.addEventListener("dragleave", (e) => {
      if (!this.element.contains(e.relatedTarget as Node)) this.element.classList.remove("soltando");
    });
    this.element.addEventListener("drop", (e) => {
      this.element.classList.remove("soltando");
      const archivos = Array.from(e.dataTransfer?.files ?? []).filter((f) => f.type.startsWith("image/"));
      if (!archivos.length) return;
      e.preventDefault();
      void this.añadirImagenes(archivos);
    });

    if (enTauri()) void this.escucharSoltarEnEscritorio();

    app.addEventListener("proyecto", this.alCambiarProyecto);
    window.addEventListener("paste", this.alPegar);
    window.addEventListener("keydown", this.alTecla);
    this.alCambiarProyecto();
  }

  init(): void {}

  dispose(): void {
    app.removeEventListener("proyecto", this.alCambiarProyecto);
    window.removeEventListener("paste", this.alPegar);
    window.removeEventListener("keydown", this.alTecla);
    this.proyecto?.removeEventListener("ideas", this.alCambiarIdeas);
    this.dejarDeEscuchar?.();
    this.soltarUrls();
  }

  private dejarDeEscuchar: (() => void) | null = null;

  /**
   * En la aplicación de escritorio, Tauri recibe los archivos que se sueltan en la ventana (el
   * arrastre HTML no llega): se toman los que caen sobre este panel y se leen por su ruta.
   */
  private async escucharSoltarEnEscritorio(): Promise<void> {
    const { getCurrentWebview } = await import("@tauri-apps/api/webview");
    const encima = (x: number, y: number) => {
      const r = this.element.getBoundingClientRect();
      const px = x / window.devicePixelRatio, py = y / window.devicePixelRatio;
      return r.width > 0 && px >= r.left && px <= r.right && py >= r.top && py <= r.bottom;
    };
    this.dejarDeEscuchar = await getCurrentWebview().onDragDropEvent((e) => {
      const d = e.payload;
      if (d.type === "leave") {
        this.element.classList.remove("soltando");
        return;
      }
      const dentro = !!this.proyecto && encima(d.position.x, d.position.y);
      this.element.classList.toggle("soltando", dentro && d.type !== "drop");
      if (d.type !== "drop" || !dentro) return;
      void this.soltarRutas(d.paths);
    });
  }

  private async soltarRutas(rutas: string[]): Promise<void> {
    const { readFile } = await import("@tauri-apps/plugin-fs");
    const archivos: File[] = [];
    for (const ruta of rutas) {
      const nombre = ruta.split(/[\\/]/).pop() ?? ruta;
      const tipo = tipoDe(nombre);
      if (!tipo.startsWith("image/")) continue;
      try {
        archivos.push(new File([(await readFile(ruta)) as BlobPart], nombre, { type: tipo }));
      } catch (error) {
        console.error("No se pudo leer el archivo soltado", ruta, error);
      }
    }
    await this.añadirImagenes(archivos);
  }

  /** Activo si el ratón está encima o el foco dentro: el pegado y las teclas son de este panel. */
  private get activo(): boolean {
    return this.element.matches(":hover") || this.element.contains(document.activeElement);
  }

  /** Ctrl+V con una imagen: a la idea abierta o, en la lista, a una idea nueva. */
  private alPegar = (e: ClipboardEvent) => {
    if (!this.proyecto || !this.activo) return;
    const imagenes = Array.from(e.clipboardData?.files ?? []).filter((f) => f.type.startsWith("image/"));
    if (!imagenes.length) return; // texto: lo pega el campo con el foco, como siempre
    e.preventDefault();
    void this.añadirImagenes(imagenes);
  };

  /** Esc vuelve a la lista (si no se está escribiendo). */
  private alTecla = (e: KeyboardEvent) => {
    if (e.key !== "Escape" || !this.abierta || !this.activo || document.querySelector(".fondo-modal")) return;
    const campo = document.activeElement;
    if (campo instanceof HTMLInputElement || campo instanceof HTMLTextAreaElement) {
      campo.blur();
      return;
    }
    this.abrir(null);
  };

  // ── Acciones ──────────────────────────────────────────────────────────────────

  private nuevaIdea(): Idea | null {
    if (!this.proyecto) return null;
    const n = this.proyecto.ideas.length + 1;
    const idea = this.proyecto.nuevaIdea(t("Idea {n}", { n }));
    this.abrir(idea.id, true);
    return idea;
  }

  private abrir(id: string | null, editarTitulo = false): void {
    this.abierta = id;
    this.pintar();
    this.cuerpo.scrollTop = 0;
    if (editarTitulo) {
      const campo = this.cuerpo.querySelector<HTMLInputElement>(".titulo-idea");
      campo?.focus();
      campo?.select();
    }
  }

  private async añadirImagenes(archivos: File[]): Promise<void> {
    const p = this.proyecto;
    if (!p || !archivos.length) return;
    const idea = (this.abierta && p.idea(this.abierta)) || this.nuevaIdea();
    if (!idea) return;
    const fallidas: string[] = [];
    for (const archivo of archivos) {
      try {
        await p.añadirImagen(idea.id, archivo);
      } catch (error) {
        console.error("No se pudo añadir la imagen", error);
        fallidas.push(archivo.name || t("imagen pegada"));
      }
    }
    if (fallidas.length) window.alert(t("No se pudo abrir: {archivos}. Usa imágenes PNG, JPG o WebP.", { archivos: fallidas.join(", ") }));
  }

  private añadirTexto(): void {
    if (!this.proyecto || !this.abierta) return;
    const bloque = this.proyecto.añadirTexto(this.abierta);
    if (bloque) this.cuerpo.querySelector<HTMLTextAreaElement>(`[data-bloque="${bloque.id}"] textarea`)?.focus();
  }

  private async eliminarIdea(idea: Idea): Promise<void> {
    if (!this.proyecto) return;
    const vacia = !idea.bloques.length;
    if (!vacia && !(await confirmar(t("¿Eliminar la idea «{titulo}» con sus textos e imágenes?", { titulo: idea.titulo || t("Sin título") })))) return;
    this.proyecto.eliminarIdea(idea.id);
    if (this.abierta === idea.id) this.abrir(null);
  }

  private async alLienzo(bloque: BloqueImagen): Promise<void> {
    const panel = panelLienzoActual();
    if (!panel || !app.activo || !this.proyecto) {
      window.alert(t("Abre un lienzo para llevar la imagen a él."));
      return;
    }
    try {
      const bytes = await (await sistemaArchivos()).leerBinario(this.proyecto.rutaImagenIdea(bloque));
      const imagen = await createImageBitmap(new Blob([bytes as BlobPart]));
      const idea = this.abierta ? this.proyecto.idea(this.abierta) : undefined;
      panel.colocarImagen(imagen, idea?.titulo || t("Idea"));
    } catch (error) {
      console.error(error);
      window.alert(t("No se pudo leer la imagen."));
    }
  }

  // ── Imágenes ──────────────────────────────────────────────────────────────────

  private url(bloque: BloqueImagen): Promise<string | null> {
    const ruta = this.proyecto!.rutaImagenIdea(bloque);
    let url = this.urls.get(ruta);
    if (!url) {
      url = sistemaArchivos()
        .then((fs) => fs.leerBinario(ruta))
        .then((bytes) => URL.createObjectURL(new Blob([bytes as BlobPart], { type: tipoDe(bloque.archivo) })))
        .catch(() => null);
      this.urls.set(ruta, url);
    }
    return url;
  }

  private soltarUrls(): void {
    for (const url of this.urls.values()) void url.then((u) => u && URL.revokeObjectURL(u));
    this.urls.clear();
  }

  private imagen(bloque: BloqueImagen, clase: string): HTMLElement {
    const marco = document.createElement("div");
    marco.className = clase;
    // Reserva el hueco con la proporción de la imagen: la lista no salta al cargar.
    marco.style.aspectRatio = `${bloque.ancho} / ${bloque.alto}`;
    void this.url(bloque).then((url) => {
      if (!url) {
        marco.classList.add("sin-imagen");
        marco.title = t("No se encuentra la imagen en la carpeta del proyecto.");
        marco.append(icono("imagen", 20));
        return;
      }
      const img = document.createElement("img");
      img.src = url;
      img.alt = "";
      img.draggable = false;
      marco.append(img);
    });
    return marco;
  }

  private ampliar(bloque: BloqueImagen): void {
    const fondo = document.createElement("div");
    fondo.className = "fondo-modal visor-idea";
    const cerrar = () => {
      fondo.remove();
      window.removeEventListener("keydown", tecla, true);
    };
    const tecla = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      e.stopPropagation();
      cerrar();
    };
    fondo.addEventListener("click", cerrar);
    window.addEventListener("keydown", tecla, true);
    void this.url(bloque).then((url) => {
      if (!url) return;
      const img = document.createElement("img");
      img.src = url;
      img.alt = "";
      fondo.append(img);
    });
    document.body.append(fondo);
  }

  // ── Pintado ───────────────────────────────────────────────────────────────────

  private pintar(): void {
    const p = this.proyecto;
    const idea = p && this.abierta ? p.idea(this.abierta) : undefined;
    if (this.abierta && !idea) this.abierta = null;
    // Conserva la posición del scroll y el campo con el foco al repintar.
    const scroll = this.cuerpo.scrollTop;
    const foco = document.activeElement instanceof HTMLElement && this.cuerpo.contains(document.activeElement) ? document.activeElement : null;
    const bloqueFoco = foco?.closest<HTMLElement>("[data-bloque]")?.dataset.bloque;
    const tituloFoco = foco?.classList.contains("titulo-idea");

    this.element.classList.toggle("con-idea", !!idea);
    if (!p) this.pintarSinProyecto();
    else if (idea) this.pintarIdea(p, idea);
    else this.pintarLista(p);

    this.cuerpo.scrollTop = scroll;
    if (tituloFoco) this.cuerpo.querySelector<HTMLInputElement>(".titulo-idea")?.focus();
    else if (bloqueFoco) this.cuerpo.querySelector<HTMLElement>(`[data-bloque="${bloqueFoco}"] textarea`)?.focus();
  }

  private pintarSinProyecto(): void {
    this.cuerpo.replaceChildren(vacio(t("Abre un proyecto para ver sus ideas.")));
    this.pie.replaceChildren();
  }

  private pintarLista(p: ProyectoAbierto): void {
    const ideas = p.ideas;
    if (!ideas.length) {
      const estado = vacio(t("Guarda aquí lo que quiere el cliente: referencias, bocetos y notas. Cada idea es un título con imágenes y textos."));
      estado.prepend(icono("idea", 28));
      const boton = botonIcono("mas", t("Nueva idea"), () => this.nuevaIdea(), { texto: t("Nueva idea"), clase: "primario" });
      estado.append(boton, Object.assign(document.createElement("small"), { textContent: t("También puedes pegar o soltar una imagen aquí.") }));
      this.cuerpo.replaceChildren(estado);
    } else {
      const lista = document.createElement("ul");
      lista.className = "lista-ideas";
      for (const idea of ideas) lista.append(this.tarjeta(idea));
      this.cuerpo.replaceChildren(lista);
      ordenarArrastrando(lista, "li[data-idea]", (id, antesDe) => {
        // El clic que sigue al arrastre no abre la idea.
        this.ignorarClic = true;
        setTimeout(() => (this.ignorarClic = false), 0);
        p.moverIdea(id, antesDe);
      });
    }
    this.pie.replaceChildren(
      botonIcono("mas", t("Nueva idea"), () => this.nuevaIdea(), { texto: t("Nueva idea") }),
      Object.assign(document.createElement("span"), { className: "hueco" }),
      botonIcono("imagen", t("Nueva idea con imágenes (también puedes pegarlas con Ctrl+V)"), () => this.archivo.click()),
    );
  }

  private tarjeta(idea: Idea): HTMLLIElement {
    const li = document.createElement("li");
    li.className = "tarjeta-idea";
    li.dataset.idea = idea.id;
    li.tabIndex = 0;
    const titulo = document.createElement("div");
    titulo.className = "titulo-tarjeta";
    titulo.textContent = idea.titulo || t("Sin título");
    const imagenes = idea.bloques.filter((b): b is BloqueImagen => b.tipo === "imagen");
    const textos = idea.bloques.flatMap((b) => (b.tipo === "texto" && b.texto.trim() ? [b.texto.trim()] : []));
    const contenido: HTMLElement[] = [titulo];
    if (imagenes.length) {
      const tira = document.createElement("div");
      tira.className = "tira-idea";
      for (const b of imagenes.slice(0, 4)) tira.append(this.imagen(b, "miniatura-idea"));
      if (imagenes.length > 4) tira.dataset.mas = `+${imagenes.length - 4}`;
      contenido.push(tira);
    }
    if (textos.length) contenido.push(Object.assign(document.createElement("p"), { className: "extracto-idea", textContent: textos.join(" · ") }));
    if (!imagenes.length && !textos.length) contenido.push(Object.assign(document.createElement("p"), { className: "extracto-idea tenue", textContent: t("Vacía") }));
    const resumen = [
      imagenes.length ? plural(imagenes.length, "{n} imagen", "{n} imágenes") : "",
      textos.length ? plural(textos.length, "{n} texto", "{n} textos") : "",
    ].filter(Boolean);
    if (resumen.length) contenido.push(Object.assign(document.createElement("div"), { className: "resumen-idea", textContent: resumen.join(" · ") }));

    const acciones = document.createElement("div");
    acciones.className = "acciones-fila";
    acciones.append(botonIcono("borrar", t("Eliminar la idea"), () => void this.eliminarIdea(idea)));
    li.append(...contenido, acciones);
    li.addEventListener("click", (e) => {
      if (this.ignorarClic) {
        this.ignorarClic = false;
        return;
      }
      if ((e.target as HTMLElement).closest(".acciones-fila")) return;
      this.abrir(idea.id);
    });
    li.addEventListener("keydown", (e) => {
      if (e.key === "Enter") this.abrir(idea.id);
      else if (e.key === "Delete") void this.eliminarIdea(idea);
    });
    return li;
  }

  private pintarIdea(p: ProyectoAbierto, idea: Idea): void {
    const cabecera = document.createElement("div");
    cabecera.className = "cabecera-idea";
    const titulo = document.createElement("input");
    titulo.type = "text";
    titulo.className = "titulo-idea";
    titulo.value = idea.titulo;
    titulo.placeholder = t("Título de la idea");
    titulo.setAttribute("aria-label", t("Título de la idea"));
    titulo.addEventListener("input", () => p.renombrarIdea(idea.id, titulo.value));
    titulo.addEventListener("keydown", (e) => {
      if (e.key === "Enter") titulo.blur();
    });
    cabecera.append(
      botonIcono("atras", t("Volver a las ideas (Esc)"), () => this.abrir(null)),
      titulo,
      botonIcono("borrar", t("Eliminar la idea"), () => void this.eliminarIdea(idea)),
    );

    const bloques = document.createElement("div");
    bloques.className = "bloques-idea";
    for (const bloque of idea.bloques) bloques.append(this.bloque(p, idea, bloque));
    if (!idea.bloques.length) {
      const estado = vacio(t("Añade imágenes de referencia y textos con lo que quiere el cliente: estilo, tamaño, zona, colores…"));
      estado.append(Object.assign(document.createElement("small"), { textContent: t("Pega una imagen con Ctrl+V o suéltala aquí.") }));
      bloques.append(estado);
    }
    ordenarArrastrando(bloques, "[data-bloque]", (id, antesDe) => p.moverBloque(idea.id, id, antesDe), ".asa-bloque");
    this.cuerpo.replaceChildren(cabecera, bloques);

    this.pie.replaceChildren(
      botonIcono("textoNuevo", t("Añadir un texto"), () => this.añadirTexto(), { texto: t("Texto") }),
      botonIcono("imagen", t("Añadir imágenes (también puedes pegarlas con Ctrl+V o soltarlas aquí)"), () => this.archivo.click(), { texto: t("Imagen") }),
    );
  }

  private bloque(p: ProyectoAbierto, idea: Idea, bloque: BloqueIdea): HTMLElement {
    const fila = document.createElement("div");
    fila.className = `bloque-idea bloque-${bloque.tipo}`;
    fila.dataset.bloque = bloque.id;
    const acciones = document.createElement("div");
    acciones.className = "acciones-fila";
    const asa = document.createElement("span");
    asa.className = "asa-bloque";
    asa.title = t("Arrastra para reordenar");
    asa.append(icono("puntos", 14));

    if (bloque.tipo === "texto") {
      const area = document.createElement("textarea");
      area.value = bloque.texto;
      area.rows = 1;
      area.placeholder = t("Escribe aquí…");
      const ajustar = () => {
        area.style.height = "auto";
        area.style.height = `${area.scrollHeight + 2}px`;
      };
      area.addEventListener("input", () => {
        p.cambiarTexto(idea.id, bloque.id, area.value);
        ajustar();
      });
      // Un texto que se deja vacío se quita al salir.
      area.addEventListener("blur", () => {
        if (!area.value.trim() && p.idea(idea.id)?.bloques.some((b) => b.id === bloque.id)) p.eliminarBloque(idea.id, bloque.id);
      });
      requestAnimationFrame(ajustar);
      fila.append(area);
    } else {
      const imagen = this.imagen(bloque, "imagen-idea");
      imagen.addEventListener("dblclick", () => this.ampliar(bloque));
      fila.append(imagen);
      acciones.append(
        botonIcono("alLienzo", t("Llevar al lienzo como capa nueva"), () => void this.alLienzo(bloque)),
        botonIcono("ampliar", t("Ver en grande (doble clic)"), () => this.ampliar(bloque)),
      );
    }
    acciones.append(botonIcono("borrar", bloque.tipo === "texto" ? t("Eliminar el texto") : t("Eliminar la imagen"), () => p.eliminarBloque(idea.id, bloque.id)));
    fila.append(asa, acciones);
    return fila;
  }
}

function vacio(texto: string): HTMLElement {
  const div = document.createElement("div");
  div.className = "vacio-ideas";
  div.append(Object.assign(document.createElement("p"), { textContent: texto }));
  return div;
}

function tipoDe(archivo: string): string {
  const ext = archivo.slice(archivo.lastIndexOf(".") + 1).toLowerCase();
  return { png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", webp: "image/webp", gif: "image/gif" }[ext] ?? "application/octet-stream";
}

/**
 * Reordenar arrastrando con el puntero (el arrastre HTML no funciona en la aplicación de
 * escritorio). `asa`: si se da, solo se arrastra desde ese elemento; si no, desde todo el
 * elemento, a partir de unos píxeles de movimiento (un clic sigue siendo un clic).
 */
function ordenarArrastrando(contenedor: HTMLElement, selector: string, alSoltar: (id: string, antesDe: string | null) => void, asa?: string): void {
  const idDe = (el: HTMLElement) => el.dataset.idea ?? el.dataset.bloque ?? "";
  contenedor.addEventListener("pointerdown", (e) => {
    if (e.button !== 0) return;
    const objetivo = e.target as HTMLElement;
    if (asa ? !objetivo.closest(asa) : objetivo.closest("button, input, textarea, .acciones-fila")) return;
    const elemento = objetivo.closest<HTMLElement>(selector);
    if (!elemento || !contenedor.contains(elemento)) return;
    const x0 = e.clientX, y0 = e.clientY;
    let arrastrando = false;
    let destino: { antesDe: string | null; marca: HTMLElement | null } | null = null;
    const elementos = () => Array.from(contenedor.querySelectorAll<HTMLElement>(selector)).filter((el) => el.parentElement === elemento.parentElement);
    const limpiar = () => contenedor.querySelectorAll(".soltar-antes, .soltar-despues").forEach((el) => el.classList.remove("soltar-antes", "soltar-despues"));
    const mover = (ev: PointerEvent) => {
      if (!arrastrando) {
        if (Math.hypot(ev.clientX - x0, ev.clientY - y0) < 5) return;
        arrastrando = true;
        elemento.classList.add("arrastrando");
        contenedor.setPointerCapture(e.pointerId);
      }
      ev.preventDefault();
      limpiar();
      const lista = elementos();
      // El primero cuya mitad queda por debajo del puntero: se suelta antes de él.
      const siguiente = lista.find((el) => {
        const r = el.getBoundingClientRect();
        return ev.clientY < r.top + r.height / 2;
      });
      if (siguiente) siguiente.classList.add("soltar-antes");
      else lista[lista.length - 1]?.classList.add("soltar-despues");
      destino = { antesDe: siguiente ? idDe(siguiente) : null, marca: siguiente ?? null };
      // Desplaza la lista al acercarse a los bordes.
      const scroller = contenedor.closest<HTMLElement>(".cuerpo-ideas");
      if (scroller) {
        const r = scroller.getBoundingClientRect();
        if (ev.clientY < r.top + 30) scroller.scrollTop -= 12;
        else if (ev.clientY > r.bottom - 30) scroller.scrollTop += 12;
      }
    };
    const soltar = () => {
      window.removeEventListener("pointermove", mover);
      window.removeEventListener("pointerup", soltar);
      window.removeEventListener("pointercancel", soltar);
      limpiar();
      elemento.classList.remove("arrastrando");
      if (!arrastrando || !destino) return;
      const id = idDe(elemento);
      // Soltarlo en su sitio no cambia nada.
      const lista = elementos();
      const i = lista.indexOf(elemento);
      const siguienteActual = lista[i + 1] ? idDe(lista[i + 1]) : null;
      if (destino.antesDe === id || destino.antesDe === siguienteActual) {
        // Aun así, el clic que acompaña al arrastre no debe abrir la idea.
        if (!asa) elemento.addEventListener("click", (c) => c.stopImmediatePropagation(), { once: true, capture: true });
        return;
      }
      alSoltar(id, destino.antesDe);
    };
    window.addEventListener("pointermove", mover);
    window.addEventListener("pointerup", soltar);
    window.addEventListener("pointercancel", soltar);
  });
}
