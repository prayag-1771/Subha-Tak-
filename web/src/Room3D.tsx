// The room in 3D: a cut-away model of a winter bedroom in an Indian home, seen from above like a doll's house.
// Smoke from the heater gathers under the ceiling and the layer sinks as the live Smoke-Gas Index rises; at 100
// it reaches the dashed line, the faces of the people asleep on the bed. An open window or a running exhaust fan
// draws it out. Moonlight comes in through the window grill; the heater glows. In the "mohalla"
// scene the room is the top floor of a house in its neighbourhood and the night turns to morning; "interactive" is
// the room alone, which can be dragged and names its parts.
import { Canvas, useFrame, useThree } from '@react-three/fiber'
import { Html, Line, PresentationControls, RoundedBox } from '@react-three/drei'
import { memo, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode, type RefObject } from 'react'
import * as THREE from 'three'
import type { Heater } from '../../core/src/index.ts'

/** "mohalla": the room as the top floor of a house among its neighbours, see-through sky, night to morning. "interactive": just the room, labelled and draggable. */
export type Mode = 'interactive' | 'mohalla'

export interface RoomState {
  index: number
  heater: Heater
  window: 'closed' | 'crack' | 'open' | 'unknown'
  fan: boolean
  hasFan: boolean
  sleepers?: number
  /** the room's clock (ms), shown on the wall clock */
  time?: number
}

// inside of the room: x −W..W, z −D..D, floor at 0, ceiling at H; walls are T thick
const W = 2.5
const D = 2
const H = 2.7
const T = 0.2
const FACE = 0.8
const WIN = { x: -1.05, y: 1.6, w: 1.4, h: 1.25 }
const HEATER = { x: -0.7, z: 0.45, turn: 0.72 }
const CYL = { x: -1.45, z: 0.05 }
const FAN = { y: 2.18, z: 0.1 }
const BED = { x: 1.2, w: 1.9, len: 2.15 }
const MOON = new THREE.Vector3(4.3, -6, 7.5).normalize()

// ── the smoke layer: every surface inside the room is tinted by height, so the layer reads as volume ──────────
const smoke = {
  uBottom: { value: H },
  uLayer: { value: 0 },
  uHaze: { value: 0 },
  uColor: { value: new THREE.Color('#9aa3b5') },
  uTime: { value: 0 },
  uRoomInv: { value: new THREE.Matrix4() },
}
const f = (n: number) => n.toFixed(3)
function patchSmoke(shader: THREE.WebGLProgramParametersWithUniforms) {
  Object.assign(shader.uniforms, smoke)
  shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vSmokeW;').replace(
    '#include <project_vertex>',
    `#include <project_vertex>
    vec4 smokeP = vec4(transformed, 1.0);
    #ifdef USE_INSTANCING
      smokeP = instanceMatrix * smokeP;
    #endif
    vSmokeW = (modelMatrix * smokeP).xyz;`,
  )
  shader.fragmentShader = shader.fragmentShader
    .replace(
      '#include <common>',
      `#include <common>
    varying vec3 vSmokeW;
    uniform float uBottom; uniform float uLayer; uniform float uHaze; uniform float uTime;
    uniform vec3 uColor; uniform mat4 uRoomInv;`,
    )
    .replace(
      '#include <tonemapping_fragment>',
      `{
      vec3 sp = (uRoomInv * vec4(vSmokeW, 1.0)).xyz;
      float inside = step(${f(-W - 0.01)}, sp.x) * step(sp.x, ${f(W + 0.01)}) * step(${f(-D - 0.01)}, sp.z) * step(sp.z, ${f(D + 0.01)}) * step(-0.01, sp.y) * step(sp.y, ${f(H + 0.01)});
      float wave = sin(sp.x * 2.3 + uTime * 0.5) * 0.06 + sin(sp.z * 3.1 - uTime * 0.37) * 0.05;
      float inLayer = smoothstep(uBottom - 0.1, uBottom + 0.14, sp.y + wave);
      float depth = clamp((sp.y - uBottom) / max(${f(H)} - uBottom, 0.15), 0.0, 1.0);
      float a = inside * clamp(uHaze + uLayer * inLayer * (0.6 + 0.4 * depth), 0.0, 0.9);
      gl_FragColor.rgb = mix(gl_FragColor.rgb, uColor * 0.62, a);
    }
    #include <tonemapping_fragment>`,
    )
}
const smokeKey = () => 'subahtak-smoke-1'

/** A standard material that takes part in the smoke layer. */
function M({ c, r = 0.85, m = 0, map, side }: { c?: string; r?: number; m?: number; map?: THREE.Texture; side?: THREE.Side }) {
  return <meshStandardMaterial color={c ?? '#ffffff'} roughness={r} metalness={m} map={map} side={side} onBeforeCompile={patchSmoke} customProgramCacheKey={smokeKey} />
}

// ── colours ──────────────────────────────────────────────────────────────────────────────────────────────────
const C = {
  wall: '#a7c0d3',
  skirting: '#6f8aa0',
  cut: '#ece5d6',
  outer: '#2b3442',
  wood: '#6a4430',
  woodDark: '#4a2f21',
  teal: '#2f6c66',
  sheet: '#ece8df',
  pillow: '#f6f1e8',
  steel: '#7b948c',
  enamel: '#ebe4d6',
  cylinder: '#c42a2e',
  curtain: '#c98d34',
}

function ramp(v: number, stops: [number, string][]) {
  const x = Math.min(Math.max(v, stops[0][0]), stops[stops.length - 1][0])
  for (let i = 1; i < stops.length; i++) {
    if (x <= stops[i][0]) return new THREE.Color(stops[i - 1][1]).lerp(new THREE.Color(stops[i][1]), (x - stops[i - 1][0]) / (stops[i][0] - stops[i - 1][0]))
  }
  return new THREE.Color(stops[stops.length - 1][1])
}
const smokeColour = (v: number) =>
  ramp(v, [
    [0, '#7d8597'],
    [50, '#6f6558'],
    [85, '#7a5634'],
    [105, '#73302a'],
    [150, '#5e1c24'],
  ])

// ── textures drawn once on a canvas ──────────────────────────────────────────────────────────────────────────
function canvasTexture(w: number, h: number, draw: (g: CanvasRenderingContext2D) => void, repeat?: [number, number], srgb = true) {
  const c = document.createElement('canvas')
  c.width = w
  c.height = h
  draw(c.getContext('2d')!)
  const tex = new THREE.CanvasTexture(c)
  if (srgb) tex.colorSpace = THREE.SRGBColorSpace
  tex.anisotropy = 4
  if (repeat) {
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping
    tex.repeat.set(...repeat)
  }
  return tex
}
const rand = (seed: number) => () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646

