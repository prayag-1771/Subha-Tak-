// The Subah Tak bedroom, modelled for path tracing. Units are metres, y is up, the back wall is z = 0.
import * as THREE from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'

const V = (x, y, z) => new THREE.Vector3(x, y, z)
const tl = new THREE.TextureLoader()
const load = (u) => new Promise((r, j) => tl.load(u, r, undefined, j))

// ---------------------------------------------------------------- textures
async function pbr(name, rx = 1, ry = 1, opts = {}) {
  const [d, n, r] = await Promise.all(['d', 'n', 'r'].map((k) => load(`/public/t/${name}/${k}.jpg`)))
  for (const t of [d, n, r]) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(rx, ry); t.anisotropy = 8 }
  d.colorSpace = THREE.SRGBColorSpace
  return new THREE.MeshPhysicalMaterial({ map: d, normalMap: n, roughnessMap: r, roughness: 1, metalness: 0, ...opts })
}
function canvasTex(w, h, draw, srgb = true) {
  const c = document.createElement('canvas'); c.width = w; c.height = h
  draw(c.getContext('2d'), w, h)
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping
  if (srgb) t.colorSpace = THREE.SRGBColorSpace
  return t
}
const rng = (s) => () => ((s = (s * 16807) % 2147483647) - 1) / 2147483646

// smooth value noise
const perm = (() => { const r = rng(7); return Array.from({ length: 4096 }, () => r()) })()
const hash = (x, y) => perm[((x * 73856093) ^ (y * 19349663)) & 4095]
function noise(x, y) {
  const xi = Math.floor(x), yi = Math.floor(y), xf = x - xi, yf = y - yi
  const u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf)
  return (hash(xi, yi) * (1 - u) + hash(xi + 1, yi) * u) * (1 - v) + (hash(xi, yi + 1) * (1 - u) + hash(xi + 1, yi + 1) * u) * v
}

// ---------------------------------------------------------------- cloth
const smin = (a, b, k) => { const h = Math.max(k - Math.abs(a - b), 0) / k; return Math.min(a, b) - h * h * k * 0.25 }
const ell = (p, c, r) => { const x = (p[0] - c[0]) / r[0], y = (p[1] - c[1]) / r[1], z = (p[2] - c[2]) / r[2]; const k = Math.hypot(x, y, z); return (k - 1) * Math.min(...r) }
function caps(p, a, b, r) {
  const pa = [p[0] - a[0], p[1] - a[1], p[2] - a[2]], ba = [b[0] - a[0], b[1] - a[1], b[2] - a[2]]
  const h = Math.max(0, Math.min(1, (pa[0] * ba[0] + pa[1] * ba[1] + pa[2] * ba[2]) / (ba[0] ** 2 + ba[1] ** 2 + ba[2] ** 2)))
  return Math.hypot(pa[0] - ba[0] * h, pa[1] - ba[1] * h, pa[2] - ba[2] * h) - r
}
function rbox(p, c, b, r) {
  const x = Math.abs(p[0] - c[0]) - b[0] + r, y = Math.abs(p[1] - c[1]) - b[1] + r, z = Math.abs(p[2] - c[2]) - b[2] + r
  return Math.hypot(Math.max(x, 0), Math.max(y, 0), Math.max(z, 0)) + Math.min(Math.max(x, y, z), 0) - r
}

export const BED = { x0: 0.05, x1: 1.68, z0: 0.12, z1: 2.08, top: 0.5 }

/** Distance to the bed and whoever is in it. */
function bedField(sleepers) {
  const { x0, x1, z0, z1, top } = BED
  const T = top
  const people = sleepers
    ? [
        { x: 0.35, s: 1, side: 0.03, knee: -0.07 },
        { x: 0.86, s: 0.74, side: 0, knee: 0.04 },
        { x: 1.36, s: 0.98, side: -0.02, knee: 0.07 },
      ]
    : []
  return (p) => {
    let d = rbox(p, [(x0 + x1) / 2, T - 0.1, (z0 + z1) / 2], [(x1 - x0) / 2, 0.1, (z1 - z0) / 2], 0.05)
    for (const { x, s, side, knee } of people) {
      const z = (v) => 0.36 + (v - 0.36) * s
      let b = ell(p, [x, T + 0.1 * s, 0.4], [0.105, 0.115 * (0.6 + 0.4 * s), 0.13])
      b = smin(b, ell(p, [x + side, T + 0.11 * s, z(0.78)], [0.2 * s, 0.205 * s, 0.3 * s]), 0.12)
      b = smin(b, ell(p, [x - side * 0.6, T + 0.1 * s, z(1.14)], [0.175 * s, 0.18 * s, 0.24 * s]), 0.12)
      b = smin(b, caps(p, [x - 0.06, T + 0.07, z(1.2)], [x + knee, T + 0.1 * s, z(1.52)], 0.085 * s), 0.1)
      b = smin(b, caps(p, [x + knee, T + 0.1 * s, z(1.52)], [x - 0.05, T + 0.06, z(1.86)], 0.07 * s), 0.08)
      b = smin(b, caps(p, [x - 0.05, T + 0.06, z(1.86)], [x - 0.04, T + 0.17 * s, z(1.9)], 0.05 * s), 0.06)
      d = smin(d, b, 0.07)
    }
    return d
  }
}

function drape({ field, x0, x1, z0, z1, n = 120, m = 124, y = 1.0, steps = 560, slack = 0.93, thick = 0.018, pull }) {
  const N = n * m
  const p = new Float64Array(N * 3), q = new Float64Array(N * 3)
  const rx = (x1 - x0) / (n - 1) / slack, rz = (z1 - z0) / (m - 1) / slack
  for (let j = 0; j < m; j++) for (let i = 0; i < n; i++) {
    const k = (j * n + i) * 3
    p[k] = x0 + ((x1 - x0) * i) / (n - 1); p[k + 2] = z0 + ((z1 - z0) * j) / (m - 1)
    p[k + 1] = y + 0.02 * noise(i * 0.13, j * 0.13) + 0.012 * noise(i * 0.4 + 9, j * 0.4)
    q[k] = p[k]; q[k + 1] = p[k + 1]; q[k + 2] = p[k + 2]
  }
  const C = []
  const add = (a, b, l, s) => C.push([a * 3, b * 3, l, s])
  const D = Math.hypot(rx, rz)
  for (let j = 0; j < m; j++) for (let i = 0; i < n; i++) {
    const k = j * n + i
    if (i + 1 < n) add(k, k + 1, rx, 1)
    if (j + 1 < m) add(k, k + n, rz, 1)
    if (i + 1 < n && j + 1 < m) { add(k, k + n + 1, D, 0.35); add(k + 1, k + n, D, 0.35) }
    if (i + 3 < n) add(k, k + 3, rx * 3, 0.16)
    if (j + 3 < m) add(k, k + 3 * n, rz * 3, 0.16)
  }
  const P = [0, 0, 0]
  for (let s = 0; s < steps; s++) {
    const g = -9.8 / 3600, damp = 0.975
    for (let k = 0; k < N * 3; k += 3) for (let a = 0; a < 3; a++) {
      const v = (p[k + a] - q[k + a]) * damp
      q[k + a] = p[k + a]; p[k + a] += v + (a === 1 ? g : 0)
    }
    for (let j = 0; j < m; j++) for (let i = 0; i < n; i++) {
      const k = (j * n + i) * 3
      if (p[k + 1] < BED.top - 0.04) continue
      const hx = x0 + ((x1 - x0) * i) / (n - 1), hz = z0 + ((z1 - z0) * j) / (m - 1)
      p[k] += (hx - p[k]) * 0.03; p[k + 2] += (hz - p[k + 2]) * 0.03
    }
    for (let it = 0; it < 7; it++) {
      for (const [a, b, l, w] of C) {
        const dx = p[b] - p[a], dy = p[b + 1] - p[a + 1], dz = p[b + 2] - p[a + 2]
        const d = Math.hypot(dx, dy, dz) || 1e-9, f = ((d - l) / d) * 0.5 * w
        p[a] += dx * f; p[a + 1] += dy * f; p[a + 2] += dz * f; p[b] -= dx * f; p[b + 1] -= dy * f; p[b + 2] -= dz * f
      }
      if (it % 3 !== 2 && it !== 6) continue
      for (let k = 0; k < N * 3; k += 3) {
        P[0] = p[k]; P[1] = p[k + 1]; P[2] = p[k + 2]
        if (P[1] < 0.012) { p[k + 1] = 0.012; p[k] = q[k]; p[k + 2] = q[k + 2] }
        const d = field(P) - thick
        if (d < 0) {
          const e = 0.004
          const gx = field([P[0] + e, P[1], P[2]]) - thick - d, gy = field([P[0], P[1] + e, P[2]]) - thick - d, gz = field([P[0], P[1], P[2] + e]) - thick - d
          const l = Math.hypot(gx, gy, gz) || 1
          p[k] -= (gx / l) * d; p[k + 1] -= (gy / l) * d; p[k + 2] -= (gz / l) * d
          // friction
          for (let a = 0; a < 3; a++) q[k + a] += (p[k + a] - q[k + a]) * 0.55
        }
      }
    }
  }
  return { p, n, m }
}

