// The room, as a photograph you can relight. Every light in it (heater, moon, tube light, alarm, morning) was ray
// traced by itself (see art/), and because light simply adds up, this shader can mix them for any minute of any night.
// Smoke is then marched through the real depth of the room, so it hangs in the air, hides what is behind it and
// catches the moonbeam and the heater. It runs on one full-screen triangle, so an ordinary laptop keeps up.
import clsx from 'clsx'
import { memo, useEffect, useRef, useState } from 'react'
import type { Heater } from '../../core/src/index.ts'
import meta from './film.json'

export type Shot = 'wide' | 'floor' | 'box'
export interface FilmState {
  shot?: Shot
  /** 21 is 9 PM, 31 is 7 AM */
  hour: number
  /** Smoke-Gas Index; 100 is the danger line */
  index: number
  heater: Heater
  window: 'closed' | 'crack' | 'open' | 'unknown'
  alarm?: boolean
  /** the room light; by itself it goes off at 9:45 PM */
  lamp?: number
  /** everybody got up: the bed is empty and the chappals are gone */
  up?: boolean
  /** what the box shows: the warning, or that the night is safe */
  safe?: boolean
}

type ShotMeta = { w: number; h: number; pos: number[]; fwd: number[]; right: number[]; up: number[]; tan: number[]; inv: number[]; layers: Record<string, number> }
const SHOTS = meta as unknown as Record<string, ShotMeta>
const clamp = (v: number, a = 0, b = 1) => Math.min(Math.max(v, a), b)
const ramp = (a: number, b: number, v: number) => {
  const k = clamp((v - a) / (b - a))
  return k * k * (3 - 2 * k)
}

/** Which lights are on, and how strongly. Colours here are the exposure the picture was graded at. */
function mix(s: FilmState): { set: string; lights: Record<string, [number, number, number]>; heat: number; moon: number; sun: number; alarm: number; amb: number } {
  const shot = s.shot ?? 'wide'
  const coal = s.heater === 'angithi'
  const set = shot === 'wide' && coal ? 'coal' : shot
  const moon = ramp(20.6, 22.2, s.hour) * (1 - ramp(28.6, 30.2, s.hour))
  const sun = ramp(29.3, 31, s.hour)
  const lamp = s.lamp ?? (s.hour < 21.75 ? 1 : 0)
  const heat = s.heater === 'off' ? 0 : 1
  const alarm = s.alarm ? 1 : 0
  const shut = s.window === 'closed' || s.window === 'unknown'
  const g = (v: number): [number, number, number] => [v, v, v]
  const L: Record<string, [number, number, number]> = {}
  if (shot === 'wide') {
    L.heater = g(heat * 4.6 * (1 - (s.up ? 1 : 0.6) * sun))
    L.moon = g(shut ? moon * 3 : 0)
    L['crack/moon'] = g(shut ? 0 : moon * 3)
    // the tube light while it is on; after that only the glow of the sky, so the far corner never goes black
    const sky = s.up ? 1 - sun : 1
    L.tube = [lamp * 0.34 + 0.035 * sky, lamp * 0.34 + 0.05 * sky, lamp * 0.36 + 0.085 * sky]
    L.alarm = g(alarm * 2.4)
    L.dawn = g(s.up ? 0 : sun * 1.45)
    L['open/dawn'] = g(s.up ? sun * 1.5 : 0)
  } else if (shot === 'floor') {
    L.heater = g(heat * 2.5)
    L.moon = g(moon * 2.4)
    L.alarm = g(alarm * 2.2)
    L.dawn = g(s.up ? 0 : sun * 1.4)
    L['open/dawn'] = g(s.up ? sun * 1.4 : 0)
  } else {
    L.tube = [(0.12 + lamp * 0.75) * 1.05, 0.12 + lamp * 0.72, (0.12 + lamp * 0.7) * 0.92]
    const screen = s.safe ? 'safe/lcd' : s.alarm && SHOTS.box?.layers['danger/lcd'] ? 'danger/lcd' : 'lcd'
    for (const n of ['lcd', 'safe/lcd', 'danger/lcd']) L[n] = g(n === screen ? 1 : 0)
    L.alarm = g(alarm * 0.85)
  }
  return { set, lights: L, heat: shot === 'box' ? 0 : heat * (s.up ? 1 - sun : 1), moon, sun, alarm, amb: lamp * 0.12 + sun * 0.5 + moon * 0.02 }
}

