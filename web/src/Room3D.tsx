// The room in 3D: a cutaway bedroom on a winter night with the gas made visible. Thousands of particles
// leave the heater and fill the room; how many show, and their colour, follow the live Smoke-Gas Index.
// An open window lets them stream out; a running exhaust fan pulls them out. Drag to look around.
import { Canvas, useFrame } from '@react-three/fiber'
import { ContactShadows, Html, OrbitControls, RoundedBox } from '@react-three/drei'
import { useMemo, useRef } from 'react'
import * as THREE from 'three'
import type { Heater } from '../../core/src/index.ts'

export interface RoomState {
  index: number
  heater: Heater
  window: 'closed' | 'crack' | 'open' | 'unknown'
  fan: boolean
  hasFan: boolean
  sleepers?: number
}

const ROOM = { x: 3, z: 2.5, h: 3 } // half width, half depth, height
const HEATER = new THREE.Vector3(2.15, 0.95, 1.15)
const WINDOW = new THREE.Vector3(-0.8, 1.75, -ROOM.z)
const FAN = new THREE.Vector3(-ROOM.x, 2.35, 0.6)
const N = 2600

function levelColour(v: number) {
  const stops: [number, THREE.Color][] = [
    [0, new THREE.Color('#5ec8c4')],
    [55, new THREE.Color('#9fd6a0')],
    [80, new THREE.Color('#f5c84a')],
    [100, new THREE.Color('#f0643c')],
    [150, new THREE.Color('#d61f3a')],
  ]
  const x = Math.min(Math.max(v, 0), 150)
  for (let i = 1; i < stops.length; i++) {
    if (x <= stops[i][0]) return stops[i - 1][1].clone().lerp(stops[i][1], (x - stops[i - 1][0]) / (stops[i][0] - stops[i - 1][0]))
  }
  return stops[stops.length - 1][1].clone()
}

/** A soft round sprite drawn once on a canvas, so each particle reads as a wisp, not a square. */
function useSprite() {
  return useMemo(() => {
    const c = document.createElement('canvas')
    c.width = c.height = 64
    const g = c.getContext('2d')!
    const grad = g.createRadialGradient(32, 32, 0, 32, 32, 32)
    grad.addColorStop(0, 'rgba(255,255,255,1)')
    grad.addColorStop(0.35, 'rgba(255,255,255,0.55)')
    grad.addColorStop(1, 'rgba(255,255,255,0)')
    g.fillStyle = grad
    g.fillRect(0, 0, 64, 64)
    const tex = new THREE.CanvasTexture(c)
    tex.colorSpace = THREE.SRGBColorSpace
    return tex
  }, [])
}