/** Catmull-Rom upsample, quilt it, and close it into a soft slab. */
function quiltGeometry({ p, n, m }, { up = 3, cell = 0.115, puff = 0.016, thick = 0.02, w, l }) {
  const U = (n - 1) * up + 1, W = (m - 1) * up + 1
  const at = (i, j, a) => p[(Math.max(0, Math.min(m - 1, j)) * n + Math.max(0, Math.min(n - 1, i))) * 3 + a]
  const cr = (a, b, c, d, t) => 0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t * t * t)
  const pos = new Float32Array(U * W * 3)
  for (let J = 0; J < W; J++) for (let I = 0; I < U; I++) {
    const fi = I / up, fj = J / up, i = Math.min(n - 2, Math.floor(fi)), j = Math.min(m - 2, Math.floor(fj)), u = fi - i, v = fj - j
    for (let a = 0; a < 3; a++) {
      const r = [-1, 0, 1, 2].map((o) => cr(at(i - 1, j + o, a), at(i, j + o, a), at(i + 1, j + o, a), at(i + 2, j + o, a), u))
      pos[(J * U + I) * 3 + a] = cr(r[0], r[1], r[2], r[3], v)
    }
  }
  const nor = (arr) => {
    const out = new Float32Array(U * W * 3)
    for (let J = 0; J < W; J++) for (let I = 0; I < U; I++) {
      const g = (i, j, a) => arr[(Math.max(0, Math.min(W - 1, j)) * U + Math.max(0, Math.min(U - 1, i))) * 3 + a]
      const ax = g(I + 1, J, 0) - g(I - 1, J, 0), ay = g(I + 1, J, 1) - g(I - 1, J, 1), az = g(I + 1, J, 2) - g(I - 1, J, 2)
      const bx = g(I, J + 1, 0) - g(I, J - 1, 0), by = g(I, J + 1, 1) - g(I, J - 1, 1), bz = g(I, J + 1, 2) - g(I, J - 1, 2)
      let x = by * az - bz * ay, y = bz * ax - bx * az, z = bx * ay - by * ax
      const L = Math.hypot(x, y, z) || 1
      out[(J * U + I) * 3] = x / L; out[(J * U + I) * 3 + 1] = y / L; out[(J * U + I) * 3 + 2] = z / L
    }
    return out
  }
  const n0 = nor(pos)
  const top = new Float32Array(U * W * 3), bot = new Float32Array(U * W * 3)
  for (let J = 0; J < W; J++) for (let I = 0; I < U; I++) {
    const k = J * U + I, x = (I / (U - 1)) * w, z = (J / (W - 1)) * l
    const s = Math.pow(Math.abs(Math.sin((Math.PI * (x + z)) / (cell * 1.414)) * Math.sin((Math.PI * (x - z)) / (cell * 1.414))), 0.42)
    const edge = Math.min(1, Math.min(I, U - 1 - I, J, W - 1 - J) / 5)
    const h = puff * s * (0.85 + 0.3 * noise(x * 9, z * 9)) + 0.0022 * noise(x * 60, z * 60)
    for (let a = 0; a < 3; a++) {
      top[k * 3 + a] = pos[k * 3 + a] + n0[k * 3 + a] * (h * edge + thick * 0.5 * Math.sqrt(edge))
      bot[k * 3 + a] = pos[k * 3 + a] - n0[k * 3 + a] * thick * 0.5 * Math.sqrt(edge)
    }
  }
  const sheet = (arr, flip) => {
    const g = new THREE.BufferGeometry(), uv = new Float32Array(U * W * 2), ix = new Uint32Array((U - 1) * (W - 1) * 6)
    for (let J = 0; J < W; J++) for (let I = 0; I < U; I++) { uv[(J * U + I) * 2] = I / (U - 1); uv[(J * U + I) * 2 + 1] = 1 - J / (W - 1) }
    let t = 0
    for (let J = 0; J < W - 1; J++) for (let I = 0; I < U - 1; I++) {
      const a = J * U + I, b = a + 1, c = a + U, d = c + 1
      if (flip) { ix[t++] = a; ix[t++] = b; ix[t++] = c; ix[t++] = b; ix[t++] = d; ix[t++] = c } else { ix[t++] = a; ix[t++] = c; ix[t++] = b; ix[t++] = b; ix[t++] = c; ix[t++] = d }
    }
    g.setAttribute('position', new THREE.BufferAttribute(arr, 3)); g.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); g.setIndex(new THREE.BufferAttribute(ix, 1)); g.computeVertexNormals()
    return g
  }
  return [sheet(top, false), sheet(bot, true)]
}

/** A hand block-printed razai: madder ground, small flowers in a half-drop repeat, indigo border. */
function razaiPrint() {
  return canvasTex(2048, 2048, (g, w, h) => {
    g.fillStyle = '#7d1420'; g.fillRect(0, 0, w, h)
    const r = rng(3)
    const flower = (x, y, s, petal, heart) => {
      g.save(); g.translate(x + (r() - 0.5) * 2, y + (r() - 0.5) * 2); g.rotate((r() - 0.5) * 0.12)
      g.strokeStyle = '#c98a3c'; g.lineWidth = s * 0.07; g.beginPath(); g.moveTo(0, s * 0.3); g.quadraticCurveTo(s * 0.12, s * 0.75, 0, s * 1.15); g.stroke()
      g.fillStyle = '#4f6b4a'; for (const d of [-1, 1]) { g.beginPath(); g.ellipse(d * s * 0.24, s * 0.82, s * 0.24, s * 0.09, d * -0.7, 0, 7); g.fill() }
      g.fillStyle = petal; for (let i = 0; i < 6; i++) { g.save(); g.rotate((i * Math.PI) / 3); g.beginPath(); g.ellipse(0, -s * 0.3, s * 0.145, s * 0.25, 0, 0, 7); g.fill(); g.restore() }
      g.fillStyle = heart; g.beginPath(); g.arc(0, 0, s * 0.14, 0, 7); g.fill(); g.restore()
    }
    const step = 128
    for (let j = 0; j * step * 0.5 < h + step; j++) for (let i = -1; i * step < w + step; i++) flower(i * step + (j % 2 ? step / 2 : 0), j * step * 0.5, 30, '#f0d9b4', '#d98a2b')
    const b = 190
    const band = (x, y, W, H) => { g.fillStyle = '#1d2547'; g.fillRect(x, y, W, H) }
    band(0, 0, w, b); band(0, h - b, w, b); band(0, 0, b, h); band(w - b, 0, b, h)
    g.strokeStyle = '#d98a2b'; g.lineWidth = 9; g.strokeRect(b, b, w - 2 * b, h - 2 * b); g.lineWidth = 4; g.strokeRect(b + 18, b + 18, w - 2 * b - 36, h - 2 * b - 36); g.strokeRect(26, 26, w - 52, h - 52)
    for (let x = b / 2; x < w; x += 96) { flower(x, b / 2 - 16, 38, '#e9b24d', '#b3262f'); flower(x, h - b / 2 - 16, 38, '#e9b24d', '#b3262f') }
    for (let y = b * 1.5; y < h - b; y += 96) { flower(b / 2, y, 38, '#e9b24d', '#b3262f'); flower(w - b / 2, y, 38, '#e9b24d', '#b3262f') }
    // fading from years of sun
    const im = g.getImageData(0, 0, w, h), d = im.data
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const k = (y * w + x) * 4, f = 0.86 + 0.2 * noise(x / 190, y / 190) + 0.07 * (noise(x / 3, y / 3) - 0.5); d[k] *= f; d[k + 1] *= f; d[k + 2] *= f }
    g.putImageData(im, 0, 0)
  })
}

