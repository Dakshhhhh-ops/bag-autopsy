"""Bag Autopsy brand assets: a toe tag with a falling chart line, on an x-ray lightbox glow.

Run from anywhere:  python app/scripts/make_brand_assets.py   (needs Pillow)
Writes into app/assets/images. All artwork is drawn here; no third-party logos.
"""

import os

from PIL import Image, ImageDraw, ImageFont

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.normpath(os.path.join(HERE, "..", "assets", "images"))

BG = (10, 14, 20)  # app dark background, #0A0E14
GLOW = (18, 44, 56)
GRID = (17, 24, 33)
CYAN = (79, 216, 235)
TAG = (234, 241, 246)
RED = (255, 90, 95)
INK = (138, 152, 170)
TEXT = (232, 238, 245)
MUTED = (141, 153, 171)
VERDICTS = [("SELL", (255, 107, 107)), ("BURN", (163, 172, 185)), ("REVIEW", (255, 184, 77)), ("KEEP", (61, 220, 132))]
SS = 4  # supersampling factor for smooth edges


def font(size, weight="bold"):
    names = {
        "bold": ["segoeuib.ttf", "DejaVuSans-Bold.ttf", "Arial Bold.ttf"],
        "semi": ["seguisb.ttf", "segoeuib.ttf", "DejaVuSans-Bold.ttf"],
        "regular": ["segoeui.ttf", "DejaVuSans.ttf", "Arial.ttf"],
        "symbol": ["seguisym.ttf", "DejaVuSans.ttf"],
    }[weight]
    for n in names:
        for d in ["C:/Windows/Fonts", "/usr/share/fonts/truetype/dejavu", "/Library/Fonts", ""]:
            try:
                return ImageFont.truetype(os.path.join(d, n) if d else n, size)
            except OSError:
                pass
    return ImageFont.load_default(size)


def tag_layer(px, mono=False, string=True, tilt=12):
    """The toe tag on a transparent px x px square. mono: white silhouette with details cut out."""
    S = px * SS
    im = Image.new("RGBA", (S, S), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)

    def u(x, y):
        return (S / 2 + x * S, S / 2 + y * S)

    clear = (0, 0, 0, 0)
    body_fill = (255, 255, 255, 255) if mono else TAG + (255,)
    body = [u(-0.20, -0.16), u(-0.09, -0.29), u(0.09, -0.29), u(0.20, -0.16), u(0.20, 0.34), u(-0.20, 0.34)]
    d.polygon(body, fill=body_fill)
    rw = 0.025 * S  # stroke the outline with round ends so every corner is rounded
    for a, b in zip(body, body[1:] + body[:1]):
        d.line([a, b], fill=body_fill, width=int(2 * rw))
        d.ellipse([a[0] - rw, a[1] - rw, a[0] + rw, a[1] + rw], fill=body_fill)

    if string:
        # Cubic bezier from the hole up and out to the left.
        p0, p1, p2, p3 = (0, -0.19), (0.03, -0.37), (-0.16, -0.36), (-0.25, -0.43)
        curve = []
        for i in range(41):
            t = i / 40
            x = (1 - t) ** 3 * p0[0] + 3 * (1 - t) ** 2 * t * p1[0] + 3 * (1 - t) * t * t * p2[0] + t**3 * p3[0]
            y = (1 - t) ** 3 * p0[1] + 3 * (1 - t) ** 2 * t * p1[1] + 3 * (1 - t) * t * t * p2[1] + t**3 * p3[1]
            curve.append(u(x, y))
        sw = int(0.016 * S)
        col = (255, 255, 255, 255) if mono else CYAN + (255,)
        d.line(curve, fill=col, width=sw, joint="curve")
        x, y = curve[-1]
        d.ellipse([x - sw / 2, y - sw / 2, x + sw / 2, y + sw / 2], fill=col)

    # Reinforced hole near the top, drawn over the string's end.
    def circle(cx, cy, r, fill):
        x, y = u(cx, cy)
        d.ellipse([x - r * S, y - r * S, x + r * S, y + r * S], fill=fill)

    if not mono:
        circle(0, -0.19, 0.075, CYAN + (255,))
    circle(0, -0.19, 0.042, clear)

    # Falling price line: the "cause of death".
    pts = [u(-0.12, -0.03), u(-0.055, 0.03), u(-0.01, -0.005), u(0.055, 0.10), u(0.12, 0.15)]
    w = int(0.034 * S)
    line_fill = clear if mono else RED + (255,)
    d.line(pts, fill=line_fill, width=w, joint="curve")
    for i, (x, y) in enumerate(pts):
        r = w / 2 if i < len(pts) - 1 else w * 0.95
        d.ellipse([x - r, y - r, x + r, y + r], fill=line_fill)

    # Two label lines, like handwriting on the tag.
    bar_fill = clear if mono else INK + (255,)
    for x2, y in [(0.12, 0.225), (0.02, 0.275)]:
        a, b = u(-0.12, y), u(x2, y + 0.026)
        d.rounded_rectangle([a, b], radius=0.013 * S, fill=bar_fill)

    im = im.rotate(tilt, resample=Image.BICUBIC, center=(S / 2, S / 2))
    return im.resize((px, px), Image.LANCZOS)


