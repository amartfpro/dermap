/**
 * Formato de los proyectos en disco (ver «Documento de diseño», Formato de archivos).
 * Si cambia la forma de estos datos, se sube VERSION_FORMATO y se añade una migración.
 *
 *   <Proyecto>/
 *     proyecto.json                  ficha, modelo, árbol (carpetas, orden y visibilidad) e ideas
 *     ideas/<id>.<png|jpg|webp>      imágenes de las ideas
 *     <nombre>_<id>.lienzo/
 *       lienzo.json                  tamaño, capas y ajustes
 *       zona.bin                     zona del cuerpo y aplanado (binario)
 *       miniatura.png
 *       capas/<id de capa>/t_<x>_<y>.png   solo las teselas con contenido
 */
export const VERSION_FORMATO = 2;

export interface Proyecto {
  version: number;
  id: string;
  nombre: string;
  ficha: FichaCliente;
  modelo: ModeloCuerpo;
  /** Árbol de carpetas y lienzos. El orden (en profundidad) es el orden de dibujo en el 3D. */
  arbol: NodoArbol[];
  /** Ideas del proyecto (referencias e intenciones del diseño). Opcional en proyectos anteriores. */
  ideas?: Idea[];
}

/** Una idea: un título y bloques de texto o imagen, en orden. */
export interface Idea {
  id: string;
  titulo: string;
  bloques: BloqueIdea[];
  creado: string; // ISO 8601
}

export type BloqueIdea =
  | { tipo: "texto"; id: string; texto: string }
  /** `archivo`: nombre del archivo dentro de la carpeta ideas/ del proyecto. */
  | { tipo: "imagen"; id: string; archivo: string; ancho: number; alto: number };

/** Ficha del cliente (RF-05). Los campos opcionales no existían en los primeros proyectos. */
export interface FichaCliente {
  cliente: string;
  telefono?: string;
  correo?: string;
  notas: string;
  /** Citas con el cliente (opcional en proyectos anteriores; la antigua «cita» única se migra). */
  citas?: Cita[];
  creado: string; // ISO 8601
  modificado: string;
}

/** Una cita con el cliente: cuándo, qué se planeó, qué se hizo y fotos. */
export interface Cita {
  id: string;
  /** AAAA-MM-DD */
  fecha: string;
  /** HH:MM, opcional */
  hora?: string;
  planeado: string;
  hecho: string;
  imagenes: ImagenGuardada[];
}

/** Imagen guardada en una carpeta del proyecto (`archivo` es su nombre dentro de ella). */
export interface ImagenGuardada {
  id: string;
  archivo: string;
  ancho: number;
  alto: number;
}

/** Cuerpo del proyecto (RF-12, RF-14): uno por proyecto, compartido por todos sus lienzos. */
/** Malla base actual: Reom subdividido (scripts/convertir-reom.py). */
export const VERSION_MALLA = "reom-1";

export interface ModeloCuerpo {
  altura: number; // cm
  complexion: number; // peso: 0 = delgada, 1 = robusta
  /** 0 = mujer, 1 = hombre. Opcional en proyectos anteriores (0,5). */
  sexo?: number;
  /** 0–1. Opcional en proyectos anteriores (0,5). */
  musculatura?: number;
  tonoPiel: string; // color CSS
  versionMalla: string; // versión de la malla base (VERSION_MALLA)
  /** Medidas del cliente, de −1 a 1 (ver modelos/formas.ts, MEDIDAS). */
  medidas?: Partial<Record<import("../modelos/formas").Medida, number>>;
  /**
   * Lienzos mapeados sobre un cuerpo anterior: sus triángulos no son los del cuerpo actual, así
   * que no se colocan en el 3D (sus dibujos siguen en Capas).
   */
  lienzosAntiguos?: string[];
  /** Postura en grados (ver modelos/pose.ts). Si falta, la natural. Solo cambia lo que se ve. */
  pose?: Partial<import("../modelos/pose").Pose>;
}

/**
 * Carpeta o lienzo del árbol. Las carpetas son virtuales (solo existen aquí); cada lienzo
 * guarda en `carpeta` el nombre de su carpeta .lienzo dentro del proyecto.
 */
export type NodoArbol = NodoCarpeta | NodoLienzo;

export interface NodoCarpeta {
  tipo: "carpeta";
  id: string;
  nombre: string;
  visible: boolean;
  abierta: boolean;
  hijos: NodoArbol[];
}

export interface NodoLienzo {
  tipo: "lienzo";
  id: string;
  nombre: string;
  visible: boolean;
  carpeta: string;
}

export interface DatosLienzo {
  version: number;
  id: string;
  nombre: string;
  ppp: number;
  ancho: number;
  alto: number;
  cuadricula: boolean;
  tonoPiel: string;
  tipo: "parche" | "manga";
  capaActiva: string;
  /** De abajo arriba. */
  capas: DatosCapa[];
  /** Grupos de capas (opcional: no existían en los primeros lienzos). */
  grupos?: DatosGrupo[];
}

export interface DatosGrupo {
  id: string;
  nombre: string;
  visible: boolean;
  bloqueado: boolean;
  opacidad: number;
  abierto: boolean;
}

export interface DatosCapa {
  id: string;
  nombre: string;
  visible: boolean;
  bloqueada: boolean;
  opacidad: number;
  modo: string;
  enStencil: boolean;
  /** Id del grupo, si está en uno. */
  grupo?: string;
}