// ---------------------------------------------------------------- pieces
function pillowGeometry(w, d, h, seed) {
  const n = 90, g = new THREE.BufferGeometry(), pos = [], uv = [], ix = []
  for (const s of [1, -1]) for (let j = 0; j <= n; j++) for (let i = 0; i <= n; i++) {
    const u = (i / n) * 2 - 1, v = (j / n) * 2 - 1
    const prof = Math.pow(Math.max(0, (1 - Math.pow(Math.abs(u), 3.2)) * (1 - Math.pow(Math.abs(v), 3.2))), 0.46)
    const pinch = 1 - 0.07 * (1 - Math.abs(u * v)) * Math.pow(Math.max(Math.abs(u), Math.abs(v)), 4)
    const wr = (noise(i * 0.11 + seed, j * 0.35 + seed) - 0.5) * 0.05 * (1 - prof * 0.4) + (noise(i * 0.05, j * 0.05 + seed) - 0.5) * 0.12
    pos.push(u * w * 0.5 * pinch, s * prof * h * 0.5 * (1 + wr * 2) + (s > 0 ? -0.016 * Math.exp(-((u * u) / 0.2 + (v * v) / 0.3)) * 1.4 : 0), v * d * 0.5 * pinch)
    uv.push(i / n, j / n)
  }
  const S = (n + 1) * (n + 1)
  for (let s = 0; s < 2; s++) for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const a = s * S + j * (n + 1) + i, b = a + 1, c = a + n + 1, d2 = c + 1
    if (s === 0) ix.push(a, c, b, b, c, d2); else ix.push(a, b, c, b, d2, c)
  }
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(ix); g.computeVertexNormals()
  return g
}

function curtainGeometry(x0, x1, yTop, yBot, folds, seed, sway = 0) {
  const nx = 220, ny = 90, pos = [], uv = [], ix = []
  for (let j = 0; j <= ny; j++) for (let i = 0; i <= nx; i++) {
    const u = i / nx, v = j / ny
    const ph = u * folds * Math.PI * 2 + 1.3 * noise(u * 5 + seed, v * 1.4) + seed
    const a = 0.028 + 0.02 * v + 0.012 * noise(u * 7, v * 3 + seed)
    const flare = 1 + 0.1 * v * v
    const mid = (x0 + x1) / 2
    pos.push(mid + (x0 + (x1 - x0) * u - mid) * flare + 0.012 * Math.cos(ph) + sway * v * v * 0.4, yTop + (yBot - yTop) * v + 0.006 * Math.sin(ph * 0.5), a * Math.sin(ph) + sway * v * v)
    uv.push(u * (x1 - x0) * 2.4 * 3, v * (yTop - yBot) * 3)
  }
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) { const a = j * (nx + 1) + i, b = a + 1, c = a + nx + 1, d = c + 1; ix.push(a, c, b, b, c, d) }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(ix); g.computeVertexNormals()
  return g
}

/** One hawai chappal: foam sole in two layers and a rubber thong strap. */
function chappal(len, left, top, strap) {
  const k = len / 0.27, grp = new THREE.Group()
  const s = new THREE.Shape(); const m = left ? -1 : 1
  s.moveTo(0.0 * m, 0.135); s.bezierCurveTo(0.036 * m, 0.137, 0.05 * m, 0.1, 0.047 * m, 0.06); s.bezierCurveTo(0.045 * m, 0.02, 0.034 * m, -0.02, 0.036 * m, -0.07)
  s.bezierCurveTo(0.037 * m, -0.115, 0.02 * m, -0.135, -0.002 * m, -0.135); s.bezierCurveTo(-0.026 * m, -0.135, -0.037 * m, -0.11, -0.035 * m, -0.07); s.bezierCurveTo(-0.033 * m, -0.02, -0.046 * m, 0.02, -0.047 * m, 0.065); s.bezierCurveTo(-0.048 * m, 0.11, -0.03 * m, 0.134, 0, 0.135)
  const ex = (d) => new THREE.ExtrudeGeometry(s, { depth: d, bevelEnabled: true, bevelSize: 0.0025, bevelThickness: 0.0025, bevelSegments: 3, curveSegments: 28 }).rotateX(-Math.PI / 2)
  const sole = new THREE.Mesh(ex(0.007), new THREE.MeshPhysicalMaterial({ color: strap, roughness: 0.75 })); sole.position.y = 0.003
  const foot = new THREE.Mesh(ex(0.006), new THREE.MeshPhysicalMaterial({ color: top, roughness: 0.82 })); foot.position.y = 0.0145
  const y = 0.0225
  const mk = (side) => new THREE.TubeGeometry(new THREE.CatmullRomCurve3([V(0.002 * m, y, -0.088), V(0.004 * m, y + 0.02, -0.074), V(side * 0.024, y + 0.036, -0.035), V(side * 0.041, y + 0.022, 0.012), V(side * 0.043, y - 0.004, 0.034)]), 40, 0.0052, 10).scale(1, 1, 1)
  const st = new THREE.Mesh(mergeGeometries([mk(1), mk(-1)]), new THREE.MeshPhysicalMaterial({ color: strap, roughness: 0.42, clearcoat: 0.25 }))
  grp.add(sole, foot, st); grp.scale.setScalar(k)
  return grp
}

const box = (w, h, d, r = 0.004, s = 3) => new RoundedBoxGeometry(w, h, d, s, r)
const lathe = (pts, seg = 72) => new THREE.LatheGeometry(pts.map(([x, y]) => new THREE.Vector2(x, y)), seg)