def glow_bg(w, h, cx=None, cy=None, r=None, grid=0):
    """Dark field with a soft cyan-teal glow, optionally with a faint lab-sheet grid."""
    img = Image.new("RGB", (w, h), BG)
    if grid:
        d = ImageDraw.Draw(img)
        for x in range(0, w, grid):
            d.line([(x, 0), (x, h)], fill=GRID, width=1)
        for y in range(0, h, grid):
            d.line([(0, y), (w, y)], fill=GRID, width=1)
    cx, cy, r = cx if cx is not None else w / 2, cy if cy is not None else h / 2, r or max(w, h) * 0.6
    mask = Image.radial_gradient("L").resize((int(2 * r), int(2 * r)), Image.BICUBIC)
    mask = mask.point(lambda v: int(255 * max(0.0, 1 - v / 181) ** 2))  # 255 at the centre, 0 by the edge
    hi = Image.new("RGB", mask.size, GLOW)
    img.paste(hi, (int(cx - r), int(cy - r)), mask)
    return img


def paste_center(base, layer, cx, cy):
    base.paste(layer, (int(cx - layer.width / 2), int(cy - layer.height / 2)), layer)


def spaced(d, xy, text, f, fill, spacing):
    x, y = xy
    for ch in text:
        d.text((x, y), ch, font=f, fill=fill)
        x += d.textlength(ch, font=f) + spacing
    return x


def chips(img, x, y, scale=1.0, center=False):
    d = ImageDraw.Draw(img)
    f = font(int(26 * scale), "bold")
    pad, gap, h = int(18 * scale), int(14 * scale), int(52 * scale)
    widths = [d.textlength(t, font=f) + 3 * len(t) * scale + 2 * pad for t, _ in VERDICTS]
    if center:
        x = x - (sum(widths) + gap * (len(widths) - 1)) / 2
    for (t, col), cw in zip(VERDICTS, widths):
        fill = tuple(int(b + (c - b) * 0.16) for b, c in zip(BG, col))
        d.rounded_rectangle([x, y, x + cw, y + h], radius=int(10 * scale), fill=fill, outline=col, width=max(2, int(2 * scale)))
        spaced(d, (x + pad, y + h / 2 - f.size * 0.62), t, f, col, 3 * scale)
        x += cw + gap


def icon(px):
    img = glow_bg(px, px, r=px * 0.62)
    paste_center(img, tag_layer(int(px * 0.98)), px / 2, px * 0.53)
    return img


def save(img, name):
    path = os.path.join(OUT, name)
    img.save(path, optimize=True)
    print("wrote", os.path.relpath(path, os.path.join(HERE, "..")), img.size, img.mode)


def main():
    os.makedirs(OUT, exist_ok=True)
    # Store icons: solid background, no alpha.
    save(icon(1024), "icon.png")
    save(icon(512), "icon-512.png")
    save(icon(48), "favicon.png")

    # Android adaptive icon: art inside the 66% safe circle on its own layer.
    fg = Image.new("RGBA", (1024, 1024), (0, 0, 0, 0))
    paste_center(fg, tag_layer(640), 512, 530)
    save(fg, "android-icon-foreground.png")
    save(glow_bg(1024, 1024, r=700), "android-icon-background.png")
    mono = Image.new("RGBA", (1024, 1024), (0, 0, 0, 0))
    paste_center(mono, tag_layer(640, mono=True), 512, 530)
    save(mono, "android-icon-monochrome.png")

    # Splash and in-app logo (transparent; the splash background colour is set in app.json).
    save(tag_layer(1024), "splash-icon.png")

    # dApp Store banner, 1200 x 600.
    b = glow_bg(1200, 600, cx=930, cy=300, r=420, grid=40)
    paste_center(b, tag_layer(560), 930, 310)
    d = ImageDraw.Draw(b)
    spaced(d, (80, 150), "LAB REPORT FOR YOUR BAGS", font(24, "bold"), CYAN, 4)
    d.text((76, 186), "Bag Autopsy", font=font(104, "bold"), fill=TEXT)
    d.text((80, 322), "What each memecoin cost you, what it is", font=font(32, "regular"), fill=MUTED)
    d.text((80, 364), "worth now, and what to do about it.", font=font(32, "regular"), fill=MUTED)
    chips(b, 80, 440, 1.0)
    save(b, "dapp-store-banner.png")

    # Feature graphic, 1200 x 1200 (square, for featured placements).
    g = glow_bg(1200, 1200, cx=600, cy=440, r=560, grid=40)
    paste_center(g, tag_layer(720), 600, 440)
    d = ImageDraw.Draw(g)
    title_f = font(120, "bold")
    tw = d.textlength("Bag Autopsy", font=title_f)
    d.text((600 - tw / 2, 790), "Bag Autopsy", font=title_f, fill=TEXT)
    sub = "Cause of loss, token by token."
    sf = font(40, "regular")
    d.text((600 - d.textlength(sub, font=sf) / 2, 950), sub, font=sf, fill=MUTED)
    chips(g, 600, 1040, 1.15, center=True)
    save(g, "feature-graphic.png")


if __name__ == "__main__":
    main()
