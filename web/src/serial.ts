// The real box, plugged into this computer by USB, read straight into the page with Web Serial (Chrome and
// Edge). The firmware sends one JSON line every 2 seconds at 115200 baud; this learns the room's clean air
// once the box has warmed up, scores every reading with the same Smoke-Gas Index, and runs the same forecast
// as the cloud, oxygen estimate included. Commands go back on the same line: F1 / F0 switch the fan, L<text> sets
// the screen's second line.
import { useEffect, useRef, useState } from 'react'
import { baselineFrom, boxOxygenLine, exhaustOf, forecast, smokeGasIndex, trackOxygen, type Baseline, type Forecast, type Oxygen, type OxygenSetup, type Reading } from '../../core/src/index.ts'
import { t } from './lang.ts'

interface Port {
  open(o: { baudRate: number }): Promise<void>
  close(): Promise<void>
  readable: ReadableStream<Uint8Array> | null
  writable: WritableStream<Uint8Array> | null
}
const serial = () => (navigator as unknown as { serial?: { requestPort(): Promise<Port> } }).serial

export const SERIAL_OK = typeof navigator !== 'undefined' && Boolean(serial())

/** One line from the firmware, as it sends it. */
export interface BoxLine {
  pm1: number
  pm25: number
  pm10: number
  gas: number
  air: number
  temp: number
  rh: number
  fan: number
  localDanger: number
  /** Firmware with the oxygen line: whether it is running the fan for the oxygen, and the line it holds. */
  oxyDanger?: number
  oxyLine?: number
  warm: number
}

export interface BoxRow extends Reading {
  index?: number
  localDanger: boolean
  oxyDanger: boolean
  oxyLine?: number
}

export type BoxStatus = 'idle' | 'connecting' | 'warming' | 'learning' | 'live' | 'closed' | 'error'

const CLEAN_READINGS = 15 // 30 seconds of clean air, after the firmware's own two-minute warm-up
const KEEP = 1500 // about 50 minutes of readings