export async function buildRoom({ window: win = 'shut', sleepers = true, heaterOn = true, kind = 'gas', screen = ['KHIDKI KHOLIYE', '12:20 AM'], log = () => {} } = {}) {
  const S = new THREE.Scene()
  const add = (geo, mat, x = 0, y = 0, z = 0, ry = 0) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.rotation.y = ry; S.add(m); return m }

  const X0 = -2.15, X1 = 1.86, Z1 = 4.75, H = 2.75
  const W = { x0: 0.26, x1: 1.36, y0: 1.02, y1: 2.0 } // window opening

  // ---- walls: a two-tone painted room, darker oil paint to waist height
  const DADO = 1.02
  const wallUp = await pbr('blue_plaster_wall', 1, 1, { color: new THREE.Color(2.6, 1.75, 1.35) })
  const wallLow = await pbr('blue_plaster_wall', 1, 1, { color: new THREE.Color(1.15, 1.05, 0.95), roughness: 0.6 })
  const wallUV = (g, w, h, ox = 0, oy = 0) => { const u = g.attributes.uv; for (let i = 0; i < u.count; i++) u.setXY(i, (u.getX(i) * w + ox) / 2.2, (u.getY(i) * h + oy) / 2.2); return g }
  const back = (x0, x1, y0, y1, mat) => { const w = x1 - x0, h = y1 - y0; if (w > 0 && h > 0) add(wallUV(new THREE.PlaneGeometry(w, h), w, h, x0, y0), mat, (x0 + x1) / 2, (y0 + y1) / 2, 0) }
  back(X0, X1, 0, DADO, wallLow); back(X0, X1, DADO, W.y0, wallUp); back(X0, W.x0, W.y0, W.y1, wallUp); back(W.x1, X1, W.y0, W.y1, wallUp); back(X0, X1, W.y1, H, wallUp)
  const side = (x, ry) => { for (const [y0, y1, m] of [[0, DADO, wallLow], [DADO, H, wallUp]]) add(wallUV(new THREE.PlaneGeometry(Z1, y1 - y0), Z1, y1 - y0, 0.7, y0), m, x, (y0 + y1) / 2, Z1 / 2, ry) }
  side(X0, Math.PI / 2); side(X1, -Math.PI / 2)
  add(wallUV(new THREE.PlaneGeometry(X1 - X0, H), X1 - X0, H), wallUp, (X0 + X1) / 2, H / 2, Z1, Math.PI)
  const line = new THREE.MeshPhysicalMaterial({ color: '#7a2f2a', roughness: 0.55 })
  add(box(X1 - X0, 0.016, 0.004, 0.001, 1), line, (X0 + X1) / 2, DADO, 0.001)
  add(box(0.004, 0.016, Z1, 0.001, 1), line, X0 + 0.001, DADO, Z1 / 2); add(box(0.004, 0.016, Z1, 0.001, 1), line, X1 - 0.001, DADO, Z1 / 2)
  const ceil = add(new THREE.PlaneGeometry(X1 - X0, Z1), new THREE.MeshPhysicalMaterial({ color: '#d8d6cf', roughness: 0.95 }), (X0 + X1) / 2, H, Z1 / 2); ceil.rotation.x = Math.PI / 2
  // reveal of the window
  const rev = new THREE.MeshPhysicalMaterial({ color: '#a9c6c9', roughness: 0.9 }), wd = 0.22
  add(new THREE.BoxGeometry(W.x1 - W.x0, 0.02, wd), rev, (W.x0 + W.x1) / 2, W.y0 - 0.01, -wd / 2); add(new THREE.BoxGeometry(W.x1 - W.x0, 0.02, wd), rev, (W.x0 + W.x1) / 2, W.y1 + 0.01, -wd / 2)
  add(new THREE.BoxGeometry(0.02, W.y1 - W.y0 + 0.04, wd), rev, W.x0 - 0.01, (W.y0 + W.y1) / 2, -wd / 2); add(new THREE.BoxGeometry(0.02, W.y1 - W.y0 + 0.04, wd), rev, W.x1 + 0.01, (W.y0 + W.y1) / 2, -wd / 2)

  // ---- floor
  const fl = await pbr('floor_tiles_06', (X1 - X0) / 1.9, Z1 / 1.9, { color: new THREE.Color(1.5, 1.42, 1.35), roughness: 0.6, clearcoat: 0.4, clearcoatRoughness: 0.26 })
  const floor = add(new THREE.PlaneGeometry(X1 - X0, Z1), fl, (X0 + X1) / 2, 0, Z1 / 2); floor.rotation.x = -Math.PI / 2
  const skirt = new THREE.MeshPhysicalMaterial({ color: '#4a2d26', roughness: 0.6 })
  add(box(X1 - X0, 0.09, 0.014, 0.003), skirt, (X0 + X1) / 2, 0.045, 0.007); add(box(0.014, 0.09, Z1, 0.003), skirt, X0 + 0.007, 0.045, Z1 / 2); add(box(0.014, 0.09, Z1, 0.003), skirt, X1 - 0.007, 0.045, Z1 / 2)

  // ---- window: wooden frame, iron bars, two glazed shutters that open outwards
  const teal = new THREE.MeshPhysicalMaterial({ color: '#1f4a4c', roughness: 0.5, clearcoat: 0.2 })
  const iron = new THREE.MeshPhysicalMaterial({ color: '#23262a', roughness: 0.55, metalness: 0.6 })
  const fw = 0.05, cx = (W.x0 + W.x1) / 2, cy = (W.y0 + W.y1) / 2, ww = W.x1 - W.x0, wh = W.y1 - W.y0
  for (const x of [W.x0 + fw / 2, W.x1 - fw / 2]) add(box(fw, wh, 0.07), teal, x, cy, -0.06)
  for (const y of [W.y0 + fw / 2, W.y1 - fw / 2]) add(box(ww, fw, 0.07), teal, cx, y, -0.06)
  for (let i = 1; i < 9; i++) add(new THREE.CylinderGeometry(0.0065, 0.0065, wh, 14), iron, W.x0 + (ww * i) / 9, cy, -0.045)
  for (const f of [0.34, 0.68]) add(box(ww, 0.02, 0.005, 0.001, 1), iron, cx, W.y0 + wh * f, -0.045)
  const glass = new THREE.MeshPhysicalMaterial({ color: '#ffffff', roughness: 0.02, transparent: true, opacity: 0.06, side: THREE.DoubleSide })
  const sash = (left, angle) => {
    const g = new THREE.Group(), w = ww / 2 - fw, h = wh - 2 * fw, t = 0.045, s = left ? 1 : -1
    const part = (geo, m, x, y) => { const q = new THREE.Mesh(geo, m); q.position.set(x * s, y, 0); g.add(q) }
    part(box(t, h, 0.03), teal, t / 2, 0); part(box(t, h, 0.03), teal, w - t / 2, 0)
    for (const y of [-h / 2 + t / 2, 0, h / 2 - t / 2]) part(box(w, t * 0.8, 0.03), teal, w / 2, y)
    part(new THREE.PlaneGeometry(w - t, h - t), glass, w / 2, 0)
    g.position.set(left ? W.x0 + fw : W.x1 - fw, cy, -0.1); g.rotation.y = angle * s; S.add(g)
  }
  sash(true, win === 'shut' ? 0 : win === 'crack' ? 0.5 : 1.35); sash(false, win === 'shut' ? 0 : win === 'crack' ? 0.08 : 1.2)
  const sill = add(box(ww + 0.14, 0.035, 0.12), teal, cx, W.y0 - 0.018, 0.04)
  sill.castShadow = true

  // ---- curtains
  const cm = await pbr('waffle_pique_cotton', 1, 1, { color: '#e8b264', side: THREE.DoubleSide, sheen: 0.5, sheenRoughness: 0.6, sheenColor: new THREE.Color('#e6a84a') })
  const sway = win === 'open' ? 0.2 : 0
  add(curtainGeometry(W.x0 - 0.24, W.x0 + 0.05, W.y1 + 0.13, 0.98, 5, 1.2, sway), cm, 0, 0, 0.075); add(curtainGeometry(W.x1 - 0.05, W.x1 + 0.25, W.y1 + 0.13, 0.98, 5, 4.1, sway * 0.7), cm, 0, 0, 0.075)
  const brass = new THREE.MeshPhysicalMaterial({ color: '#a37b3a', roughness: 0.35, metalness: 1 })
  const rod = add(new THREE.CylinderGeometry(0.011, 0.011, ww + 0.66, 20), brass, cx, W.y1 + 0.145, 0.075); rod.rotation.z = Math.PI / 2
  for (const x of [cx - ww / 2 - 0.34, cx + ww / 2 + 0.34]) add(new THREE.SphereGeometry(0.02, 24, 16), brass, x, W.y1 + 0.145, 0.075)

  // ---- bed: a low wooden takht, mattress, pillows, razai
  const wood = await pbr('wood_table_worn', 1, 1, { color: '#b98a66' })
  const { x0, x1, z0, z1, top } = BED, bw = x1 - x0, bl = z1 - z0, bx = (x0 + x1) / 2, bz = (z0 + z1) / 2
  add(box(bw + 0.05, 0.11, bl + 0.04, 0.01), wood, bx, 0.255, bz)
  for (const x of [x0 + 0.05, x1 - 0.05]) for (const z of [z0 + 0.06, z1 - 0.04]) add(box(0.085, 0.3, 0.085, 0.012), wood, x, 0.15, z)
  add(box(bw + 0.07, 0.62, 0.045, 0.012), wood, bx, 0.5, 0.075); add(box(bw + 0.13, 0.05, 0.07, 0.014), wood, bx, 0.83, 0.08)
  const ticking = canvasTex(1024, 256, (g, w, h) => { g.fillStyle = '#e8dfcc'; g.fillRect(0, 0, w, h); for (let x = 0; x < w; x += 32) { g.fillStyle = '#2f4a78'; g.fillRect(x, 0, 7, h); g.fillRect(x + 12, 0, 2, h) } })
  ticking.repeat.set(3, 1)
  const mm = new THREE.MeshPhysicalMaterial({ map: ticking, roughness: 0.95 })
  add(box(bw, 0.19, bl, 0.05, 8), mm, bx, top - 0.095, bz)
  const linen = await pbr('rough_linen', 2, 1.4, { color: '#ffffff' }); linen.map = null; linen.color = new THREE.Color('#d8cfc0')
  for (const [x, s, r] of [[0.36, 1, 0.06], [0.84, 2, -0.05], [1.31, 3, 0.04]]) { const p = add(pillowGeometry(0.46, 0.34, 0.135, s * 11), linen, x, top + 0.055, 0.32, r); p.rotation.x = 0.16 }

  log('draping the razai')
  const field = bedField(sleepers)
  const qw = 2.05, ql = 2.06
  const ck = sleepers ? 'cloth-night-3' : 'cloth-morning-2'
  const hit = await fetch(`/out/${ck}`)
  const cloth = hit.ok ? { p: new Float32Array(await hit.arrayBuffer()), n: 120, m: 124 } : sleepers
    ? drape({ field, x0: bx - qw / 2 + 0.02, x1: bx + qw / 2 + 0.02, z0: 0.3, z1: 0.3 + ql, y: top + 0.36 })
    : drape({ field, x0: bx - qw * 0.42, x1: bx + qw * 0.5, z0: 1.02, z1: 0.96 + ql * 0.62, y: top + 0.12, slack: 0.76, steps: 520 })
  if (!hit.ok) await fetch(`http://127.0.0.1:5198/${ck}`, { method: 'POST', body: new Float32Array(cloth.p) })
  const [qTop, qBot] = quiltGeometry(cloth, { w: qw, l: ql })
  const jac = await load('/public/t/quatrefoil_jacquard_fabric/n.jpg'); jac.wrapS = jac.wrapT = THREE.RepeatWrapping; jac.repeat.set(7, 7)
  const print = new THREE.MeshPhysicalMaterial({ map: razaiPrint(), normalMap: jac, normalScale: new THREE.Vector2(0.7, 0.7), roughness: 0.88, sheen: 0.35, sheenRoughness: 0.5, sheenColor: new THREE.Color('#c05040'), side: THREE.DoubleSide })
  const lining = new THREE.MeshPhysicalMaterial({ color: '#c98a3c', roughness: 0.95, side: THREE.DoubleSide, normalMap: jac })
  add(qTop, print); add(qBot, lining)

  // ---- models
  const gl = new GLTFLoader()
  const model = async (name, h, x, y, z, ry, axis = 'y') => {
    const g = (await gl.loadAsync(`/public/m/${name}/${name}.gltf`)).scene; g.updateMatrixWorld(true)
    let b = new THREE.Box3().setFromObject(g); const s = h / (b.max[axis] - b.min[axis]); g.scale.setScalar(s); g.rotation.y = ry; g.updateMatrixWorld(true); b = new THREE.Box3().setFromObject(g)
    g.position.set(x - (b.min.x + b.max.x) / 2, y - b.min.y, z - (b.min.z + b.max.z) / 2); S.add(g); g.updateMatrixWorld(true)
    return { g, b: new THREE.Box3().setFromObject(g) }
  }
  const ns = await model('painted_wooden_nightstand', 0.56, -0.29, 0, 0.3, 0)
  log(`nightstand ${JSON.stringify(ns.b.getSize(V(0, 0, 0)).toArray().map((v) => +v.toFixed(2)))}`)
  await model('wooden_stool_01', 0.44, -1.78, 0, 0.45, 0.4)
  await model('metal_jug', 0.34, -1.78, 0.435, 0.45, 0.9)
  const cases = await model('vintage_suitcase', 0.36, -1.35, 0, 0.2, 0)
  log(`case ${JSON.stringify(cases.b.getSize(V(0, 0, 0)).toArray().map((v) => +v.toFixed(2)))}`)

  // ---- the Subah Tak box, an old phone and a steel glass on the nightstand
  const dy = ns.b.max.y
  const dev = new THREE.Group(); dev.position.set(-0.36, dy, 0.36); dev.rotation.y = -0.12; S.add(dev)
  const abs = new THREE.MeshPhysicalMaterial({ color: '#d9d4c6', roughness: 0.55, clearcoat: 0.15 })
  const dm = (g, m, x, y, z) => { const q = new THREE.Mesh(g, m); q.position.set(x, y, z); dev.add(q); return q }
  dm(box(0.17, 0.095, 0.065, 0.009, 5), abs, 0, 0.0475, 0)
  dm(box(0.112, 0.042, 0.004, 0.002), new THREE.MeshPhysicalMaterial({ color: '#0c120c', roughness: 0.3 }), -0.014, 0.058, 0.0325)
  const lcd = canvasTex(512, 192, (g, w, h) => { g.fillStyle = '#4fae2f'; g.fillRect(0, 0, w, h); g.fillStyle = '#0c2a08'; g.font = 'bold 62px "Consolas", monospace'; g.font = 'bold 54px "Consolas", monospace'; g.fillText(screen[0], 40, 82); g.fillText(screen[1], 40, 150) })
  const lcdMat = new THREE.MeshStandardMaterial({ color: '#000', emissive: '#ffffff', emissiveMap: lcd, emissiveIntensity: 1 }); lcdMat.name = 'lcd'
  const scr = dm(new THREE.PlaneGeometry(0.1, 0.0345), lcdMat, -0.014, 0.058, 0.0349); scr.name = 'lcd'
  const ledMat = new THREE.MeshStandardMaterial({ color: '#200', emissive: '#ff1408', emissiveIntensity: 1 }); ledMat.name = 'led'
  dm(new THREE.SphereGeometry(0.0055, 20, 14), ledMat, 0.063, 0.07, 0.0335)
  for (let i = 0; i < 5; i++) dm(box(0.026, 0.0022, 0.002, 0.0008, 1), new THREE.MeshStandardMaterial({ color: '#15140f' }), 0.061, 0.028 + i * 0.006, 0.0328)
  const steel = new THREE.MeshPhysicalMaterial({ color: '#cfd2d4', roughness: 0.22, metalness: 1 })
  add(lathe([[0, 0], [0.026, 0], [0.028, 0.004], [0.033, 0.1], [0.0345, 0.103], [0.0325, 0.103], [0.0275, 0.006], [0, 0.006]]), steel, -0.2, dy, 0.33)

  // ---- or an angithi: an iron bucket of coals
  if (kind === 'angithi') {
    const ag = new THREE.Group(); ag.position.set(-0.78, 0, 1.02); S.add(ag)
    const am = (g, m, x = 0, y = 0, z = 0) => { const q = new THREE.Mesh(g, m); q.position.set(x, y, z); ag.add(q); return q }
    const rust = canvasTex(512, 512, (g, w, h) => { const im = g.createImageData(w, h), d = im.data; for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const k = (y * w + x) * 4, n = noise(x / 30, y / 30) * 0.6 + noise(x / 7, y / 7) * 0.4; d[k] = 52 + 62 * n; d[k + 1] = 44 + 26 * n; d[k + 2] = 40 + 12 * n; d[k + 3] = 255 } g.putImageData(im, 0, 0) })
    const tin = new THREE.MeshPhysicalMaterial({ map: rust, roughness: 0.75, metalness: 0.35, side: THREE.DoubleSide })
    am(lathe([[0, 0.1], [0.125, 0.1], [0.13, 0.105], [0.178, 0.3], [0.188, 0.306], [0.188, 0.314], [0.172, 0.314], [0.12, 0.125], [0, 0.125]], 96), tin)
    am(lathe([[0.128, 0], [0.134, 0], [0.126, 0.1], [0.12, 0.1]], 96), tin)
    for (const t of [0, 1, 2]) { const q = am(box(0.03, 0.05, 0.02, 0.004), tin, Math.cos(t * 2.1 + 0.5) * 0.186, 0.335, Math.sin(t * 2.1 + 0.5) * 0.186); q.rotation.y = -t * 2.1 - 0.5 }
    const hd2 = am(new THREE.TorusGeometry(0.15, 0.004, 10, 60, Math.PI), tin, 0, 0.3, 0); hd2.rotation.y = 0.5; hd2.rotation.x = 1.15
    const ember = canvasTex(512, 512, (g, w, h) => { const im = g.createImageData(w, h), d = im.data; for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const k = (y * w + x) * 4; const c = Math.abs(noise(x / 34, y / 34) - 0.5) * 2, n = noise(x / 90 + 5, y / 90); const t = Math.max(0, Math.min(1, (0.62 - c) * 1.9 * (0.35 + n))); d[k] = 255 * Math.pow(t, 0.8); d[k + 1] = 255 * Math.pow(t, 1.9) * 0.45; d[k + 2] = 255 * Math.pow(t, 3) * 0.12; d[k + 3] = 255 } g.putImageData(im, 0, 0) })
    const coalM = new THREE.MeshStandardMaterial({ color: '#2a2422', roughness: 1, emissive: '#ffffff', emissiveMap: ember, emissiveIntensity: 1 }); coalM.name = 'coal'
    const rr = rng(19), coals = []
    for (let i = 0; i < 150; i++) {
      const g = new THREE.IcosahedronGeometry(0.021 + rr() * 0.017, 3), q = g.attributes.position, sd = rr() * 50
      for (let k = 0; k < q.count; k++) { const x = q.getX(k), y = q.getY(k), z = q.getZ(k), f2 = 0.72 + 0.6 * noise(x * 55 + sd, (y + z) * 55 + sd); q.setXYZ(k, x * f2, y * f2 * 0.8, z * f2) }
      const a2 = rr() * 6.283, rad = Math.sqrt(rr()) * 0.14, lay = rr()
      g.rotateX(rr() * 6); g.rotateY(rr() * 6); g.translate(Math.cos(a2) * rad, 0.235 + lay * 0.06 + 0.035 * (1 - rad / 0.14), Math.sin(a2) * rad); g.computeVertexNormals(); coals.push(g)
    }
    am(mergeGeometries(coals), coalM)
  } else {
  // ---- LPG heater
  const ht = new THREE.Group(); ht.position.set(-0.78, 0, 1.0); ht.rotation.y = 0.3; S.add(ht)
  const hm = (g, m, x, y, z) => { const q = new THREE.Mesh(g, m); q.position.set(x, y, z); ht.add(q); return q }
  const enamel = new THREE.MeshPhysicalMaterial({ color: '#2c2622', roughness: 0.42, clearcoat: 0.5, clearcoatRoughness: 0.25 })
  const cream = new THREE.MeshPhysicalMaterial({ color: '#d7c7a4', roughness: 0.4, clearcoat: 0.5, clearcoatRoughness: 0.2 })
  const hw = 0.44, hh = 0.5, hd = 0.2, by = 0.045
  hm(box(hw, hh, 0.02, 0.008), enamel, 0, by + hh / 2, -hd / 2 + 0.01)
  for (const s of [-1, 1]) hm(box(0.024, hh, hd, 0.009, 5), cream, s * (hw / 2 - 0.012), by + hh / 2, 0)
  hm(box(hw, 0.075, hd, 0.012, 5), cream, 0, by + hh - 0.0375, 0); hm(box(hw, 0.085, hd, 0.012, 5), cream, 0, by + 0.0425, 0)
  for (const x of [-1, 1]) for (const z of [-1, 1]) hm(new THREE.CylinderGeometry(0.014, 0.018, by, 20), enamel, x * (hw / 2 - 0.05), by / 2, z * (hd / 2 - 0.035))
  const refl = new THREE.MeshPhysicalMaterial({ color: '#c9b9a0', roughness: 0.24, metalness: 1, side: THREE.DoubleSide })
  const inY0 = by + 0.085, inY1 = by + hh - 0.075, iw = hw - 0.05
  hm(new THREE.PlaneGeometry(iw, inY1 - inY0), refl, 0, (inY0 + inY1) / 2, -hd / 2 + 0.022)
  for (const [y, r] of [[inY0 + 0.002, -0.35], [inY1 - 0.002, 0.35]]) { const q = hm(new THREE.PlaneGeometry(iw, hd * 0.85), refl, 0, y, 0.0); q.rotation.x = -Math.PI / 2 + r }
  // three ceramic plates, glowing unevenly through their burner holes
  const plate = (seed) => canvasTex(512, 640, (g, w, h) => {
    const im = g.createImageData(w, h), d = im.data
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const k = (y * w + x) * 4, u = x / w, v = y / h
      const row = Math.floor(y / 11), cxh = ((x + (row % 2) * 6.5) % 13) - 6.5, cyh = (y % 11) - 5.5
      const hole = Math.hypot(cxh, cyh) < 3.4 ? 1 : 0.42
      const e = Math.min(1, Math.min(u, 1 - u) * 9) * Math.min(1, Math.min(v, 1 - v) * 11)
      const n = 0.62 + 0.55 * noise(u * 4 + seed, v * 5 + seed) - 0.1 * noise(u * 14, v * 14 + seed)
      const t = Math.max(0, Math.pow(e, 0.6) * n * hole)
      d[k] = 255 * Math.min(1, Math.pow(t, 0.55)); d[k + 1] = 255 * Math.min(1, Math.pow(t, 1.15) * 0.62); d[k + 2] = 255 * Math.min(1, Math.pow(t, 2.1) * 0.3); d[k + 3] = 255
    }
    g.putImageData(im, 0, 0)
  })
  const pw = 0.112, ph = 0.2
  for (let i = -1; i <= 1; i++) {
    const t = plate(i * 7 + 20)
    const m = new THREE.MeshStandardMaterial({ color: '#3a2a22', roughness: 0.9, emissive: '#ffffff', emissiveMap: t, emissiveIntensity: heaterOn ? 1 : 0 }); m.name = 'plate'
    hm(new THREE.PlaneGeometry(pw, ph), m, i * (pw + 0.012), (inY0 + inY1) / 2, -0.02).name = 'plate'
    hm(box(pw + 0.01, ph + 0.012, 0.03, 0.003), enamel, i * (pw + 0.012), (inY0 + inY1) / 2, -0.037)
  }
  // wire guard
  const wire = new THREE.MeshPhysicalMaterial({ color: '#b8b2a6', roughness: 0.28, metalness: 1 })
  for (let i = 0; i <= 12; i++) hm(new THREE.CylinderGeometry(0.0017, 0.0017, inY1 - inY0 + 0.01, 8), wire, -iw / 2 + (iw * i) / 12, (inY0 + inY1) / 2, hd / 2 - 0.016)
  for (let i = 0; i <= 5; i++) { const q = hm(new THREE.CylinderGeometry(0.002, 0.002, iw, 8), wire, 0, inY0 + ((inY1 - inY0) * i) / 5, hd / 2 - 0.012); q.rotation.z = Math.PI / 2 }
  // knob and badge
  const kn = hm(new THREE.CylinderGeometry(0.021, 0.024, 0.02, 36), enamel, 0.14, by + 0.044, hd / 2 + 0.01); kn.rotation.x = Math.PI / 2
  hm(box(0.005, 0.036, 0.008, 0.002), steel, 0.14, by + 0.044, hd / 2 + 0.021)
  hm(box(0.085, 0.018, 0.003, 0.001), brass, -0.13, by + 0.044, hd / 2 + 0.001)

  // ---- LPG cylinder, the red one every kitchen has
  const red = new THREE.MeshPhysicalMaterial({ color: '#a3121a', roughness: 0.5, clearcoat: 0.25, clearcoatRoughness: 0.4 })
  const scuff = canvasTex(1024, 1024, (g, w, h) => {
    g.fillStyle = '#b3141d'; g.fillRect(0, 0, w, h); const r = rng(11)
    const im = g.getImageData(0, 0, w, h), d = im.data
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const k = (y * w + x) * 4, n = noise(x / 42, y / 60) * 0.6 + noise(x / 9, y / 14) * 0.4; const f = 0.72 + 0.4 * n; d[k] *= f; d[k + 1] *= f; d[k + 2] *= f; if (n > 0.8) { d[k] = 92; d[k + 1] = 70; d[k + 2] = 62 } }
    g.putImageData(im, 0, 0); g.fillStyle = 'rgba(235,225,205,.86)'; g.font = 'bold 120px Arial'; g.save(); g.scale(1, 1.55); for (const x of [40, 380, 720]) g.fillText('LPG', x, 372); g.restore(); g.strokeStyle = 'rgba(60,20,16,.5)'; for (let i = 0; i < 70; i++) { g.lineWidth = r() * 3; g.beginPath(); const x = r() * w, y = r() * h; g.moveTo(x, y); g.lineTo(x + (r() - 0.5) * 70, y + (r() - 0.5) * 20); g.stroke() }
  })
  const redMap = red.clone(); redMap.color.set('#fff'); redMap.map = scuff
  const cyl = new THREE.Group(); cyl.position.set(-1.2, 0, 0.78); cyl.rotation.y = 2.95; S.add(cyl)
  const cmh = (g, m, x = 0, y = 0, z = 0) => { const q = new THREE.Mesh(g, m); q.position.set(x, y, z); cyl.add(q); return q }
  const prof = []; for (let i = 0; i <= 14; i++) { const a = (i / 14) * Math.PI * 0.5; prof.push([0.158 * Math.sin(a), 0.135 - 0.085 * Math.cos(a)]) } for (let i = 1; i < 30; i++) prof.push([0.158, 0.135 + (0.295 * i) / 30]); for (let i = 0; i <= 14; i++) { const a = (i / 14) * Math.PI * 0.5; prof.push([0.158 * Math.cos(a), 0.43 + 0.085 * Math.sin(a)]) }
  cmh(lathe(prof, 96), redMap)
  cmh(new THREE.CylinderGeometry(0.128, 0.132, 0.075, 72, 1, true), Object.assign(red.clone(), { side: THREE.DoubleSide }), 0, 0.0375)
  for (const a of [0, 2.1, 4.2]) { const q = cmh(box(0.06, 0.09, 0.006, 0.002), red, Math.cos(a) * 0.098, 0.54, Math.sin(a) * 0.098); q.rotation.y = -a + Math.PI / 2 }
  const ring = cmh(new THREE.TorusGeometry(0.1, 0.011, 18, 80), red, 0, 0.588); ring.rotation.x = Math.PI / 2
  cmh(new THREE.CylinderGeometry(0.02, 0.024, 0.04, 24), brass, 0, 0.53); cmh(new THREE.CylinderGeometry(0.034, 0.034, 0.026, 32), new THREE.MeshPhysicalMaterial({ color: '#33475e', roughness: 0.45 }), 0, 0.562)
  const hose = new THREE.MeshPhysicalMaterial({ color: '#c5501b', roughness: 0.5 })
  add(new THREE.TubeGeometry(new THREE.CatmullRomCurve3([V(-1.210, 0.562, 0.790), V(-1.160, 0.565, 0.840), V(-1.100, 0.5, 0.900), V(-1.060, 0.2, 0.930), V(-1.020, 0.03, 0.900), V(-0.930, 0.014, 0.830), V(-0.870, 0.02, 0.820), V(-0.830, 0.07, 0.860), V(-0.800, 0.09, 0.890)]), 140, 0.0075, 14), hose)

  }

  // ---- three pairs of chappals, waiting for the morning
  if (sleepers) {
    const pair = (len, x, z, r, top, strap, gap = 0.1) => { for (const l of [true, false]) { const c = chappal(len, l, top, strap); c.position.set(x + (l ? -gap / 2 : gap / 2) + (l ? 0 : 0.008), 0, z + (l ? 0.012 : -0.006)); c.rotation.y = r + (l ? 0.07 : -0.05); S.add(c) } }
    pair(0.285, -0.3, 1.66, 0.16, '#e9ecef', '#1f55a8', 0.115)
    pair(0.25, -0.33, 2.1, -0.2, '#efe3d6', '#8c1d3c', 0.105)
    pair(0.175, -0.62, 1.92, 0.4, '#f3e7a2', '#d9582b', 0.08)
  }

  // ---- wall things
  const cal = canvasTex(700, 1000, (g, w, h) => {
    g.fillStyle = '#efe6d2'; g.fillRect(0, 0, w, h); g.fillStyle = '#b3262f'; g.fillRect(0, 0, w, 430); g.fillStyle = '#e9a13b'; g.beginPath(); g.arc(w / 2, 300, 130, Math.PI, 0); g.fill(); g.strokeStyle = '#e9a13b'; g.lineWidth = 10; for (let i = 0; i < 13; i++) { const a = Math.PI + (i * Math.PI) / 12; g.beginPath(); g.moveTo(w / 2 + Math.cos(a) * 155, 300 + Math.sin(a) * 155); g.lineTo(w / 2 + Math.cos(a) * 210, 300 + Math.sin(a) * 210); g.stroke() } g.fillStyle = '#5d1018'; g.fillRect(0, 300, w, 130)
    g.fillStyle = '#b3262f'; g.font = 'bold 72px Georgia'; g.textAlign = 'center'; g.fillText('DECEMBER', w / 2, 525); g.fillStyle = '#2a2320'; g.font = '44px Georgia'; let dn = 1; for (let r = 0; r < 5; r++) for (let c = 0; c < 7; c++) { if ((r === 0 && c < 2) || dn > 31) continue; g.fillStyle = c === 0 ? '#b3262f' : '#2a2320'; g.fillText(String(dn++), 80 + c * 90, 610 + r * 78) }
  })
  const cg = new THREE.PlaneGeometry(0.26, 0.37, 20, 20); for (let i = 0; i < cg.attributes.position.count; i++) { const y = cg.attributes.position.getY(i); cg.attributes.position.setZ(i, 0.004 + 0.03 * Math.pow(Math.max(0, 0.5 - (y / 0.37 + 0.5)), 2) * 4 * (1 + cg.attributes.position.getX(i))) } cg.computeVertexNormals()
  add(cg, new THREE.MeshPhysicalMaterial({ map: cal, roughness: 0.7, side: THREE.DoubleSide }), -0.62, 1.62, 0.004); add(box(0.27, 0.014, 0.01, 0.003), iron, -0.62, 1.805, 0.008)
  const sw = new THREE.MeshPhysicalMaterial({ color: '#d9d2bf', roughness: 0.45 })
  add(box(0.2, 0.13, 0.03, 0.005), sw, -1.22, 1.32, 0.015); for (let i = 0; i < 4; i++) add(box(0.026, 0.045, 0.012, 0.003), new THREE.MeshPhysicalMaterial({ color: '#2b2522', roughness: 0.4 }), -1.28 + i * 0.04, 1.32, 0.033)
  add(box(0.012, H - 1.385, 0.01, 0.002), sw, -1.22, (H + 1.385) / 2, 0.005)

  // tube light on the back wall
  add(box(1.22, 0.05, 0.045, 0.006), sw, -1.0, 2.46, 0.025)
  const tubeMat = new THREE.MeshStandardMaterial({ color: '#222', emissive: '#ffffff', emissiveIntensity: 1 }); tubeMat.name = 'tube'
  const tb = add(new THREE.CylinderGeometry(0.013, 0.013, 1.14, 20), tubeMat, -1.0, 2.43, 0.065); tb.rotation.z = Math.PI / 2; tb.name = 'tube'

  // ---- outside: a few roofs
  const dark = new THREE.MeshPhysicalMaterial({ color: '#4a4550', roughness: 1 })
  const lit = new THREE.MeshStandardMaterial({ color: '#000', emissive: '#ffb562', emissiveIntensity: 1 }); lit.name = 'city'
  for (const [x, z, w, top] of [[-3.2, -15, 4.2, 1.9], [1.1, -18, 3.4, 2.7], [4.6, -15, 2.6, 2.0], [6.6, -20, 3.6, 3.3], [9.5, -17, 3, 2.3], [-0.4, -26, 5, 3.4], [4.0, -30, 5, 3.9]]) add(new THREE.BoxGeometry(w, 12, 3), dark, x, top - 6, z - 1.5)
  for (const [x, y, z] of [[1.6, 2.05, -17.98], [5.1, 1.35, -14.98], [6.2, 2.5, -19.98]]) add(new THREE.PlaneGeometry(0.34, 0.46), lit, x, y, z)
  add(new THREE.CylinderGeometry(0.42, 0.42, 0.85, 40), dark, 0.55, 3.12, -18.6); add(new THREE.CylinderGeometry(0.03, 0.03, 2.2, 8), dark, 5.6, 4.1, -20.5); add(new THREE.BoxGeometry(0.8, 0.03, 0.03), dark, 5.6, 4.9, -20.5)

  return { scene: S, window: W, room: { X0, X1, Z1, H }, heater: [-0.78, 0.3, 1.1] }
}

