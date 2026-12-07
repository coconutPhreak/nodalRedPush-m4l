"""Knob pictures for the Push screen, made from the NodalRed2x skin nr2xAnalogFace.

The skin's own images are scaled to half size with macOS `sips` (assets/src,
see make_sources), then put together here into three small PNGs the renderer
draws on Push. Max's JS MGraphics has no clip, so the knobs and LEDs carry
their round edge as transparency (RGBA); the ring tiles are opaque:

  nrk_beds.png    one 64x64 tile per skin knob: its printed scale ring and the
                  panel colour around it, cut from the skin's background (half size).
                  Tile 0 is a plain ring for parameters the skin has no knob for.
  nrk_knobs.png   the 128 knob positions, 60x60 each (16 x 8 grid): on black
                  inside the ring's hole, transparent outside it.
  nrk_leds.png    an LED off and on (14x14 each), round.
  nrk_logo.png    the "nodal red 2X / virtual analog" logo from the panel's bottom
                  right corner, 272 wide, for the Patches page.

and returns the layout (tile size, hole radius, which tile each parameter uses).
Pure Python: no PIL on this machine.
"""
import struct
import subprocess
import zlib
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
SKIN = Path.home() / "Documents/The Usual Suspects/NodalRed2x/skins/nr2xAnalogFace"
SRC = ROOT / "assets/src"
OUT = ROOT / "device"

TILE = 64            # ring tile (half size of a 128 px piece of the skin)
RING = 31            # outside this radius the tile is plain panel (no labels or icons)
KNOB = 60            # knob frame (half of the skin's 120)
FRAMES = 128
LED = 14
LOGO_BOX = (2045, 965, 1105, 235)   # left, top, width, height of the logo in background.png
LOGO = (272, 58)     # its size on the Patches page

# skin knob boxes (left, top of the 120 px box in background.png), from AnalogFace.rml
SKIN_KNOBS = {
    "Gain": (2619, 126), "AmpEnvA": (1727, 126), "AmpEnvD": (1950, 126), "AmpEnvS": (2173, 126),
    "AmpEnvR": (2396, 126), "FmDepth": (1094, 429), "O2PitchFine": (1317, 429), "O2Pitch": (1317, 164),
    "Mix": (1504, 656), "PW": (1094, 656), "Cutoff": (1727, 656), "Resonance": (1950, 656),
    "FilterEnvAmount": (2173, 656), "FilterEnvA": (1727, 390), "FilterEnvD": (1950, 390),
    "FilterEnvS": (2173, 390), "FilterEnvR": (2396, 390), "Lfo1Rate": (335, 126), "Lfo1Level": (871, 126),
    "Lfo2Rate": (335, 338), "ArpRange": (871, 338), "ModEnvA": (335, 541), "ModEnvD": (549, 541),
    "ModEnvLevel": (871, 541), "PerfUnisonDetune": (625, 754), "Portamento": (871, 754),
}
PLAIN = "Resonance"  # its ring (plain ticks) stands in for parameters without a skin knob


def make_sources():
    """Half-size copies of the skin images (sips keeps the alpha)."""
    SRC.mkdir(parents=True, exist_ok=True)
    for name, h, w in (("background.png", 612, 1600), ("knob.png", 600, 840)):
        out = SRC / name.replace(".png", "_half.png")
        if not out.exists():
            subprocess.run(["sips", "-z", str(h), str(w), str(SKIN / name), "--out", str(out)],
                           check=True, capture_output=True)
    led = SRC / "led.png"
    if not led.exists():
        led.write_bytes((SKIN / "button_round.png").read_bytes())


