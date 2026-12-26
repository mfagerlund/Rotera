"""Cards and caption overlays for the films (docs/films.md), drawn with Pillow: scripts/films/film.ts writes a spec,
this draws it, and it writes the layout beside them.

    python scripts/films/film-overlay.py <spec.json>

The spec: {"out": dir, "size": [w, h], "cards": [card...], "overlays": [overlay...]}.
- A card is a whole frame: {"file", "kind": "title", "title"} opens a film (the Rotera wordmark and the film's title);
  {"file", "kind": "about", "lines": [..]} closes it.
- An overlay is a transparent frame laid over the picture: {"file", "caption"?}. A caption is wrapped here and gets ONE
  backdrop behind its whole block, with a dark outline on the text so the box can stay low.
"""
import json
import os
import sys
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont

FONTS = Path(os.environ.get("ROTERA_FILM_FONTS", "C:/Windows/Fonts"))
INK, ACCENT, GROUND = "#F2F2F2", "#FF7A1A", "#1E1E1E"
BACKDROP = (14, 20, 26, 225)
OUTLINE = (6, 9, 12, 255)


def font(name: str, px: int) -> ImageFont.FreeTypeFont:
    for f in {"regular": ["segoeui.ttf", "DejaVuSans.ttf"], "semibold": ["seguisb.ttf", "DejaVuSans-Bold.ttf"],
              "bold": ["segoeuib.ttf", "DejaVuSans-Bold.ttf"]}[name]:
        p = FONTS / f
        if p.exists():
            return ImageFont.truetype(str(p), px)
    return ImageFont.truetype({"regular": "DejaVuSans.ttf"}.get(name, "DejaVuSans-Bold.ttf"), px)


def wrap(draw: ImageDraw.ImageDraw, text: str, f, width: float) -> list[str]:
    """Greedy wrap by measured width; a two-line caption is balanced so neither line is a stub."""
    words, lines, cur = text.split(), [], ""
    for w in words:
        t = f"{cur} {w}".strip()
        if cur and draw.textlength(t, font=f) > width:
            lines.append(cur)
            cur = w
        else:
            cur = t
    if cur:
        lines.append(cur)
    if len(lines) == 2:
        a, b = lines[0].split(), lines[1].split()
        while len(a) > 1 and draw.textlength(" ".join(a[:-1]), font=f) >= draw.textlength(" ".join([a[-1], *b]), font=f):
            b.insert(0, a.pop())
        lines = [" ".join(a), " ".join(b)]
    return lines


def caption(img: Image.Image, text: str, scale: float) -> dict:
    W, H = img.size
    d = ImageDraw.Draw(img)
    f = font("regular", round(40 * scale))
    pad_x, pad_y, gap, margin = round(26 * scale), round(12 * scale), round(4 * scale), round(56 * scale)
    stroke = max(2, round(2.5 * scale))
    lines = wrap(d, text, f, W * 0.72)
    lh = round(f.size * 1.3)
    widths = [d.textlength(l, font=f) for l in lines]
    block_h = len(lines) * lh + (len(lines) - 1) * gap
    bw, bh = max(widths) + 2 * pad_x, block_h + 2 * pad_y
    bx, by = (W - bw) / 2, H - margin - bh
    d.rounded_rectangle([bx, by, bx + bw, by + bh], radius=round(10 * scale), fill=BACKDROP)
    boxes = []
    for i, (l, w) in enumerate(zip(lines, widths)):
        x, y = (W - w) / 2, by + pad_y + i * (lh + gap)
        d.text((x, y + lh / 2), l, font=f, fill="white", stroke_width=stroke, stroke_fill=OUTLINE, anchor="lm")
        boxes.append([round(x), round(y), round(w), lh])
    return {"lines": lines, "lineBoxes": boxes, "backdrops": [[round(bx), round(by), round(bw), round(bh)]]}


def wordmark(img: Image.Image, cx: float, top: float, px: int) -> float:
    """The plain Rotera wordmark, centred, in the accent colour; returns its bottom."""
    d = ImageDraw.Draw(img)
    f = font("bold", px)
    l, t, r, b = d.textbbox((0, 0), "Rotera", font=f)
    d.text((cx - (r - l) / 2 - l, top - t), "Rotera", font=f, fill=ACCENT)
    return top + (b - t)


def centred(d: ImageDraw.ImageDraw, W: int, y: float, lines: list[str], f, fill, gap: int) -> float:
    asc, desc = f.getmetrics()
    for l in lines:
        d.text(((W - d.textlength(l, font=f)) / 2, y), l, font=f, fill=fill)
        y += asc + desc + gap
    return y


def card(spec: dict, c: dict) -> dict:
    W, H = spec["size"]
    s = H / 1080
    img = Image.new("RGBA", (W, H), GROUND)
    d = ImageDraw.Draw(img)
    if c["kind"] == "title":
        bottom = wordmark(img, W / 2, H * 0.30, round(120 * s))
        d.line([W / 2 - 60 * s, bottom + 44 * s, W / 2 + 60 * s, bottom + 44 * s], fill=ACCENT, width=max(2, round(4 * s)))
        f = font("semibold", round(56 * s))
        lines = wrap(d, c["title"], f, W * 0.70)
        centred(d, W, bottom + 84 * s, lines, f, INK, round(10 * s))
        out = {"kind": "title", "lines": lines}
    else:
        bottom = wordmark(img, W / 2, H * 0.34, round(90 * s))
        f = font("regular", round(42 * s))
        lines = [l for t in c["lines"] for l in wrap(d, t, f, W * 0.66)]
        centred(d, W, bottom + 70 * s, lines, f, INK, round(10 * s))
        out = {"kind": "about", "lines": lines}
    img.convert("RGB").save(Path(spec["out"]) / c["file"], quality=95)
    return {**out, "file": c["file"]}


def overlay(spec: dict, o: dict) -> dict:
    W, H = spec["size"]
    img = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    out: dict = {"file": o["file"]}
    if o.get("caption"):
        out["caption"] = caption(img, o["caption"], H / 1080)
    img.save(Path(spec["out"]) / o["file"])
    return out


def main() -> None:
    spec = json.loads(Path(sys.argv[1]).read_text(encoding="utf-8"))
    Path(spec["out"]).mkdir(parents=True, exist_ok=True)
    layout = {"size": spec["size"], "cards": [card(spec, c) for c in spec.get("cards", [])],
              "overlays": [overlay(spec, o) for o in spec.get("overlays", [])]}
    (Path(spec["out"]) / "layout.json").write_text(json.dumps(layout, ensure_ascii=False, indent=1), encoding="utf-8")


if __name__ == "__main__":
    main()