const VERT = `#version 300 es
out vec2 v; void main(){ vec2 p = vec2((gl_VertexID<<1)&2, gl_VertexID&2); v = p; gl_Position = vec4(p*2.-1., 0., 1.); }`

const COMMON = `#version 300 es
precision highp float;
in vec2 v; out vec4 o;
uniform sampler2D uDepth; uniform vec4 uMap; uniform vec2 uShift; uniform vec2 uInv; uniform float uTime; uniform float uSleep;
uniform vec3 uPos, uFwd, uRight, uUp; uniform vec2 uTan;
float invd(vec2 q){ return mix(uInv.x, uInv.y, texture(uDepth, q).r); }
vec3 world(vec2 q, float d){ vec2 s = vec2(q.x*2.-1., 1.-q.y*2.)*uTan; return uPos + (uFwd + uRight*s.x + uUp*s.y)*d; }
// screen to picture, with a little parallax, the sleepers breathing and the curtains stirring
vec2 pic(vec2 s){
  vec2 q = uMap.xy + vec2(s.x, 1.-s.y)*uMap.zw;
  float i = invd(q);
  q += uShift*(i - .25);
  vec3 p = world(q, 1./invd(q));
  float bed = smoothstep(.5,.72,p.y)*smoothstep(1.25,.95,p.y)*smoothstep(0.,.12,p.x)*smoothstep(.22,.4,p.z)*smoothstep(2.1,1.6,p.z);
  q.y += uSleep*bed*.0016*sin(uTime*1.35 + floor(p.x/.55)*1.9);
  float cur = smoothstep(.22,.12,p.z)*smoothstep(.98,1.2,p.y)*smoothstep(2.2,1.9,p.y)*step(0.02,p.z);
  q.x += cur*.0009*sin(uTime*.9 + p.y*4. + p.x*3.);
  return q;
}`

