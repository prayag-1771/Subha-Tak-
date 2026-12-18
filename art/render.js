import * as THREE from 'three/webgpu'
import { WebGPUPathTracer, OIDNDenoiser } from 'three-gpu-pathtracer/webgpu'
import { Denoiser, initUNetFromURL } from 'oidn-webgpu'
import { PhysicalCamera } from 'three-gpu-pathtracer'
import { buildRoom, setLight, camera } from './scene.js'
const Q = new URLSearchParams(location.search)
const W = +(Q.get('w') || 960), H = +(Q.get('h') || 540), SPP = +(Q.get('spp') || 64), shot = Q.get('shot') || 'wide'
const lights = (Q.get('lights') || 'heater').split(','), tag = Q.get('tag') || 'p'
const post = (name, body) => fetch(`http://127.0.0.1:5198/${name}`, { method: 'POST', body })
const log = (...a) => console.log(((performance.now() / 1000) | 0) + 's', ...a)
try {
  const canvas = document.getElementById('c')
  const renderer = new THREE.WebGPURenderer({ canvas, antialias: false, powerPreference: 'low-power', trackTimestamp: true, requiredLimits: { maxStorageBufferBindingSize: 1073741824, maxBufferSize: 1073741824 } })
  await renderer.init(); renderer.setPixelRatio(1); renderer.setSize(W, H); renderer.toneMapping = THREE.NoToneMapping
  const { scene } = await buildRoom({ window: Q.get('win') || 'shut', sleepers: Q.get('people') !== '0', heaterOn: true, kind: Q.get('kind') || 'gas', ...(Q.get('screen') ? { screen: Q.get('screen').split('|') } : {}), log })
  const cam = camera(shot, W / H, PhysicalCamera)
  log('scene ready')
  if (Q.get('depth')) {
    const { positionView, vec3, vec4, float, fract, floor } = await import('three/tsl')
    const far = +Q.get('depth'), rt = new THREE.RenderTarget(W, H, { type: THREE.FloatType, depthBuffer: true })
    const m = new THREE.MeshBasicNodeMaterial({ side: THREE.DoubleSide }); m.fragmentNode = vec4(positionView.z.negate(), 0, 0, 1)
    setLight(scene, 'heater'); scene.background = new THREE.Color(1000, 0, 0); scene.environment = null; scene.overrideMaterial = m
    scene.traverse((o) => { if (o.material?.transparent) o.visible = false })
    renderer.setRenderTarget(rt); await renderer.renderAsync(scene, cam); renderer.setRenderTarget(null)
    const px = await renderer.readRenderTargetPixelsAsync(rt, 0, 0, W, H)
    await post(`${tag}-depth.f32`, new Uint8Array(px.buffer, px.byteOffset, px.byteLength)); log('depth', px.constructor.name, px.length)
    scene.overrideMaterial = null
    if (Q.get('only') === 'depth') { window.__done = 'ok'; throw 0 }
  }
  const pt = new WebGPUPathTracer(renderer)
  pt.dynamicLowRes = false; pt.renderDelay = 0; pt.fadeDuration = 0; pt.maxBounces = +(Q.get('b') || 8); pt.clampIndirect = 6; pt.filterGlossyFactor = 1
  pt.targetFrameTime = +(Q.get('ft') || 90); pt.frameBudget = 400000; pt.adaptiveFrameBudget = true
  pt.setDenoiser(new OIDNDenoiser({ initUNetFromURL, auxWeightsUrl: '/public/w/rt_hdr_alb_nrm.tza', colorWeightsUrl: '/public/w/rt_hdr.tza' }))
  pt.maxSamples = SPP
  let first = true
  renderer.backend.device.lost.then((i) => log('LOST', i.reason, i.message))
  log('tris', (() => { let n = 0; scene.traverse((o) => { if (o.geometry) n += (o.geometry.index?.count ?? o.geometry.attributes.position.count) / 3 }); return n })())
  pt.addEventListener('progress', (e) => { if (e.stage !== window.__st) { window.__st = e.stage; log('stage', e.stage) } })
  for (const l of lights) {
    setLight(scene, l)
    // the scene is captured as a whole; only lights changed, but emissive triangles are part of the light tree
    await pt.setScene(scene, cam); pt.reset()
    const t0 = performance.now(); let last = 0
    await new Promise((res, rej) => {
      const tick = async () => {
        try {
          pt.renderSample()
          if (performance.now() - last > 15000) { last = performance.now(); const s = await pt.getSampleCountsAsync(); log(l, 'spp', s.avg?.toFixed?.(0), 'compiling', pt.compiling) }
          if (pt.complete) return res()
        } catch (e) { return rej(e) }
        requestAnimationFrame(tick)
      }
      tick()
    })
    const rt = new THREE.RenderTarget(W, H, { type: THREE.HalfFloatType, colorSpace: THREE.LinearSRGBColorSpace })
    pt.renderTo(rt, { output: 'beauty', resize: false })
    const px = await renderer.readRenderTargetPixelsAsync(rt, 0, 0, W, H)
    await post(`${tag}-${l}.f16`, new Uint8Array(px.buffer, px.byteOffset, px.byteLength))
    log(l, 'done', ((performance.now() - t0) / 1000).toFixed(1) + 's', px.constructor.name, px.length); rt.dispose(); first = false
  }
  window.__done = 'ok'
} catch (e) { if (e !== 0) console.log('FAIL', e?.stack || String(e)); window.__done ||= 'fail' }