function useTextures() {
  return useMemo(() => {
    const r = rand(7)
    const terrazzo = canvasTexture(512, 512, (g) => {
      g.fillStyle = '#cfc6b4'
      g.fillRect(0, 0, 512, 512)
      const chips = ['#8f8576', '#efe9dc', '#a2614a', '#5f6a63', '#ffffff', '#b9ab92']
      for (let i = 0; i < 2600; i++) {
        g.fillStyle = chips[Math.floor(r() * chips.length)]
        g.beginPath()
        const s = 1 + r() * 4.5
        g.ellipse(r() * 512, r() * 512, s, s * (0.5 + r() * 0.5), r() * 3, 0, Math.PI * 2)
        g.fill()
      }
      g.strokeStyle = 'rgba(80,70,60,0.35)'
      g.lineWidth = 2
      for (let i = 0; i <= 512; i += 256) {
        g.beginPath()
        g.moveTo(i, 0)
        g.lineTo(i, 512)
        g.moveTo(0, i)
        g.lineTo(512, i)
        g.stroke()
      }
    }, [2.6, 2.1])

    const quilt = canvasTexture(256, 256, (g) => {
      g.fillStyle = '#a92f47'
      g.fillRect(0, 0, 256, 256)
      for (let y = 0; y < 256; y += 32) {
        for (let x = (y / 32) % 2 ? 16 : 0; x < 256 + 16; x += 32) {
          g.fillStyle = '#3f7a56'
          g.beginPath()
          g.ellipse(x + 7, y + 9, 5, 2.4, 0.6, 0, Math.PI * 2)
          g.ellipse(x - 7, y + 9, 5, 2.4, -0.6, 0, Math.PI * 2)
          g.fill()
          g.fillStyle = '#f4d9aa'
          for (let p = 0; p < 5; p++) {
            const a = (p / 5) * Math.PI * 2
            g.beginPath()
            g.arc(x + Math.cos(a) * 4.5, y + Math.sin(a) * 4.5, 3.4, 0, Math.PI * 2)
            g.fill()
          }
          g.fillStyle = '#e8a33a'
          g.beginPath()
          g.arc(x, y, 2.6, 0, Math.PI * 2)
          g.fill()
        }
      }
      g.strokeStyle = 'rgba(255,230,200,0.35)'
      g.setLineDash([4, 4])
      g.strokeRect(6, 6, 244, 244)
    }, [2, 2])

    const rug = canvasTexture(256, 160, (g) => {
      g.fillStyle = '#9c3b2a'
      g.fillRect(0, 0, 256, 160)
      g.fillStyle = '#e9dcc0'
      g.fillRect(8, 8, 240, 144)
      g.fillStyle = '#9c3b2a'
      g.fillRect(14, 14, 228, 132)
      const bands = ['#26386e', '#e9dcc0', '#26386e', '#d79a3c', '#26386e', '#e9dcc0', '#26386e']
      bands.forEach((c, i) => {
        g.fillStyle = c
        g.fillRect(14, 30 + i * 15, 228, i % 2 ? 4 : 9)
      })
    })

    const sky = canvasTexture(256, 256, (g) => {
      const grad = g.createLinearGradient(0, 0, 0, 256)
      grad.addColorStop(0, '#08142f')
      grad.addColorStop(1, '#2a4378')
      g.fillStyle = grad
      g.fillRect(0, 0, 256, 256)
      for (let i = 0; i < 70; i++) {
        g.fillStyle = `rgba(230,236,255,${0.4 + r() * 0.6})`
        g.fillRect(r() * 256, r() * 170, 1.4, 1.4)
      }
      const moon = g.createRadialGradient(178, 70, 10, 178, 70, 60)
      moon.addColorStop(0, 'rgba(240,244,255,0.55)')
      moon.addColorStop(1, 'rgba(240,244,255,0)')
      g.fillStyle = moon
      g.fillRect(0, 0, 256, 256)
      g.fillStyle = '#f6f3e8'
      g.beginPath()
      g.arc(178, 70, 17, 0, Math.PI * 2)
      g.fill()
      // neighbouring rooftops with water tanks
      g.fillStyle = '#060c1c'
      g.fillRect(0, 200, 90, 56)
      g.fillRect(90, 182, 80, 74)
      g.fillRect(170, 210, 86, 46)
      g.beginPath()
      g.roundRect(112, 156, 28, 26, [8, 8, 0, 0])
      g.roundRect(196, 188, 22, 22, [7, 7, 0, 0])
      g.fill()
      g.fillStyle = '#f0b35a'
      g.fillRect(24, 222, 9, 9)
      g.fillRect(132, 200, 9, 12)
      g.fillRect(214, 228, 8, 8)
    })

    const calendar = canvasTexture(128, 180, (g) => {
      g.fillStyle = '#f5f1e8'
      g.fillRect(0, 0, 128, 180)
      g.fillStyle = '#c8362f'
      g.fillRect(0, 0, 128, 30)
      g.fillStyle = '#e7a441'
      g.fillRect(14, 40, 100, 58)
      g.fillStyle = '#c8362f'
      g.beginPath()
      g.arc(64, 69, 18, 0, Math.PI * 2)
      g.fill()
      g.fillStyle = '#58534b'
      for (let row = 0; row < 5; row++) for (let col = 0; col < 7; col++) g.fillRect(12 + col * 15, 108 + row * 13, 9, 6)
    })

    const ceramic = canvasTexture(64, 128, (g) => {
      g.fillStyle = '#ff8a2a'
      g.fillRect(0, 0, 64, 128)
      for (let y = 4; y < 128; y += 8)
        for (let x = (y / 8) % 2 ? 8 : 4; x < 64; x += 8) {
          g.fillStyle = '#ffd26a'
          g.beginPath()
          g.arc(x, y, 2.4, 0, Math.PI * 2)
          g.fill()
        }
    })

    const cloud = canvasTexture(
      128,
      128,
      (g) => {
        for (let i = 0; i < 14; i++) {
          const x = 34 + r() * 60
          const y = 34 + r() * 60
          const rad = 16 + r() * 26
          const grad = g.createRadialGradient(x, y, 0, x, y, rad)
          grad.addColorStop(0, 'rgba(255,255,255,0.32)')
          grad.addColorStop(1, 'rgba(255,255,255,0)')
          g.fillStyle = grad
          g.fillRect(0, 0, 128, 128)
        }
      },
      undefined,
      false,
    )

    const glow = canvasTexture(
      64,
      64,
      (g) => {
        const grad = g.createRadialGradient(32, 32, 0, 32, 32, 32)
        grad.addColorStop(0, 'rgba(255,255,255,1)')
        grad.addColorStop(0.25, 'rgba(255,255,255,0.45)')
        grad.addColorStop(1, 'rgba(255,255,255,0)')
        g.fillStyle = grad
        g.fillRect(0, 0, 64, 64)
      },
      undefined,
      false,
    )

    const beam = canvasTexture(
      4,
      64,
      (g) => {
        const grad = g.createLinearGradient(0, 0, 0, 64)
        grad.addColorStop(0, 'rgb(255,255,255)')
        grad.addColorStop(1, 'rgb(0,0,0)')
        g.fillStyle = grad
        g.fillRect(0, 0, 4, 64)
      },
      undefined,
      false,
    )
    return { terrazzo, quilt, rug, sky, calendar, ceramic, cloud, glow, beam }
  }, [])
}
type Tex = ReturnType<typeof useTextures>

// ── shell: floor slab and two walls cut open like a model ────────────────────────────────────────────────────
type Face = 'paint' | 'cut' | 'out'
/** A wall block whose six faces ([+x, −x, +y, −y, +z, −z]) are painted, cut or outside. */
function Block({ size, at, faces }: { size: [number, number, number]; at: [number, number, number]; faces: [Face, Face, Face, Face, Face, Face] }) {
  return (
    <mesh position={at} castShadow receiveShadow>
      <boxGeometry args={size} />
      {faces.map((face, i) => (
        <meshStandardMaterial
          key={i}
          attach={`material-${i}`}
          color={face === 'paint' ? C.wall : face === 'cut' ? C.cut : C.outer}
          roughness={0.95}
          onBeforeCompile={patchSmoke}
          customProgramCacheKey={smokeKey}
        />
      ))}
    </mesh>
  )
}

const Shell = memo(function Shell({ tex }: { tex: Tex }) {
  const l = WIN.x - WIN.w / 2
  const rt = WIN.x + WIN.w / 2
  const b = WIN.y - WIN.h / 2
  const t = WIN.y + WIN.h / 2
  const z = -D - T / 2
  return (
    <group>
      {/* floor slab */}
      <mesh position={[-T / 2, -0.14, -T / 2]} receiveShadow>
        <boxGeometry args={[2 * W + T, 0.28, 2 * D + T]} />
        {[C.cut, C.outer, '#ffffff', C.outer, C.cut, C.outer].map((c, i) => (
          <meshStandardMaterial key={i} attach={`material-${i}`} color={c} roughness={0.8} />
        ))}
      </mesh>
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.002, 0]} receiveShadow>
        <planeGeometry args={[2 * W, 2 * D]} />
        <M map={tex.terrazzo} r={0.55} />
      </mesh>
      {/* back wall, built around the window opening */}
      <Block size={[l + W + T, H, T]} at={[(l - W - T) / 2, H / 2, z]} faces={['paint', 'out', 'cut', 'out', 'paint', 'out']} />
      <Block size={[W - rt, H, T]} at={[(rt + W) / 2, H / 2, z]} faces={['cut', 'paint', 'cut', 'out', 'paint', 'out']} />
      <Block size={[WIN.w, b, T]} at={[WIN.x, b / 2, z]} faces={['out', 'out', 'paint', 'out', 'paint', 'out']} />
      <Block size={[WIN.w, H - t, T]} at={[WIN.x, (t + H) / 2, z]} faces={['out', 'out', 'cut', 'paint', 'paint', 'out']} />
      {/* left wall */}
      <Block size={[T, H, 2 * D]} at={[-W - T / 2, H / 2, 0]} faces={['paint', 'out', 'cut', 'out', 'cut', 'out']} />
      {/* skirting */}
      <mesh position={[0, 0.05, -D + 0.012]}>
        <boxGeometry args={[2 * W, 0.1, 0.025]} />
        <M c={C.skirting} />
      </mesh>
      <mesh position={[-W + 0.012, 0.05, 0]}>
        <boxGeometry args={[0.025, 0.1, 2 * D]} />
        <M c={C.skirting} />
      </mesh>
      {/* the ceiling and the two missing walls still stop moonlight; they are just not drawn */}
      {(
        [
          [[2 * W + 2, 0.1, 2 * D + 2], [0, H + 0.05, 0]],
          [[0.1, H, 2 * D + 2], [W + 0.05, H / 2, 0]],
          [[2 * W + 2, H, 0.1], [0, H / 2, D + 0.05]],
        ] as [number[], number[]][]
      ).map(([s, p], i) => (
        <mesh key={i} position={p as [number, number, number]} castShadow>
          <boxGeometry args={s as [number, number, number]} />
          <meshBasicMaterial colorWrite={false} depthWrite={false} />
        </mesh>
      ))}
    </group>
  )
})