function Gas({ state }: { state: RoomState }) {
  const sprite = useSprite()
  const points = useRef<THREE.Points>(null)
  const material = useRef<THREE.PointsMaterial>(null)
  const { positions, velocity } = useMemo(() => {
    const positions = new Float32Array(N * 3)
    const velocity = new Float32Array(N * 3)
    for (let i = 0; i < N; i++) {
      positions[i * 3] = (Math.random() * 2 - 1) * (ROOM.x - 0.15)
      positions[i * 3 + 1] = 0.1 + Math.random() * (ROOM.h - 0.25)
      positions[i * 3 + 2] = (Math.random() * 2 - 1) * (ROOM.z - 0.15)
    }
    return { positions, velocity }
  }, [])
  const target = useRef({ density: 0, colour: levelColour(0) })

  useFrame((_, dt) => {
    const step = Math.min(dt, 0.05)
    const want = Math.min(state.index / 125, 1)
    const t = target.current
    t.density += (want - t.density) * Math.min(step * 1.5, 1)
    t.colour.lerp(levelColour(state.index), Math.min(step * 2, 1))
    const visible = Math.max(30, Math.floor(N * (0.04 + 0.96 * t.density)))
    const geo = points.current!.geometry
    geo.setDrawRange(0, visible)
    material.current!.color.copy(t.colour)
    material.current!.opacity = 0.18 + 0.5 * t.density

    const windowPull = state.window === 'open' ? 1.6 : state.window === 'crack' ? 0.7 : 0
    const fanPull = state.fan && state.hasFan ? 1.4 : 0
    const heaterOn = state.heater !== 'off'
    for (let i = 0; i < visible; i++) {
      const k = i * 3
      let x = positions[k]
      let y = positions[k + 1]
      let z = positions[k + 2]
      // slow swirl and drift, warm air rising
      velocity[k] += (Math.random() - 0.5) * 0.9 * step
      velocity[k + 1] += ((Math.random() - 0.5) * 0.7 + 0.08) * step
      velocity[k + 2] += (Math.random() - 0.5) * 0.9 * step
      // a plume above the heater
      if (heaterOn && i % 9 === 0) {
        const dx = HEATER.x - x
        const dz = HEATER.z - z
        if (dx * dx + dz * dz < 0.5) velocity[k + 1] += 1.1 * step
      }
      // out through the window or the fan
      if (windowPull) {
        const dx = WINDOW.x - x
        const dy = WINDOW.y - y
        const dz = WINDOW.z - z
        const d = Math.hypot(dx, dy, dz) + 0.3
        velocity[k] += (dx / d) * windowPull * step * 0.9
        velocity[k + 1] += (dy / d) * windowPull * step * 0.9
        velocity[k + 2] += (dz / d) * windowPull * step * 0.9
      }
      if (fanPull) {
        const dx = FAN.x - x
        const dy = FAN.y - y
        const dz = FAN.z - z
        const d = Math.hypot(dx, dy, dz) + 0.3
        velocity[k] += (dx / d) * fanPull * step
        velocity[k + 1] += (dy / d) * fanPull * step
        velocity[k + 2] += (dz / d) * fanPull * step
      }
      velocity[k] *= 0.96
      velocity[k + 1] *= 0.96
      velocity[k + 2] *= 0.96
      x += velocity[k] * step
      y += velocity[k + 1] * step
      z += velocity[k + 2] * step
      const outWindow = windowPull && z < -ROOM.z + 0.12 && Math.abs(x - WINDOW.x) < 0.85 && Math.abs(y - WINDOW.y) < 0.65
      const outFan = fanPull && x < -ROOM.x + 0.25 && Math.hypot(y - FAN.y, z - FAN.z) < 0.4
      if (outWindow || outFan) {
        // gone outside: a new puff leaves the heater (or appears somewhere in the room if it is off)
        if (heaterOn) {
          x = HEATER.x + (Math.random() - 0.5) * 0.4
          y = HEATER.y + Math.random() * 0.2
          z = HEATER.z + (Math.random() - 0.5) * 0.3
        } else {
          x = (Math.random() * 2 - 1) * (ROOM.x - 0.3)
          y = 0.2 + Math.random() * 2.5
          z = (Math.random() * 2 - 1) * (ROOM.z - 0.3)
        }
        velocity[k] = velocity[k + 1] = velocity[k + 2] = 0
      }
      // the walls, floor and ceiling (the cut-away front is an invisible wall)
      if (x < -ROOM.x + 0.08 || x > ROOM.x - 0.08) velocity[k] *= -0.5
      if (y < 0.06 || y > ROOM.h - 0.08) velocity[k + 1] *= -0.5
      if (z < -ROOM.z + 0.08 || z > ROOM.z - 0.08) velocity[k + 2] *= -0.5
      positions[k] = Math.min(Math.max(x, -ROOM.x + 0.06), ROOM.x - 0.06)
      positions[k + 1] = Math.min(Math.max(y, 0.05), ROOM.h - 0.05)
      positions[k + 2] = Math.min(Math.max(z, -ROOM.z + 0.06), ROOM.z - 0.06)
    }
    geo.attributes.position.needsUpdate = true
  })

  return (
    <points ref={points}>
      <bufferGeometry>
        <bufferAttribute attach="attributes-position" args={[positions, 3]} />
      </bufferGeometry>
      <pointsMaterial ref={material} map={sprite} size={0.22} sizeAttenuation transparent depthWrite={false} blending={THREE.AdditiveBlending} />
    </points>
  )
}

function Tag({ children, tone = 'muted' }: { children: string; tone?: 'muted' | 'on' | 'bad' }) {
  return (
    <div
      className={`pointer-events-none rounded-full border px-2.5 py-0.5 text-[11px] font-medium whitespace-nowrap backdrop-blur-sm ${
        tone === 'on' ? 'border-amber-300/50 bg-amber-300/15 text-amber-200' : tone === 'bad' ? 'border-red-400/50 bg-red-500/15 text-red-200' : 'border-white/15 bg-black/40 text-slate-200'
      }`}
    >
      {children}
    </div>
  )
}

