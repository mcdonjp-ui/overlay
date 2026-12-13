"""Generate the Overlay app icons: a white O with one arc run over by the highlighter, on ink."""
from PIL import Image, ImageDraw
import math, os

OUT = os.path.dirname(os.path.abspath(__file__))
INK = (20, 22, 26)
WHITE = (255, 255, 255)
VOLT = (198, 241, 53)


def icon(size):
    s = size * 4  # supersample
    img = Image.new('RGB', (s, s), INK)
    d = ImageDraw.Draw(img)
    c = s / 2
    u = s / 32 * 1.02          # design unit (the favicon is drawn on a 32 grid)
    r = 7.5 * u
    ring, hl = 3 * u, 5.6 * u
    d.ellipse([c - r - ring / 2, c - r - ring / 2, c + r + ring / 2, c + r + ring / 2], outline=WHITE, width=round(ring))
    box = [c - r - hl / 2, c - r - hl / 2, c + r + hl / 2, c + r + hl / 2]
    d.arc(box, start=-90, end=0, fill=VOLT, width=round(hl))
    for ang in (-90, 0):       # round caps
        x, y = c + r * math.cos(math.radians(ang)), c + r * math.sin(math.radians(ang))
        d.ellipse([x - hl / 2, y - hl / 2, x + hl / 2, y + hl / 2], fill=VOLT)
    return img.resize((size, size), Image.LANCZOS)


if __name__ == '__main__':
    for n in (192, 512, 180):
        icon(n).save(os.path.join(OUT, f'icon-{n}.png'), optimize=True)
    print('icons written')