function Window({ state, tex, labels, dawn }: { state: RoomState; tex: Tex; labels: boolean; dawn: RefObject<number> }) {
  const day = useRef<THREE.MeshBasicMaterial>(null)
  const left = useRef<THREE.Group>(null)
  const right = useRef<THREE.Group>(null)
  const angle = state.window === 'open' ? 1.25 : state.window === 'crack' ? 0.38 : 0
  useFrame((_, dt) => {
    const k = Math.min(dt * 3, 1)
    if (day.current) day.current.opacity = dawn.current
    if (left.current) left.current.rotation.y += (-angle - left.current.rotation.y) * k
    if (right.current) right.current.rotation.y += (angle - right.current.rotation.y) * k
  })
  const curtain = useMemo(() => {
    const g = new THREE.PlaneGeometry(0.42, WIN.h + 0.5, 28, 1)
    const p = g.attributes.position
    for (let i = 0; i < p.count; i++) p.setZ(i, Math.sin((p.getX(i) / 0.42) * Math.PI * 7) * 0.03)
    g.computeVertexNormals()
    return g
  }, [])
  const shutter = (side: -1 | 1) => (
    <group position={[(-side * WIN.w) / 4, 0, 0.02]}>
      {(
        [
          [0, WIN.h / 2 - 0.03, WIN.w / 2, 0.06],
          [0, -WIN.h / 2 + 0.03, WIN.w / 2, 0.06],
          [-WIN.w / 4 + 0.03, 0, 0.06, WIN.h],
          [WIN.w / 4 - 0.03, 0, 0.06, WIN.h],
          [0, 0.1, WIN.w / 2, 0.04],
        ] as const
      ).map(([x, y, w, h], i) => (
        <mesh key={i} position={[x, y, 0]} castShadow>
          <boxGeometry args={[w, h, 0.04]} />
          <M c={C.teal} r={0.6} />
        </mesh>
      ))}
      <mesh>
        <planeGeometry args={[WIN.w / 2 - 0.08, WIN.h - 0.08]} />
        <meshPhysicalMaterial color="#cfe0ff" transparent opacity={0.12} roughness={0.05} side={THREE.DoubleSide} depthWrite={false} />
      </mesh>
    </group>
  )
  return (
    <group position={[WIN.x, WIN.y, -D]}>
      {/* the night outside */}
      <mesh position={[0, 0, -T - 0.06]}>
        <planeGeometry args={[WIN.w + 0.3, WIN.h + 0.3]} />
        <meshBasicMaterial map={tex.sky} toneMapped={false} />
      </mesh>
      <mesh position={[0, 0, -T - 0.055]}>
        <planeGeometry args={[WIN.w + 0.3, WIN.h + 0.3]} />
        <meshBasicMaterial ref={day} color="#ffd79a" transparent opacity={0} toneMapped={false} />
      </mesh>
      {/* iron grill in the wall */}
      {Array.from({ length: 7 }, (_, i) => (
        <mesh key={i} position={[-WIN.w / 2 + (WIN.w / 8) * (i + 1), 0, -T / 2]} castShadow>
          <cylinderGeometry args={[0.012, 0.012, WIN.h, 8]} />
          <M c="#1d2629" r={0.5} m={0.5} />
        </mesh>
      ))}
      <mesh position={[0, 0, -T / 2]} castShadow>
        <boxGeometry args={[WIN.w, 0.025, 0.025]} />
        <M c="#1d2629" r={0.5} m={0.5} />
      </mesh>
      {/* frame and sill */}
      <mesh position={[0, -WIN.h / 2 - 0.03, 0.07]} castShadow receiveShadow>
        <boxGeometry args={[WIN.w + 0.24, 0.05, 0.16]} />
        <M c={C.cut} r={0.7} />
      </mesh>
      {/* shutters open into the room */}
      <group position={[-WIN.w / 2, 0, 0]}>
        <group ref={left}>
          <group position={[WIN.w / 2, 0, 0]}>{shutter(1)}</group>
        </group>
      </group>
      <group position={[WIN.w / 2, 0, 0]}>
        <group ref={right}>
          <group position={[-WIN.w / 2, 0, 0]}>{shutter(-1)}</group>
        </group>
      </group>
      {/* curtain rod and curtains */}
      <mesh position={[0, WIN.h / 2 + 0.2, 0.12]} rotation={[0, 0, Math.PI / 2]}>
        <cylinderGeometry args={[0.015, 0.015, WIN.w + 1.1, 10]} />
        <M c="#b48a4a" r={0.4} m={0.6} />
      </mesh>
      {[-1, 1].map((s) => (
        <mesh key={s} geometry={curtain} position={[s * (WIN.w / 2 + 0.3), -0.05, 0.12]} castShadow receiveShadow>
          <M c={C.curtain} r={0.95} side={THREE.DoubleSide} />
        </mesh>
      ))}
      {labels && (
        <Html position={[0, WIN.h / 2 + 0.42, 0.2]} center>
          <Tag on={angle > 0}>{state.window === 'open' ? 'Window open' : state.window === 'crack' ? 'Window a little open' : 'Window shut'}</Tag>
        </Html>
      )}
    </group>
  )
}

/** A faint shaft of moonlight from the window to the floor. */
const Moonbeam = memo(function Moonbeam({ tex, dawn }: { tex: Tex; dawn: RefObject<number> }) {
  const beam = useRef<THREE.MeshBasicMaterial>(null)
  const tint = useMemo(() => [new THREE.Color('#9db8ff'), new THREE.Color('#ffc56e')], [])
  useFrame(() => {
    if (!beam.current) return
    beam.current.color.copy(tint[0]).lerp(tint[1], dawn.current)
    beam.current.opacity = 0.11 + 0.26 * dawn.current
  })
  const geometry = useMemo(() => {
    const l = WIN.x - WIN.w / 2 + 0.08
    const r = WIN.x + WIN.w / 2 - 0.08
    const b = WIN.y - WIN.h / 2 + 0.05
    const t = WIN.y + WIN.h / 2 - 0.05
    const top = [new THREE.Vector3(l, t, -D), new THREE.Vector3(r, t, -D), new THREE.Vector3(r, b, -D), new THREE.Vector3(l, b, -D)]
    const down = top.map((p) => p.clone().addScaledVector(MOON, p.y / -MOON.y))
    const pos: number[] = []
    const uv: number[] = []
    for (let i = 0; i < 4; i++) {
      const a = top[i]
      const b2 = top[(i + 1) % 4]
      const c = down[(i + 1) % 4]
      const d = down[i]
      pos.push(...a.toArray(), ...b2.toArray(), ...c.toArray(), ...a.toArray(), ...c.toArray(), ...d.toArray())
      uv.push(0, 1, 1, 1, 1, 0, 0, 1, 1, 0, 0, 0)
    }
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2))
    return g
  }, [])
  return (
    <mesh geometry={geometry}>
      <meshBasicMaterial ref={beam} color="#9db8ff" alphaMap={tex.beam} transparent opacity={0.11} side={THREE.DoubleSide} depthWrite={false} blending={THREE.AdditiveBlending} />
    </mesh>
  )
})


const Bed = memo(function Bed({ sleepers, tex }: { sleepers: number; tex: Tex }) {
  const z0 = -D
  const n = Math.min(Math.max(sleepers, 0), 3)
  const xs = n === 1 ? [0] : n === 2 ? [-0.42, 0.42] : n === 3 ? [-0.6, 0, 0.6] : []
  const cz = z0 + BED.len / 2
  return (
    <group position={[BED.x, 0, 0]}>
      {/* frame, legs and headboard */}
      <RoundedBox args={[BED.w + 0.1, 0.3, BED.len]} radius={0.03} position={[0, 0.27, cz]} castShadow receiveShadow>
        <M c={C.wood} r={0.6} />
      </RoundedBox>
      {[-1, 1].map((sx) => (
        <mesh key={sx} position={[(sx * (BED.w - 0.02)) / 2, 0.06, z0 + BED.len - 0.06]} castShadow>
          <boxGeometry args={[0.09, 0.12, 0.09]} />
          <M c={C.woodDark} r={0.6} />
        </mesh>
      ))}
      <RoundedBox args={[BED.w + 0.16, 1.12, 0.1]} radius={0.04} position={[0, 0.56, z0 + 0.06]} castShadow receiveShadow>
        <M c={C.woodDark} r={0.55} />
      </RoundedBox>
      <RoundedBox args={[BED.w - 0.2, 0.36, 0.04]} radius={0.02} position={[0, 0.88, z0 + 0.12]} castShadow>
        <M c={C.wood} r={0.5} />
      </RoundedBox>
      {/* mattress */}
      <RoundedBox args={[BED.w - 0.02, 0.18, BED.len - 0.16]} radius={0.06} position={[0, 0.5, cz + 0.04]} castShadow receiveShadow>
        <M c={C.sheet} r={0.95} />
      </RoundedBox>
      {/* pillows and heads */}
      {xs.map((x) => (
        <group key={x}>
          <RoundedBox args={[0.48, 0.12, 0.3]} radius={0.055} position={[x, 0.64, z0 + 0.32]} castShadow receiveShadow>
            <M c={C.pillow} r={0.95} />
          </RoundedBox>
          <mesh position={[x, 0.76, z0 + 0.42]} castShadow>
            <sphereGeometry args={[0.105, 24, 24]} />
            <M c="#8a573a" r={0.7} />
          </mesh>
          <mesh position={[x, 0.79, z0 + 0.38]} scale={[1, 0.9, 1]} castShadow>
            <sphereGeometry args={[0.108, 24, 24]} />
            <M c="#1b1411" r={0.6} />
          </mesh>
        </group>
      ))}
      {/* the razai, with people under it */}
      <RoundedBox args={[BED.w + 0.04, 0.12, 1.5]} radius={0.05} position={[0, 0.63, z0 + 1.35]} castShadow receiveShadow>
        <M map={tex.quilt} r={0.95} />
      </RoundedBox>
      {xs.map((x) => (
        <mesh key={x} position={[x, 0.66, z0 + 1.18]} rotation={[Math.PI / 2, 0, 0]} scale={[1, 1, 0.62]} castShadow receiveShadow>
          <capsuleGeometry args={[0.17, 0.95, 8, 20]} />
          <M map={tex.quilt} r={0.95} />
        </mesh>
      ))}
      {[-1, 1].map((sx) => (
        <mesh key={sx} position={[(sx * (BED.w + 0.06)) / 2, 0.5, z0 + 1.35]} castShadow>
          <boxGeometry args={[0.03, 0.3, 1.5]} />
          <M map={tex.quilt} r={0.95} />
        </mesh>
      ))}
    </group>
  )
})