function Window({ state }: { state: RoomState }) {
  const sash = useRef<THREE.Group>(null)
  const angle = state.window === 'open' ? -1.15 : state.window === 'crack' ? -0.3 : 0
  useFrame((_, dt) => {
    if (sash.current) sash.current.rotation.y += (angle - sash.current.rotation.y) * Math.min(dt * 4, 1)
  })
  const frame = '#2e3a4c'
  return (
    <group position={[WINDOW.x, WINDOW.y, -ROOM.z + 0.02]}>
      {/* the night outside */}
      <mesh position={[0, 0, -0.03]}>
        <planeGeometry args={[1.7, 1.25]} />
        <meshBasicMaterial color="#0b1a3a" />
      </mesh>
      <mesh position={[0.45, 0.32, -0.02]}>
        <circleGeometry args={[0.11, 32]} />
        <meshBasicMaterial color="#dfe6ff" />
      </mesh>
      {[
        [0, 0.64, 1.78, 0.07],
        [0, -0.64, 1.78, 0.07],
        [-0.86, 0, 0.07, 1.34],
        [0.86, 0, 0.07, 1.34],
      ].map(([x, y, w, h], i) => (
        <mesh key={i} position={[x, y, 0.02]}>
          <boxGeometry args={[w, h, 0.08]} />
          <meshStandardMaterial color={frame} roughness={0.6} />
        </mesh>
      ))}
      {/* fixed left pane */}
      <mesh position={[-0.42, 0, 0.01]}>
        <boxGeometry args={[0.8, 1.22, 0.02]} />
        <meshPhysicalMaterial color="#9fb6ff" transparent opacity={0.16} roughness={0.05} metalness={0.1} />
      </mesh>
      {/* the sash that opens, hinged on its right edge */}
      <group position={[0.82, 0, 0.03]}>
        <group ref={sash}>
          <mesh position={[-0.4, 0, 0]}>
            <boxGeometry args={[0.8, 1.22, 0.02]} />
            <meshPhysicalMaterial color="#9fb6ff" transparent opacity={0.16} roughness={0.05} metalness={0.1} />
          </mesh>
          <mesh position={[-0.4, 0, 0.012]}>
            <boxGeometry args={[0.82, 0.04, 0.04]} />
            <meshStandardMaterial color={frame} />
          </mesh>
        </group>
      </group>
      <Html position={[0, 0.88, 0.1]} center>
        <Tag tone={state.window === 'closed' || state.window === 'unknown' ? 'muted' : 'on'}>
          {state.window === 'closed' ? 'Window shut' : state.window === 'crack' ? 'Window a little open' : state.window === 'open' ? 'Window open' : 'Window'}
        </Tag>
      </Html>
    </group>
  )
}

function ExhaustFan({ state }: { state: RoomState }) {
  const blades = useRef<THREE.Group>(null)
  useFrame((_, dt) => {
    if (blades.current && state.fan) blades.current.rotation.x += dt * 14
  })
  if (!state.hasFan) return null
  return (
    <group position={[FAN.x + 0.05, FAN.y, FAN.z]}>
      {/* housing: a short drum set into the wall, facing into the room */}
      <mesh rotation={[0, 0, Math.PI / 2]}>
        <cylinderGeometry args={[0.38, 0.38, 0.1, 40]} />
        <meshStandardMaterial color="#202a37" metalness={0.5} roughness={0.4} />
      </mesh>
      <mesh rotation={[0, 0, Math.PI / 2]} position={[0.051, 0, 0]}>
        <ringGeometry args={[0.3, 0.37, 40]} />
        <meshStandardMaterial color="#3a4a60" side={THREE.DoubleSide} />
      </mesh>
      <group ref={blades} position={[0.07, 0, 0]}>
        {[0, 1, 2, 3].map((i) => (
          <mesh key={i} rotation={[(i * Math.PI) / 2, 0, 0]} position={[0, 0, 0]}>
            <boxGeometry args={[0.02, 0.52, 0.09]} />
            <meshStandardMaterial color={state.fan ? '#bdefff' : '#7d8ba0'} emissive={state.fan ? '#2aa7cc' : '#000000'} emissiveIntensity={state.fan ? 0.8 : 0} />
          </mesh>
        ))}
        <mesh rotation={[0, 0, Math.PI / 2]}>
          <cylinderGeometry args={[0.06, 0.06, 0.05, 20]} />
          <meshStandardMaterial color="#c8d3e0" />
        </mesh>
      </group>
      <Html position={[0.1, -0.6, 0]} center>
        <Tag tone={state.fan ? 'on' : 'muted'}>{state.fan ? 'Exhaust fan on' : 'Exhaust fan off'}</Tag>
      </Html>
    </group>
  )
}