const SMOKE = `${COMMON}
uniform sampler2D uNoise; uniform float uLevel, uHeat, uMoon, uSun, uAlarm, uAmb; uniform vec3 uHeater, uBeam; uniform vec3 uBox;
float n3(vec3 p){ vec2 a = p.xz*.11 + p.y*.037; vec2 b = p.xy*.093 + p.z*.051; return texture(uNoise, a).r*.6 + texture(uNoise, b*1.7+.37).g*.4; }
float beam(vec3 p, vec3 d){
  float t = p.z/d.z; vec3 q = p - d*t; float s = .012 + .02*t;
  float w = smoothstep(.31-s,.31+s,q.x)*smoothstep(1.31+s,1.31-s,q.x)*smoothstep(1.07-s,1.07+s,q.y)*smoothstep(1.95+s,1.95-s,q.y);
  float mid = smoothstep(.05,.05+s*1.4,abs(q.x-.81)); float bars = 1. - .28*smoothstep(.2+s*2.,.0,abs(fract((q.x-.26)*8.18)-.5)*.6);
  float rail = smoothstep(.016,.016+s*1.4,abs(q.y-1.51));
  return w*mid*bars*rail;
}
void main(){
  vec2 q = pic(v); float d = min(1./invd(q), 9.);
  vec3 a = uPos, b = world(q, d); vec3 dir = b-a;
  if(b.z < 0.02){ dir *= (a.z-.02)/(a.z-b.z); }
  float len = length(dir); const int N = 26;
  float j = fract(52.9829189*fract(dot(gl_FragCoord.xy, vec2(.06711056,.00583715))) + uTime*7.13);
  float yb = mix(2.75, .12, smoothstep(.05, 1.25, uLevel));
  vec3 acc = vec3(0.); float T = 1.; float ds = len/float(N);
  vec3 hf = normalize(vec3(.3,.05,.95));
  for(int i=0;i<N;i++){
    vec3 p = a + dir*((float(i)+j)/float(N));
    vec3 m = vec3(uTime*.045, -uTime*.03, uTime*.03);
    float n = n3(p*1.5+m)*.65 + n3(p*4.1+m*2.3+3.1)*.35;
    float layer = smoothstep(yb-.35, yb+.4, p.y + (n-.5)*.75);
    float plume = exp(-dot((p.xz-uHeater.xz),(p.xz-uHeater.xz))*7.)*smoothstep(.45,.9,p.y)*uHeat*min(uLevel*2.,1.);
    float rho = uLevel*(.035 + .27*layer)*(.12+1.9*smoothstep(.3,.78,n)) + plume*.4*n;
    float dust = .022;
    vec3 h = p - uHeater; float hd = dot(h,h); float cs = dot(h,hf)/sqrt(hd+.0001);
    vec3 L = vec3(1.,.36,.1)*uHeat*(.18+.82*smoothstep(-.1,.9,cs))*.62/(.2+hd*1.9);
    vec3 bx = p - uBox; L += vec3(1.,.035,.02)*uAlarm*.75/(.07+dot(bx,bx)*1.6);
    L += vec3(.05,.06,.075)*uMoon + vec3(.5,.49,.47)*uAmb;
    float bm = beam(p, uBeam);
    vec3 S = bm*(vec3(.42,.56,.95)*uMoon*1.15 + vec3(1.,.66,.36)*uSun*3.2);
    vec3 src = L*rho + S*(rho*.9+dust);
    float e = exp(-rho*ds*1.02);
    acc += T*src*ds; T *= e;
  }
  o = vec4(sqrt(acc*.5), T);
}`

const FINAL = `${COMMON}
uniform sampler2D uL0,uL1,uL2,uL3,uL4,uL5,uL6; uniform sampler2D uSmoke; uniform vec3 uW[7];
uniform float uExpo; uniform vec4 uScrim; uniform vec2 uRes; uniform float uFlick; uniform float uBloom;
// pictures are stored as square roots, so shadows keep their detail in 8 bits
vec3 sq(vec3 a){ return a*a; }
vec3 lit(vec2 q){ return sq(texture(uL0,q).rgb)*uW[0]*uFlick + sq(texture(uL1,q).rgb)*uW[1] + sq(texture(uL2,q).rgb)*uW[2] + sq(texture(uL3,q).rgb)*uW[3] + sq(texture(uL4,q).rgb)*uW[4] + sq(texture(uL5,q).rgb)*uW[5] + sq(texture(uL6,q).rgb)*uW[6]; }
vec3 soft(vec2 q, float l){ return sq(textureLod(uL0,q,l).rgb)*uW[0]*uFlick + sq(textureLod(uL1,q,l).rgb)*uW[1] + sq(textureLod(uL3,q,l).rgb)*uW[3] + sq(textureLod(uL4,q,l).rgb)*uW[4] + sq(textureLod(uL5,q,l).rgb)*uW[5]; }
vec3 glow(vec2 q){ vec3 g = vec3(0.); for(int i=0;i<4;i++){ float l = 4.+float(i)*.9; vec2 e = pow(2.,l)*.55/vec2(1920.,1080.); g += (soft(q+e,l)+soft(q-e,l)+soft(q+vec2(e.x,-e.y),l)+soft(q+vec2(-e.x,e.y),l))*.25; } return g*.25; }
// the smoke is marched at half size with a dithered start; averaging neighbours removes the dither
vec4 haze(vec2 s){ vec2 e = 1.15/vec2(textureSize(uSmoke, 0)); vec4 a = texture(uSmoke, s)*2.; for(int y=-1;y<=1;y++) for(int x=-1;x<=1;x++) if(x!=0||y!=0) a += texture(uSmoke, s+vec2(x,y)*e)*(x==0||y==0?1.5:1.); return a/12.; }
float hash(vec2 p){ vec3 a = fract(vec3(p.xyx)*.1031); a += dot(a, a.yzx+33.33); return fract((a.x+a.y)*a.z); }
void main(){
  vec2 q = pic(v); vec3 c = lit(q);
  vec4 s = haze(v); vec3 ins = s.rgb*s.rgb*2.;
  vec3 g = glow(q);
  c = mix(c, g, clamp(.1+.35*(1.-s.a),0.,.5)*uBloom*step(.001,uBloom)*.55);
  c = c*s.a + ins + g*.07*uBloom;
  // room for words: the light falls away on their side
  float side = uScrim.w < .5 ? smoothstep(uScrim.z, 0., v.x) : uScrim.w < 1.5 ? smoothstep(uScrim.z, 1., v.y) : smoothstep(1.-uScrim.z, 1., v.x);
  c *= mix(1., uScrim.x, side); c *= mix(1., uScrim.y, smoothstep(.3, 0., v.y));
  vec2 vg = (v-.5)*vec2(1.,.8); c *= 1. - .62*smoothstep(.28,.95,length(vg)*1.35);
  c *= uExpo;
  c = clamp((c*(2.51*c+.03))/(c*(2.43*c+.59)+.14), 0., 1.);
  c = mix(12.92*c, 1.055*pow(max(c,1e-5),vec3(1./2.4))-.055, step(.0031308,c));
  c += (hash(gl_FragCoord.xy + fract(uTime)*917.)-.5)*.026*(1.-.5*c);
  o = vec4(c,1.);
}`

