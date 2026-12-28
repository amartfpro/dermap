import { idiomaActual, plural, t } from "../i18n";
import { app } from "../estado";
import { confirmar, avisar } from "../dialogos";
import { nuevoId } from "../lienzo/capa";
import { medirDiseno } from "../lienzo/medir";
import { asegurarProyecto } from "../proyectos/gestor";
import type { Cita } from "../proyectos/modelo";
import type { ProyectoAbierto } from "../proyectos/proyecto";
import { botonIcono } from "../ui/iconos";
import { abrirVisor, CacheImagenes } from "../ui/visor";
import { soloImagenes, zonaSoltar } from "../ui/zona-soltar";

/**
 * Ficha del cliente del proyecto abierto (RF-05), en dos pestañas:
 *  - Datos: nombre, contacto, notas generales y el tamaño de cada diseño.
 *  - Citas: cada cita con su fecha (y hora), qué se planeó, qué se hizo y fotos.
 * Los cambios se aplican al pulsar «Guardar»; las fotos se escriben en el proyecto al añadirlas
 * y, si se cancela, se borran en el siguiente guardado.
 */
export async function abrirFicha(pestanaInicial: "datos" | "citas" = "datos"): Promise<void> {
  const proyecto = app.proyecto ?? (await asegurarProyecto());
  const ficha = proyecto.datos.ficha;
  // Copia de trabajo de las citas: nada cambia en el proyecto hasta «Guardar».
  const citas: Cita[] = structuredClone(proyecto.citas);
  const imagenes = new CacheImagenes();

  const fondo = document.createElement("div");
  fondo.className = "fondo-modal";
  const caja = document.createElement("form");
  caja.className = "modal modal-ficha";
  fondo.append(caja);

  const titulo = document.createElement("h2");
  titulo.textContent = t("Ficha del cliente");

  // ── Pestañas ──
  const pestanas = document.createElement("div");
  pestanas.className = "pestanas-ficha";
  pestanas.setAttribute("role", "tablist");
  const pestana = (nombre: string) => {
    const b = document.createElement("button");
    b.type = "button";
    b.setAttribute("role", "tab");
    b.textContent = nombre;
    return b;
  };
  const pestanaDatos = pestana(t("Datos"));
  const pestanaCitas = pestana(t("Citas"));
  const contadorCitas = document.createElement("span");
  contadorCitas.className = "contador-pestana";
  pestanaCitas.append(contadorCitas);
  pestanas.append(pestanaDatos, pestanaCitas);

  // ── Datos ──
  const nombreProyecto = entrada("text", proyecto.datos.nombre);
  const cliente = entrada("text", ficha.cliente);
  const telefono = entrada("tel", ficha.telefono ?? "");
  const correo = entrada("email", ficha.correo ?? "");
  const notas = document.createElement("textarea");
  notas.rows = 6;
  notas.value = ficha.notas;
  notas.placeholder = t("Zona, idea del diseño, referencias, alergias, presupuesto…");

  const rejilla = document.createElement("div");
  rejilla.className = "rejilla-ficha";
  rejilla.append(campo(t("Proyecto"), nombreProyecto), campo(t("Cliente"), cliente), campo(t("Teléfono"), telefono), campo(t("Correo"), correo));
  const campoNotas = campo(t("Notas"), notas);
  campoNotas.classList.add("ancho");

  // Tamaño de cada diseño (para presupuestar): caja y superficie con tinta.
  const disenos = document.createElement("div");
  disenos.className = "campo-ficha ancho";
  const tituloDisenos = document.createElement("span");
  tituloDisenos.textContent = t("Diseños");
  const tabla = document.createElement("table");
  tabla.className = "tabla-disenos";
  for (const lienzo of app.lienzos) {
    const m = medirDiseno(lienzo);
    const fila = tabla.insertRow();
    fila.insertCell().textContent = lienzo.nombre;
    fila.insertCell().textContent = m ? `${m.anchoCm.toFixed(1)} × ${m.altoCm.toFixed(1)} cm` : t("vacío");
    fila.insertCell().textContent = m ? t("{area} cm² con tinta", { area: Math.round(m.tintaCm2) }) : "";
  }
  disenos.append(tituloDisenos, tabla);

  const panelDatos = document.createElement("div");
  panelDatos.className = "panel-ficha";
  panelDatos.append(rejilla, campoNotas, ...(app.lienzos.length ? [disenos] : []));

  // ── Citas ──
  const panelCitas = document.createElement("div");
  panelCitas.className = "panel-ficha panel-citas";
  const listaCitas = document.createElement("div");
  listaCitas.className = "lista-citas";
  const nuevaCita = botonIcono("mas", t("Nueva cita"), () => añadirCita(), { texto: t("Nueva cita") });
  const cabeceraCitas = document.createElement("div");
  cabeceraCitas.className = "cabecera-citas";
  const resumenCitas = document.createElement("span");
  resumenCitas.className = "nota";
  cabeceraCitas.append(resumenCitas, nuevaCita);
  panelCitas.append(cabeceraCitas, listaCitas);

  /** Cita a la que van las fotos pegadas con Ctrl+V (la última con el foco). */
  let citaActiva: string | null = null;

  const pintarCitas = (enfocar?: string) => {
    ordenar(citas);
    contadorCitas.textContent = citas.length ? String(citas.length) : "";
    resumenCitas.textContent = resumen(citas);
    if (!citas.length) {
      const vacio = document.createElement("div");
      vacio.className = "vacio-citas";
      vacio.textContent = t("Aún no hay citas. Apunta cada sesión: la fecha, qué se planeó, qué se hizo y fotos del resultado.");
      listaCitas.replaceChildren(vacio);
      return;
    }
    listaCitas.replaceChildren(...citas.map((c) => tarjetaCita(c)));
    if (enfocar) listaCitas.querySelector<HTMLTextAreaElement>(`[data-cita="${enfocar}"] textarea`)?.focus();
  };

  const añadirCita = () => {
    const cita: Cita = { id: nuevoId(), fecha: hoy(), planeado: "", hecho: "", imagenes: [] };
    citas.push(cita);
    citaActiva = cita.id;
    pintarCitas(cita.id);
    listaCitas.querySelector(`[data-cita="${cita.id}"]`)?.scrollIntoView({ block: "nearest" });
  };

  const añadirFotos = async (cita: Cita, archivos: File[]) => {
    const fallidas: string[] = [];
    for (const archivo of soloImagenes(archivos)) {
      try {
        cita.imagenes.push(await proyecto.guardarImagenCita(archivo));
      } catch (error) {
        console.error(error);
        fallidas.push(archivo.name || t("imagen pegada"));
      }
    }
    if (fondo.isConnected) pintarCitas();
    if (fallidas.length) void avisar(t("No se pudo abrir: {archivos}. Usa imágenes PNG, JPG o WebP.", { archivos: fallidas.join(", ") }));
  };

  const tarjetaCita = (cita: Cita): HTMLElement => {
    const tarjeta = document.createElement("section");
    tarjeta.className = "tarjeta-cita";
    tarjeta.dataset.cita = cita.id;
    tarjeta.addEventListener("focusin", () => (citaActiva = cita.id));

    const fecha = entrada("date", cita.fecha);
    fecha.required = true;
    fecha.setAttribute("aria-label", t("Fecha"));
    fecha.addEventListener("change", () => {
      if (!fecha.value) return;
      cita.fecha = fecha.value;
      pintarCitas();
    });
    const hora = entrada("time", cita.hora ?? "");
    hora.setAttribute("aria-label", t("Hora"));
    hora.addEventListener("change", () => {
      cita.hora = hora.value || undefined;
      pintarCitas();
    });
    const cuando = document.createElement("div");
    cuando.className = "cuando-cita";
    const etiqueta = document.createElement("span");
    const estado = estadoCita(cita);
    etiqueta.className = `estado-cita ${estado.clase}`;
    etiqueta.textContent = estado.texto;
    const largo = document.createElement("span");
    largo.className = "fecha-larga";
    largo.textContent = fechaLarga(cita.fecha);
    cuando.append(fecha, hora, etiqueta, largo);

    const cabecera = document.createElement("div");
    cabecera.className = "cabecera-cita";
    cabecera.append(
      cuando,
      botonIcono("borrar", t("Eliminar la cita"), async () => {
        const vacia = !cita.planeado.trim() && !cita.hecho.trim() && !cita.imagenes.length;
        if (!vacia && !(await confirmar(t("¿Eliminar la cita del {fecha} con sus notas y fotos?", { fecha: fechaLarga(cita.fecha) }), { titulo: t("Eliminar cita") }))) return;
        citas.splice(citas.indexOf(cita), 1);
        pintarCitas();
      }),
    );

    const texto = (valor: string, etiquetaTexto: string, ayuda: string, alCambiar: (v: string) => void) => {
      const area = document.createElement("textarea");
      area.rows = 3;
      area.value = valor;
      area.placeholder = ayuda;
      area.addEventListener("input", () => alCambiar(area.value));
      return campo(etiquetaTexto, area);
    };
    const notasCita = document.createElement("div");
    notasCita.className = "notas-cita";
    notasCita.append(
      texto(cita.planeado, t("Qué se planeó"), t("Diseño, zona, tamaño, presupuesto, cuántas sesiones…"), (v) => (cita.planeado = v)),
      texto(cita.hecho, t("Qué se hizo"), t("Lo que se hizo al final, cambios, cuidados, próxima sesión…"), (v) => (cita.hecho = v)),
    );

    // Fotos: miniaturas (clic: a pantalla completa) y una zona para soltar más.
    const fotos = document.createElement("div");
    fotos.className = "fotos-cita";
    cita.imagenes.forEach((imagen, i) => {
      const marco = document.createElement("div");
      marco.className = "previa-idea foto-cita";
      const img = document.createElement("img");
      img.alt = "";
      void imagenes.url(proyecto.rutaImagenCita(imagen)).then((url) => url && (img.src = url));
      img.addEventListener("click", () =>
        abrirVisor(
          cita.imagenes.map((x) => ({ tipo: "imagen" as const, url: () => imagenes.url(proyecto.rutaImagenCita(x)) })),
          i,
        ),
      );
      const quitar = botonIcono("cerrar", t("Quitar la foto"), () => {
        cita.imagenes.splice(cita.imagenes.indexOf(imagen), 1);
        pintarCitas();
      });
      marco.append(img, quitar);
      fotos.append(marco);
    });
    const zona = zonaSoltar((archivos) => void añadirFotos(cita, archivos), {
      texto: cita.imagenes.length ? t("Más fotos") : t("Suelta fotos aquí, haz clic o pégalas con Ctrl+V"),
      compacta: true,
    });
    zona.classList.add("zona-cita");
    fotos.append(zona);
    const campoFotos = document.createElement("div");
    campoFotos.className = "campo-ficha";
    campoFotos.append(Object.assign(document.createElement("span"), { textContent: t("Fotos") }), fotos);

    tarjeta.append(cabecera, notasCita, campoFotos);
    return tarjeta;
  };

  // ── Pie ──
  const fechaLocal = (iso: string) => {
    const d = new Date(iso);
    return isNaN(d.getTime()) ? "—" : d.toLocaleString(locale(), { dateStyle: "medium", timeStyle: "short" });
  };
  const info = document.createElement("p");
  info.className = "nota";
  info.style.flex = "1";
  info.textContent =
    t("Creado {creado} · modificado {modificado}", { creado: fechaLocal(ficha.creado), modificado: fechaLocal(ficha.modificado) }) +
    " · " +
    plural(proyecto.nodosLienzo().length, "{n} lienzo", "{n} lienzos");
  const guardar = document.createElement("button");
  guardar.type = "submit";
  guardar.className = "boton-texto primario";
  guardar.textContent = t("Guardar");
  const cancelar = document.createElement("button");
  cancelar.type = "button";
  cancelar.className = "boton-texto";
  cancelar.textContent = t("Cancelar");
  const pie = document.createElement("div");
  pie.className = "modal-pie";
  pie.append(info, cancelar, guardar);

  const cuerpo = document.createElement("div");
  cuerpo.className = "cuerpo-ficha";
  cuerpo.append(panelDatos, panelCitas);
  caja.append(titulo, pestanas, cuerpo, pie);
  document.body.append(fondo);

  const mostrarPestana = (cual: "datos" | "citas") => {
    panelDatos.hidden = cual !== "datos";
    panelCitas.hidden = cual !== "citas";
    pestanaDatos.classList.toggle("activa", cual === "datos");
    pestanaCitas.classList.toggle("activa", cual === "citas");
    pestanaDatos.setAttribute("aria-selected", String(cual === "datos"));
    pestanaCitas.setAttribute("aria-selected", String(cual === "citas"));
    caja.classList.toggle("con-citas", cual === "citas");
  };
  pestanaDatos.addEventListener("click", () => mostrarPestana("datos"));
  pestanaCitas.addEventListener("click", () => mostrarPestana("citas"));
  pintarCitas();
  mostrarPestana(pestanaInicial);
  if (pestanaInicial === "datos") cliente.focus();

  const cerrar = () => {
    fondo.remove();
    window.removeEventListener("keydown", alTecla, true);
    window.removeEventListener("paste", alPegar, true);
    imagenes.soltar();
    proyecto.soltarImagenesPendientes();
  };
  const encima = () => [...document.querySelectorAll(".fondo-modal")].pop() === fondo;
  const alTecla = (e: KeyboardEvent) => {
    // Un diálogo o el visor abiertos encima atienden sus propias teclas.
    if (!encima()) return;
    if (e.key === "Escape") cerrar();
    // Que los atajos de los paneles (B, E, [ ]…) no actúen mientras se escribe.
    e.stopPropagation();
  };
  const alPegar = (e: ClipboardEvent) => {
    if (!encima() || panelCitas.hidden) return;
    const archivos = soloImagenes(Array.from(e.clipboardData?.files ?? []));
    if (!archivos.length) return;
    e.preventDefault();
    e.stopPropagation();
    let cita = citas.find((c) => c.id === citaActiva) ?? citas[0];
    if (!cita) {
      añadirCita();
      cita = citas.find((c) => c.id === citaActiva)!;
    }
    void añadirFotos(cita, archivos);
  };
  window.addEventListener("keydown", alTecla, true);
  window.addEventListener("paste", alPegar, true);
  cancelar.addEventListener("click", cerrar);
  fondo.addEventListener("mousedown", (e) => {
    if (e.target === fondo) cerrar();
  });
  caja.addEventListener("submit", (e) => {
    e.preventDefault();
    guardarFicha(proyecto, {
      nombre: nombreProyecto.value,
      cliente: cliente.value.trim(),
      telefono: telefono.value.trim(),
      correo: correo.value.trim(),
      notas: notas.value,
      citas: ordenar(citas).map((c) => ({ ...c, planeado: c.planeado.trim(), hecho: c.hecho.trim() })),
    });
    cerrar();
  });
}