function HeaterModel({ state }: { state: RoomState }) {
  const light = useRef<THREE.PointLight>(null)
  const on = state.heater !== 'off'
  useFrame(({ clock }) => {
    if (light.current) light.current.intensity = on ? 7 + Math.sin(clock.elapsedTime * 7) * 0.8 + Math.sin(clock.elapsedTime * 13) * 0.5 : 0
  })
  return (
    <group position={[HEATER.x, 0, HEATER.z]}>
      <pointLight ref={light} position={[0, 0.7, 0.35]} color="#ff8a3a" distance={5} decay={1.6} />
      {state.heater === 'angithi' ? (
        <group>
          <mesh position={[0, 0.18, 0]}>
            <cylinderGeometry args={[0.36, 0.22, 0.32, 32, 1, true]} />
            <meshStandardMaterial color="#4a2f22" side={THREE.DoubleSide} roughness={0.9} />
          </mesh>
          {Array.from({ length: 9 }, (_, i) => (
            <mesh key={i} position={[Math.cos(i * 0.7) * 0.18 * ((i % 3) / 2), 0.33, Math.sin(i * 0.7) * 0.18 * ((i % 3) / 2)]}>
              <sphereGeometry args={[0.07, 12, 12]} />
              <meshStandardMaterial color="#2b1a12" emissive={on ? '#ff5a1f' : '#000'} emissiveIntensity={on ? 2.2 : 0} />
            </mesh>
          ))}
        </group>
      ) : (
        <group>
          <RoundedBox args={[0.62, 0.95, 0.36]} radius={0.05} position={[0, 0.48, 0]}>
            <meshStandardMaterial color="#2c3444" metalness={0.3} roughness={0.45} />
          </RoundedBox>
          {[0.32, 0.5, 0.68].map((y) => (
            <mesh key={y} position={[0, y, 0.185]}>
              <boxGeometry args={[0.46, 0.09, 0.02]} />
              <meshStandardMaterial color="#331a10" emissive={on ? '#ff6a1a' : '#000'} emissiveIntensity={on ? 2.6 : 0} />
            </mesh>
          ))}
          {/* the LPG cylinder beside it */}
          <mesh position={[-0.62, 0.42, -0.02]}>
            <cylinderGeometry args={[0.19, 0.19, 0.84, 28]} />
            <meshStandardMaterial color="#b3261e" metalness={0.2} roughness={0.4} />
          </mesh>
          <mesh position={[-0.62, 0.9, -0.02]}>
            <cylinderGeometry args={[0.07, 0.1, 0.12, 16]} />
            <meshStandardMaterial color="#7a1a15" />
          </mesh>
        </group>
      )}
      <Html position={[0.35, 1.3, 0.35]} center>
        <Tag tone={on ? 'on' : 'muted'}>{on ? (state.heater === 'angithi' ? 'Angithi burning' : 'Gas heater on') : 'Heater off'}</Tag>
      </Html>
    </group>
  )
}

function Bed({ sleepers = 3 }: { sleepers?: number }) {
  return (
    <group position={[0.3, 0, -0.95]}>
      <RoundedBox args={[2.6, 0.38, 1.75]} radius={0.06} position={[0, 0.22, 0]}>
        <meshStandardMaterial color="#5b4030" roughness={0.8} />
      </RoundedBox>
      <RoundedBox args={[0.12, 0.95, 1.75]} radius={0.04} position={[-1.32, 0.5, 0]}>
        <meshStandardMaterial color="#4a3326" roughness={0.8} />
      </RoundedBox>
      <RoundedBox args={[2.45, 0.2, 1.62]} radius={0.08} position={[0.04, 0.5, 0]}>
        <meshStandardMaterial color="#d7dceb" roughness={0.95} />
      </RoundedBox>
      {Array.from({ length: Math.min(sleepers, 3) }, (_, i) => (
        <group key={i} position={[0, 0, -0.5 + i * 0.5]}>
          <RoundedBox args={[0.34, 0.12, 0.42]} radius={0.05} position={[-0.98, 0.66, 0]}>
            <meshStandardMaterial color="#eef1f8" />
          </RoundedBox>
          <mesh position={[-0.98, 0.76, 0]}>
            <sphereGeometry args={[0.12, 20, 20]} />
            <meshStandardMaterial color="#6b4a36" roughness={0.9} />
          </mesh>
          <mesh position={[0.25, 0.68, 0]} rotation={[0, 0, Math.PI / 2]}>
            <capsuleGeometry args={[0.17, 1.4, 8, 16]} />
            <meshStandardMaterial color={['#3f5fae', '#7a4fa3', '#2f7f86'][i]} roughness={0.9} />
          </mesh>
        </group>
      ))}
    </group>
  )
}

