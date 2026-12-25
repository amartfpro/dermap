import { t } from "./i18n";
import { icono, type NombreIcono } from "./ui/iconos";

/**
 * Diálogos de confirmación y aviso con el estilo de la aplicación (no los del sistema ni los
 * del navegador). Intro acepta y Esc cancela; el foco va al botón principal.
 */

export interface OpcionesConfirmar {
  titulo?: string;
  /** Texto del botón que acepta (por defecto «Aceptar»). */
  aceptar?: string;
  /** Acción destructiva (borrar): el botón va en rojo. */
  peligro?: boolean;
}

/** Pregunta y espera la respuesta: true si se acepta. */
export function confirmar(mensaje: string, opciones: OpcionesConfirmar | string = {}): Promise<boolean> {
  const o = typeof opciones === "string" ? { titulo: opciones } : opciones;
  const peligro = o.peligro ?? /^¿(Eliminar|Borrar)|^(Delete|Remove)/i.test(mensaje);
  return mostrar({
    titulo: o.titulo,
    mensaje,
    icono: peligro ? "borrar" : "ayuda",
    clase: peligro ? "peligro" : "",
    botones: [
      { texto: t("Cancelar"), valor: false },
      { texto: o.aceptar ?? (peligro ? t("Eliminar") : t("Aceptar")), valor: true, principal: true },
    ],
  });
}

/** Avisa y espera a que se cierre. */
export async function avisar(mensaje: string, titulo?: string): Promise<void> {
  await mostrar({ titulo, mensaje, icono: "aviso", clase: "aviso", botones: [{ texto: t("Entendido"), valor: true, principal: true }] });
}

interface Dialogo {
  titulo?: string;
  mensaje: string;
  icono: NombreIcono;
  clase: string;
  botones: { texto: string; valor: boolean; principal?: boolean }[];
}

function mostrar(d: Dialogo): Promise<boolean> {
  return new Promise((resolver) => {
    const anterior = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const fondo = document.createElement("div");
    fondo.className = "fondo-modal fondo-dialogo";
    const caja = document.createElement("div");
    caja.className = `modal modal-dialogo ${d.clase}`.trim();
    caja.setAttribute("role", d.botones.length > 1 ? "alertdialog" : "dialog");
    caja.setAttribute("aria-modal", "true");

    const simbolo = document.createElement("div");
    simbolo.className = "simbolo-dialogo";
    simbolo.append(icono(d.icono, 18));
    const texto = document.createElement("div");
    texto.className = "texto-dialogo";
    if (d.titulo) texto.append(Object.assign(document.createElement("h2"), { textContent: d.titulo }));
    texto.append(Object.assign(document.createElement("p"), { textContent: d.mensaje }));
    const cuerpo = document.createElement("div");
    cuerpo.className = "cuerpo-dialogo";
    cuerpo.append(simbolo, texto);

    const pie = document.createElement("div");
    pie.className = "modal-pie";
    let principal: HTMLButtonElement | null = null;
    for (const b of d.botones) {
      const boton = document.createElement("button");
      boton.type = "button";
      boton.className = "boton-texto" + (b.principal ? (d.clase === "peligro" ? " peligroso" : " primario") : "");
      boton.textContent = b.texto;
      boton.addEventListener("click", () => cerrar(b.valor));
      if (b.principal) principal = boton;
      pie.append(boton);
    }
    caja.append(cuerpo, pie);
    fondo.append(caja);

    const cancelar = d.botones.length > 1 ? false : true;
    const tecla = (e: KeyboardEvent) => {
      if (e.key === "Escape") cerrar(cancelar);
      else if (e.key === "Enter") cerrar(document.activeElement instanceof HTMLButtonElement && caja.contains(document.activeElement) ? d.botones[[...pie.children].indexOf(document.activeElement)]?.valor ?? true : true);
      else if (e.key === "Tab") {
        // El foco no sale del diálogo.
        const botones = [...pie.querySelectorAll("button")];
        const i = botones.indexOf(document.activeElement as HTMLButtonElement);
        botones[(i + (e.shiftKey ? -1 : 1) + botones.length) % botones.length]?.focus();
      } else return;
      e.preventDefault();
      e.stopPropagation();
    };
    const cerrar = (valor: boolean) => {
      window.removeEventListener("keydown", tecla, true);
      fondo.remove();
      anterior?.focus();
      resolver(valor);
    };
    fondo.addEventListener("pointerdown", (e) => {
      if (e.target === fondo) cerrar(cancelar);
    });
    window.addEventListener("keydown", tecla, true);
    document.body.append(fondo);
    principal?.focus();
  });
}