const Almirah = memo(function Almirah() {
  const x = -W + 0.29
  return (
    <group position={[x, 0, -1.33]}>
      <RoundedBox args={[0.56, 1.86, 0.96]} radius={0.025} position={[0, 0.97, 0]} castShadow receiveShadow>
        <M c={C.steel} r={0.42} m={0.35} />
      </RoundedBox>
      <mesh position={[0, 1.93, 0]} castShadow>
        <boxGeometry args={[0.6, 0.05, 1.0]} />
        <M c="#6a817a" r={0.4} m={0.35} />
      </mesh>
      <mesh position={[0.282, 0.97, 0]}>
        <boxGeometry args={[0.005, 1.74, 0.008]} />
        <M c="#2f3a37" />
      </mesh>
      {[-0.06, 0.06].map((dz) => (
        <mesh key={dz} position={[0.3, 1.0, dz]} castShadow>
          <boxGeometry args={[0.03, 0.2, 0.025]} />
          <M c="#d9dcd8" r={0.25} m={0.8} />
        </mesh>
      ))}
      <mesh position={[0.29, 1.25, 0.09]}>
        <boxGeometry args={[0.01, 0.06, 0.04]} />
        <M c="#c9a24a" r={0.3} m={0.8} />
      </mesh>
      {[-1, 1].map((sz) => (
        <mesh key={sz} position={[0, 0.02, sz * 0.42]}>
          <boxGeometry args={[0.5, 0.04, 0.06]} />
          <M c="#2f3a37" />
        </mesh>
      ))}
    </group>
  )
})


const Door = memo(function Door() {
  return (
    <group position={[-W, 0, 1.25]} rotation={[0, Math.PI / 2, 0]}>
      {(
        [
          [0, 2.08, 1.06, 0.08],
          [-0.49, 1.04, 0.08, 2.08],
          [0.49, 1.04, 0.08, 2.08],
        ] as const
      ).map(([x, y, w, h], i) => (
        <mesh key={i} position={[x, y, 0.025]} castShadow receiveShadow>
          <boxGeometry args={[w, h, 0.05]} />
          <M c={C.woodDark} r={0.55} />
        </mesh>
      ))}
      <mesh position={[0, 1.02, 0.02]} castShadow receiveShadow>
        <boxGeometry args={[0.9, 2.02, 0.04]} />
        <M c={C.wood} r={0.6} />
      </mesh>
      {[0.55, 1.5].map((y) => (
        <mesh key={y} position={[0, y, 0.045]} castShadow>
          <boxGeometry args={[0.66, y < 1 ? 0.62 : 0.76, 0.015]} />
          <M c="#7c5038" r={0.55} />
        </mesh>
      ))}
      <mesh position={[0.34, 1.02, 0.08]} castShadow>
        <sphereGeometry args={[0.03, 16, 16]} />
        <M c="#c9a24a" r={0.3} m={0.8} />
      </mesh>
      <mesh position={[0.3, 1.5, 0.06]}>
        <boxGeometry args={[0.1, 0.025, 0.03]} />
        <M c="#c9a24a" r={0.3} m={0.8} />
      </mesh>
    </group>
  )
})


/** The blue zero-watt night bulb above the door. */
const NightBulb = memo(function NightBulb({ tex }: { tex: Tex }) {
  return (
    <group position={[-W + 0.1, 2.38, 1.25]}>
      <mesh>
        <sphereGeometry args={[0.045, 16, 16]} />
        <meshBasicMaterial color="#9cc8ff" toneMapped={false} />
      </mesh>
      <sprite scale={0.55}>
        <spriteMaterial map={tex.glow} color="#6fa8ff" transparent opacity={0.5} depthWrite={false} blending={THREE.AdditiveBlending} />
      </sprite>
      <pointLight color="#7fb2ff" intensity={0.9} distance={4} decay={2} />
    </group>
  )
})


function WallClock({ time }: { time?: number }) {
  const d = new Date((time ?? Date.now()) + 5.5 * 3_600_000)
  const h = d.getUTCHours() % 12
  const m = d.getUTCMinutes()
  return (
    <group position={[BED.x, 2.15, -D + 0.03]}>
      <mesh rotation={[Math.PI / 2, 0, 0]} castShadow>
        <cylinderGeometry args={[0.2, 0.2, 0.03, 40]} />
        <M c="#f4efe3" r={0.6} />
      </mesh>
      <mesh position={[0, 0, 0.005]}>
        <torusGeometry args={[0.2, 0.022, 10, 40]} />
        <M c={C.woodDark} r={0.5} />
      </mesh>
      {Array.from({ length: 12 }, (_, i) => (
        <mesh key={i} position={[Math.sin((i / 12) * Math.PI * 2) * 0.155, Math.cos((i / 12) * Math.PI * 2) * 0.155, 0.018]} rotation={[0, 0, (-i / 12) * Math.PI * 2]}>
          <boxGeometry args={[0.012, i % 3 ? 0.02 : 0.04, 0.004]} />
          <M c="#2b2622" />
        </mesh>
      ))}
      <group rotation={[0, 0, -((h + m / 60) / 12) * Math.PI * 2]}>
        <mesh position={[0, 0.045, 0.022]}>
          <boxGeometry args={[0.022, 0.1, 0.006]} />
          <M c="#1d1a17" />
        </mesh>
      </group>
      <group rotation={[0, 0, -(m / 60) * Math.PI * 2]}>
        <mesh position={[0, 0.068, 0.026]}>
          <boxGeometry args={[0.014, 0.145, 0.006]} />
          <M c="#1d1a17" />
        </mesh>
      </group>
    </group>
  )
}

const Calendar = memo(function Calendar({ tex }: { tex: Tex }) {
  return (
    <mesh position={[-W + 0.012, 1.5, -0.32]} rotation={[0, Math.PI / 2, 0]} castShadow>
      <planeGeometry args={[0.34, 0.48]} />
      <M map={tex.calendar} r={0.9} />
    </mesh>
  )
})


const Rug = memo(function Rug({ tex }: { tex: Tex }) {
  return (
    <mesh rotation={[-Math.PI / 2, 0, 0]} position={[BED.x, 0.008, 0.95]} receiveShadow>
      <planeGeometry args={[1.8, 1.05]} />
      <M map={tex.rug} r={1} />
    </mesh>
  )
})


/** The Subah Tak box on a stool by the bed: the LCD glows and the light shows the state of the air. */
function SensorBox({ live, labels }: { live: RefObject<Live>; labels: boolean }) {
  const led = useRef<THREE.MeshBasicMaterial>(null)
  useFrame(({ clock }) => {
    const v = live.current.index
    const c = v >= 100 ? '#ff3b3b' : v >= 55 ? '#ffb020' : '#2ee59d'
    if (led.current) {
      led.current.color.set(c)
      led.current.opacity = v >= 100 ? 0.4 + 0.6 * Math.abs(Math.sin(clock.elapsedTime * 4)) : 1
    }
  })
  return (
    <group position={[-0.06, 0, -1.72]}>
      <RoundedBox args={[0.44, 0.5, 0.44]} radius={0.03} position={[0, 0.25, 0]} castShadow receiveShadow>
        <M c={C.wood} r={0.6} />
      </RoundedBox>
      <group position={[0, 0.5, 0.02]} rotation={[0, 0.55, 0]}>
        <RoundedBox args={[0.3, 0.16, 0.16]} radius={0.02} position={[0, 0.08, 0]} castShadow>
          <M c="#d9dde2" r={0.5} />
        </RoundedBox>
        <mesh position={[-0.03, 0.09, 0.081]}>
          <planeGeometry args={[0.17, 0.06]} />
          <meshBasicMaterial color="#5fe3b0" toneMapped={false} />
        </mesh>
        <mesh position={[0.1, 0.09, 0.082]}>
          <circleGeometry args={[0.016, 16]} />
          <meshBasicMaterial ref={led} color="#2ee59d" transparent toneMapped={false} />
        </mesh>
      </group>
      {labels && (
        <Html position={[0, 0.95, 0]} center>
          <Tag>Subah Tak box</Tag>
        </Html>
      )}
    </group>
  )
}