/** where the picture sits when the page is wider or taller than it */
export interface Framing {
  /** which part of the picture to keep, 0 to 1 */
  x: number
  y: number
  zoom?: number
}

function start(canvas: HTMLCanvasElement, live: { s: FilmState; framing: Framing; scrim: Scrim; still: boolean; preload: string[] }, ready: () => void) {
  const gl = canvas.getContext('webgl2', { antialias: false, alpha: false, powerPreference: 'high-performance' })
  if (!gl) return
  const half = Boolean(gl.getExtension('EXT_color_buffer_float') || gl.getExtension('EXT_color_buffer_half_float'))
  const program = (frag: string) => {
    const p = gl.createProgram()!
    for (const [t, src] of [[gl.VERTEX_SHADER, VERT], [gl.FRAGMENT_SHADER, frag]] as const) {
      const s = gl.createShader(t)!
      gl.shaderSource(s, src)
      gl.compileShader(s)
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS) && !gl.isContextLost()) throw new Error(gl.getShaderInfoLog(s) ?? 'shader')
      gl.attachShader(p, s)
    }
    gl.linkProgram(p)
    const at = new Map<string, WebGLUniformLocation | null>()
    return { p, u: (n: string) => (at.has(n) ? at.get(n)! : (at.set(n, gl.getUniformLocation(p, n)), at.get(n)!)) }
  }
  const smoke = program(SMOKE)
  const final = program(FINAL)
  const vao = gl.createVertexArray()
  gl.bindVertexArray(vao)

  const texture = (w: number, h: number, data: Uint8Array | null, wrap: number) => {
    const t = gl.createTexture()!
    gl.bindTexture(gl.TEXTURE_2D, t)
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, data)
    for (const k of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, k, wrap)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR)
    return t
  }
  const black = texture(1, 1, new Uint8Array([0, 0, 0, 255]), gl.CLAMP_TO_EDGE)
  // tiling cloud noise: three octaves of smoothed random cells
  const N = 256
  const cells = new Uint8Array(N * N * 4)
  const rnd = Array.from({ length: 2 }, (_, s) => { let x = 77 + s * 991; return Array.from({ length: 64 * 64 }, () => ((x = (x * 16807) % 2147483647) / 2147483647)) })
  for (let y = 0; y < N; y++)
    for (let x = 0; x < N; x++)
      for (let c = 0; c < 2; c++) {
        let v = 0
        for (const [cell, a] of [[16, 0.55], [32, 0.3], [64, 0.15]]) {
          const fx = (x / N) * cell, fy = (y / N) * cell, ix = Math.floor(fx), iy = Math.floor(fy)
          const u = (fx - ix) ** 2 * (3 - 2 * (fx - ix)), w = (fy - iy) ** 2 * (3 - 2 * (fy - iy))
          const g = (i: number, j: number) => rnd[c][((iy + j) % cell) * 64 + ((ix + i) % cell)]
          v += a * ((g(0, 0) * (1 - u) + g(1, 0) * u) * (1 - w) + (g(0, 1) * (1 - u) + g(1, 1) * u) * w)
        }
        cells[(y * N + x) * 4 + c] = Math.max(0, Math.min(255, (v - 0.5) * 420 + 128))
      }
  const noise = texture(N, N, cells, gl.REPEAT)

  const target = { t: gl.createTexture()!, f: gl.createFramebuffer()!, w: 0, h: 0 }
  // pictures, fetched the first time a light that needs them is switched on
  const files = new Map<string, { t: WebGLTexture; at: number }>()
  let dead = false
  let pending = 0
  const queue: (() => void)[] = []
  const uploads: (() => void)[] = []
  const load = (url: string, linear: boolean) => {
    const e = { t: black, at: 0 }
    files.set(url, e)
    const go = async () => {
      pending++
      try {
        const bmp = await createImageBitmap(await (await fetch(url)).blob(), { premultiplyAlpha: 'none', colorSpaceConversion: 'none' })
        if (dead) return bmp.close()
        // handing a big picture to the GPU takes a few milliseconds: one per frame, so scrolling never stalls
        uploads.push(() => {
          const t = gl.createTexture()!
          gl.bindTexture(gl.TEXTURE_2D, t)
          gl.texImage2D(gl.TEXTURE_2D, 0, linear ? gl.RGBA8 : gl.SRGB8_ALPHA8, gl.RGBA, gl.UNSIGNED_BYTE, bmp)
          gl.generateMipmap(gl.TEXTURE_2D)
          gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, linear ? gl.LINEAR : gl.LINEAR_MIPMAP_LINEAR)
          for (const k of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, k, gl.CLAMP_TO_EDGE)
          bmp.close()
          e.t = t
          e.at = performance.now()
        })
      } finally {
        pending--
        queue.shift()?.()
      }
    }
    if (pending < 3) void go()
    else queue.push(() => void go())
    return e
  }
  const file = (url: string, linear = false) => files.get(url) ?? load(url, linear)

  const now = { index: live.s.index / 100, heat: 0, moon: 0, sun: 0, alarm: 0, amb: 0, w: {} as Record<string, number[]>, shown: '', fade: 0, mx: 0, my: 0, scale: 1, first: true }
  const mouse = { x: 0, y: 0 }
  const onMove = (e: PointerEvent) => {
    mouse.x = e.clientX / window.innerWidth - 0.5
    mouse.y = e.clientY / window.innerHeight - 0.5
  }
  window.addEventListener('pointermove', onMove, { passive: true })

  let raf = 0
  let prev = performance.now()
  let visible = true
  let slow = 0
  const io = new IntersectionObserver(([e]) => {
    visible = e.isIntersecting
    if (visible && !raf) { prev = performance.now(); raf = requestAnimationFrame(tick) }
  })
  io.observe(canvas)

  const bind = (unit: number, t: WebGLTexture, loc: WebGLUniformLocation | null) => {
    gl.activeTexture(gl.TEXTURE0 + unit)
    gl.bindTexture(gl.TEXTURE_2D, t)
    gl.uniform1i(loc, unit)
  }

  function tick(t: number) {
    raf = 0
    if (dead || !visible || !gl) return
    raf = requestAnimationFrame(tick)
    // the pictures this frame needs go first; anything fetched ahead waits its turn
    uploads.shift()?.()
    const raw = Math.max(0, t - prev)
    const dt = Math.min(raw, 100) / 1000
    prev = t
    // if the machine cannot keep up, draw fewer pixels rather than fewer frames
    slow = raw > 26 ? slow + 1 : Math.max(0, slow - 0.5)
    if (slow > 40 && now.scale > 0.6) { now.scale -= 0.15; slow = 0 }

    const { s, framing, scrim } = live
    const want = mix(s)
    // the main light of a shot has to be in before we cut to it
    const base = (set: string) => `/film/${set}`
    const need = [file(`${base(want.set)}/depth.webp`, true), ...Object.entries(want.lights).filter(([, w]) => w[0] > 0.01).map(([n]) => file(url(want.set, n)))]
    if (!now.shown) while (uploads.length && !need.every((f) => f.at)) uploads.shift()!()
    const loaded = need.every((f) => f.at)
    if (now.shown !== want.set) {
      now.fade = now.shown ? Math.max(0, now.fade - dt * 5.5) : 0
      if (now.fade <= 0 && loaded) {
        now.shown = want.set
        now.w = {}
        if (now.first) {
          now.first = false
          ready()
          // fetch the other cameras' pictures now, so a cut later in the story does not have to wait for them
          for (const other of [want.set, ...live.preload]) for (const n of [...Object.keys(SHOTS[other]?.layers ?? {}), 'depth']) n === 'depth' ? file(`${base(other)}/depth.webp`, true) : file(url(other, n))
        }
      }
    } else now.fade = Math.min(1, now.fade + dt * 2.2)
    if (!now.shown) return
    const set = now.shown
    const m = SHOTS[set]
    const same = set === want.set
    const k = live.still ? 1 : 1 - Math.exp(-dt * 5)
    const to = (key: 'heat' | 'moon' | 'sun' | 'alarm' | 'amb', v: number) => { now[key] += (v - now[key]) * k }
    if (same) { to('heat', want.heat); to('moon', want.moon); to('sun', want.sun); to('amb', want.amb); to('alarm', want.alarm) }
    now.index += (s.index / 100 - now.index) * (live.still ? 1 : 1 - Math.exp(-dt * 3.5))
    const time = live.still ? 20 : t / 1000
    const pulse = 0.5 + 0.5 * Math.cos(time * 5.2)
    const beat = 0.22 + 0.78 * pulse * pulse
    const names = Object.keys(m.layers).slice(0, 7)

    const dpr = Math.min(window.devicePixelRatio || 1, 1.5) * now.scale
    const W = Math.max(2, Math.round(canvas.clientWidth * dpr)), H = Math.max(2, Math.round(canvas.clientHeight * dpr))
    if (canvas.width !== W || canvas.height !== H) { canvas.width = W; canvas.height = H }
    const sw = Math.max(2, W >> 1), sh = Math.max(2, H >> 1)
    if (target.w !== sw || target.h !== sh) {
      target.w = sw; target.h = sh
      gl.bindTexture(gl.TEXTURE_2D, target.t)
      gl.texImage2D(gl.TEXTURE_2D, 0, half ? gl.RGBA16F : gl.RGBA8, sw, sh, 0, gl.RGBA, half ? gl.HALF_FLOAT : gl.UNSIGNED_BYTE, null)
      for (const p of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, p, gl.LINEAR)
      for (const p of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, p, gl.CLAMP_TO_EDGE)
      gl.bindFramebuffer(gl.FRAMEBUFFER, target.f)
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, target.t, 0)
    }

    // cover the canvas, keep the asked-for part of the picture, and drift very slowly
    const ca = W / H, pa = m.w / m.h
    const zoom = (framing.zoom ?? 1) * (live.still ? 1 : 1.035 + 0.012 * Math.sin(time * 0.11))
    const zw = (ca > pa ? 1 : ca / pa) / zoom, zh = (ca > pa ? pa / ca : 1) / zoom
    const lift = ca < 1 ? TALL[s.shot ?? 'wide'] : undefined
    const ox = clamp((lift ? lift.x : framing.x) - zw / 2, 0.006, Math.max(0.006, 0.994 - zw))
    const oy = lift ? 0.006 - lift.drop * zh : Math.max(0.006, Math.min(framing.y - zh / 2, 1.03 - zh))
    now.mx += (mouse.x - now.mx) * (1 - Math.exp(-dt * 2)); now.my += (mouse.y - now.my) * (1 - Math.exp(-dt * 2))
    const shift: [number, number] = live.still ? [0, 0] : [-now.mx * 0.034 + 0.005 * Math.sin(time * 0.17), -now.my * 0.016 + 0.003 * Math.sin(time * 0.13)]

    const common = (g: ReturnType<typeof program>) => {
      gl.useProgram(g.p)
      bind(0, file(`${base(set)}/depth.webp`, true).t, g.u('uDepth'))
      gl.uniform4f(g.u('uMap'), ox, oy, zw, zh)
      gl.uniform2f(g.u('uShift'), shift[0], shift[1])
      gl.uniform2f(g.u('uInv'), m.inv[0], m.inv[1])
      gl.uniform2f(g.u('uTan'), m.tan[0], m.tan[1])
      gl.uniform1f(g.u('uTime'), time)
      gl.uniform1f(g.u('uSleep'), (set === 'wide' || set === 'coal') && !s.up ? 1 : 0)
      gl.uniform3fv(g.u('uPos'), m.pos); gl.uniform3fv(g.u('uFwd'), m.fwd); gl.uniform3fv(g.u('uRight'), m.right); gl.uniform3fv(g.u('uUp'), m.up)
    }
    const flick = live.still ? 1 : set === 'coal' ? 0.93 + 0.07 * Math.sin(time * 1.7) * Math.sin(time * 0.63) : 0.97 + 0.022 * Math.sin(time * 9.1) * Math.sin(time * 3.7) + 0.012 * Math.sin(time * 23)

    gl.disable(gl.BLEND)
    gl.bindFramebuffer(gl.FRAMEBUFFER, target.f)
    gl.viewport(0, 0, sw, sh)
    common(smoke)
    bind(1, noise, smoke.u('uNoise'))
    gl.uniform1f(smoke.u('uLevel'), clamp(now.index, 0, 1.9) * (1 - 0.4 * now.sun)); gl.uniform1f(smoke.u('uHeat'), now.heat * flick * (1 - 0.6 * now.sun)); gl.uniform1f(smoke.u('uMoon'), now.moon); gl.uniform1f(smoke.u('uSun'), now.sun)
    gl.uniform1f(smoke.u('uAlarm'), now.alarm * beat * (set === 'box' ? 0.16 : 1)); gl.uniform1f(smoke.u('uAmb'), now.amb)
    gl.uniform3f(smoke.u('uHeater'), -0.74, set === 'coal' ? 0.36 : 0.28, 1.12); gl.uniform3f(smoke.u('uBox'), -0.28, 0.66, 0.45)
    const sunny = now.sun > now.moon
    gl.uniform3f(smoke.u('uBeam'), -1.1, sunny ? -1.2 : -1.5, sunny ? 1.72 : 2.02)
    gl.drawArrays(gl.TRIANGLES, 0, 3)

    gl.bindFramebuffer(gl.FRAMEBUFFER, null)
    gl.viewport(0, 0, W, H)
    common(final)
    bind(1, target.t, final.u('uSmoke'))
    const ws = new Float32Array(21)
    for (let i = 0; i < 7; i++) {
      const n = names[i]
      let tex = black
      if (n) {
        const w = (now.w[n] ??= [0, 0, 0])
        const goal = same ? (want.lights[n] ?? [0, 0, 0]) : w
        for (let c = 0; c < 3; c++) w[c] += (goal[c] - w[c]) * (now.fade < 0.05 ? 1 : k)
        if (w[0] > 0.002) {
          const f = file(url(set, n))
          tex = f.t
          const arrive = f.at ? clamp((t - f.at) / 500 + (live.still ? 1 : 0)) : 0
          const g = m.layers[n] * arrive * (n === 'alarm' ? beat : 1)
          for (let c = 0; c < 3; c++) ws[i * 3 + c] = w[c] * g
        }
      }
      bind(2 + i, tex, final.u(`uL${i}`))
    }
    gl.uniform3fv(final.u('uW'), ws)
    gl.uniform1f(final.u('uFlick'), names[0] === 'heater' ? flick : 1)
    gl.uniform1f(final.u('uBloom'), 1)
    gl.uniform1f(final.u('uExpo'), now.fade * now.fade * (3 - 2 * now.fade) * 1.05)
    const tall = ca < 1
    const q = SCRIM[scrim]
    gl.uniform4f(final.u('uScrim'), q[0], tall && scrim !== 'none' ? 0.07 : q[1], tall ? (scrim === 'none' ? 0.6 : 0.36) : q[2], tall ? 1 : scrim === 'right' ? 2 : 0)
    gl.uniform2f(final.u('uRes'), W, H)
    gl.drawArrays(gl.TRIANGLES, 0, 3)
  }
  raf = requestAnimationFrame(tick)
  return () => {
    dead = true
    cancelAnimationFrame(raf)
    io.disconnect()
    window.removeEventListener('pointermove', onMove)
    for (const f of files.values()) if (f.t !== black) gl.deleteTexture(f.t)
  }
}

