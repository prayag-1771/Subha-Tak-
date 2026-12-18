# Turns the raw linear renders into what the page loads: one sRGB picture per light, a depth picture, and film.json
# with each shot's camera. Also grades a few finished stills for the rest of the site.
import json, os, sys, numpy as np
from PIL import Image, ImageFilter
HERE = os.path.dirname(os.path.abspath(__file__))
OUT = sys.argv[1]; DRAFT = len(sys.argv) > 2
rng = np.random.default_rng(1)
SHOTS = {
    'wide': dict(pos=[-1.02, 1.12, 4.55], look=[-0.72, 0.56, 0], fov=43),
    'floor': dict(pos=[-0.02, 0.2, 2.95], look=[-1.12, 0.23, 1.0], fov=35),
    'box': dict(pos=[-0.6, 0.74, 1.02], look=[-0.46, 0.645, 0.36], fov=27),
}
SIZE = {'wide': (1920, 1200), 'coal': (1920, 1200), 'floor': (1600, 900), 'box': (1600, 900)}
# how bright each light's picture may get before its highlights bend over, in linear units
TOP = {'heater': 3.2, 'moon': 1.6, 'tube': 0.42, 'alarm': 1.6, 'dawn': 5.0, 'lcd': 2.4}
def raw(tag, w, h):
    b = np.fromfile(f'{HERE}/out/{tag}.f16', np.float16); row = b.size // h
    return np.nan_to_num(b.reshape(h, row)[:, :w * 4].reshape(h, w, 4)[..., :3].astype(np.float32)).clip(0, 400)
def fireflies(a):
    # a lone pixel many times brighter than everything around it is noise, not light
    L = a.max(-1); m = np.asarray(Image.fromarray(L).filter(ImageFilter.MedianFilter(3)) if L.dtype == np.uint8 else Image.fromarray(np.sqrt(L).clip(0, 20) / 20 * 255).convert('L').filter(ImageFilter.MedianFilter(3)), np.float32)
    med = (m / 255 * 20) ** 2; k = np.where(L > med * 5 + 0.05, (med + 1e-4) / (L + 1e-6), 1)
    return a * k[..., None]
def bend(a, s):
    L = a.max(-1, keepdims=True); n = L / s
    k = np.where(n < .6, 1, (.6 + .4 * (1 - np.exp(-(n - .6) / .4))) / np.maximum(n, 1e-6))
    return a * k / s
def enc(x):
    x = np.clip(x, 0, 1); return np.where(x < .0031308, 12.92 * x, 1.055 * np.power(np.maximum(x, 1e-9), 1 / 2.4) - .055)
def save(x, path, q=90):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    v = enc(x) * 255 + rng.random(x.shape) - .5
    Image.fromarray(np.clip(v + .5, 0, 255).astype(np.uint8)).save(path, quality=q, method=6)
def layer(tag, name, w, h, dst, clean=True):
    a = raw(tag, w, h); a = fireflies(a) if clean else a; s = TOP[name]
    save(np.sqrt(np.clip(bend(a, s), 0, 1)), dst); return s
