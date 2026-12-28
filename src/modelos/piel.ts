import * as THREE from "three";
import grupos from "./piel/grupos.json";
import { urlPrivada } from "./fuente";

/**
 * Acabado del cuerpo: liso, como un maniquí, del tono de piel del cliente. Sin texturas: la
 * forma del cuerpo es la de los maniquíes (scripts/ajustar-maniqui.py) y unas texturas de piel
 * con labios, cejas o pezones no casarían con ella. En el maniquí, los ojos de Reom se
 * convirtieron en piel al ajustar la forma (tapan la abertura de los párpados); con el Reom de
 * reserva (sin el cuerpo privado, ver fuente.ts) se pintan de colores lisos.
 */

/** Grupos de triángulos de la malla de piel: material, primer índice y número de índices. */
export const GRUPOS_PIEL = grupos.grupos as [string, number, number][];

export interface MaterialesCuerpo {
  /** Un material por grupo de GRUPOS_PIEL, en orden. */
  lista: THREE.Material[];
  fijarTono(tono: string): void;
}

export function materialesCuerpo(tono: string): MaterialesCuerpo {
  const piel = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color(tono),
    roughness: 0.55,
    metalness: 0,
    // Un poco de brillo suave en los bordes, como la piel o un maniquí satinado.
    sheen: 0.35,
    sheenRoughness: 0.7,
    sheenColor: new THREE.Color("#ffe0d4"),
    specularIntensity: 0.35,
  });
  const maniqui = !!urlPrivada("cuerpo-base");
  const liso = (color: number, roughness = 0.2) => new THREE.MeshStandardMaterial({ color, roughness });
  const ojos: Record<string, THREE.Material> = maniqui
    ? {}
    : { Sclera_Cornea: liso(0xeeeae4), Iris: liso(0x4a3324), Pupil: liso(0x050505), Mouth: liso(0x6b3434, 0.5) };
  const lista = GRUPOS_PIEL.map(([nombre]) => ojos[nombre] ?? piel);
  const fijarTono = (t: string) => piel.color.set(t);
  return { lista, fijarTono };
}