/** Turns on one family of lights and nothing else, so each can be rendered by itself and mixed later. */
export function setLight(scene, name) {
  const old = scene.getObjectByName('__lights'); if (old) scene.remove(old)
  const L = new THREE.Group(); L.name = '__lights'; scene.add(L)
  const on = { coal: 0, plate: 0, lcd: 0, led: 0, tube: 0, city: 0 }
  let sky = null
  const dirl = (color, i, dir) => { const d = new THREE.DirectionalLight(color, i); d.position.copy(dir).multiplyScalar(-20).add(V(0.82, 1.62, 0)); d.target.position.set(0.82, 1.62, 0); L.add(d, d.target) }
  // soft light a window lets in, which a path tracer is slow to find through bars and glass
  const portal = (color, i) => { const a = new THREE.RectAreaLight(color, i, 1.0, 0.9); a.position.set(0.81, 1.51, 0.14); a.lookAt(0.6, 0.9, 3); a.visibleToCameraRays = false; L.add(a) }
  if (name === 'heater') { on.plate = 60; on.coal = 34 }
  if (name === 'tube') on.tube = 60
  if (name === 'lcd') { on.lcd = 6 }
  if (name === 'alarm') { on.led = 60; const a = new THREE.PointLight('#ff1a0c', 0.5); a.position.set(-0.275, 0.66, 0.47); L.add(a) }
  if (name === 'moon') { on.city = 0.9; sky = ['#16244f', '#2a3d74', '#4a4a78', 0.7]; dirl('#a9c4ff', 6, V(-1.1, -1.5, 2.02)); portal('#8fb0ff', 0.12) }
  if (name === 'dawn') { on.city = 0; sky = ['#6f9fe0', '#ffd291', '#ff9f52', 2.6]; dirl('#ffb266', 60, V(-1.1, -1.2, 1.72)); portal('#dfe6ff', 7) }
  scene.traverse((o) => { const m = o.material; if (m && m.name in on) m.emissiveIntensity = on[m.name] })
  // sky
  const w = 256, h = 128, data = new Float32Array(w * h * 4)
  if (sky) {
    const [a, b, c] = sky.slice(0, 3).map((x) => new THREE.Color(x)), k = sky[3], t = new THREE.Color()
    for (let y = 0; y < h; y++) { const e = (y + 0.5) / h * 2 - 1; const u = Math.max(0, e); if (u < 0.22) t.lerpColors(c, b, u / 0.22); else t.lerpColors(b, a, Math.min(1, (u - 0.22) / 0.5)); const g = e < 0 ? 0.25 : 1; for (let x = 0; x < w; x++) { const i = (y * w + x) * 4; data[i] = t.r * k * g; data[i + 1] = t.g * k * g; data[i + 2] = t.b * k * g; data[i + 3] = 1 } }
  } else for (let i = 3; i < data.length; i += 4) data[i] = 1
  const env = new THREE.DataTexture(data, w, h, THREE.RGBAFormat, THREE.FloatType); env.mapping = THREE.EquirectangularReflectionMapping; env.minFilter = env.magFilter = THREE.LinearFilter; env.wrapS = THREE.RepeatWrapping; env.needsUpdate = true
  scene.environment = env; scene.background = env
}