const LpgCylinder = memo(function LpgCylinder() {
  const body = useMemo(() => {
    const pts = [
      [0, 0],
      [0.13, 0],
      [0.14, 0.015],
      [0.14, 0.06],
      [0.155, 0.075],
      [0.17, 0.11],
      [0.17, 0.62],
      [0.155, 0.69],
      [0.115, 0.745],
      [0.06, 0.775],
      [0.035, 0.785],
      [0, 0.785],
    ].map(([x, y]) => new THREE.Vector2(x, y))
    return new THREE.LatheGeometry(pts, 40)
  }, [])
  return (
    <group position={[CYL.x, 0, CYL.z]}>
      <mesh geometry={body} castShadow receiveShadow>
        <M c={C.cylinder} r={0.32} m={0.15} />
      </mesh>
      <mesh position={[0, 0.84, 0]} castShadow>
        <cylinderGeometry args={[0.1, 0.1, 0.09, 32, 1, true]} />
        <M c={C.cylinder} r={0.35} m={0.15} side={THREE.DoubleSide} />
      </mesh>
      <mesh position={[0, 0.8, 0]} castShadow>
        <cylinderGeometry args={[0.03, 0.035, 0.06, 16]} />
        <M c="#9aa0a6" r={0.3} m={0.8} />
      </mesh>
      <mesh position={[0, 0.84, 0]} castShadow>
        <cylinderGeometry args={[0.045, 0.045, 0.035, 16]} />
        <M c="#22262b" r={0.5} />
      </mesh>
    </group>
  )
})


/** Where a point on the heater (in its own frame) sits in the room. */
function onHeater(x: number, y: number, z: number) {
  const c = Math.cos(HEATER.turn)
  const s = Math.sin(HEATER.turn)
  return new THREE.Vector3(HEATER.x + x * c + z * s, y, HEATER.z - x * s + z * c)
}

const Hose = memo(function Hose() {
  const geometry = useMemo(() => {
    const start = new THREE.Vector3(CYL.x, 0.86, CYL.z)
    const end = onHeater(0.22, 0.2, -0.17)
    const curve = new THREE.CatmullRomCurve3([
      start,
      new THREE.Vector3(CYL.x + 0.12, 0.7, CYL.z + 0.12),
      new THREE.Vector3((CYL.x + end.x) / 2, 0.03, (CYL.z + end.z) / 2 + 0.15),
      end.clone().add(new THREE.Vector3(0, -0.15, 0.05)),
      end,
    ])
    return new THREE.TubeGeometry(curve, 60, 0.017, 8, false)
  }, [])
  return (
    <mesh geometry={geometry} castShadow>
      <M c="#e0782c" r={0.55} />
    </mesh>
  )
})


function HeaterModel({ state, tex, labels }: { state: RoomState; tex: Tex; labels: boolean }) {
  const light = useRef<THREE.PointLight>(null)
  const halo = useRef<THREE.SpriteMaterial>(null)
  const on = state.heater !== 'off'
  useFrame(({ clock }) => {
    const t = clock.elapsedTime
    const flick = 1 + Math.sin(t * 7.3) * 0.06 + Math.sin(t * 13.1) * 0.04
    if (light.current) light.current.intensity = on ? 7.5 * flick : 0
    if (halo.current) halo.current.opacity = on ? 0.5 * flick : 0
  })
  const glowing = <meshBasicMaterial map={tex.ceramic} color={on ? '#ffffff' : '#3b3431'} toneMapped={false} />
  const labelText = on ? (state.heater === 'angithi' ? 'Angithi burning' : 'Gas heater on') : 'Heater off'
  if (state.heater === 'angithi') {
    return (
      <group position={[HEATER.x, 0, HEATER.z]}>
        <pointLight ref={light} position={[0, 0.7, 0]} color="#ff7a2e" distance={0} decay={2} />
        {[0, 1, 2].map((i) => (
          <mesh key={i} position={[Math.cos((i / 3) * Math.PI * 2) * 0.17, 0.06, Math.sin((i / 3) * Math.PI * 2) * 0.17]} castShadow>
            <cylinderGeometry args={[0.018, 0.018, 0.12, 8]} />
            <M c="#2a2522" r={0.5} m={0.5} />
          </mesh>
        ))}
        <mesh position={[0, 0.27, 0]} castShadow receiveShadow>
          <cylinderGeometry args={[0.3, 0.2, 0.3, 32, 1, true]} />
          <M c="#3b302b" r={0.6} m={0.45} side={THREE.DoubleSide} />
        </mesh>
        {Array.from({ length: 14 }, (_, i) => (
          <mesh key={i} position={[Math.cos(i * 2.4) * 0.19 * Math.sqrt((i + 1) / 14), 0.38 + (i % 3) * 0.015, Math.sin(i * 2.4) * 0.19 * Math.sqrt((i + 1) / 14)]} rotation={[i, i * 2, 0]}>
            <dodecahedronGeometry args={[0.055, 0]} />
            <meshBasicMaterial color={on ? (i % 3 ? '#ff6a1f' : '#ffb14a') : '#2c2826'} toneMapped={false} />
          </mesh>
        ))}
        <sprite position={[0, 0.5, 0]} scale={1.5}>
          <spriteMaterial ref={halo} map={tex.glow} color="#ff6a1f" transparent depthWrite={false} blending={THREE.AdditiveBlending} />
        </sprite>
        {labels && (
          <Html position={[0, 1.0, 0]} center>
            <Tag on={on}>{labelText}</Tag>
          </Html>
        )}
      </group>
    )
  }
  return (
    <group>
      <group position={[HEATER.x, 0, HEATER.z]} rotation={[0, HEATER.turn, 0]}>
        <pointLight ref={light} position={[0, 0.55, 0.5]} color="#ff7a2e" distance={0} decay={2} />
        <RoundedBox args={[0.64, 0.8, 0.34]} radius={0.04} position={[0, 0.46, 0]} castShadow receiveShadow>
          <M c={C.enamel} r={0.4} m={0.1} />
        </RoundedBox>
        <mesh position={[0, 0.5, 0.168]}>
          <boxGeometry args={[0.54, 0.52, 0.01]} />
          <M c="#1d1b1c" r={0.5} />
        </mesh>
        {[-0.175, 0, 0.175].map((x) => (
          <mesh key={x} position={[x, 0.5, 0.175]}>
            <planeGeometry args={[0.15, 0.46]} />
            {glowing}
          </mesh>
        ))}
        {[0.33, 0.5, 0.67].map((y) => (
          <mesh key={y} position={[0, y, 0.2]} rotation={[0, 0, Math.PI / 2]}>
            <cylinderGeometry args={[0.006, 0.006, 0.54, 6]} />
            <M c="#c7c2b8" r={0.3} m={0.8} />
          </mesh>
        ))}
        <mesh position={[0.22, 0.88, 0.05]}>
          <cylinderGeometry args={[0.035, 0.035, 0.03, 20]} />
          <M c="#2a2a2c" r={0.4} />
        </mesh>
        {[-1, 1].flatMap((sx) =>
          [-1, 1].map((sz) => (
            <mesh key={`${sx}${sz}`} position={[sx * 0.26, 0.03, sz * 0.12]}>
              <sphereGeometry args={[0.03, 12, 12]} />
              <M c="#2a2a2c" r={0.4} />
            </mesh>
          )),
        )}
        <sprite position={[0, 0.5, 0.42]} scale={1.7}>
          <spriteMaterial ref={halo} map={tex.glow} color="#ff6a1f" transparent depthWrite={false} blending={THREE.AdditiveBlending} />
        </sprite>
        {labels && (
          <Html position={[0, 1.15, 0]} center>
            <Tag on={on}>{labelText}</Tag>
          </Html>
        )}
      </group>
      <LpgCylinder />
      <Hose />
    </group>
  )
}

function ExhaustFan({ state, labels }: { state: RoomState; labels: boolean }) {
  const blades = useRef<THREE.Group>(null)
  const speed = useRef(0)
  useFrame((_, dt) => {
    speed.current += ((state.fan ? 14 : 0) - speed.current) * Math.min(dt * 1.5, 1)
    if (blades.current) blades.current.rotation.z += speed.current * dt
  })
  if (!state.hasFan) return null
  return (
    <group position={[-W, FAN.y, FAN.z]} rotation={[0, Math.PI / 2, 0]}>
      <mesh position={[0, 0, 0.004]}>
        <circleGeometry args={[0.27, 40]} />
        <meshBasicMaterial color="#05080f" />
      </mesh>
      <mesh position={[0, 0, 0.03]} castShadow>
        <torusGeometry args={[0.28, 0.035, 12, 48]} />
        <M c="#e8e3d8" r={0.5} />
      </mesh>
      <group ref={blades} position={[0, 0, 0.04]}>
        {[0, 1, 2, 3].map((i) => (
          <mesh key={i} rotation={[0, 0.35, (i * Math.PI) / 2]} position={[Math.cos((i * Math.PI) / 2) * 0.12, Math.sin((i * Math.PI) / 2) * 0.12, 0]}>
            <boxGeometry args={[0.2, 0.08, 0.008]} />
            <M c="#d6d2c8" r={0.5} />
          </mesh>
        ))}
        <mesh rotation={[Math.PI / 2, 0, 0]}>
          <cylinderGeometry args={[0.04, 0.04, 0.04, 20]} />
          <M c="#9da3a8" r={0.3} m={0.6} />
        </mesh>
      </group>
      {[0.12, 0.2].map((r) => (
        <mesh key={r} position={[0, 0, 0.07]}>
          <torusGeometry args={[r, 0.004, 6, 40]} />
          <M c="#e8e3d8" r={0.5} />
        </mesh>
      ))}
      {labels && (
        <Html position={[0, -0.48, 0.1]} center>
          <Tag on={state.fan}>{state.fan ? 'Exhaust fan on' : 'Exhaust fan off'}</Tag>
        </Html>
      )}
    </group>
  )
}