function guardarFicha(
  proyecto: ProyectoAbierto,
  d: { nombre: string; cliente: string; telefono: string; correo: string; notas: string; citas: Cita[] },
): void {
  if (d.nombre.trim() && d.nombre.trim() !== proyecto.datos.nombre) proyecto.renombrarProyecto(d.nombre);
  proyecto.cambiarFicha({ cliente: d.cliente, telefono: d.telefono, correo: d.correo, notas: d.notas, citas: d.citas });
  app.dispatchEvent(new Event("proyecto"));
}

/** Las más recientes (o próximas) arriba. */
function ordenar(citas: Cita[]): Cita[] {
  return citas.sort((a, b) => `${b.fecha}T${b.hora ?? "99:99"}`.localeCompare(`${a.fecha}T${a.hora ?? "99:99"}`));
}

function hoy(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

function locale(): string {
  return idiomaActual() === "en" ? "en-GB" : "es-ES";
}

function fechaLarga(fecha: string): string {
  const [a, m, d] = fecha.split("-").map(Number);
  if (!a || !m || !d) return "";
  return new Date(a, m - 1, d).toLocaleDateString(locale(), { weekday: "long", day: "numeric", month: "long", year: "numeric" });
}

function estadoCita(cita: Cita): { texto: string; clase: string } {
  const h = hoy();
  if (cita.fecha === h) return { texto: t("Hoy"), clase: "hoy" };
  if (cita.fecha > h) {
    const dias = Math.round((Date.parse(cita.fecha) - Date.parse(h)) / 86_400_000);
    return { texto: plural(dias, "En {n} día", "En {n} días"), clase: "proxima" };
  }
  return { texto: t("Pasada"), clase: "pasada" };
}

function resumen(citas: Cita[]): string {
  if (!citas.length) return "";
  const h = hoy();
  const proxima = [...citas].reverse().find((c) => c.fecha >= h);
  const total = plural(citas.length, "{n} cita", "{n} citas");
  return proxima ? `${total} · ${t("próxima: {fecha}", { fecha: fechaLarga(proxima.fecha) })}` : total;
}

function entrada(tipo: string, valor: string): HTMLInputElement {
  const e = document.createElement("input");
  e.type = tipo;
  e.value = valor;
  return e;
}

function campo(nombre: string, control: HTMLElement): HTMLElement {
  const l = document.createElement("label");
  l.className = "campo-ficha";
  const t = document.createElement("span");
  t.textContent = nombre;
  l.append(t, control);
  return l;
}