/** `setup` is the room as the person describes it: which heater, how big, how many sleep there. */
export function useBox(line = 100, setup: OxygenSetup = { heater: 'gas-heater', size: 1, sleepers: 2 }) {
  const [status, setStatus] = useState<BoxStatus>('idle')
  const [error, setError] = useState('')
  const [rows, setRows] = useState<BoxRow[]>([])
  const [baseline, setBaseline] = useState<Baseline>()
  const [learnt, setLearnt] = useState(0)
  const [f, setF] = useState<Forecast>()
  const [o2, setO2] = useState<Oxygen>()
  const room = useRef(setup)
  room.current = setup
  const ox = useRef<Oxygen | undefined>(undefined)
  const sentLine = useRef<{ on: number; off: number } | undefined>(undefined)
  const port = useRef<Port | null>(null)
  const stopRead = useRef<() => Promise<void>>(undefined)
  const clean = useRef<Reading[]>([])
  const base = useRef<Baseline | undefined>(undefined)
  const all = useRef<BoxRow[]>([])

  const take = (raw: string) => {
    let j: BoxLine
    try {
      j = JSON.parse(raw)
    } catch {
      return // boot text or half a line
    }
    if (typeof j.pm25 !== 'number' || typeof j.gas !== 'number') return
    const r: BoxRow = { t: Date.now(), pm25: j.pm25, gas: j.gas, air: j.air, temp: j.temp, rh: j.rh, fan: j.fan === 1, localDanger: j.localDanger === 1, oxyDanger: j.oxyDanger === 1, oxyLine: j.oxyLine || undefined }
    if (!base.current) {
      if (j.warm !== 1) setStatus('warming')
      else {
        clean.current.push(r)
        setLearnt(clean.current.length)
        setStatus('learning')
        if (clean.current.length >= CLEAN_READINGS) {
          base.current = baselineFrom(clean.current)
          setBaseline(base.current)
        }
      }
    }
    const ix = base.current && smokeGasIndex(r, base.current)
    if (ix) {
      r.index = Math.round(ix.value * 10) / 10
      setStatus('live')
    }
    all.current = [...all.current, r].slice(-KEEP)
    setRows(all.current)
    const scored = all.current.filter((x) => x.index !== undefined && x.t > r.t - 40 * 60_000)
    const fNow = scored.length
      ? forecast(
          scored.map((x) => ({ t: x.t, v: x.index! })),
          { line },
        )
      : undefined
    if (fNow) setF(fNow)
    if (ix) {
      ox.current = trackOxygen(ox.current, { t: r.t, setup: room.current, exhaust: exhaustOf(ix), fast: fNow })
      setO2(ox.current)
      // hand the box its oxygen line, as the cloud does, so it can run the fan for the oxygen once unplugged
      const ln = boxOxygenLine(ox.current, room.current)
      if (ln && (!sentLine.current || Math.abs(ln.on - sentLine.current.on) > 0.1 * sentLine.current.on)) {
        sentLine.current = ln
        void send(`O${ln.on},${ln.off}`)
      }
    }
  }

  const connect = async () => {
    const s = serial()
    if (!s) return (setStatus('error'), setError(t('This browser cannot talk to USB devices. Open the page in Chrome or Edge on a computer.', 'यह ब्राउज़र USB से बात नहीं कर सकता। यह पन्ना कंप्यूटर पर Chrome या Edge में खोलिए।')))
    setError('')
    try {
      const p = await s.requestPort()
      setStatus('connecting')
      await p.open({ baudRate: 115200 })
      port.current = p
      setStatus('warming')
      const decoder = new TextDecoderStream()
      const piped = p.readable!.pipeTo(decoder.writable as unknown as WritableStream<Uint8Array>).catch(() => undefined)
      const reader = decoder.readable.getReader()
      stopRead.current = async () => {
        await reader.cancel().catch(() => undefined)
        await piped
      }
      let buf = ''
      for (;;) {
        const { value, done } = await reader.read()
        if (done) break
        buf += value
        const parts = buf.split('\n')
        buf = parts.pop() ?? ''
        for (const l of parts) take(l.trim())
      }
    } catch (e) {
      const msg = String(e)
      if (/No port selected|NotFoundError/i.test(msg)) {
        if (!port.current) setStatus('idle')
        return
      }
      setStatus('error')
      setError(
        /already open|InvalidStateError|NetworkError/i.test(msg)
          ? t('The port is busy. Close the bridge or the Arduino serial monitor, then try again.', 'पोर्ट किसी और के पास है। ब्रिज या Arduino का serial monitor बंद कीजिए, फिर कोशिश कीजिए।')
          : msg.replace(/^\w*Error: /, ''),
      )
    }
  }

  const disconnect = async () => {
    await stopRead.current?.()
    await port.current?.close().catch(() => undefined)
    port.current = null
    setStatus('closed')
  }

  const send = async (cmd: string) => {
    const w = port.current?.writable?.getWriter()
    if (!w) return
    await w.write(new TextEncoder().encode(`${cmd}\n`))
    w.releaseLock()
  }

  /** Throw away the clean-air reference and learn it again from the next 30 seconds. */
  const relearn = () => {
    base.current = undefined
    clean.current = []
    setBaseline(undefined)
    setLearnt(0)
    all.current = all.current.map((r) => ({ ...r, index: undefined }))
    setF(undefined)
    ox.current = undefined
    sentLine.current = undefined
    setO2(undefined)
  }

  useEffect(
    () => () => {
      void stopRead.current?.()
      void port.current?.close().catch(() => undefined)
    },
    [],
  )

  return { status, error, rows, last: rows[rows.length - 1], baseline, learnt, need: CLEAN_READINGS, f, o2, connect, disconnect, send, relearn }
}