/** Head height on the bed. When the smoke layer reaches it, the air is past the danger line. */
const DangerLine = memo(function DangerLine({ labels }: { labels: boolean }) {
  const props = { color: '#ff5d52', lineWidth: 1.6, dashed: true, dashSize: 0.09, gapSize: 0.06, transparent: true, opacity: 0.75 }
  return (
    <group>
      <Line points={[[-W, FACE, -D + 0.006], [W, FACE, -D + 0.006]]} {...props} />
      <Line points={[[-W + 0.006, FACE, -D], [-W + 0.006, FACE, D]]} {...props} />
      {labels && (
        <Html position={[-W + 0.02, FACE + 0.12, -0.45]} center>
          <Tag>Danger line · face height</Tag>
        </Html>
      )}
    </group>
  )
})


type Live = { index: number; bottom: number; colour: THREE.Color }

/** Soft clouds: a plume rising from the heater, the layer under the ceiling, and wisps leaving by window or fan. */
function SmokeClouds({ state, live, tex }: { state: RoomState; live: RefObject<Live>; tex: Tex }) {
  const PLUME = 16
  const LAYER = 34
  const EXIT = 12
  const refs = useRef<(THREE.Sprite | null)[]>([])
  const seeds = useMemo(() => {
    const r = rand(42)
    return Array.from({ length: PLUME + LAYER + EXIT }, () => ({ a: r(), b: r(), c: r(), d: r(), e: r() }))
  }, [])
  const heaterTop = useMemo(() => (state.heater === 'angithi' ? new THREE.Vector3(HEATER.x, 0.45, HEATER.z) : onHeater(0, 0.9, 0)), [state.heater])
  const winExit = useMemo(() => new THREE.Vector3(WIN.x, WIN.y, -D - 0.1), [])
  const fanExit = useMemo(() => new THREE.Vector3(-W - 0.1, FAN.y, FAN.z), [])
  const tmp = useMemo(() => new THREE.Vector3(), [])

  useFrame(({ clock }) => {
    const t = clock.elapsedTime
    const L = live.current
    const amount = Math.min(L.index / 40, 1)
    const on = state.heater !== 'off'
    const exitTo = state.fan && state.hasFan ? fanExit : state.window === 'open' || state.window === 'crack' ? winExit : null
    refs.current.forEach((s, i) => {
      if (!s) return
      const k = seeds[i]
      const mat = s.material as THREE.SpriteMaterial
      mat.color.copy(L.colour).offsetHSL(0, -0.04, 0.08)
      mat.rotation = i * 1.7 + t * 0.06 * (k.b - 0.5)
      if (i < PLUME) {
        const p = (t * 0.11 + k.a) % 1
        const top = Math.max(L.bottom + 0.25, 1.4)
        s.position.set(
          heaterTop.x + Math.sin(t * 0.7 + k.b * 6) * 0.12 * p + (k.c - 0.5) * 0.5 * p,
          heaterTop.y + p * (top - heaterTop.y + 0.4),
          heaterTop.z + Math.cos(t * 0.6 + k.d * 6) * 0.12 * p + (k.e - 0.5) * 0.5 * p,
        )
        s.scale.setScalar(0.22 + p * 1.0)
        mat.opacity = on ? Math.pow(Math.sin(p * Math.PI), 1.3) * (0.1 + 0.1 * amount) : 0
      } else if (i < PLUME + LAYER) {
        const x = ((k.a * 4.4 + t * 0.03 * (k.b < 0.5 ? 1 : -1) + 2.2) % 4.4) - 2.2
        const z = -1.8 + k.c * 3.3
        const y = L.bottom + 0.15 + k.d * Math.max(H - 0.35 - L.bottom, 0.05)
        s.position.set(x, y, z)
        s.scale.setScalar(1.0 + k.e * 0.9)
        const edge = Math.min(1, (2.2 - Math.abs(x)) / 0.5)
        mat.opacity = amount * (0.16 + 0.12 * k.b) * edge
      } else {
        if (!exitTo) {
          mat.opacity = 0
          return
        }
        const p = (t * 0.16 + k.a) % 1
        tmp.set(-1.6 + k.b * 3.2, Math.max(L.bottom + 0.3, 1.6) + k.c * 0.6, -1.4 + k.d * 2.8)
        s.position.copy(tmp).lerp(exitTo, p * p)
        s.scale.setScalar(0.7 - p * 0.45)
        mat.opacity = Math.sin(p * Math.PI) * (0.08 + 0.18 * amount)
      }
    })
  })
  return (
    <group>
      {seeds.map((_, i) => (
        <sprite key={i} ref={(el) => void (refs.current[i] = el)}>
          <spriteMaterial map={tex.cloud} transparent opacity={0} depthWrite={false} rotation={i * 1.7} />
        </sprite>
      ))}
    </group>
  )
}

function Tag({ children, on = false }: { children: ReactNode; on?: boolean }) {
  return (
    <div
      className={`pointer-events-none rounded-full px-2.5 py-1 text-[11px] font-medium whitespace-nowrap shadow-lg backdrop-blur-md ${on ? 'bg-amber-300/90 text-amber-950' : 'bg-white/85 text-slate-800'}`}
    >
      {children}
    </div>
  )
}

/**
 * The mohalla: the room is the top floor of a house, and the neighbours' roofs run off into the haze with parapets,
 * water tanks, stair heads, washing lines and a few lit windows. Everything is instanced, so it is six draw calls.
 */
/** Far roofs thin out to nothing, so whatever sky the page paints behind the canvas shows through. */
const fade = {
  transparent: true,
  onBeforeCompile: (shader: THREE.WebGLProgramParametersWithUniforms) => {
    shader.fragmentShader = shader.fragmentShader.replace('#include <fog_fragment>', '#include <fog_fragment>\n#ifdef USE_FOG\n gl_FragColor.a *= 1.0 - smoothstep(20.5, 30.5, vFogDepth);\n#endif')
  },
}
const nearFirst = (a: { p: number[] }, b: { p: number[] }) => b.p[0] + b.p[2] - a.p[0] - a.p[2]
const WASH = ['#4f948c', '#d97a86', '#d9a86a', '#7b86b8', '#cdbfae', '#b0654e', '#8fae93', '#b98bb4']
const CELL = 5.9
const GROUND = -11
const Mohalla = memo(function Mohalla({ dawn }: { dawn: RefObject<number> }) {
  const lit = useRef<THREE.MeshBasicMaterial>(null)
  const parts = useMemo(() => {
    const r = rand(4711)
    type Box = { p: [number, number, number]; s: [number, number, number]; c: string }
    const solid: Box[] = []
    const glow: Box[] = []
    const dark: Box[] = []
    const tanks: Box[] = []
    const windows = (x: number, z: number, w: number, d: number, top: number, odds: number) => {
      for (let row = 0; row < 3; row++) {
        const y = top - 1.25 - row * 2.1
        for (const k of [-0.27, 0.27]) {
          if (r() > 0.22) (r() < odds ? glow : dark).push({ p: [x + w * k, y, z + d / 2 + 0.012], s: [0.62, 0.85, 0.03], c: '#fff' })
          if (r() > 0.22) (r() < odds ? glow : dark).push({ p: [x + w / 2 + 0.012, y, z + d * k], s: [0.03, 0.85, 0.62], c: '#fff' })
        }
      }
    }
    // our own house, under the room
    const hw = 2 * W + T
    const hd = 2 * D + T
    solid.push({ p: [-T / 2, (GROUND - 0.4) / 2, -T / 2], s: [hw - 0.14, -GROUND - 0.4, hd - 0.14], c: '#d97a86' })
    solid.push({ p: [-T / 2, -0.36, -T / 2], s: [hw + 0.5, 0.14, hd + 0.5], c: '#f3dcc0' })
    solid.push({ p: [-T / 2, -2.75, -T / 2], s: [hw + 0.02, 0.16, hd + 0.02], c: '#f3dcc0' })
    for (const [x, w] of [[-1.35, 0.95], [1.15, 0.95]] as const) {
      solid.push({ p: [x, -1.62, D + 0.1], s: [w + 0.22, 1.4, 0.06], c: '#f3dcc0' })
      solid.push({ p: [x, -0.86, D + 0.2], s: [w + 0.5, 0.07, 0.42], c: '#2f6c66' })
      ;(x < 0 ? glow : dark).push({ p: [x, -1.62, D + 0.14], s: [w, 1.18, 0.03], c: '#fff' })
    }
    for (const z of [-0.95, 0.95]) {
      solid.push({ p: [W + 0.0, -1.62, z], s: [0.06, 1.4, 1.15], c: '#f3dcc0' })
      solid.push({ p: [W + 0.12, -0.86, z], s: [0.42, 0.07, 1.4], c: '#2f6c66' })
      dark.push({ p: [W + 0.04, -1.62, z], s: [0.03, 1.18, 0.92], c: '#fff' })
    }
    // the neighbours
    for (let gx = -5; gx <= 5; gx++)
      for (let gz = -5; gz <= 5; gz++) {
        if ((gx === 0 && gz === 0) || gx + gz > 1 || Math.abs(gx - gz) > 7) continue
        const w = 4.3 + r() * 1.1
        const d = 4.3 + r() * 1.1
        const x = gx * CELL + (r() - 0.5) * 0.5
        const z = gz * CELL + (r() - 0.5) * 0.5
        const top = -2.1 - r() * 2.6 - (gx + gz >= 0 ? 0.9 : 0)
        const c = WASH[Math.floor(r() * WASH.length)]
        solid.push({ p: [x, (top + GROUND) / 2, z], s: [w, top - GROUND, d], c })
        for (const e of [-1, 1]) {
          solid.push({ p: [x + (e * (w - 0.14)) / 2, top + 0.24, z], s: [0.14, 0.48, d], c })
          solid.push({ p: [x, top + 0.24, z + (e * (d - 0.14)) / 2], s: [w, 0.48, 0.14], c })
        }
        windows(x, z, w, d, top, 0.2)
        if (r() > 0.35) {
          const hx = x - w / 2 + 0.95
          const hz = z - d / 2 + 0.95
          solid.push({ p: [hx, top + 0.7, hz], s: [1.5, 1.4, 1.5], c })
          tanks.push({ p: [hx, top + 1.83, hz], s: [0.46, 0.86, 0.46], c: '#15131f' })
        } else tanks.push({ p: [x + w / 4, top + 0.5, z - d / 4], s: [0.5, 0.95, 0.5], c: '#15131f' })
        if (r() > 0.5)
          for (let k = 0; k < 5; k++) {
            const tall = 0.42 + r() * 0.3
            solid.push({ p: [x - 0.9 + k * 0.48, top + 1.2 - tall / 2, z + d / 4], s: [0.36, tall, 0.03], c: ['#f4ead8', '#b4232f', '#e8a22b', '#4b6fb0', '#f4ead8'][Math.floor(r() * 5)] })
          }
      }
    for (const list of [solid, glow, dark, tanks]) list.sort(nearFirst)
    return { solid, glow, dark, tanks }
  }, [])
  const fill = (list: { p: number[]; s: number[]; c: string }[], tint: boolean) => (m: THREE.InstancedMesh | null) => {
    if (!m) return
    const o = new THREE.Object3D()
    const c = new THREE.Color()
    list.forEach((b, i) => {
      o.position.set(b.p[0], b.p[1], b.p[2])
      o.scale.set(b.s[0], b.s[1], b.s[2])
      o.updateMatrix()
      m.setMatrixAt(i, o.matrix)
      if (tint) m.setColorAt(i, c.set(b.c))
    })
    m.instanceMatrix.needsUpdate = true
    if (m.instanceColor) m.instanceColor.needsUpdate = true
    m.computeBoundingSphere()
  }
  const warm = useMemo(() => new THREE.Color('#ffbf62'), [])
  const asleep = useMemo(() => new THREE.Color('#5d6f86'), [])
  useFrame(() => void lit.current?.color.copy(warm).lerp(asleep, dawn.current))
  return (
    <group>
      <instancedMesh ref={fill(parts.solid, true)} args={[undefined, undefined, parts.solid.length]} receiveShadow>
        <boxGeometry />
        <meshStandardMaterial roughness={0.95} {...fade} />
      </instancedMesh>
      <instancedMesh ref={fill(parts.tanks, true)} args={[undefined, undefined, parts.tanks.length]}>
        <cylinderGeometry args={[1, 1, 1, 20]} />
        <meshStandardMaterial roughness={0.6} {...fade} />
      </instancedMesh>
      <instancedMesh ref={fill(parts.dark, false)} args={[undefined, undefined, parts.dark.length]}>
        <boxGeometry />
        <meshStandardMaterial color="#27324d" roughness={0.4} {...fade} />
      </instancedMesh>
      <instancedMesh ref={fill(parts.glow, false)} args={[undefined, undefined, parts.glow.length]}>
        <boxGeometry />
        <meshBasicMaterial ref={lit} color="#ffbf62" toneMapped={false} {...fade} />
      </instancedMesh>
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, GROUND, 0]}>
        <planeGeometry args={[160, 160]} />
        <meshStandardMaterial color="#4a3f58" roughness={1} {...fade} />
      </mesh>
    </group>
  )
})

