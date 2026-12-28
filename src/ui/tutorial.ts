import { t, traducible } from "../i18n";
import { botonIcono } from "./iconos";

/**
 * Tutorial guiado: recorre la aplicación paso a paso, marcando cada zona (columna, botonera,
 * botón) con un rectángulo naranja y explicándola en una tarjeta al lado. Lo demás se oscurece.
 * ← → o los botones para moverse, Esc para salir. Los pasos cuya zona no está a la vista (una
 * columna cerrada) se saltan.
 *
 * En la pantalla de inicio recorre el inicio; con un proyecto abierto, la vista de trabajo.
 */

interface Paso {
  /** Lo que se marca (uno o varios elementos, se toma la caja que los abarca). Sin objetivo: tarjeta centrada. */
  objetivo?: () => (Element | null)[];
  titulo: string;
  texto: string;
}

const uno = (selector: string) => () => [document.querySelector(selector)];
/** La columna entera (cabecera incluida) del panel que contiene `selector`. */
const columna = (selector: string) => () => [document.querySelector(selector)?.closest(".dv-groupview") ?? null];

const PASOS_INICIO: Paso[] = [
  {
    titulo: traducible("Bienvenido a Dermap"),
    texto: traducible("Este recorrido te enseña dónde está cada cosa. Usa las flechas ← → o los botones para avanzar, y Esc para salir cuando quieras."),
  },
  {
    objetivo: uno(".inicio-nav"),
    titulo: traducible("Empezar"),
    texto: traducible("«Nuevo proyecto» crea uno por cliente: su ficha y su cuerpo (sexo, altura, complexión y tono de piel). «Abrir archivo .dermap…» abre un proyecto que te hayan pasado o una copia de seguridad."),
  },
  {
    objetivo: uno(".inicio-rejilla"),
    titulo: traducible("Tus proyectos"),
    texto: traducible("Cada tarjeta es un proyecto, con la portada de su último lienzo. Púlsala para abrirlo; al pasar el ratón puedes exportarlo o eliminarlo. Arriba puedes buscar por proyecto o cliente."),
  },
  {
    titulo: traducible("Y ahora, la vista de trabajo"),
    texto: traducible("Abre o crea un proyecto y vuelve a pulsar «Guía» (la brújula de arriba) para recorrer las columnas y herramientas."),
  },
];

