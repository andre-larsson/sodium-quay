#!/usr/bin/env python3
"""Draw the same placeholder HUD on a fitted mockup, then save an enlarged preview.

usage: add_hud.py <fitted.png> <out.png> <bracket-x> <bracket-y> <bracket-size> [scale]

The HUD is laid out on a 426x240 grid. A fitted image that is a whole multiple of that
size (852x480, 1278x720) gets the HUD enlarged by the same multiple, so the HUD covers
the same part of the screen in every mockup. The bracket is centred on (x, y), in units
of the 426x240 grid. The HUD is shapes only: score blocks, health bars, ammo ticks, a
targeting bracket and a crosshair. `scale` enlarges the result (default 3).
"""
import sys
from PIL import Image, ImageDraw

GRID_W, GRID_H = 426, 240
AMBER, LIME, WHITE, DARK = (255, 176, 58), (198, 244, 50), (236, 244, 246), (6, 14, 18)

src, out, bx, by, bs = sys.argv[1], sys.argv[2], int(sys.argv[3]), int(sys.argv[4]), int(sys.argv[5])
scale = int(sys.argv[6]) if len(sys.argv) > 6 else 3
im = Image.open(src).convert('RGB')
k = im.width // GRID_W
if k < 1 or im.size != (GRID_W * k, GRID_H * k):
    sys.exit(f"{src}: {im.width}x{im.height} is not a whole multiple of {GRID_W}x{GRID_H}")

hud = Image.new('RGBA', (GRID_W, GRID_H), (0, 0, 0, 0))
W, H = hud.size
d = ImageDraw.Draw(hud)

# score: six blocks, top left
for i in range(6):
    x = 10 + i * 9
    d.rectangle([x + 1, 11, x + 7, 22], fill=DARK)
    d.rectangle([x, 10, x + 6, 21], fill=WHITE)
# health: six slanted bars, top right
for i in range(6):
    x = W - 12 - (6 - i) * 11
    d.polygon([(x + 3, 12), (x + 11, 12), (x + 8, 17), (x, 17)], fill=DARK)
    d.polygon([(x + 3, 11), (x + 10, 11), (x + 7, 16), (x, 16)], fill=LIME)
# ammo: twelve ticks, bottom left
for i in range(12):
    x = 10 + i * 4
    d.rectangle([x + 1, H - 19, x + 2, H - 10], fill=DARK)
    d.rectangle([x, H - 20, x + 1, H - 11], fill=AMBER)
# targeting bracket: four corner marks
h, arm = bs // 2, max(3, bs // 4)
for sx in (-1, 1):
    for sy in (-1, 1):
        cx, cy = bx + sx * h, by + sy * h
        d.line([(cx, cy), (cx - sx * arm, cy)], fill=AMBER)
        d.line([(cx, cy), (cx, cy - sy * arm)], fill=AMBER)
# crosshair
for dx, dy in ((-4, 0), (4, 0), (0, -4), (0, 4)):
    d.line([(bx + dx // 2, by + dy // 2), (bx + dx, by + dy)], fill=WHITE)

if k > 1:
    hud = hud.resize(im.size, Image.NEAREST)
im.paste(hud, (0, 0), hud)
if scale > 1:
    im = im.resize((im.width * scale, im.height * scale), Image.NEAREST)
im.save(out)
print(out)