meta = json.load(open(f'{HERE}/film.json')) if os.path.exists(f'{HERE}/film.json') else {}
def shot(key, base, tags, depth):
    w, h = SIZE[key] if not DRAFT else (960, 540); S = SHOTS[base]
    p = np.array(S['pos'], float); f = np.array(S['look'], float) - p; f /= np.linalg.norm(f); r = np.cross(f, [0, 1, 0]); r /= np.linalg.norm(r); u = np.cross(r, f); ty = np.tan(np.radians(S['fov'] / 2))
    d = np.fromfile(f'{HERE}/out/{depth}.f32', np.float32).reshape(h, w, 4)[..., 0]; d = np.where(d <= 0, 14, d).clip(.2, 14)
    near = float(np.percentile(d, .05)); inv = (1 / 14, 1 / near)
    for v in ('', '-open'):
        src = depth.replace('-depth', f'{v}-depth')
        if not os.path.exists(f'{HERE}/out/{src}.f32'): continue
        e = np.fromfile(f'{HERE}/out/{src}.f32', np.float32).reshape(h, w, 4)[..., 0]; e = np.where(e <= 0, 14, e).clip(.2, 14)
        os.makedirs(f'{OUT}/{key}{v}', exist_ok=True)
        Image.fromarray((((1 / e - inv[0]) / (inv[1] - inv[0])).clip(0, 1) * 255 + .5).astype(np.uint8)).resize((w // 2, h // 2), Image.LANCZOS).save(f'{OUT}/{key}{v}/depth.webp', quality=96, method=6)
    L = {}
    for name, tag in tags.items():
        if not os.path.exists(f'{HERE}/out/{tag}.f16'): print('missing', tag); continue
        v, n = name.split('/') if '/' in name else ('', name)
        L[name] = layer(tag, n, w, h, f"{OUT}/{key}{'-' + v if v else ''}/{n}.webp", clean=n != 'lcd')
    meta[key] = dict(w=w, h=h, pos=p.tolist(), fwd=f.tolist(), right=r.tolist(), up=u.tolist(), tan=[ty * w / h, ty], inv=list(inv), layers=L)
if DRAFT:
    for n, d in (('cf', 2.2), ('cb', 1.0)): np.full((540, 960, 4), d, np.float32).tofile(f'{HERE}/out/{n}-depth.f32')
    shot('wide', 'wide', {'heater': 'b-heater', 'moon': 'c-moon', 'crack/moon': 'c-moon', 'tube': 'a-tube', 'alarm': 'c-alarm', 'dawn': 'c-dawn', 'open/dawn': 'cm-dawn'}, 'dt-depth')
    shot('floor', 'floor', {'heater': 'fl-heater', 'moon': 'fl-moon', 'alarm': 'fl-moon', 'dawn': 'cf-dawn', 'open/dawn': 'cf-dawn'}, 'cf-depth')
    shot('box', 'box', {'tube': 'cb-tube', 'lcd': 'cb-lcd', 'safe/lcd': 'cb-lcd', 'alarm': 'cb-alarm'}, 'cb-depth')
    shot('coal', 'wide', {'heater': 'q-heater', 'moon': 'q-moon', 'crack/moon': 'q-moon', 'tube': 'a-tube', 'alarm': 'c-alarm', 'dawn': 'c-dawn', 'open/dawn': 'cm-dawn'}, 'dt-depth')
else:
    shot('wide', 'wide', {'heater': 'wide-heater', 'moon': 'wide-moon', 'crack/moon': 'wide-crack-moon', 'tube': 'wide-tube', 'alarm': 'wide-alarm', 'dawn': 'wide-dawn', 'open/dawn': 'wide-open-dawn'}, 'wide-depth')
    for k, b, t, d in [
        ('floor', 'floor', {'heater': 'floor-heater', 'moon': 'floor-moon', 'alarm': 'floor-alarm', 'dawn': 'floor-dawn', 'open/dawn': 'floor-open-dawn'}, 'floor-depth'),
        ('box', 'box', {'tube': 'box-tube', 'lcd': 'box-lcd', 'safe/lcd': 'box-safe-lcd', 'danger/lcd': 'box-danger-lcd', 'alarm': 'box-alarm'}, 'box-depth'),
        ('coal', 'wide', {'heater': 'coal-heater', 'moon': 'coal-moon', 'crack/moon': 'coal-crack-moon', 'tube': 'coal-tube', 'alarm': 'coal-alarm', 'dawn': 'coal-dawn', 'open/dawn': 'coal-open-dawn'}, 'wide-depth'),
    ]:
        if os.path.exists(f'{HERE}/out/{d}.f32') and any(os.path.exists(f'{HERE}/out/{x}.f16') for x in t.values()): shot(k, b, t, d)
# ---- graded stills
def grade(parts, size):
    acc = 0
    for tag, k in parts: acc = acc + fireflies(raw(tag, *size)) * k
    L = acc.max(-1, keepdims=True); acc = acc * np.where(L > 4, (4 + 3 * (1 - np.exp(-(L - 4) / 3))) / np.maximum(L, 1e-6), 1)
    x = acc; return np.clip((x * (2.51 * x + .03)) / (x * (2.43 * x + .59) + .14), 0, 1)
def still(name, parts, size, crop=None, width=1600):
    if not all(os.path.exists(f'{HERE}/out/{t}.f16') for t, _ in parts): return print('skip', name)
    x = grade(parts, size); v = np.clip(enc(x) * 255 + rng.random(x.shape), 0, 255).astype(np.uint8); im = Image.fromarray(v)
    if crop: W, H = im.size; im = im.crop((int(crop[0] * W), int(crop[1] * H), int(crop[2] * W), int(crop[3] * H)))
    if im.width > width: im = im.resize((width, round(im.height * width / im.width)), Image.LANCZOS)
    im.save(f'{OUT}/{name}.webp', quality=86, method=6); print(name, im.size)
P = (960, 540)
if DRAFT:
    still('poster', [('b-heater', 3.1), ('c-moon', 2.2), ('a-tube', .2)], P, width=960)
    still('live', [('b-heater', 3.6), ('c-moon', 2.6), ('a-tube', .25)], P, (.2, 0, 1, 1))
    still('coal', [('q-heater', 6), ('q-moon', 2.6)], P, (.2, 0, 1, 1))
    still('box', [('cb-tube', .9), ('cb-lcd', 1)], P, (.2, 0, 1, 1))
    still('alarm', [('cb-tube', .12), ('cb-lcd', 1), ('cb-alarm', 1.1)], P, (.35, .1, 1, 1))
    still('window', [('wi-dawn', 1)], P)
    still('morning-floor', [('cf-dawn', 1.6)], P)
    still('razai', [('cm-dawn', 1.8)], P, (.72, .5, 1, .95))
else:
    W, C = (1920, 1200), (1600, 900)
    still('poster', [('wide-heater', 3.1), ('wide-moon', 2.2), ('wide-tube', .2)], W, width=960)
    still('live', [('wide-heater', 3.6), ('wide-moon', 2.6), ('wide-tube', .25)], W, (.18, .04, 1, .96))
    still('coal', [('coal-heater', 6), ('coal-moon', 2.6), ('coal-tube', .1)], W, (.18, .04, 1, .96))
    still('box', [('box-tube', .9), ('box-lcd', 1)], C, (.2, 0, 1, 1))
    still('alarm', [('box-tube', .12), ('box-lcd', 1), ('box-alarm', 1.1)], C, (.35, .1, 1, 1))
    still('window', [('window-open-dawn', 1)], C)
    still('morning-floor', [('floor-open-dawn', 1.6)], C)
    still('razai', [('razai-dawn', 1.3)], C)
json.dump(meta, open(f'{HERE}/film.json', 'w'), indent=1)
json.dump(meta, open(f'{OUT}/../../src/film.json', 'w'), indent=1)