const PASOS_TRABAJO: Paso[] = [
  {
    titulo: traducible("La vista de trabajo"),
    texto: traducible("Aquí se planifica el tatuaje: de la idea al stencil, de izquierda a derecha. Usa ← → o los botones para avanzar, y Esc para salir."),
  },
  {
    objetivo: () => [document.querySelector(".barra .marca"), document.getElementById("cliente")],
    titulo: traducible("Proyecto abierto"),
    texto: traducible("El nombre del proyecto en el que trabajas. Pulsa el logo para guardar y volver a la lista de proyectos."),
  },
  {
    objetivo: uno(".barra .grupo-barra"),
    titulo: traducible("Barra de herramientas"),
    texto: traducible("Por tipo de acción: inicio, ideas y ficha del cliente; después idioma, esta guía, los controles (atajos de teclado) y restablecer la distribución de las columnas; y al final, exportar el proyecto a .dermap y presentar."),
  },
  {
    objetivo: uno("#ficha"),
    titulo: traducible("Ficha del cliente"),
    texto: traducible("En «Datos», el contacto, las notas y el tamaño de cada diseño. En «Citas», cada sesión: fecha y hora, qué se planeó, qué se hizo y fotos del resultado."),
  },
  {
    objetivo: columna(".panel-ideas"),
    titulo: traducible("1 · Ideas"),
    texto: traducible("Lo que quiere el cliente. Cada idea tiene un título, imágenes de referencia y textos. Las imágenes se pegan con Ctrl+V o se sueltan, y se pueden llevar al lienzo como capa para calcar encima."),
  },
  {
    objetivo: columna(".panel-visor"),
    titulo: traducible("2 · Modelo"),
    texto: traducible("El cuerpo del cliente en 3D. Gíralo arrastrando, acércalo con la rueda y desplázalo con el botón derecho. Las teclas 1 a 9 cambian de vista."),
  },
  {
    objetivo: uno("[data-tutorial='riel-modelo']"),
    titulo: traducible("Elegir la zona"),
    texto: traducible("Arriba, las herramientas para marcar dónde va el tatuaje: zona rápida, pincel de selección y lazo (con Mayús se quita). Debajo, los cortes: en una manga, la línea azul es por donde se abre la piel."),
  },
  {
    objetivo: uno("#tutorial-mapear"),
    titulo: traducible("Mapear la zona"),
    texto: traducible("Convierte la zona seleccionada en un lienzo plano a escala real, listo para dibujar. Lo que dibujes se verá sobre el cuerpo."),
  },
  {
    objetivo: uno("#tutorial-ajustes-modelo"),
    titulo: traducible("Ajustes del modelo"),
    texto: traducible("Altura, sexo, complexión, musculatura, tono de piel y postura, para que el cuerpo se parezca al del cliente."),
  },
  {
    objetivo: columna(".panel-lienzo"),
    titulo: traducible("3 · Lienzo"),
    texto: traducible("La zona mapeada en plano, a tamaño real. Lo que dibujas aparece al momento en el 3D y los trazos continúan al otro lado del corte."),
  },
  {
    objetivo: uno("[data-tutorial='riel-lienzo']"),
    titulo: traducible("Herramientas de dibujo"),
    texto: traducible("Pincel, goma, cuentagotas, relleno, lazo, transformar, formas, texto a tamaño real y el color. Pasa el ratón por cada una para ver su nombre y su atajo."),
  },
  {
    objetivo: uno(".panel-lienzo .barra-opciones"),
    titulo: traducible("Opciones de la herramienta"),
    texto: traducible("El tipo de pincel, su tamaño en milímetros, la opacidad y la dureza, el punteado y la presión de la tableta."),
  },
  {
    objetivo: uno("#tutorial-exportar"),
    titulo: traducible("Exportar el stencil"),
    texto: traducible("Saca el diseño a escala real: PDF en hojas A4 con regla para imprimir, o PNG a 300 ppp. Eliges qué capas van en el stencil."),
  },
  {
    objetivo: columna(".panel-capas"),
    titulo: traducible("4 · Capas"),
    texto: traducible("Los lienzos del proyecto con sus capas y grupos. Pulsa un lienzo para abrirlo; arrastra para reordenar; al pasar el ratón por una fila aparecen sus acciones."),
  },
  {
    objetivo: uno("[data-tutorial='pie-capas']"),
    titulo: traducible("Más acciones de capas"),
    texto: traducible("Importar una imagen como capa, texto, convertir una foto o boceto en líneas para el stencil, traer el dibujo de otro lienzo (también en espejo), copiar y pegar capas."),
  },
  {
    objetivo: uno("#presentar"),
    titulo: traducible("Presentar al cliente"),
    texto: traducible("Muestra el modelo con el diseño a pantalla completa, sin herramientas, para enseñárselo al cliente (F5; Esc para salir)."),
  },
  {
    objetivo: uno("#estado-guardado"),
    titulo: traducible("Guardado automático"),
    texto: traducible("Aquí ves si hay cambios sin guardar. Dermap guarda solo a los pocos segundos; Ctrl+S guarda al momento."),
  },
  {
    titulo: traducible("¡Listo!"),
    texto: traducible("Ya conoces la aplicación. Con «?» (o F1) tienes el flujo de trabajo y todos los atajos de teclado, y puedes repetir este tutorial cuando quieras."),
  },
];

let abierto: (() => void) | null = null;