export const SHOTS = {
  // the whole room, words on the left
  razai: { pos: [0.55, 1.62, 2.95], look: [0.78, 0.62, 1.25], fov: 34 },
  wide: { pos: [-1.02, 1.12, 4.55], look: [-0.72, 0.56, 0], fov: 43 },
  // on the floor with the chappals, the heater behind them
  floor: { pos: [-0.02, 0.2, 2.95], look: [-1.12, 0.23, 1.0], fov: 35, focus: [-0.36, 0.03, 1.95], f: 1.6 },
  // the box on the nightstand, the bed behind it
  box: { pos: [-0.6, 0.74, 1.02], look: [-0.46, 0.645, 0.36], fov: 27, focus: [-0.36, 0.62, 0.4], f: 2.2 },
  // from the pillow up to the window
  window: { pos: [-0.1, 0.92, 2.2], look: [0.66, 1.36, 0], fov: 40, focus: [0.8, 1.5, 0], f: 2.8 },
}
export function camera(shot, aspect, PhysicalCamera) {
  const s = SHOTS[shot], c = s.f && PhysicalCamera ? new PhysicalCamera(s.fov, aspect, 0.02, 60) : new THREE.PerspectiveCamera(s.fov, aspect, 0.02, 60)
  c.position.set(...s.pos); c.lookAt(...s.look); c.updateMatrixWorld(true); c.updateProjectionMatrix()
  if (s.f && PhysicalCamera) { c.fStop = s.f; c.apertureBlades = 7; c.focusDistance = V(...s.focus).sub(c.position).dot(c.getWorldDirection(V(0, 0, 0))) }
  return c
}
