import * as THREE from "three";
import grupos from "./piel/grupos.json";

/**
 * Piel del cuerpo: texturas de Reom (piel clara y oscura de cara, torso, brazos y piernas) y
 * el tono del cliente. El tono elige cuánto de cada textura se usa (por su luminosidad) y
 * tiñe el resultado para acercarlo al color pedido.
 */

type Zona = "face" | "torso" | "arms" | "legs";
const ZONAS: Record<string, Zona> = { Face: "face", Torso: "torso", Arms: "arms", Legs: "legs" };
/** Color medio de cada juego de texturas (para teñir hacia el tono pedido). */
const MEDIA_CLARA = new THREE.Color().setRGB(215 / 255, 158 / 255, 131 / 255, THREE.SRGBColorSpace);
const MEDIA_OSCURA = new THREE.Color().setRGB(100 / 255, 65 / 255, 53 / 255, THREE.SRGBColorSpace);

const urls = import.meta.glob("./piel/*.jpg", { eager: true, query: "?url", import: "default" }) as Record<string, string>;
const cargador = new THREE.TextureLoader();
const cache = new Map<string, THREE.Texture>();
function textura(nombre: string): THREE.Texture {
  let t = cache.get(nombre);
  if (!t) {
    t = cargador.load(urls[`./piel/${nombre}.jpg`]);
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = 8;
    t.flipY = true;
    cache.set(nombre, t);
  }
  return t;
}

/** Grupos de triángulos de la malla de piel: material, primer índice y número de índices. */
export const GRUPOS_PIEL = grupos.grupos as [string, number, number][];

const lum = (c: THREE.Color) => 0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b;

/** Cuánto de la textura oscura y qué tinte necesita un tono (color CSS). */
export function mezclaDeTono(tono: string): { oscura: number; tinte: THREE.Color } {
  const c = new THREE.Color(tono);
  const f = Math.min(1, Math.max(0, (lum(MEDIA_CLARA) - lum(c)) / (lum(MEDIA_CLARA) - lum(MEDIA_OSCURA))));
  const media = MEDIA_CLARA.clone().lerp(MEDIA_OSCURA, f);
  const tinte = new THREE.Color(
    Math.min(1.6, Math.max(0.4, c.r / media.r)),
    Math.min(1.6, Math.max(0.4, c.g / media.g)),
    Math.min(1.6, Math.max(0.4, c.b / media.b)),
  );
  return { oscura: f, tinte };
}

export interface MaterialesCuerpo {
  /** Un material por grupo de GRUPOS_PIEL, en orden. */
  lista: THREE.Material[];
  fijarTono(tono: string): void;
}

export function materialesCuerpo(tono: string): MaterialesCuerpo {
  const uniformes = { mapaOscuro: [] as { value: THREE.Texture }[], oscura: { value: 0 }, tinte: { value: new THREE.Color(1, 1, 1) } };
  const piel = (zona: Zona) => {
    const m = new THREE.MeshPhysicalMaterial({
      map: textura(`light-${zona}`),
      roughness: 0.6,
      metalness: 0,
      sheen: 0.3,
      sheenRoughness: 0.6,
      sheenColor: new THREE.Color("#ffd2c2"),
      specularIntensity: 0.3,
    });
    const oscuro = { value: textura(`dark-${zona}`) };
    m.onBeforeCompile = (s) => {
      s.uniforms.mapaOscuro = oscuro;
      s.uniforms.oscura = uniformes.oscura;
      s.uniforms.tinte = uniformes.tinte;
      s.fragmentShader = s.fragmentShader
        .replace("#include <map_pars_fragment>", "#include <map_pars_fragment>\nuniform sampler2D mapaOscuro;\nuniform float oscura;\nuniform vec3 tinte;")
        .replace(
          "#include <map_fragment>",
          `vec4 claro = texture2D(map, vMapUv);
           vec4 osc = texture2D(mapaOscuro, vMapUv);
           diffuseColor *= vec4(mix(claro.rgb, osc.rgb, oscura) * tinte, 1.0);`,
        );
    };
    return m;
  };
  const ojo = (nombre: string) => new THREE.MeshStandardMaterial({ map: textura(nombre), roughness: 0.15 });
  const lista = GRUPOS_PIEL.map(([nombre]) => {
    if (ZONAS[nombre]) return piel(ZONAS[nombre]);
    if (nombre === "Sclera_Cornea") return ojo("esclerotica");
    if (nombre === "Iris") return ojo("iris");
    if (nombre === "Pupil") return new THREE.MeshStandardMaterial({ color: 0x050505, roughness: 0.1 });
    return new THREE.MeshStandardMaterial({ color: 0x6b3434, roughness: 0.5 }); // boca
  });
  const fijarTono = (t: string) => {
    const { oscura, tinte } = mezclaDeTono(t);
    uniformes.oscura.value = oscura;
    uniformes.tinte.value.copy(tinte);
  };
  fijarTono(tono);
  return { lista, fijarTono };
}