export function abrirTutorial(): void {
  abierto?.();
  const enInicio = !!document.querySelector(".inicio");
  const pasos = enInicio ? PASOS_INICIO : PASOS_TRABAJO;

  const capa = document.createElement("div");
  capa.className = "tutorial";
  const foco = document.createElement("div");
  foco.className = "foco-tutorial";
  const tarjeta = document.createElement("div");
  tarjeta.className = "tarjeta-tutorial";
  tarjeta.setAttribute("role", "dialog");
  const contador = document.createElement("span");
  contador.className = "contador-tutorial";
  const titulo = document.createElement("h3");
  const texto = document.createElement("p");
  const anterior = document.createElement("button");
  anterior.type = "button";
  anterior.className = "boton-texto";
  anterior.textContent = t("Anterior");
  const siguiente = document.createElement("button");
  siguiente.type = "button";
  siguiente.className = "boton-texto primario";
  const cabecera = document.createElement("div");
  cabecera.className = "cabecera-tutorial";
  cabecera.append(contador, botonIcono("cerrar", t("Salir del tutorial (Esc)"), () => cerrar()));
  const puntos = document.createElement("div");
  puntos.className = "puntos-tutorial";
  const pie = document.createElement("div");
  pie.className = "pie-tutorial";
  pie.append(puntos, anterior, siguiente);
  tarjeta.append(cabecera, titulo, texto, pie);
  capa.append(foco, tarjeta);
  document.body.append(capa);

  let i = 0;
  const visibles = (p: Paso) => (p.objetivo?.() ?? []).filter((e): e is HTMLElement => e instanceof HTMLElement && e.getClientRects().length > 0 && e.offsetWidth > 0);
  const disponible = (p: Paso) => !p.objetivo || visibles(p).length > 0;

  const caja = (p: Paso): DOMRect | null => {
    const els = visibles(p);
    if (!els.length) return null;
    const rs = els.map((e) => e.getBoundingClientRect());
    const x0 = Math.min(...rs.map((r) => r.left)), y0 = Math.min(...rs.map((r) => r.top));
    const x1 = Math.max(...rs.map((r) => r.right)), y1 = Math.max(...rs.map((r) => r.bottom));
    return new DOMRect(x0, y0, x1 - x0, y1 - y0);
  };

  const colocar = () => {
    const paso = pasos[i];
    const r = caja(paso);
    const margen = 6;
    const vw = window.innerWidth, vh = window.innerHeight;
    capa.classList.toggle("sin-foco", !r);
    if (!r) {
      tarjeta.style.left = `${(vw - tarjeta.offsetWidth) / 2}px`;
      tarjeta.style.top = `${(vh - tarjeta.offsetHeight) / 2}px`;
      return;
    }
    // El rectángulo, con un poco de aire y sin salirse de la ventana.
    const fx = Math.max(2, r.left - margen), fy = Math.max(2, r.top - margen);
    const fw = Math.min(vw - 2, r.right + margen) - fx, fh = Math.min(vh - 2, r.bottom + margen) - fy;
    Object.assign(foco.style, { left: `${fx}px`, top: `${fy}px`, width: `${fw}px`, height: `${fh}px` });

    // La tarjeta al lado donde más sitio haya: derecha, izquierda, debajo o encima.
    const tw = tarjeta.offsetWidth, th = tarjeta.offsetHeight, hueco = 16;
    const sitios = [
      { lado: "derecha", libre: vw - (fx + fw), cabe: vw - (fx + fw) >= tw + hueco * 2 },
      { lado: "izquierda", libre: fx, cabe: fx >= tw + hueco * 2 },
      { lado: "abajo", libre: vh - (fy + fh), cabe: vh - (fy + fh) >= th + hueco * 2 },
      { lado: "arriba", libre: fy, cabe: fy >= th + hueco * 2 },
    ];
    const elegido = sitios.find((s) => s.cabe) ?? sitios.reduce((a, b) => (b.libre > a.libre ? b : a));
    let x: number, y: number;
    if (elegido.lado === "derecha" || elegido.lado === "izquierda") {
      x = elegido.lado === "derecha" ? fx + fw + hueco : fx - tw - hueco;
      y = fy + Math.min(fh, 240) / 2 - th / 2;
      if (fh < 240) y = fy + fh / 2 - th / 2;
    } else {
      y = elegido.lado === "abajo" ? fy + fh + hueco : fy - th - hueco;
      x = fx + fw / 2 - tw / 2;
    }
    // Si no cabe por ningún lado (una columna muy ancha), dentro del rectángulo.
    if (!sitios.some((s) => s.cabe)) {
      x = fx + fw / 2 - tw / 2;
      y = fy + fh / 2 - th / 2;
    }
    tarjeta.style.left = `${Math.max(hueco, Math.min(vw - tw - hueco, x))}px`;
    tarjeta.style.top = `${Math.max(hueco, Math.min(vh - th - hueco, y))}px`;
  };

  const indices = () => pasos.map((p, n) => (disponible(p) ? n : -1)).filter((n) => n >= 0);
  const mostrar = (n: number) => {
    i = n;
    const lista = indices();
    const pos = lista.indexOf(i);
    const paso = pasos[i];
    contador.textContent = t("Paso {n} de {total}", { n: pos + 1, total: lista.length });
    titulo.textContent = t(paso.titulo);
    texto.textContent = t(paso.texto);
    anterior.hidden = pos <= 0;
    const ultimo = pos === lista.length - 1;
    siguiente.textContent = ultimo ? t("Terminar") : t("Siguiente");
    puntos.replaceChildren(...lista.map((n2) => Object.assign(document.createElement("span"), { className: n2 === i ? "activo" : "" })));
    colocar();
    siguiente.focus();
  };
  const mover = (delta: 1 | -1) => {
    const lista = indices();
    const pos = lista.indexOf(i);
    const destino = lista[pos + delta];
    if (destino === undefined) {
      if (delta === 1) cerrar();
      return;
    }
    mostrar(destino);
  };

  anterior.addEventListener("click", () => mover(-1));
  siguiente.addEventListener("click", () => mover(1));
  const tecla = (e: KeyboardEvent) => {
    if (e.key === "Escape") cerrar();
    else if (e.key === "ArrowRight" || e.key === "Enter") mover(1);
    else if (e.key === "ArrowLeft") mover(-1);
    else return;
    e.preventDefault();
    e.stopPropagation();
  };
  const alRedimensionar = () => colocar();
  window.addEventListener("keydown", tecla, true);
  window.addEventListener("resize", alRedimensionar);
  const cerrar = () => {
    window.removeEventListener("keydown", tecla, true);
    window.removeEventListener("resize", alRedimensionar);
    capa.remove();
    abierto = null;
  };
  abierto = cerrar;
  mostrar(indices()[0] ?? 0);
}