# ---------- PNG (8-bit RGB / RGBA, not interlaced) ----------
def read_png(path):
    b = Path(path).read_bytes()
    assert b[:8] == b"\x89PNG\r\n\x1a\n", path
    i, idat, w = 8, b"", None
    while i < len(b):
        n, = struct.unpack(">I", b[i:i + 4]); t = b[i + 4:i + 8]; d = b[i + 8:i + 8 + n]; i += 12 + n
        if t == b"IHDR":
            w, h, depth, ctype, _, _, inter = struct.unpack(">IIBBBBB", d)
            assert depth == 8 and ctype in (2, 6) and not inter, (path, depth, ctype, inter)
            bpp = 4 if ctype == 6 else 3
        elif t == b"IDAT":
            idat += d
    raw = zlib.decompress(idat)
    stride = w * bpp
    out = bytearray(h * stride)
    prev = bytearray(stride)
    p = 0
    for y in range(h):
        f = raw[p]; line = bytearray(raw[p + 1:p + 1 + stride]); p += 1 + stride
        if f == 1:
            for x in range(bpp, stride): line[x] = (line[x] + line[x - bpp]) & 255
        elif f == 2:
            for x in range(stride): line[x] = (line[x] + prev[x]) & 255
        elif f == 3:
            for x in range(stride): line[x] = (line[x] + ((line[x - bpp] if x >= bpp else 0) + prev[x]) // 2) & 255
        elif f == 4:
            for x in range(stride):
                a = line[x - bpp] if x >= bpp else 0; c = prev[x - bpp] if x >= bpp else 0; up = prev[x]
                pa, pb, pc = abs(up - c), abs(a - c), abs(a + up - 2 * c)
                line[x] = (line[x] + (a if pa <= pb and pa <= pc else up if pb <= pc else c)) & 255
        out[y * stride:(y + 1) * stride] = line
        prev = line
    # always hand back RGBA
    if bpp == 3:
        rgba = bytearray(w * h * 4)
        rgba[0::4], rgba[1::4], rgba[2::4] = out[0::3], out[1::3], out[2::3]
        rgba[3::4] = b"\xff" * (w * h)
        out = rgba
    return w, h, out


def write_png(path, w, h, px, alpha=False):
    """px: bytes, 3 per pixel (RGB) or 4 (RGBA, alpha=True)."""
    n = 4 if alpha else 3
    raw = b"".join(b"\x00" + bytes(px[y * w * n:(y + 1) * w * n]) for y in range(h))
    def chunk(t, d): return struct.pack(">I", len(d)) + t + d + struct.pack(">I", zlib.crc32(t + d) & 0xffffffff)
    Path(path).write_bytes(b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", struct.pack(">IIBBBBB", w, h, 8, 6 if alpha else 2, 0, 0, 0))
                           + chunk(b"IDAT", zlib.compress(raw, 9)) + chunk(b"IEND", b""))


class Img:
    def __init__(self, w, h, px): self.w, self.h, self.px = w, h, px
    @classmethod
    def load(cls, p): return cls(*read_png(p))
    def get(self, x, y):
        i = (y * self.w + x) * 4
        return self.px[i], self.px[i + 1], self.px[i + 2], self.px[i + 3]


def build():
    """The pictures and their layout, or None when the NodalRed2x skin isn't
    installed here (then the device keeps the bank pictures)."""
    if not (SKIN / "background.png").exists():
        print("knob skin: NodalRed2x skin not found at", SKIN, "- building without knob pictures")
        return None
    make_sources()
    bg, kn, led = Img.load(SRC / "background_half.png"), Img.load(SRC / "knob_half.png"), Img.load(SRC / "led.png")

    def centre(key):
        l, t = SKIN_KNOBS[key]
        return (l + 60) // 2, (t + 60) // 2

    # the panel colour: the average of a plain stretch of panel left of the Resonance knob
    cx, cy = centre(PLAIN)
    acc, n = [0, 0, 0], 0
    for y in range(cy - 10, cy + 10):
        for x in range(cx - 60, cx - 44):
            r, g, b_, _ = bg.get(x, y); acc[0] += r; acc[1] += g; acc[2] += b_; n += 1
    panel = [round(c / n) for c in acc]

    # the ring's hole: dark pixels straight left of the centre (radius in tile pixels)
    hole = 0
    for d in range(1, TILE // 2):
        r, g, b_, _ = bg.get(cx - d, cy)
        if r + g + b_ < 90: hole = d
        else: break

    # ring tiles: tile 0 plain, then one per skin knob
    keys = [PLAIN] + sorted(SKIN_KNOBS)
    beds = bytearray(TILE * len(keys) * TILE * 3)
    W = TILE * len(keys)
    for k, key in enumerate(keys):
        cx, cy = centre(key)
        for y in range(TILE):
            for x in range(TILE):
                r, g, b_, _ = bg.get(cx - TILE // 2 + x, cy - TILE // 2 + y)
                d = ((x + 0.5 - TILE / 2) ** 2 + (y + 0.5 - TILE / 2) ** 2) ** 0.5
                a = min(1.0, max(0.0, RING + 0.5 - d))        # 1 inside, 0 outside, a soft pixel between
                r, g, b_ = (round(v * a + pc * (1 - a)) for v, pc in zip((r, g, b_), panel))
                i = (y * W + k * TILE + x) * 3
                beds[i:i + 3] = bytes((r, g, b_))
    write_png(OUT / "nrk_beds.png", W, TILE, beds)

    # knob frames on black, 16 x 8
    KW, KH = 16 * KNOB, 8 * KNOB
    knobs = bytearray(KW * KH * 4)
    R = hole + 1.0                                     # the knob shows inside the ring's hole only
    for f in range(FRAMES):
        sx, sy = (f % 14) * KNOB, (f // 14) * KNOB
        dx, dy = (f % 16) * KNOB, (f // 16) * KNOB
        for y in range(KNOB):
            for x in range(KNOB):
                r, g, b_, a = kn.get(sx + x, sy + y)
                d = ((x + 0.5 - KNOB / 2) ** 2 + (y + 0.5 - KNOB / 2) ** 2) ** 0.5
                m = min(1.0, max(0.0, R + 0.5 - d))
                i = ((dy + y) * KW + dx + x) * 4
                knobs[i:i + 4] = bytes((r * a // 255, g * a // 255, b_ * a // 255, round(255 * m)))
    write_png(OUT / "nrk_knobs.png", KW, KH, knobs, alpha=True)

    # LEDs (31 px off on top, on below) shrunk to 14 px by box averaging, on the panel colour
    leds = bytearray(2 * LED * LED * 4)
    for s in range(2):
        for y in range(LED):
            for x in range(LED):
                acc = [0.0, 0.0, 0.0]; cnt = 0
                for yy in range(y * 31 // LED, (y + 1) * 31 // LED):
                    for xx in range(x * 31 // LED, (x + 1) * 31 // LED):
                        r, g, b_, a = led.get(xx, s * 31 + yy)
                        for c, v in enumerate((r, g, b_)): acc[c] += v * a / 255 + panel[c] * (1 - a / 255)
                        cnt += 1
                d = ((x + 0.5 - LED / 2) ** 2 + (y + 0.5 - LED / 2) ** 2) ** 0.5
                m = min(1.0, max(0.0, LED / 2 - d))       # round, soft edge
                i = (y * 2 * LED + s * LED + x) * 4
                leds[i:i + 4] = bytes([round(v / cnt) for v in acc] + [round(255 * m)])
    write_png(OUT / "nrk_leds.png", 2 * LED, LED, leds, alpha=True)

    # the red body and the dark frame around the panels (left edge of the skin, half size)
    body = list(bg.get(20, 300)[:3]); frame = list(bg.get(40, 300)[:3])
    # the logo, cut from the full-size background and scaled by sips
    l, t, w, h = LOGO_BOX
    logo = OUT / "nrk_logo.png"
    subprocess.run(["sips", "-c", str(h), str(w), "--cropOffset", str(t), str(l), str(SKIN / "background.png"), "--out", str(logo)],
                   check=True, capture_output=True)
    subprocess.run(["sips", "-z", str(LOGO[1]), str(LOGO[0]), str(logo)], check=True, capture_output=True)
    lg = Img.load(logo)                                # its red, for the box around it
    acc = [0, 0, 0]
    for y in range(LOGO[1]):
        for x in range(3):
            for c, v in enumerate(lg.get(x, y)[:3]): acc[c] += v
    logo_red = [round(c / (3 * LOGO[1])) for c in acc]
    return {"tile": TILE, "knob": KNOB, "led": LED, "hole": hole, "panel": panel, "body": body, "frame": frame, "logo": LOGO, "logo_red": logo_red,
            "beds": {key: k for k, key in enumerate(keys) if k}, "nbeds": len(keys),
            "files": ["nrk_beds.png", "nrk_knobs.png", "nrk_leds.png", "nrk_logo.png"],
            "sizes": {"nrk_beds.png": [W, TILE], "nrk_knobs.png": [KW, KH], "nrk_leds.png": [2 * LED, LED], "nrk_logo.png": LOGO}}


if __name__ == "__main__":
    import json, time
    t = time.time()
    lay = build()
    print(json.dumps(lay), "%.1fs" % (time.time() - t))
