#!/usr/bin/env python3
"""
Generate Android mipmap launcher icons (mdpi..xxxhdpi) either from an uploaded
image or by rendering a crisp modern adaptive-style rounded icon from app name & color.
"""
import math
import os
import sys
from PIL import Image, ImageDraw, ImageFont

SIZES = {
    "mipmap-mdpi": 48,
    "mipmap-hdpi": 72,
    "mipmap-xhdpi": 96,
    "mipmap-xxhdpi": 144,
    "mipmap-xxxhdpi": 192,
}


def hex_to_rgb(hex_color: str):
    c = hex_color.strip().lstrip("#")
    if len(c) == 3:
        c = "".join(ch * 2 for ch in c)
    if len(c) != 6:
        return (15, 118, 110)
    try:
        return tuple(int(c[i : i + 2], 16) for i in (0, 2, 4))
    except ValueError:
        return (15, 118, 110)


def darken(rgb, factor=0.72):
    return tuple(max(0, int(v * factor)) for v in rgb)


def lighten(rgb, factor=1.18):
    return tuple(min(255, int(v * factor)) for v in rgb)


def make_rounded_mask(size: int, radius_ratio: float = 0.22):
    mask = Image.new("L", (size, size), 0)
    draw = ImageDraw.Draw(mask)
    radius = int(size * radius_ratio)
    draw.rounded_rectangle([(0, 0), (size - 1, size - 1)], radius=radius, fill=255)
    return mask


def generate_default_icon(app_name: str, hex_color: str, size: int = 512) -> Image.Image:
    base_rgb = hex_to_rgb(hex_color)
    dark_rgb = darken(base_rgb, 0.65)
    light_rgb = lighten(base_rgb, 1.15)

    img = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    grad = Image.new("RGBA", (size, size))
    pixels = grad.load()
    for y in range(size):
        for x in range(size):
            t = (x * 0.45 + y * 0.55) / size
            r = int(light_rgb[0] * (1 - t) + dark_rgb[0] * t)
            g = int(light_rgb[1] * (1 - t) + dark_rgb[1] * t)
            b = int(light_rgb[2] * (1 - t) + dark_rgb[2] * t)
            pixels[x, y] = (r, g, b, 255)

    # Subtle geometric highlight arc
    overlay = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    odraw = ImageDraw.Draw(overlay)
    odraw.ellipse(
        [-int(size * 0.2), -int(size * 0.35), int(size * 1.05), int(size * 0.65)],
        fill=(255, 255, 255, 28),
    )
    grad = Image.alpha_composite(grad, overlay)

    mask = make_rounded_mask(size, 0.22)
    img.paste(grad, (0, 0), mask)

    # Compute initials (up to 2 letters)
    words = [w for w in "".join(ch if ch.isalnum() else " " for ch in app_name).split() if w]
    if len(words) >= 2:
        initials = (words[0][0] + words[1][0]).upper()
    elif len(words) == 1:
        initials = words[0][:2].upper()
    else:
        initials = "AI"

    draw = ImageDraw.Draw(img)
    font = None
    font_size = int(size * 0.42)
    for font_path in [
        "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf",
        "/usr/share/fonts/truetype/liberation/LiberationSans-Bold.ttf",
        "/usr/share/fonts/truetype/freefont/FreeSansBold.ttf",
    ]:
        if os.path.exists(font_path):
            font = ImageFont.truetype(font_path, font_size)
            break
    if font is None:
        font = ImageFont.load_default()

    bbox = draw.textbbox((0, 0), initials, font=font)
    tw = bbox[2] - bbox[0]
    th = bbox[3] - bbox[1]
    tx = (size - tw) / 2 - bbox[0]
    ty = (size - th) / 2 - bbox[1]

    # Soft shadow
    draw.text((tx, ty + int(size * 0.02)), initials, font=font, fill=(0, 0, 0, 55))
    draw.text((tx, ty), initials, font=font, fill=(255, 255, 255, 255))
    return img


def load_custom_icon(image_path: str, size: int = 512) -> Image.Image:
    src = Image.open(image_path).convert("RGBA")
    w, h = src.size
    side = min(w, h)
    left = (w - side) // 2
    top = (h - side) // 2
    cropped = src.crop((left, top, left + side, top + side))
    resized = cropped.resize((size, size), Image.Resampling.LANCZOS)

    out = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    mask = make_rounded_mask(size, 0.20)
    out.paste(resized, (0, 0), mask)
    return out


def main():
    if len(sys.argv) < 4:
        print("Usage: generate_icons.py <res_dir> <app_name> <theme_color> [custom_icon_path]", file=sys.stderr)
        sys.exit(1)

    res_dir = sys.argv[1]
    app_name = sys.argv[2]
    theme_color = sys.argv[3]
    custom_icon_path = sys.argv[4] if len(sys.argv) > 4 and sys.argv[4] else ""

    if custom_icon_path and os.path.exists(custom_icon_path):
        master = load_custom_icon(custom_icon_path, 512)
    else:
        master = generate_default_icon(app_name, theme_color, 512)

    for folder, px in SIZES.items():
        out_dir = os.path.join(res_dir, folder)
        os.makedirs(out_dir, exist_ok=True)
        icon = master.resize((px, px), Image.Resampling.LANCZOS)
        icon.save(os.path.join(out_dir, "ic_launcher.png"), format="PNG", optimize=True)

        # Circular icon variant
        circle_mask = Image.new("L", (px, px), 0)
        ImageDraw.Draw(circle_mask).ellipse([(0, 0), (px - 1, px - 1)], fill=255)
        round_icon = Image.new("RGBA", (px, px), (0, 0, 0, 0))
        round_icon.paste(icon, (0, 0), circle_mask)
        round_icon.save(os.path.join(out_dir, "ic_launcher_round.png"), format="PNG", optimize=True)


if __name__ == "__main__":
    main()
