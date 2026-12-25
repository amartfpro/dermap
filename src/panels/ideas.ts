import type { IContentRenderer } from "dockview-core";
import { plural, t } from "../i18n";
import { app } from "../estado";
import { confirmar, avisar } from "../dialogos";
import type { BloqueIdea, Idea } from "../proyectos/modelo";
import type { ProyectoAbierto } from "../proyectos/proyecto";
import { sistemaArchivos } from "../proyectos/sistema-archivos";
import { botonIcono, icono } from "../ui/iconos";
import { soloImagenes, tipoImagen, TIPOS_IMAGEN, zonaSoltar } from "../ui/zona-soltar";
import { panelLienzoActual } from "./lienzo";

type BloqueImagen = Extract<BloqueIdea, { tipo: "imagen" }>;

/**
 * Panel Ideas: lo que el cliente quiere y las referencias para el diseño. Un proyecto tiene
 * varias ideas; cada una es un título y bloques de texto o imagen, en orden. La lista muestra
 * todas; al pulsar una se abre para editarla. «Nueva idea» pide el título y deja soltar las
 * primeras imágenes. Dentro de una idea, las imágenes se añaden con el botón, pegándolas
 * (Ctrl+V) o soltándolas en su zona, y se pueden llevar al lienzo como capa nueva.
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
  /** Idea recién creada: se resalta un momento en la lista. */
  private recienCreada: string | null = null;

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
    this.soltarUrls();
  }

  /** Activo si el ratón está encima o el foco dentro: el pegado y las teclas son de este panel. */
  private get activo(): boolean {
    return this.element.matches(":hover") || this.element.contains(document.activeElement);
  }

  /** Ctrl+V con una imagen: a la idea abierta o, en la lista, a una idea nueva (con su diálogo). */
  private alPegar = (e: ClipboardEvent) => {
    if (!this.proyecto || !this.activo || document.querySelector(".fondo-modal")) return;
    const imagenes = soloImagenes(Array.from(e.clipboardData?.files ?? []));
    if (!imagenes.length) return; // texto: lo pega el campo con el foco, como siempre
    e.preventDefault();
    if (this.abierta) void this.añadirImagenes(imagenes);
    else void this.nuevaIdea(imagenes);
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

  /**
   * «Nueva idea»: un diálogo pide el título y deja añadir las primeras imágenes. Al crearla
   * aparece en la lista (resaltada un momento), con o sin imágenes.
   */
  private async nuevaIdea(iniciales: File[] = []): Promise<void> {
    const p = this.proyecto;
    if (!p) return;
    const sugerido = t("Idea {n}", { n: p.ideas.length + 1 });
    const datos = await pedirNuevaIdea(sugerido, iniciales);
    if (!datos || this.proyecto !== p) return;
    const idea = p.nuevaIdea(datos.titulo || sugerido);
    this.recienCreada = idea.id;
    this.abierta = null;
    this.pintar();
    this.cuerpo.scrollTop = 0;
    await this.añadirImagenes(datos.archivos, idea.id);
  }

  private abrir(id: string | null): void {
    this.abierta = id;
    this.pintar();
    this.cuerpo.scrollTop = 0;
  }

  private async añadirImagenes(archivos: File[], destino = this.abierta): Promise<void> {
    const p = this.proyecto;
    if (!p || !archivos.length || !destino || !p.idea(destino)) return;
    const fallidas: string[] = [];
    for (const archivo of archivos) {
      try {
        await p.añadirImagen(destino, archivo);
      } catch (error) {
        console.error("No se pudo añadir la imagen", error);
        fallidas.push(archivo.name || t("imagen pegada"));
      }
    }
    if (fallidas.length) void avisar(t("No se pudo abrir: {archivos}. Usa imágenes PNG, JPG o WebP.", { archivos: fallidas.join(", ") }));
  }

  private añadirTexto(): void {
    if (!this.proyecto || !this.abierta) return;
    const bloque = this.proyecto.añadirTexto(this.abierta);
    if (bloque) this.cuerpo.querySelector<HTMLTextAreaElement>(`[data-bloque="${bloque.id}"] textarea`)?.focus();
  }

  private async eliminarIdea(idea: Idea): Promise<void> {
    if (!this.proyecto) return;
    const vacia = !idea.bloques.length;
    if (!vacia && !(await confirmar(t("¿Eliminar la idea «{titulo}» con sus textos e imágenes?", { titulo: idea.titulo || t("Sin título") }), { titulo: t("Eliminar idea") }))) return;
    this.proyecto.eliminarIdea(idea.id);
    if (this.abierta === idea.id) this.abrir(null);
  }

  private async alLienzo(bloque: BloqueImagen): Promise<void> {
    const panel = panelLienzoActual();
    if (!panel || !app.activo || !this.proyecto) {
      void avisar(t("Abre un lienzo para llevar la imagen a él."));
      return;
    }
    try {
      const bytes = await (await sistemaArchivos()).leerBinario(this.proyecto.rutaImagenIdea(bloque));
      const imagen = await createImageBitmap(new Blob([bytes as BlobPart]));
      const idea = this.abierta ? this.proyecto.idea(this.abierta) : undefined;
      panel.colocarImagen(imagen, idea?.titulo || t("Idea"));
    } catch (error) {
      console.error(error);
      void avisar(t("No se pudo leer la imagen."));
    }
  }

  // ── Imágenes ──────────────────────────────────────────────────────────────────

  private url(bloque: BloqueImagen): Promise<string | null> {
    const ruta = this.proyecto!.rutaImagenIdea(bloque);
    let url = this.urls.get(ruta);
    if (!url) {
      url = sistemaArchivos()
        .then((fs) => fs.leerBinario(ruta))
        .then((bytes) => URL.createObjectURL(new Blob([bytes as BlobPart], { type: tipoImagen(bloque.archivo) })))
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

  /**
   * Imagen a pantalla completa, con flechas a los lados para pasar por las demás imágenes de
   * la idea (también con ← y →). Esc, la X o un clic fuera de la imagen la cierran.
   */
  private ampliar(bloque: BloqueIdea): void {
    const idea = this.abierta ? this.proyecto?.idea(this.abierta) : undefined;
    // Se pasa por todos los bloques de la idea, imágenes y textos (los vacíos no).
    const imagenes = idea?.bloques.filter((b) => b.tipo === "imagen" || b.texto.trim()) ?? [bloque];
    let i = Math.max(0, imagenes.findIndex((b) => b.id === bloque.id));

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
    const varias = imagenes.length > 1;
    fondo.append(img, texto, cerrarBoton);
    if (varias) fondo.append(anterior, siguiente, contador);

    let turno = 0;
    const mostrar = (n: number) => {
      if (n < 0 || n >= imagenes.length) return;
      i = n;
      const pedido = ++turno;
      anterior.disabled = i === 0;
      siguiente.disabled = i === imagenes.length - 1;
      contador.textContent = `${i + 1} / ${imagenes.length}`;
      const actual = imagenes[i];
      img.hidden = actual.tipo !== "imagen";
      texto.hidden = actual.tipo !== "texto";
      if (actual.tipo === "texto") {
        texto.textContent = actual.texto;
        texto.scrollTop = 0;
        img.removeAttribute("src");
        return;
      }
      void this.url(actual).then((url) => {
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
      e.stopPropagation();
    };
    fondo.addEventListener("click", (e) => {
      if (e.target === fondo) cerrar();
    });
    window.addEventListener("keydown", tecla, true);
    mostrar(i);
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
      const boton = botonIcono("mas", t("Nueva idea"), () => void this.nuevaIdea(), { texto: t("Nueva idea"), clase: "primario" });
      estado.append(boton);
      this.cuerpo.replaceChildren(estado);
    } else {
      const lista = document.createElement("ul");
      lista.className = "lista-ideas";
      for (const idea of ideas) lista.append(this.tarjeta(idea));
      this.cuerpo.replaceChildren(lista);
      if (this.recienCreada) {
        lista.querySelector(`[data-idea="${this.recienCreada}"]`)?.classList.add("recien-creada");
        this.recienCreada = null;
      }
      ordenarArrastrando(lista, "li[data-idea]", (id, antesDe) => {
        // El clic que sigue al arrastre no abre la idea.
        this.ignorarClic = true;
        setTimeout(() => (this.ignorarClic = false), 0);
        p.moverIdea(id, antesDe);
      });
    }
    this.pie.replaceChildren(botonIcono("mas", t("Nueva idea"), () => void this.nuevaIdea(), { texto: t("Nueva idea") }));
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
    if (textos.length) {
      // Cada texto en su propio bloque, uno debajo de otro (hasta tres; el resumen cuenta todos).
      const lista = document.createElement("div");
      lista.className = "textos-tarjeta";
      for (const texto of textos.slice(0, 3)) {
        // El recorte a dos líneas va en el párrafo; el fondo y el relleno, en su caja.
        const caja = document.createElement("div");
        caja.className = "texto-tarjeta";
        caja.append(Object.assign(document.createElement("p"), { className: "extracto-idea", textContent: texto }));
        lista.append(caja);
      }
      if (textos.length > 3) lista.append(Object.assign(document.createElement("p"), { className: "extracto-idea tenue", textContent: t("y {n} más", { n: textos.length - 3 }) }));
      contenido.push(lista);
    }
    if (!imagenes.length && !textos.length) contenido.push(Object.assign(document.createElement("p"), { className: "extracto-idea tenue", textContent: t("Vacía") }));
    const resumen = [
      imagenes.length ? plural(imagenes.length, "{n} imagen", "{n} imágenes") : "",
      textos.length ? plural(textos.length, "{n} texto", "{n} textos") : "",
    ].filter(Boolean);
    if (resumen.length) contenido.push(Object.assign(document.createElement("div"), { className: "resumen-idea", textContent: resumen.join(" · ") }));

    const acciones = document.createElement("div");
    acciones.className = "acciones-fila";
    acciones.append(
      botonIcono("renombrar", t("Renombrar (F2)"), () => this.renombrarEnTarjeta(li, idea)),
      botonIcono("borrar", t("Eliminar la idea"), () => void this.eliminarIdea(idea)),
    );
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
      if (e.target !== li) return;
      if (e.key === "Enter") this.abrir(idea.id);
      else if (e.key === "F2") this.renombrarEnTarjeta(li, idea);
      else if (e.key === "Delete") void this.eliminarIdea(idea);
    });
    return li;
  }

  /** Cambia el título en la propia tarjeta: Intro o salir guarda, Esc deja el que había. */
  private renombrarEnTarjeta(li: HTMLElement, idea: Idea): void {
    const titulo = li.querySelector<HTMLElement>(".titulo-tarjeta");
    if (!titulo || !this.proyecto) return;
    const p = this.proyecto;
    const campo = document.createElement("input");
    campo.type = "text";
    campo.className = "renombrar-tarjeta";
    campo.value = idea.titulo;
    campo.maxLength = 120;
    let hecho = false;
    const terminar = (guardar: boolean) => {
      if (hecho) return;
      hecho = true;
      const nuevo = campo.value.trim();
      if (guardar && nuevo && nuevo !== idea.titulo) p.renombrarIdea(idea.id, nuevo);
      this.pintar();
    };
    campo.addEventListener("keydown", (e) => {
      e.stopPropagation();
      if (e.key === "Enter") terminar(true);
      else if (e.key === "Escape") terminar(false);
    });
    campo.addEventListener("blur", () => terminar(true));
    campo.addEventListener("click", (e) => e.stopPropagation());
    campo.addEventListener("pointerdown", (e) => e.stopPropagation());
    titulo.replaceWith(campo);
    campo.focus();
    campo.select();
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
    if (!idea.bloques.length)
      bloques.append(vacio(t("Añade imágenes de referencia y textos con lo que quiere el cliente: estilo, tamaño, zona, colores…")));
    ordenarArrastrando(bloques, "[data-bloque]", (id, antesDe) => p.moverBloque(idea.id, id, antesDe), ".asa-bloque");
    const zona = zonaSoltar((archivos) => void this.añadirImagenes(archivos, idea.id), {
      texto: t("Suelta aquí más imágenes, haz clic o pégalas con Ctrl+V"),
      compacta: idea.bloques.length > 0,
    });
    zona.classList.add("zona-idea");
    this.cuerpo.replaceChildren(cabecera, bloques, zona);

    this.pie.replaceChildren(
      botonIcono("textoNuevo", t("Añadir un texto"), () => this.añadirTexto(), { texto: t("Texto") }),
      botonIcono("imagen", t("Añadir imágenes (también puedes pegarlas con Ctrl+V)"), () => this.archivo.click(), { texto: t("Imagen") }),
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
      acciones.append(botonIcono("ampliar", t("Ver en grande"), () => this.ampliar(bloque)));
    } else {
      const imagen = this.imagen(bloque, "imagen-idea");
      imagen.addEventListener("dblclick", () => this.ampliar(bloque));
      fila.append(imagen);
      acciones.append(
        botonIcono("alLienzo", t("Llevar al lienzo como capa nueva"), () => void this.alLienzo(bloque)),
        botonIcono("ampliar", t("Ver en grande (doble clic)"), () => this.ampliar(bloque)),
      );
    }
    // El asa va dentro del bloque, arriba a la izquierda, como los botones a la derecha.
    asa.classList.add("dentro");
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

/**
 * Diálogo de «Nueva idea»: el título y una zona para soltar (o elegir, o pegar) las primeras
 * imágenes, que se ven en miniatura y se pueden quitar antes de crearla. Devuelve null si se
 * cancela.
 */
function pedirNuevaIdea(sugerido: string, iniciales: File[]): Promise<{ titulo: string; archivos: File[] } | null> {
  return new Promise((resolver) => {
    const archivos: { archivo: File; url: string }[] = [];
    const fondo = document.createElement("div");
    fondo.className = "fondo-modal";
    const caja = document.createElement("form");
    caja.className = "modal modal-idea";
    const titulo = document.createElement("h2");
    titulo.textContent = t("Nueva idea");

    const campo = document.createElement("label");
    campo.className = "campo-ficha";
    const etiqueta = document.createElement("span");
    etiqueta.textContent = t("Título");
    const entrada = document.createElement("input");
    entrada.type = "text";
    entrada.placeholder = sugerido;
    entrada.maxLength = 120;
    campo.append(etiqueta, entrada);

    const imagenes = document.createElement("div");
    imagenes.className = "campo-ficha";
    const etiquetaImagenes = document.createElement("span");
    etiquetaImagenes.textContent = t("Imágenes (opcional)");
    const previas = document.createElement("div");
    previas.className = "previas-idea";
    const zona = zonaSoltar((nuevos) => añadir(nuevos));
    imagenes.append(etiquetaImagenes, zona, previas);

    const pie = document.createElement("div");
    pie.className = "modal-pie";
    const estado = document.createElement("span");
    estado.className = "estado-modal";
    const cancelar = document.createElement("button");
    cancelar.type = "button";
    cancelar.className = "boton-texto";
    cancelar.textContent = t("Cancelar");
    const crear = document.createElement("button");
    crear.type = "submit";
    crear.className = "boton-texto primario";
    crear.textContent = t("Crear idea");
    pie.append(estado, cancelar, crear);

    caja.append(titulo, campo, imagenes, pie);
    fondo.append(caja);

    const pintarPrevias = () => {
      previas.replaceChildren(
        ...archivos.map((a, i) => {
          const marco = document.createElement("div");
          marco.className = "previa-idea";
          const img = document.createElement("img");
          img.src = a.url;
          img.alt = "";
          const quitar = botonIcono("cerrar", t("Quitar"), () => {
            URL.revokeObjectURL(a.url);
            archivos.splice(i, 1);
            pintarPrevias();
          });
          marco.append(img, quitar);
          return marco;
        }),
      );
      previas.hidden = !archivos.length;
      estado.textContent = archivos.length ? plural(archivos.length, "{n} imagen", "{n} imágenes") : t("Sin imágenes: podrás añadirlas después.");
    };
    const añadir = (nuevos: File[]) => {
      for (const archivo of soloImagenes(nuevos)) archivos.push({ archivo, url: URL.createObjectURL(archivo) });
      pintarPrevias();
    };
    const terminar = (resultado: { titulo: string; archivos: File[] } | null) => {
      window.removeEventListener("keydown", tecla, true);
      window.removeEventListener("paste", pegar, true);
      for (const a of archivos) URL.revokeObjectURL(a.url);
      fondo.remove();
      resolver(resultado);
    };
    const tecla = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      e.preventDefault();
      e.stopPropagation();
      terminar(null);
    };
    const pegar = (e: ClipboardEvent) => {
      const imagenes = soloImagenes(Array.from(e.clipboardData?.files ?? []));
      if (!imagenes.length) return;
      e.preventDefault();
      e.stopPropagation();
      añadir(imagenes);
    };
    cancelar.addEventListener("click", () => terminar(null));
    caja.addEventListener("submit", (e) => {
      e.preventDefault();
      terminar({ titulo: entrada.value.trim(), archivos: archivos.map((a) => a.archivo) });
    });
    window.addEventListener("keydown", tecla, true);
    window.addEventListener("paste", pegar, true);

    document.body.append(fondo);
    añadir(iniciales);
    entrada.focus();
  });
}
