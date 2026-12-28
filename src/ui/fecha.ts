import { idiomaActual, t } from "../i18n";
import { botonIcono, icono } from "./iconos";

/**
 * Selectores propios de fecha y hora (en lugar de los del sistema), con el estilo de la app.
 * Se usan como un `<input>`: `value` («AAAA-MM-DD» / «HH:MM», "" si no hay) y el evento «change».
 *
 *  - Fecha: un calendario por meses, con la semana empezando en lunes. Flechas para moverse,
 *    Re Pág / Av Pág para cambiar de mes, Intro para elegir, Esc para cerrar.
 *  - Hora: dos columnas, horas y minutos (de 5 en 5), y «Sin hora».
 */
export interface SelectorFecha extends HTMLButtonElement {
  value: string;
}

/** Hay un calendario o un selector de hora abierto (los diálogos no deben cerrarse con su Esc). */
export function hayEmergenteAbierto(): boolean {
  return !!document.querySelector(".emergente-fecha");
}

const locale = () => (idiomaActual() === "en" ? "en-GB" : "es-ES");
const dos = (n: number) => String(n).padStart(2, "0");
const aTexto = (d: Date) => `${d.getFullYear()}-${dos(d.getMonth() + 1)}-${dos(d.getDate())}`;
const deTexto = (s: string): Date | null => {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s);
  return m ? new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3])) : null;
};

function campo(clase: string, nombreIcono: "calendario" | "reloj", aria: string): { b: SelectorFecha; texto: HTMLSpanElement } {
  const b = document.createElement("button") as SelectorFecha;
  b.type = "button";
  b.className = `selector-fecha ${clase}`;
  b.setAttribute("aria-label", aria);
  b.setAttribute("aria-haspopup", "dialog");
  const texto = document.createElement("span");
  texto.className = "texto-selector";
  b.append(icono(nombreIcono, 14), texto);
  return { b, texto };
}

/** Abre `contenido` como ventanita bajo (o sobre) `ancla`. Devuelve la función que la cierra. */
function emergente(ancla: HTMLElement, contenido: HTMLElement, alCerrar: () => void): () => void {
  document.querySelector(".emergente-fecha")?.dispatchEvent(new Event("cerrar"));
  const caja = document.createElement("div");
  caja.className = "emergente-fecha";
  caja.append(contenido);
  document.body.append(caja);
  const r = ancla.getBoundingClientRect();
  const alto = caja.offsetHeight, ancho = caja.offsetWidth;
  const abajo = window.innerHeight - r.bottom >= alto + 8 || r.top < alto + 8;
  caja.style.top = `${abajo ? r.bottom + 4 : r.top - alto - 4}px`;
  caja.style.left = `${Math.max(8, Math.min(window.innerWidth - ancho - 8, r.left))}px`;
  ancla.classList.add("abierto");

  const fuera = (e: PointerEvent) => {
    if (!caja.contains(e.target as Node) && !ancla.contains(e.target as Node)) cerrar();
  };
  const tecla = (e: KeyboardEvent) => {
    if (e.key !== "Escape") return;
    e.preventDefault();
    e.stopImmediatePropagation();
    cerrar();
    ancla.focus();
  };
  let cerrada = false;
  const cerrar = () => {
    if (cerrada) return;
    cerrada = true;
    caja.remove();
    ancla.classList.remove("abierto");
    window.removeEventListener("pointerdown", fuera, true);
    window.removeEventListener("keydown", tecla, true);
    window.removeEventListener("resize", cerrar);
    alCerrar();
  };
  caja.addEventListener("cerrar", cerrar);
  // Al siguiente tic, para que el clic que la abre no la cierre.
  setTimeout(() => window.addEventListener("pointerdown", fuera, true));
  window.addEventListener("keydown", tecla, true);
  window.addEventListener("resize", cerrar);
  return cerrar;
}

