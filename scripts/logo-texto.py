"""
Genera los logos con letras: la golondrina con «Dermap» en Manufacturing Consent (la fuente de
los títulos), con el texto pasado a trazos (el SVG no necesita la fuente).

  python3 scripts/logo-texto.py      (necesita fonttools y brotli: pip install fonttools brotli)

Salida:
  src/marca/logo-texto.svg          horizontal, letras claras: la cabecera y el inicio de la app
  marca/dermap-<forma>-<color>.svg  horizontal y apilado; letras claras (fondo oscuro),
                                    oscuras (fondo claro) o todo naranja
"""
import re
from pathlib import Path
from fontTools.pens.svgPathPen import SVGPathPen
from fontTools.pens.transformPen import TransformPen
from fontTools.pens.boundsPen import BoundsPen
from fontTools.ttLib import TTFont

RAIZ = Path(__file__).resolve().parent.parent
FUENTE = RAIZ / "src" / "marca" / "fuentes" / "ManufacturingConsent-Regular.woff2"
NARANJA, CLARO, OSCURO = "#ff4600", "#f2ede6", "#14110f"
TEXTO = "Dermap"
ESPACIADO = 0.02  # tracking extra, en fracciones de em

golondrina_svg = (RAIZ / "src" / "marca" / "golondrina.svg").read_text(encoding="utf-8")
D = next(re.search(r'd="([^"]+)"', m.group(1)).group(1) for m in re.finditer(r"<path ([^>]*)>", golondrina_svg) if 'fill="#fff"' in m.group(1))
BB = (0.0, 29.4, 621.0, 494.1)  # caja de la golondrina en su SVG (x, y, ancho, alto)


def texto_en_trazos(texto: str):
    """Devuelve (d, caja) del texto con la línea base en y=0 y la altura de mayúscula = 1."""
    fuente = TTFont(str(FUENTE))
    cmap = fuente.getBestCmap()
    glifos = fuente.getGlyphSet()
    em = fuente["head"].unitsPerEm
    altura_mayuscula = getattr(fuente["OS/2"], "sCapHeight", 0) or em * 0.7
    escala = 1 / altura_mayuscula
    pen = SVGPathPen(glifos)
    limites = BoundsPen(glifos)
    x = 0.0
    for letra in texto:
        nombre = cmap[ord(letra)]
        # Las y de la fuente van hacia arriba; en SVG, hacia abajo.
        t = (escala, 0, 0, -escala, x * escala, 0)
        glifos[nombre].draw(TransformPen(pen, t))
        glifos[nombre].draw(TransformPen(limites, t))
        x += fuente["hmtx"][nombre][0] + ESPACIADO * em
    return pen.getCommands(), limites.bounds


D_TEXTO, CAJA_TEXTO = texto_en_trazos(TEXTO)


def golondrina(tx: float, ty: float, escala: float) -> str:
    # Con un trazo del mismo color, como el logo de la app: las líneas finas no se rompen.
    return (
        f'<path fill="{NARANJA}" stroke="{NARANJA}" stroke-width="7" stroke-linejoin="round" '
        f'transform="translate({tx:.2f} {ty:.2f}) scale({escala:.5f})" d="{D}"/>'
    )


def svg(forma: str, color_texto: str) -> str:
    gx, gy, gw, gh = BB
    tx0, ty0, tx1, ty1 = CAJA_TEXTO
    if forma == "horizontal":
        # La golondrina a la altura de la mayúscula y un poco más; el texto centrado con ella.
        alto_g = 150.0
        eg = alto_g / gh
        mayus = alto_g * 0.74
        hueco = alto_g * 0.2
        ancho_g = gw * eg
        x_texto = ancho_g + hueco - tx0 * mayus
        base = alto_g / 2 + mayus / 2  # la mayúscula centrada en la golondrina
        piezas = [
            golondrina(-gx * eg, -gy * eg, eg),
            f'<path fill="{color_texto}" transform="translate({x_texto:.2f} {base:.2f}) scale({mayus:.3f})" d="{D_TEXTO}"/>',
        ]
        top = min(0, base + ty0 * mayus)
        bottom = max(alto_g, base + ty1 * mayus)
        right = x_texto + tx1 * mayus
        return caja(0, top, right, bottom, piezas)
    # Apilado: la golondrina encima, centrada sobre el texto.
    mayus = 100.0
    ancho_t = (tx1 - tx0) * mayus
    ancho_g = ancho_t * 0.56
    eg = ancho_g / gw
    alto_g = gh * eg
    hueco = mayus * 0.35
    base = alto_g + hueco + mayus
    x_g = (ancho_t - ancho_g) / 2
    piezas = [
        golondrina(x_g - gx * eg, -gy * eg, eg),
        f'<path fill="{color_texto}" transform="translate({-tx0 * mayus:.2f} {base:.2f}) scale({mayus:.3f})" d="{D_TEXTO}"/>',
    ]
    return caja(0, 0, ancho_t, base + max(0, ty1) * mayus, piezas)


def caja(x0, y0, x1, y1, piezas) -> str:
    m = (y1 - y0) * 0.04
    return (
        f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="{x0 - m:.1f} {y0 - m:.1f} {x1 - x0 + 2 * m:.1f} {y1 - y0 + 2 * m:.1f}">'
        f"<title>Dermap</title>{''.join(piezas)}</svg>\n"
    )


salida = RAIZ / "marca"
salida.mkdir(exist_ok=True)
for forma in ["horizontal", "apilado"]:
    for nombre, color in [("claro", CLARO), ("oscuro", OSCURO), ("naranja", NARANJA)]:
        (salida / f"dermap-{forma}-{nombre}.svg").write_text(svg(forma, color), encoding="utf-8")
(RAIZ / "src" / "marca" / "logo-texto.svg").write_text(svg("horizontal", CLARO), encoding="utf-8")
print("Logos generados en", salida)
