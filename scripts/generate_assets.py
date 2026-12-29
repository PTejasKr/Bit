"""Generate crisp 8-bit rupee (₹) poster, splash screen, launcher icons, and inline SVG for bit."""

from pathlib import Path
from PIL import Image, ImageDraw, ImageFilter

ROOT = Path(__file__).resolve().parents[1]
ASSETS = ROOT / "assets"
WWW_ASSETS = ROOT / "www" / "assets"
RES = ROOT / "android" / "app" / "src" / "main" / "res"

ASSETS.mkdir(parents=True, exist_ok=True)
WWW_ASSETS.mkdir(parents=True, exist_ok=True)

RUPEE = [
    "111111111111",
    "111111111111",
    "000000011000",
    "000000001100",
    "111111111111",
    "111111111111",
    "000000001100",
    "000000011100",
    "011111111000",
    "011111100000",
    "001111000000",
    "000111100000",
    "000011110000",
    "000001111000",
    "000000111100",
    "000000011110",
]

BG_TOP = (6, 10, 14, 255)
BG_BOT = (11, 22, 29, 255)
CYAN_GLOW = (56, 198, 226, 255)
CYAN_BRIGHT = (158, 240, 252, 255)
LIME_ACCENT = (208, 238, 152, 255)


def make_bg(w: int, h: int, grid: bool = True) -> Image.Image:
    img = Image.new("RGBA", (w, h), BG_TOP)
    px = img.load()
    for y in range(h):
        t = y / max(1, h - 1)
        r = int(BG_TOP[0] + (BG_BOT[0] - BG_TOP[0]) * t)
        g = int(BG_TOP[1] + (BG_BOT[1] - BG_TOP[1]) * t)
        b = int(BG_TOP[2] + (BG_BOT[2] - BG_TOP[2]) * t)
        for x in range(w):
            px[x, y] = (r, g, b, 255)
    if grid:
        draw = ImageDraw.Draw(img)
        step = max(24, min(w, h) // 18)
        for x in range(0, w, step):
            draw.line([(x, 0), (x, h)], fill=(28, 74, 88, 38), width=1)
        for y in range(0, h, step):
            draw.line([(0, y), (w, y)], fill=(28, 74, 88, 38), width=1)
    glow = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    gd = ImageDraw.Draw(glow)
    rad = int(min(w, h) * 0.36)
    cx, cy = w // 2, h // 2
    gd.ellipse([cx - rad, cy - rad, cx + rad, cy + rad], fill=(42, 168, 196, 85))
    glow = glow.filter(ImageFilter.GaussianBlur(radius=max(12, rad // 2)))
    return Image.alpha_composite(img, glow)


def rupee_color(r: int, gh: int):
    ratio = r / max(1, gh - 1)
    if r in (0, 1):
        return CYAN_BRIGHT
    if r in (4, 5):
        return (122, 228, 244, 255)
    if r >= 13:
        return LIME_ACCENT
    return (
        int(CYAN_BRIGHT[0] * (1 - ratio) + CYAN_GLOW[0] * ratio),
        int(CYAN_BRIGHT[1] * (1 - ratio) + CYAN_GLOW[1] * ratio),
        int(CYAN_BRIGHT[2] * (1 - ratio) + CYAN_GLOW[2] * ratio),
        255,
    )


def draw_pixel_rupee(img: Image.Image, cx: int, cy: int, pixel_size: int, gap: int = 1) -> Image.Image:
    gh, gw = len(RUPEE), len(RUPEE[0])
    ox = cx - (gw * pixel_size) // 2
    oy = cy - (gh * pixel_size) // 2

    glow = Image.new("RGBA", img.size, (0, 0, 0, 0))
    gd = ImageDraw.Draw(glow)
    for r, row in enumerate(RUPEE):
        for c, ch in enumerate(row):
            if ch == "1":
                x0 = ox + c * pixel_size
                y0 = oy + r * pixel_size
                gd.rectangle(
                    [x0 - 2, y0 - 2, x0 + pixel_size + 2, y0 + pixel_size + 2],
                    fill=(64, 210, 236, 175),
                )
    glow = glow.filter(ImageFilter.GaussianBlur(radius=max(6, int(pixel_size * 1.4))))
    img = Image.alpha_composite(img, glow)

    draw = ImageDraw.Draw(img)
    for r, row in enumerate(RUPEE):
        col = rupee_color(r, gh)
        for c, ch in enumerate(row):
            if ch == "1":
                x0 = ox + c * pixel_size + gap
                y0 = oy + r * pixel_size + gap
                x1 = ox + (c + 1) * pixel_size - gap
                y1 = oy + (r + 1) * pixel_size - gap
                draw.rectangle([x0, y0, x1, y1], fill=col)
    return img


def main():
    # Master launcher icon (1024x1024)
    icon = make_bg(1024, 1024)
    d = ImageDraw.Draw(icon)
    d.rounded_rectangle([68, 68, 956, 956], radius=210, outline=(86, 206, 228, 128), width=10)
    icon = draw_pixel_rupee(icon, 512, 512, 36, gap=3)
    icon.save(ASSETS / "icon-1024.png", "PNG")
    icon.resize((512, 512), Image.Resampling.LANCZOS).save(WWW_ASSETS / "bit-icon-512.png", "PNG")
    icon.resize((192, 192), Image.Resampling.LANCZOS).save(WWW_ASSETS / "bit-icon-192.png", "PNG")

    # Adaptive icon foreground (safe-zone centered)
    fg = Image.new("RGBA", (1024, 1024), (0, 0, 0, 0))
    fg = draw_pixel_rupee(fg, 512, 512, 26, gap=2)
    fg.save(ASSETS / "icon-foreground-1024.png", "PNG")

    # Main 8-bit rupee poster (1080x1350)
    poster = make_bg(1080, 1350)
    pd = ImageDraw.Draw(poster)
    for x, y, dx, dy in [(64, 64, 1, 1), (1016, 64, -1, 1), (64, 1286, 1, -1), (1016, 1286, -1, -1)]:
        pd.line([(x, y), (x + dx * 64, y)], fill=(96, 218, 238, 150), width=6)
        pd.line([(x, y), (x, y + dy * 64)], fill=(96, 218, 238, 150), width=6)
    poster = draw_pixel_rupee(poster, 540, 620, 42, gap=4)
    poster.save(ASSETS / "bit-poster.png", "PNG")
    poster.save(WWW_ASSETS / "bit-poster.png", "PNG")

    # Splash image (1080x1920)
    splash = make_bg(1080, 1920)
    splash = draw_pixel_rupee(splash, 540, 920, 36, gap=3)
    splash.save(ASSETS / "splash-1080x1920.png", "PNG")

    # Crisp inline SVG 8-bit rupee mark
    rects = []
    for r, row in enumerate(RUPEE):
        fill = "#9ef0fc" if r in (0, 1) else "#7ae4f4" if r in (4, 5) else "#d0ee98" if r >= 13 else "#48c6e0"
        for c, ch in enumerate(row):
            if ch == "1":
                rects.append(f'<rect x="{c * 8 + 1}" y="{r * 8 + 1}" width="6" height="6" fill="{fill}"/>')
    svg = (
        '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 96 128" shape-rendering="crispEdges">'
        + "".join(rects)
        + "</svg>"
    )
    (WWW_ASSETS / "bit-rupee-8bit.svg").write_text(svg, encoding="utf-8")

    # Also populate Android mipmap/drawable resources when android/ exists
    if RES.exists():
        for folder, size in [
            ("mipmap-mdpi", 48),
            ("mipmap-hdpi", 72),
            ("mipmap-xhdpi", 96),
            ("mipmap-xxhdpi", 144),
            ("mipmap-xxxhdpi", 192),
        ]:
            dpath = RES / folder
            dpath.mkdir(parents=True, exist_ok=True)
            resized = icon.resize((size, size), Image.Resampling.LANCZOS)
            resized.save(dpath / "ic_launcher.png", "PNG")
            # Round icon mask
            mask = Image.new("L", (size, size), 0)
            ImageDraw.Draw(mask).ellipse([0, 0, size - 1, size - 1], fill=255)
            rnd = Image.new("RGBA", (size, size), (0, 0, 0, 0))
            rnd.paste(resized, (0, 0), mask)
            rnd.save(dpath / "ic_launcher_round.png", "PNG")
            # Adaptive foreground (108dp scaled)
            fg_size = int(size * 108 / 48)
            fg.resize((fg_size, fg_size), Image.Resampling.LANCZOS).save(dpath / "ic_launcher_foreground.png", "PNG")
        drawable = RES / "drawable"
        drawable.mkdir(parents=True, exist_ok=True)
        splash.resize((720, 1280), Image.Resampling.LANCZOS).save(drawable / "splash.png", "PNG")
        for path in RES.glob("drawable-port-*/splash.png"):
            with Image.open(path) as existing:
                w, h = existing.size
            splash.resize((w, h), Image.Resampling.LANCZOS).save(path, "PNG")
        land_splash = make_bg(1920, 1080)
        land_splash = draw_pixel_rupee(land_splash, 960, 540, 30, gap=3)
        for path in RES.glob("drawable-land-*/splash.png"):
            with Image.open(path) as existing:
                w, h = existing.size
            land_splash.resize((w, h), Image.Resampling.LANCZOS).save(path, "PNG")
    print("CREATED_BIT_8BIT_ASSETS_OK")


if __name__ == "__main__":
    main()