export function selectorFecha(valor = "", opciones: { vacio?: string; permitirVacio?: boolean } = {}): SelectorFecha {
  const { b, texto } = campo("fecha", "calendario", t("Fecha"));
  let actual = valor;
  const pintar = () => {
    const d = deTexto(actual);
    texto.textContent = d ? d.toLocaleDateString(locale(), { day: "numeric", month: "short", year: "numeric" }) : (opciones.vacio ?? t("Elegir fecha"));
    b.classList.toggle("vacio", !d);
  };
  Object.defineProperty(b, "value", {
    get: () => actual,
    set: (v: string) => {
      actual = deTexto(v) ? v : "";
      pintar();
    },
  });
  pintar();

  const fijar = (v: string) => {
    if (v === actual) return;
    actual = v;
    pintar();
    b.dispatchEvent(new Event("input", { bubbles: true }));
    b.dispatchEvent(new Event("change", { bubbles: true }));
  };

  b.addEventListener("click", () => {
    if (b.classList.contains("abierto")) return;
    const hoy = new Date();
    let foco = deTexto(actual) ?? hoy;
    let mes = new Date(foco.getFullYear(), foco.getMonth(), 1);

    const raiz = document.createElement("div");
    raiz.className = "calendario";
    raiz.tabIndex = -1;
    const titulo = document.createElement("span");
    titulo.className = "mes-calendario";
    const cabecera = document.createElement("div");
    cabecera.className = "cabecera-calendario";
    cabecera.append(
      botonIcono("anterior", t("Mes anterior (Re Pág)"), () => cambiarMes(-1)),
      titulo,
      botonIcono("desplegar", t("Mes siguiente (Av Pág)"), () => cambiarMes(1)),
    );
    const semana = document.createElement("div");
    semana.className = "semana-calendario";
    // Lunes primero: 5 de enero de 2026 es lunes.
    for (let i = 0; i < 7; i++) {
      const s = document.createElement("span");
      s.textContent = new Date(2026, 0, 5 + i).toLocaleDateString(locale(), { weekday: "narrow" });
      semana.append(s);
    }
    const dias = document.createElement("div");
    dias.className = "dias-calendario";
    dias.setAttribute("role", "grid");
    const pie = document.createElement("div");
    pie.className = "pie-calendario";
    const botonHoy = document.createElement("button");
    botonHoy.type = "button";
    botonHoy.className = "boton-texto";
    botonHoy.textContent = t("Hoy");
    botonHoy.addEventListener("click", () => elegir(hoy));
    pie.append(botonHoy);
    if (opciones.permitirVacio) {
      const quitar = document.createElement("button");
      quitar.type = "button";
      quitar.className = "boton-texto fantasma";
      quitar.textContent = t("Sin fecha");
      quitar.addEventListener("click", () => {
        fijar("");
        cerrar();
        b.focus();
      });
      pie.append(quitar);
    }
    raiz.append(cabecera, semana, dias, pie);

    const elegir = (d: Date) => {
      fijar(aTexto(d));
      cerrar();
      b.focus();
    };
    const cambiarMes = (delta: number) => {
      mes = new Date(mes.getFullYear(), mes.getMonth() + delta, 1);
      const ultimo = new Date(mes.getFullYear(), mes.getMonth() + 1, 0).getDate();
      foco = new Date(mes.getFullYear(), mes.getMonth(), Math.min(foco.getDate(), ultimo));
      pintarMes();
    };
    const pintarMes = () => {
      const nombre = mes.toLocaleDateString(locale(), { month: "long", year: "numeric" });
      titulo.textContent = nombre.charAt(0).toUpperCase() + nombre.slice(1);
      const inicio = (mes.getDay() + 6) % 7; // huecos antes del día 1 (lunes = 0)
      const total = new Date(mes.getFullYear(), mes.getMonth() + 1, 0).getDate();
      const celdas: HTMLElement[] = [];
      for (let i = 0; i < inicio; i++) celdas.push(document.createElement("span"));
      for (let d = 1; d <= total; d++) {
        const fecha = new Date(mes.getFullYear(), mes.getMonth(), d);
        const boton = document.createElement("button");
        boton.type = "button";
        boton.textContent = String(d);
        boton.tabIndex = -1;
        const texto = aTexto(fecha);
        boton.classList.toggle("hoy", texto === aTexto(hoy));
        boton.classList.toggle("elegido", texto === actual);
        boton.classList.toggle("foco", texto === aTexto(foco));
        boton.addEventListener("click", () => elegir(fecha));
        celdas.push(boton);
      }
      dias.replaceChildren(...celdas);
    };
    raiz.addEventListener("keydown", (e) => {
      const mover = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 }[e.key];
      if (mover !== undefined) {
        foco = new Date(foco.getFullYear(), foco.getMonth(), foco.getDate() + mover);
        mes = new Date(foco.getFullYear(), foco.getMonth(), 1);
        pintarMes();
      } else if (e.key === "PageUp" || e.key === "PageDown") cambiarMes(e.key === "PageUp" ? -1 : 1);
      else if (e.key === "Enter" || e.key === " ") elegir(foco);
      else return;
      e.preventDefault();
      e.stopPropagation();
    });
    pintarMes();
    const cerrar = emergente(b, raiz, () => {});
    raiz.focus();
  });
  return b;
}