/** 'crack/moon' in the wide set lives in its own folder, because the shutters stand differently there. */
function url(set: string, layer: string) {
  const [variant, name] = layer.includes('/') ? layer.split('/') : ['', layer]
  return `/film/${set}${variant ? `-${variant}` : ''}/${name}.webp`
}

type Scrim = 'words' | 'right' | 'light' | 'none'
// how much light is left on the words' side, and along the bottom; how far across it reaches
const SCRIM: Record<Scrim, [number, number, number]> = { words: [0.2, 0.3, 0.6], right: [0.2, 0.3, 0.6], light: [0.45, 0.5, 0.55], none: [1, 0.7, 0.6] }

const AT: Record<Shot, Framing> = { wide: { x: 0.5, y: 0.6 }, floor: { x: 0.5, y: 0.62 }, box: { x: 0.5, y: 0.55 } }
// on a phone held upright only a slice of the picture fits: keep the heater and the edge of the bed in it
// (and let it sit lower, below the words)
const TALL: Record<Shot, { x: number; drop: number }> = { wide: { x: 0.57, drop: 0 }, floor: { x: 0.56, drop: 0.16 }, box: { x: 0.67, drop: 0.09 } }

export const Film = memo(function Film({ className, framing, scrim = 'words', preload = [], ...s }: FilmState & { className?: string; framing?: Framing; scrim?: Scrim; preload?: string[] }) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const still = typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches
  const at = framing ?? AT[s.shot ?? 'wide']
  // a phone has less memory for pictures: there only the current camera's lights are kept
  const live = useRef({ s: s as FilmState, framing: at, scrim, still, preload: typeof window !== 'undefined' && window.innerWidth < 700 ? [] : preload })
  live.current.s = s
  live.current.framing = at
  live.current.scrim = scrim
  const [on, setOn] = useState(false)
  useEffect(() => {
    try {
      return start(canvas.current!, live.current, () => setOn(true))
    } catch (e) {
      console.error('film', e)
    }
  }, [])
  return (
    <div className={clsx('absolute inset-0 overflow-hidden bg-night', className)} aria-hidden>
      {!on && <img src="/film/poster.webp" alt="" className="absolute inset-0 h-full w-full object-cover opacity-70" style={{ objectPosition: `${at.x * 100}% ${at.y * 100}%` }} />}
      <canvas ref={canvas} className="absolute inset-0 h-full w-full" style={{ opacity: on ? 1 : 0 }} />
      <div className="absolute inset-x-0 top-0 h-32 bg-gradient-to-b from-night/75 to-transparent" />
      {scrim !== 'none' && <div className="absolute inset-x-0 bottom-0 h-56 bg-gradient-to-t from-night/90 via-night/55 to-transparent lg:hidden" />}
    </div>
  )
})
