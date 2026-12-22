"""Génère les variantes du logo à partir des deux originaux de public/assets (qui ne sont pas modifiés).

    python3 scripts/make-logos.py        (nécessite Pillow ; à relancer si un original change, par exemple en HD)
"""
from pathlib import Path

from PIL import Image, ImageFilter

ROOT = Path(__file__).resolve().parent.parent
SRC, OUT, APP = ROOT / "public/assets", ROOT / "public/assets/logo", ROOT / "src/app"
INK, PAPER = (17, 17, 17, 255), (242, 239, 232, 255)
OUT.mkdir(exist_ok=True)


def trimmed(name):
    im = Image.open(SRC / name).convert("RGBA")
    return im.crop(im.getchannel("A").getbbox())


def square(logo, size, background, margin=0.08):
    canvas = Image.new("RGBA", (size, size), background)
    inner = int(size * (1 - 2 * margin))
    scale = min(inner / logo.width, inner / logo.height)
    fit = logo.resize((max(1, round(logo.width * scale)), max(1, round(logo.height * scale))), Image.LANCZOS)
    canvas.alpha_composite(fit, ((size - fit.width) // 2, (size - fit.height) // 2))
    return canvas


# Site client : noir, et blanc pour les fonds sombres.
black_full = trimmed("my_basket_zone_logo.png")
black = black_full.resize((720, round(720 * black_full.height / black_full.width)), Image.LANCZOS)
black.save(OUT / "noir.png", optimize=True)
white = Image.new("RGBA", black.size, (255, 255, 255, 0))
white.putalpha(black.getchannel("A"))
white.save(OUT / "blanc.png", optimize=True)

# Back-office : vert, et une version pour fonds sombres (traits noirs hors des lettres rendus clairs).
green = trimmed("Logo_Vert_MBZ.png")
green.save(OUT / "vert.png", optimize=True)
data = green.load()
mask = Image.new("L", green.size, 0)
m = mask.load()
for y in range(green.height):
    for x in range(green.width):
        r, g, b, a = data[x, y]
        if a > 100 and g > 140 and g - r > 40:
            m[x, y] = 255
around = mask.filter(ImageFilter.MaxFilter(5)).load()  # le contour noir des lettres reste noir
dark = green.copy()
d = dark.load()
for y in range(green.height):
    for x in range(green.width):
        r, g, b, a = d[x, y]
        if a and not around[x, y] and max(r, g, b) < 150:
            d[x, y] = (*PAPER[:3], a)
dark.save(OUT / "vert-sombre.png", optimize=True)

# Icônes : onglet = le logo noir en PNG à fond TRANSPARENT, le plus grand possible ;
# (écran d'accueil : fond plein obligatoire, iOS remplit la transparence en noir)
# écran d'accueil = logo entier ; back-office : logo vert pour l'écran d'accueil et les notifications.
square(black_full, 512, (0, 0, 0, 0), margin=0.0).save(APP / "icon.png", optimize=True)
square(black_full, 180, (255, 255, 255, 255)).save(APP / "apple-icon.png", optimize=True)
square(dark, 180, INK).save(APP / "admin/apple-icon.png", optimize=True)
square(dark, 192, INK).save(OUT / "icon-192.png", optimize=True)
# Application installée (public/equipe.webmanifest) : 192 ci-dessus, 512, et une version « maskable » dont le logo
# tient dans le cercle central qu'Android ne découpe jamais.
square(dark, 512, INK).save(OUT / "app-512.png", optimize=True)
square(dark, 512, INK, margin=0.18).save(OUT / "app-maskable-512.png", optimize=True)

for f in sorted(OUT.iterdir()):
    print(f.name, Image.open(f).size)