export function selectorHora(valor = ""): SelectorFecha {
  const { b, texto } = campo("hora", "reloj", t("Hora"));
  let actual = /^\d{2}:\d{2}$/.test(valor) ? valor : "";
  const pintar = () => {
    texto.textContent = actual || t("Sin hora");
    b.classList.toggle("vacio", !actual);
  };
  Object.defineProperty(b, "value", {
    get: () => actual,
    set: (v: string) => {
      actual = /^\d{2}:\d{2}$/.test(v) ? v : "";
      pintar();
    },
  });
  pintar();
  // Cada clic cambia el valor («input»); «change» llega al cerrar, si cambió.
  const fijar = (v: string) => {
    if (v === actual) return;
    actual = v;
    pintar();
    b.dispatchEvent(new Event("input", { bubbles: true }));
  };

  b.addEventListener("click", () => {
    if (b.classList.contains("abierto")) return;
    let [h, m] = actual ? actual.split(":").map(Number) : [10, 0];
    const alAbrir = actual;
    const raiz = document.createElement("div");
    raiz.className = "reloj";
    const columna = (valores: number[], elegido: () => number, alElegir: (n: number) => void, etiqueta: string) => {
      const col = document.createElement("div");
      col.className = "columna-reloj";
      col.setAttribute("aria-label", etiqueta);
      const pintarCol = () => {
        for (const boton of col.children) boton.classList.toggle("elegido", Number((boton as HTMLElement).dataset.n) === elegido());
      };
      for (const n of valores) {
        const boton = document.createElement("button");
        boton.type = "button";
        boton.dataset.n = String(n);
        boton.textContent = dos(n);
        boton.addEventListener("click", () => {
          alElegir(n);
          pintarCol();
        });
        col.append(boton);
      }
      pintarCol();
      return col;
    };
    const minutos = Array.from({ length: 12 }, (_, i) => i * 5);
    if (!minutos.includes(m)) minutos.push(m), minutos.sort((a, b2) => a - b2);
    const horas = columna(Array.from({ length: 24 }, (_, i) => i), () => h, (n) => ((h = n), fijar(`${dos(h)}:${dos(m)}`)), t("Hora"));
    const mins = columna(minutos, () => m, (n) => ((m = n), fijar(`${dos(h)}:${dos(m)}`)), t("Minutos"));
    const columnas = document.createElement("div");
    columnas.className = "columnas-reloj";
    columnas.append(horas, Object.assign(document.createElement("span"), { className: "dos-puntos", textContent: ":" }), mins);
    const pie = document.createElement("div");
    pie.className = "pie-calendario";
    const listo = document.createElement("button");
    listo.type = "button";
    listo.className = "boton-texto primario";
    listo.textContent = t("Listo");
    listo.addEventListener("click", () => {
      if (!actual) fijar(`${dos(h)}:${dos(m)}`);
      cerrar();
      b.focus();
    });
    const quitar = document.createElement("button");
    quitar.type = "button";
    quitar.className = "boton-texto fantasma";
    quitar.textContent = t("Sin hora");
    quitar.addEventListener("click", () => {
      fijar("");
      cerrar();
      b.focus();
    });
    pie.append(quitar, listo);
    raiz.append(columnas, pie);
    const cerrar = emergente(b, raiz, () => {
      if (actual !== alAbrir) b.dispatchEvent(new Event("change", { bubbles: true }));
    });
    // La hora y el minuto elegidos, a la vista.
    for (const col of [horas, mins]) col.querySelector<HTMLElement>(".elegido")?.scrollIntoView({ block: "center" });
    listo.focus();
  });
  return b;
}