/** Winter kites that go up over the roofs once the sun is out. */
const KITES: [number, number, number, number, string, string][] = [
  [-9, 3.6, -3.5, 0.62, '#b4232f', '#ffb52e'],
  [-5.2, 4.9, -6.5, 0.5, '#0f6b63', '#fff1e4'],
  [1.5, 5.4, -9, 0.55, '#ffffff', '#b4232f'],
  [-11.5, 5.6, -8, 0.42, '#5b2a86', '#ffb52e'],
]
function Kites({ dawn }: { dawn: RefObject<number> }) {
  const g = useRef<THREE.Group>(null)
  useFrame(({ clock }) => {
    const up = Math.min(Math.max((dawn.current - 0.45) / 0.55, 0), 1)
    if (!g.current) return
    g.current.visible = up > 0.01
    g.current.children.forEach((k, i) => {
      const t = clock.elapsedTime * 0.5 + i * 2
      const [x, y, z] = KITES[i]
      k.position.set(x + Math.sin(t) * 0.5, y - (1 - up) * 6 + Math.sin(t * 1.7) * 0.22, z)
      k.rotation.set(0, Math.PI / 4, Math.sin(t * 1.3) * 0.22)
    })
  })
  return (
    <group ref={g} visible={false}>
      {KITES.map(([, , , s, a, b], i) => (
        <group key={i} scale={s}>
          <mesh rotation={[0, 0, Math.PI / 4]}>
            <planeGeometry args={[1.2, 1.2]} />
            <meshBasicMaterial color={a} side={THREE.DoubleSide} toneMapped={false} fog={false} />
          </mesh>
          <mesh position={[0, 0.18, 0.01]} rotation={[0, 0, Math.PI / 4]}>
            <planeGeometry args={[0.6, 0.6]} />
            <meshBasicMaterial color={b} side={THREE.DoubleSide} toneMapped={false} fog={false} />
          </mesh>
          <mesh position={[0, -1.05, 0]}>
            <coneGeometry args={[0.2, 0.42, 3]} />
            <meshBasicMaterial color={b} toneMapped={false} fog={false} />
          </mesh>
        </group>
      ))}
    </group>
  )
}

const NIGHT_FOG = new THREE.Color('#4a2f74')
const DAWN_FOG = new THREE.Color('#ffc98f')
/** Light and haze for the mohalla, moving from a moonlit night (0) to a low winter sun (1). */
function Daylight({ dawn }: { dawn: RefObject<number> }) {
  const amb = useRef<THREE.AmbientLight>(null)
  const hemi = useRef<THREE.HemisphereLight>(null)
  const front = useRef<THREE.DirectionalLight>(null)
  const fog = useMemo(() => new THREE.Fog(NIGHT_FOG.clone(), 21, 39), [])
  const c = useMemo(() => ({ a0: new THREE.Color('#8a86d8'), a1: new THREE.Color('#ffe2c4'), s0: new THREE.Color('#8e8cf0'), s1: new THREE.Color('#ffe9cf'), f0: new THREE.Color('#b9b4ff'), f1: new THREE.Color('#ffd9b0') }), [])
  const { scene } = useThree()
  useLayoutEffect(() => {
    scene.fog = fog
    return () => void (scene.fog = null)
  }, [scene, fog])
  useFrame(() => {
    const d = dawn.current
    fog.color.copy(NIGHT_FOG).lerp(DAWN_FOG, d)
    if (amb.current) {
      amb.current.intensity = 0.42 + 0.5 * d
      amb.current.color.copy(c.a0).lerp(c.a1, d)
    }
    if (hemi.current) {
      hemi.current.intensity = 0.55 + 0.75 * d
      hemi.current.color.copy(c.s0).lerp(c.s1, d)
    }
    if (front.current) {
      front.current.intensity = 0.5 + 0.8 * d
      front.current.color.copy(c.f0).lerp(c.f1, d)
    }
  })
  return (
    <>
      <ambientLight ref={amb} />
      <hemisphereLight ref={hemi} args={['#8e8cf0', '#4a2c3c', 0.55]} />
      <directionalLight ref={front} position={[6, 7, 9]} />
    </>
  )
}

type Frame = { x: number; y: number; w: number; h: number } | null

/**
 * Places the model inside `frame` (a box in canvas pixels, or the whole canvas) by zoom and view offset, and adds
 * the cinematic motion: an opening move, a slow turn with the pointer, and a turn as the page scrolls.
 */