function Shell({ danger }: { danger: boolean }) {
  return (
    <group>
      <mesh rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
        <planeGeometry args={[ROOM.x * 2, ROOM.z * 2]} />
        <meshStandardMaterial color="#5a4330" roughness={0.8} />
      </mesh>
      {/* floor boards */}
      {Array.from({ length: 9 }, (_, i) => (
        <mesh key={i} rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.002, -ROOM.z + 0.28 + i * 0.56]}>
          <planeGeometry args={[ROOM.x * 2, 0.012]} />
          <meshBasicMaterial color="#3e2e22" />
        </mesh>
      ))}
      <mesh position={[0, ROOM.h / 2, -ROOM.z]}>
        <planeGeometry args={[ROOM.x * 2, ROOM.h]} />
        <meshStandardMaterial color={danger ? '#4a2a36' : '#34465f'} roughness={0.95} />
      </mesh>
      <mesh position={[-ROOM.x, ROOM.h / 2, 0]} rotation={[0, Math.PI / 2, 0]}>
        <planeGeometry args={[ROOM.z * 2, ROOM.h]} />
        <meshStandardMaterial color={danger ? '#3f2430' : '#2c3c53'} roughness={0.95} />
      </mesh>
      {/* skirting */}
      <mesh position={[0, 0.06, -ROOM.z + 0.01]}>
        <boxGeometry args={[ROOM.x * 2, 0.12, 0.02]} />
        <meshStandardMaterial color="#0f151e" />
      </mesh>
      <mesh position={[-ROOM.x + 0.01, 0.06, 0]}>
        <boxGeometry args={[0.02, 0.12, ROOM.z * 2]} />
        <meshStandardMaterial color="#0f151e" />
      </mesh>
    </group>
  )
}

export function Room3D({ state, height = 440, interactive = true }: { state: RoomState; height?: number; interactive?: boolean }) {
  const danger = state.index >= 100
  return (
    <div className="relative w-full overflow-hidden rounded-[inherit]" style={{ height }} aria-label={`3D view of the room: air at ${Math.round(state.index)} of 100`} role="img">
      <Canvas dpr={[1, 1.75]} camera={{ position: [5.0, 3.7, 5.7], fov: 38 }} gl={{ antialias: true }} onCreated={({ camera }) => camera.lookAt(0, 1.1, 0)}>
        <color attach="background" args={[danger ? '#1a0c14' : '#0c1320']} />
        <fog attach="fog" args={[danger ? '#1a0c14' : '#0c1320', 12, 24]} />
        <ambientLight intensity={0.55} color="#a9b9e0" />
        <hemisphereLight args={['#8fa8ff', '#3b2c22', 0.7]} />
        <directionalLight position={[-4, 6, 5]} intensity={1.5} color="#d6e0ff" />
        <pointLight position={[WINDOW.x, WINDOW.y, -ROOM.z + 0.4]} intensity={1.2} color="#7e9cff" distance={4} />
        {danger && <pointLight position={[0, 2.6, 0]} intensity={4} color="#ff3b3b" distance={7} />}
        <Shell danger={danger} />
        <Window state={state} />
        <ExhaustFan state={state} />
        <Bed sleepers={state.sleepers} />
        <HeaterModel state={state} />
        <Gas state={state} />
        <ContactShadows position={[0, 0.01, 0]} opacity={0.55} scale={10} blur={2.4} far={3} />
        {interactive && <OrbitControls target={[0, 1.1, 0]} enablePan={false} enableZoom={false} minPolarAngle={0.55} maxPolarAngle={1.32} minAzimuthAngle={-0.2} maxAzimuthAngle={1.25} />}
      </Canvas>
      {interactive && <p className="pointer-events-none absolute right-3 bottom-2 text-[11px] text-slate-400/70">Drag to look around</p>}
    </div>
  )
}
