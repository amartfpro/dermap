import { t, traducible } from "../i18n";
import { botonIcono } from "../ui/iconos";

/**
 * Ayuda rápida: el flujo de trabajo y todos los atajos de teclado (RNF-15). Se abre con el
 * botón «?» de la barra superior o con F1.
 */

/** Pasos del trabajo, en orden: [nombre, qué se hace]. */
const FLUJO: [string, string][] = [
  [traducible("Proyecto"), traducible("Uno por cliente, con su ficha (contacto, notas y citas) y su cuerpo.")],
  [traducible("Ideas"), traducible("Lo que quiere el cliente: cada idea con su título, imágenes de referencia y textos.")],
  [traducible("Modelo"), traducible("Botón «Modelo» de la columna Modelo: altura, sexo, complexión, tono de piel y postura.")],
  [traducible("Zona"), traducible("Zona rápida, pincel de selección o lazo sobre el cuerpo.")],
  [traducible("Corte"), traducible("En mangas, la línea azul es el corte: gira la vista para moverlo o usa «Corte manual».")],
  [traducible("Mapear"), traducible("Crea un lienzo nuevo con la forma de la zona, a escala real.")],
  [traducible("Dibujar"), traducible("Lo que dibujas se ve al momento en el 3D. Capas y grupos, en la columna Capas.")],
  [traducible("Exportar"), traducible("«Exportar stencil…»: PDF A4 en piezas con regla, o PNG a 300 ppp.")],
];

/**
 * Atajos por zona: [teclas, qué hacen]. En las teclas, « · » separa alternativas y «+»
 * combina; cada tecla se dibuja como una tecla y las palabras (arrastrar, clic…) como texto.
 */
const ATAJOS: { titulo: string; nota?: string; filas: [string, string][] }[] = [
  {
    titulo: traducible("Lienzo"),
    nota: traducible("con el ratón encima"),
    filas: [
      [traducible("B · E"), traducible("Pincel · goma")],
      [traducible("G · L · U"), traducible("Relleno · lazo · formas (línea, rectángulo, elipse)")],
      [traducible("I · Alt + clic"), traducible("Cuentagotas")],
      [traducible("T"), traducible("Texto (lettering) a tamaño real")],
      [traducible("[ · ]"), traducible("Pincel más pequeño · más grande")],
      [traducible("Mayús + clic"), traducible("Línea recta desde el final del trazo anterior")],
      [traducible("Ctrl+Z · Ctrl+Y"), traducible("Deshacer · rehacer (también Ctrl+Mayús+Z)")],
      [traducible("Ctrl+C · Ctrl+X · Ctrl+V"), traducible("Copiar (selección o capa) · cortar selección · pegar")],
      [traducible("Supr · Esc · Ctrl+D"), traducible("Borrar selección · quitarla")],
      [traducible("Ctrl+T"), traducible("Transformar la capa, el grupo o la selección")],
      [traducible("Ctrl+Mayús+N · Ctrl+J"), traducible("Capa nueva · duplicar capa")],
      [traducible("Alt+↑ · Alt+↓"), traducible("Capa de encima · de debajo")],
      [traducible("Espacio + arrastrar · rueda"), traducible("Desplazar · zoom")],
      [traducible("R + arrastrar · Mayús + rueda"), traducible("Girar el lienzo")],
      [traducible("0"), traducible("Ver el lienzo entero")],
    ],
  },
  {
    titulo: traducible("Imagen flotante y transformación"),
    filas: [
      [traducible("Intro · Esc"), traducible("Aplicar · cancelar")],
      [traducible("Mayús+H · Mayús+V"), traducible("Voltear en horizontal · en vertical")],
    ],
  },
  {
    titulo: traducible("Modelo"),
    nota: traducible("con el ratón encima"),
    filas: [
      [traducible("Arrastrar · rueda · botón derecho"), traducible("Girar · acercar · desplazar")],
      [traducible("1 – 9"), traducible("Vistas: cuerpo, brazos, piernas, torso, espalda")],
      [traducible("F"), traducible("Centrar en la zona del lienzo activo")],
      [traducible("S · L"), traducible("Seleccionar con pincel · con lazo")],
      [traducible("Mayús + arrastrar"), traducible("Quitar de la selección")],
      [traducible("Intro"), traducible("Mapear la zona seleccionada")],
    ],
  },
  {
    titulo: traducible("Capas"),
    filas: [
      [traducible("Ctrl+G"), traducible("Meter la capa activa en un grupo nuevo")],
      [traducible("Doble clic"), traducible("Renombrar un lienzo, una capa o un grupo")],
      [traducible("Arrastrar"), traducible("Reordenar lienzos, capas y grupos")],
    ],
  },
  {
    titulo: traducible("Ideas"),
    filas: [
      [traducible("Ctrl+V"), traducible("Pegar imágenes en la idea abierta (en la lista, crea una idea)")],
      [traducible("F2 · Supr"), traducible("Renombrar · eliminar la idea seleccionada en la lista")],
      [traducible("Arrastrar"), traducible("Reordenar las ideas, o sus bloques por el asa")],
      [traducible("← · →"), traducible("A pantalla completa: anterior · siguiente")],
      [traducible("Esc"), traducible("Volver a la lista de ideas")],
    ],
  },
  {
    titulo: traducible("General"),
    filas: [
      [traducible("Ctrl+S"), traducible("Guardar ahora (también se guarda solo)")],
      [traducible("F5"), traducible("Presentar al cliente a pantalla completa (Esc para salir)")],
      [traducible("F1"), traducible("Esta ayuda")],
    ],
  },
];