function Camera({ frame, moving, motionGroup, scrollTurn, progress }: { frame: RefObject<Frame>; moving: boolean; motionGroup: RefObject<THREE.Group | null>; scrollTurn: boolean; progress?: number }) {
  const { camera, size } = useThree()
  const pointer = useRef({ x: 0, y: 0 })
  const cur = useRef({ rx: 0, ry: 0 })
  const along = useRef(0)
  const start = useRef<number | null>(null)
  useLayoutEffect(() => {
    camera.position.set(10, 9.2, 10)
    camera.lookAt(0, 1.22, 0)
  }, [camera])
  useLayoutEffect(() => {
    if (!moving) return
    const move = (e: PointerEvent) => {
      pointer.current.x = (e.clientX / window.innerWidth) * 2 - 1
      pointer.current.y = (e.clientY / window.innerHeight) * 2 - 1
    }
    window.addEventListener('pointermove', move, { passive: true })
    return () => window.removeEventListener('pointermove', move)
  }, [moving])

  useFrame(({ clock }, dt) => {
    const cam = camera as THREE.OrthographicCamera
    const W = size.width
    const Hh = size.height
    const f = frame.current ?? { x: 0, y: 0, w: W, h: Hh }
    let zoom = Math.min(f.w / 7.3, f.h / 6.7)
    if (moving && motionGroup.current) {
      start.current ??= clock.elapsedTime
      const k = Math.min((clock.elapsedTime - start.current) / 3.4, 1)
      const intro = 1 - Math.pow(1 - k, 3)
      const scroll = scrollTurn ? Math.min(Math.max(window.scrollY / (window.innerHeight * 0.9), 0), 1) : 0
      const ease = 1 - Math.exp(-dt * 2.5)
      if (progress !== undefined) along.current += (progress - along.current) * ease
      const orbit = progress === undefined ? 0 : (along.current - 0.4) * 0.55
      cur.current.ry += (pointer.current.x * 0.14 - cur.current.ry) * ease
      cur.current.rx += (pointer.current.y * 0.05 - cur.current.rx) * ease
      const g = motionGroup.current
      g.rotation.y = cur.current.ry - (1 - intro) * 0.85 + scroll * 0.5 + orbit + Math.sin(clock.elapsedTime * 0.12) * 0.035
      g.rotation.x = cur.current.rx
      g.position.y = -(1 - intro) * 0.5
      zoom *= (0.8 + 0.2 * intro) * (1 + scroll * 0.16 + along.current * 0.1)
    }
    cam.zoom = zoom
    const dx = f.x + f.w / 2 - W / 2
    const dy = f.y + f.h / 2 - Hh / 2
    cam.setViewOffset(W, Hh, -dx, -dy, W, Hh)
    cam.updateProjectionMatrix()
  })
  return null
}

/** A red light that pulses in the room while the air is past the danger line. */
function Beacon({ live }: { live: RefObject<Live> }) {
  const light = useRef<THREE.PointLight>(null)
  useFrame(({ clock }) => {
    if (light.current) light.current.intensity = live.current.index >= 100 ? 3.5 * (0.5 + 0.5 * Math.sin(clock.elapsedTime * 5)) : 0
  })
  return <pointLight ref={light} position={[0.2, 2.3, -0.4]} color="#ff2a2a" distance={0} decay={2} />
}

function Scene({
  state,
  mode,
  frame,
  onReady,
  scrollTurn,
  response,
  morning,
  progress,
}: {
  state: RoomState
  mode: Mode
  frame: RefObject<Frame>
  onReady: () => void
  scrollTurn: boolean
  response: number
  morning: number
  progress?: number
}) {
  const dawn = useRef(morning)
  const sun = useRef<THREE.DirectionalLight>(null)
  const sunTint = useMemo(() => [new THREE.Color('#a9bfff'), new THREE.Color('#ffc27a')], [])
  const tex = useTextures()
  const labels = mode === 'interactive'
  const outside = mode === 'mohalla'
  const room = useRef<THREE.Group>(null)
  const motionGroup = useRef<THREE.Group>(null)
  const live = useRef<Live>({ index: 0, bottom: H, colour: smokeColour(0) })
  const ready = useRef(false)

  useFrame(({ clock }, dt) => {
    const L = live.current
    const step = Math.min(dt, 0.05)
    dawn.current += (morning - dawn.current) * Math.min(Math.min(dt, 0.5) * 4, 1)
    if (sun.current) {
      sun.current.color.copy(sunTint[0]).lerp(sunTint[1], dawn.current)
      sun.current.intensity = 2.4 + 1.9 * dawn.current
    }
    L.index += (state.index - L.index) * Math.min(Math.min(dt, 0.5) * response, 1)
    const v = Math.max(L.index, 0)
    L.bottom = H - 0.08 - (H - 0.08 - FACE) * Math.min(v / 100, 1.3)
    L.colour.lerp(smokeColour(v), Math.min(step * 2, 1))
    smoke.uBottom.value = L.bottom
    smoke.uLayer.value = Math.min(v / 25, 1) * (0.5 + 0.3 * Math.min(v / 110, 1))
    smoke.uHaze.value = 0.02 + 0.16 * Math.min(v / 120, 1)
    smoke.uColor.value.copy(L.colour)
    smoke.uTime.value = clock.elapsedTime
    if (room.current) smoke.uRoomInv.value.copy(room.current.matrixWorld).invert()
    if (!ready.current) {
      ready.current = true
      onReady()
    }
  })

  return (
    <>
      <Camera frame={frame} moving={outside} progress={progress} motionGroup={motionGroup} scrollTurn={scrollTurn} />
      {outside ? (
        <Daylight dawn={dawn} />
      ) : (
        <>
          <ambientLight intensity={0.16} color="#7086c0" />
          <hemisphereLight args={['#9fb4ff', '#3a281c', 0.42]} />
          <directionalLight position={[6, 7, 9]} intensity={0.32} color="#c7d3ff" />
        </>
      )}
      <group ref={motionGroup}>
        <PresentationControls global snap cursor={labels} enabled={labels} polar={[-0.12, 0.18]} azimuth={[-0.6, 0.6]} speed={1.4}>
          <group ref={room}>
            <directionalLight
              ref={sun}
              position={[-4.3, 6, -7.5]}
              intensity={2.4}
              color="#a9bfff"
              castShadow
              shadow-mapSize={[2048, 2048]}
              shadow-bias={-0.0006}
              shadow-normalBias={0.02}
              shadow-camera-left={-6}
              shadow-camera-right={6}
              shadow-camera-top={6}
              shadow-camera-bottom={-6}
              shadow-camera-near={0.5}
              shadow-camera-far={30}
            />
            <Shell tex={tex} />
            {outside && <Mohalla dawn={dawn} />}
            {outside && <Kites dawn={dawn} />}
            <Window state={state} tex={tex} labels={labels} dawn={dawn} />
            <Moonbeam tex={tex} dawn={dawn} />
            <Bed sleepers={state.sleepers ?? 3} tex={tex} />
            <Almirah />
            <Door />
            <NightBulb tex={tex} />
            <WallClock time={state.time} />
            <Calendar tex={tex} />
            <Rug tex={tex} />
            <SensorBox live={live} labels={labels} />
            <HeaterModel state={state} tex={tex} labels={labels} />
            <ExhaustFan state={state} labels={labels} />
            <DangerLine labels={labels} />
            <Beacon live={live} />
            <SmokeClouds state={state} live={live} tex={tex} />
          </group>
        </PresentationControls>
      </group>
    </>
  )
}

/** The 3D room. Pass `frameRef` to place the model inside that element's box within a larger scene. */
export function Room3D({
  state,
  height = 440,
  mode = 'interactive',
  frameRef,
  scrollTurn = true,
  response = 0.9,
  morning = 0,
  progress,
}: {
  state: RoomState
  height?: number | string
  mode?: Mode
  frameRef?: RefObject<HTMLElement | null>
  /** turn the model as the page scrolls (for the opening screen) */
  scrollTurn?: boolean
  /** how quickly the smoke follows the index, per second */
  response?: number
  /** 0 = night, 1 = the sun is up (mohalla mode) */
  morning?: number
  /** 0 to 1 along a story: the camera walks slowly round the house */
  progress?: number
}) {
  const box = useRef<HTMLDivElement>(null)
  const frame = useRef<Frame>(null)
  const [ready, setReady] = useState(false)
  const [visible, setVisible] = useState(true)
  useEffect(() => {
    const el = box.current
    if (!el) return
    const update = () => {
      const target = frameRef?.current
      if (!target) return void (frame.current = null)
      const a = target.getBoundingClientRect()
      const b = el.getBoundingClientRect()
      frame.current = { x: a.left - b.left, y: a.top - b.top, w: a.width, h: a.height }
    }
    const ro = new ResizeObserver(update)
    ro.observe(el)
    if (frameRef?.current) ro.observe(frameRef.current)
    window.addEventListener('resize', update)
    update()
    const io = new IntersectionObserver(([e]) => setVisible(e.isIntersecting), { rootMargin: '100px' })
    io.observe(el)
    return () => {
      ro.disconnect()
      io.disconnect()
      window.removeEventListener('resize', update)
    }
  }, [frameRef])
  return (
    <div
      ref={box}
      className="relative h-full w-full transition-opacity duration-[1400ms] ease-out"
      style={{ height, opacity: ready ? 1 : 0 }}
      aria-label={`3D model of the room: air at ${Math.round(state.index)}, the danger line is 100`}
      role="img"
    >
      <Canvas
        orthographic
        shadows="soft"
        dpr={[1, 2]}
        frameloop={visible ? 'always' : 'never'}
        resize={{ scroll: false, debounce: 0 }}
        camera={{ position: [10, 9.2, 10], zoom: 90, near: -50, far: 100 }}
        gl={{ antialias: true, alpha: true, toneMapping: THREE.ACESFilmicToneMapping, toneMappingExposure: 1.15, powerPreference: 'high-performance' }}
      >
        <Scene state={state} mode={mode} frame={frame} onReady={() => setReady(true)} scrollTurn={scrollTurn} response={response} morning={morning} progress={progress} />
      </Canvas>
      {mode === 'interactive' && <p className="pointer-events-none absolute right-3 bottom-2 text-[11px] text-slate-400/70">Drag to turn the room</p>}
    </div>
  )
}
