// A loud two-tone siren made with the Web Audio API, so the alarm needs no sound file and works offline.
let ctx: AudioContext | undefined
let osc: OscillatorNode | undefined
let gain: GainNode | undefined
let timer: ReturnType<typeof setInterval> | undefined

export const siren = {
  /** Browsers only allow sound after a tap: call this from the "turn on sound" button. */
  unlock() {
    ctx ??= new AudioContext()
    void ctx.resume()
  },
  start() {
    if (!ctx || osc) return
    osc = ctx.createOscillator()
    gain = ctx.createGain()
    osc.type = 'square'
    gain.gain.value = 0.25
    osc.connect(gain).connect(ctx.destination)
    osc.start()
    let high = false
    timer = setInterval(() => {
      high = !high
      osc?.frequency.setValueAtTime(high ? 1250 : 820, ctx!.currentTime)
    }, 450)
  },
  stop() {
    if (timer) clearInterval(timer)
    osc?.stop()
    osc?.disconnect()
    gain?.disconnect()
    osc = undefined
    gain = undefined
    timer = undefined
  },
}