/** Palabras de los atajos que no son teclas: se escriben como texto, no como tecla. */
const PALABRAS = new Set(
  ["arrastrar", "clic", "doble clic", "rueda", "botón derecho", "drag", "click", "double-click", "wheel", "right button"].map((p) => p.toLowerCase()),
);

/** «Ctrl+Mayús+Z · Espacio + arrastrar» → teclas dibujadas, con «/» entre alternativas. */
function teclas(texto: string): HTMLElement {
  const dt = document.createElement("dt");
  texto.split(" · ").forEach((alternativa, i) => {
    // Cada combinación va junta: solo se parte la línea entre alternativas.
    const combo = document.createElement("span");
    combo.className = "combo-ayuda";
    if (i) combo.append(Object.assign(document.createElement("span"), { className: "o-ayuda", textContent: "/" }));
    alternativa.split(/\s*\+\s*/).forEach((parte, j) => {
      if (j) combo.append(Object.assign(document.createElement("span"), { className: "mas-ayuda", textContent: "+" }));
      const palabra = PALABRAS.has(parte.toLowerCase());
      combo.append(Object.assign(document.createElement(palabra ? "span" : "kbd"), { className: palabra ? "palabra-ayuda" : "", textContent: parte }));
    });
    dt.append(combo);
  });
  return dt;
}

export function abrirAyuda(): void {
  if (document.querySelector(".modal-ayuda")) return;
  const fondo = document.createElement("div");
  fondo.className = "fondo-modal";
  const caja = document.createElement("div");
  caja.className = "modal modal-ayuda";
  caja.setAttribute("role", "dialog");

  const cabecera = document.createElement("div");
  cabecera.className = "cabecera-ayuda";
  const titulo = document.createElement("h2");
  titulo.textContent = t("Flujo de trabajo y atajos de teclado");
  const tutorial = botonIcono("tutorial", t("Ver el tutorial paso a paso"), () => {
    cerrar();
    void import("../ui/tutorial").then((m) => m.abrirTutorial());
  }, { texto: t("Tutorial") });
  const acciones = document.createElement("div");
  acciones.className = "acciones-ayuda";
  acciones.append(tutorial, botonIcono("cerrar", t("Cerrar (Esc)"), () => cerrar()));
  cabecera.append(titulo, acciones);

  const cuerpo = document.createElement("div");
  cuerpo.className = "cuerpo-ayuda";

  const flujo = document.createElement("ol");
  flujo.className = "flujo-ayuda";
  for (const [paso, que] of FLUJO) {
    const li = document.createElement("li");
    li.append(Object.assign(document.createElement("strong"), { textContent: t(paso) }), Object.assign(document.createElement("p"), { textContent: t(que) }));
    flujo.append(li);
  }
  cuerpo.append(Object.assign(document.createElement("h3"), { textContent: t("Flujo de trabajo") }), flujo);

  const columnas = document.createElement("div");
  columnas.className = "atajos-ayuda";
  for (const s of ATAJOS) {
    const seccion = document.createElement("section");
    const h = document.createElement("h3");
    h.textContent = t(s.titulo);
    if (s.nota) h.append(Object.assign(document.createElement("small"), { textContent: t(s.nota) }));
    const tabla = document.createElement("dl");
    for (const [tecla, que] of s.filas) tabla.append(teclas(t(tecla)), Object.assign(document.createElement("dd"), { textContent: t(que) }));
    seccion.append(h, tabla);
    columnas.append(seccion);
  }
  cuerpo.append(columnas);
  caja.append(cabecera, cuerpo);
  fondo.append(caja);
  document.body.append(fondo);

  const cerrar = () => {
    fondo.remove();
    window.removeEventListener("keydown", alTecla, true);
  };
  const alTecla = (e: KeyboardEvent) => {
    if (e.key !== "Escape") return;
    e.preventDefault();
    e.stopPropagation();
    cerrar();
  };
  window.addEventListener("keydown", alTecla, true);
  fondo.addEventListener("mousedown", (e) => {
    if (e.target === fondo) cerrar();
  });
}
