// Every reading from a room (the hardware box or the simulated room) arrives here through the
// AWS IoT Core rule. It scores the reading, re-runs the bedtime forecast, and raises an
// EventBridge event when the room's story changes: a warning is due, the room turned safe,
// or the air crossed the danger line.
import { PutCommand } from '@aws-sdk/lib-dynamodb'
import { baselineFrom, forecast, safeAfterWarning, smokeGasIndex, type Reading } from '../../core/src/index.ts'
import { dangerLine, ddb, emit, env, getRoom, log, newLinkCode, patchRoom, putRoom, recentReadings, type Room } from './shared.ts'

const MIN = 60_000
const num = (x: unknown, fallback = 0) => (Number.isFinite(Number(x)) ? Number(x) : fallback)

async function deviceRoom(roomId: string): Promise<Room> {
  const room: Room = { roomId, kind: 'device', name: `Room ${roomId}`, person: 'Dadi', heater: 'gas-heater', hasFan: true, linkCode: newLinkCode() }
  await putRoom(room)
  return room
}

export async function handler(event: Record<string, unknown>): Promise<void> {
  const roomId = String(event.roomId ?? '')
  if (!/^[a-z0-9-]{1,32}$/.test(roomId)) return log('ingest-rejected', { roomId })
  const reading: Reading = {
    t: num(event.t, Date.now()),
    pm25: num(event.pm25),
    gas: num(event.gas),
    air: num(event.air),
    temp: num(event.temp),
    rh: num(event.rh),
    fan: Boolean(event.fan),
  }
  const room = (await getRoom(roomId)) ?? (await deviceRoom(roomId))

  // A new box first learns its own clean air: the median of its first ten readings.
  if (!room.baseline) {
    const calibration = [...(room.calibration ?? []), reading].slice(-20)
    if (calibration.length < 10) return patchRoom(roomId, { calibration })
    room.baseline = baselineFrom(calibration)
    await patchRoom(roomId, { baseline: room.baseline, calibration: undefined })
    log('baseline', { roomId, ...room.baseline })
  }

  const ix = smokeGasIndex(reading, room.baseline)
  await ddb.send(
    new PutCommand({
      TableName: env.readings,
      Item: { roomId, ...reading, index: Math.round(ix.value * 10) / 10, driver: ix.driver, expires: Math.floor(Date.now() / 1000) + 3 * 86_400 },
    }),
  )

  const rows = await recentReadings(roomId, reading.t - 40 * MIN, 1500, reading.t)
  // rooms with someone more vulnerable asleep get the warning and the alarm earlier, at 80 instead of 100
  const line = dangerLine(room)
  const samples = rows.map((r) => ({ t: r.t, v: r.index, driver: r.driver }))
  const f = forecast(samples, { knownAirChanges: room.knownAirChanges, line })

  // ── the room's story for tonight ──
  const ep = { ...(room.episode ?? { startedAt: reading.t }) }
  if (ep.incidentId && ep.incidentId === room.closedIncidentId) {
    // The alert chain closed it. The fan or an open window cleared the air, but the heater may still be
    // on: start the night's story afresh, so a new build-up gets a new warning instead of "safe tonight".
    Object.assign(ep, {
      startedAt: reading.t,
      incidentId: undefined,
      clearSince: undefined,
      warnedAt: undefined,
      warnedFor: undefined,
      safeAt: undefined,
      soonStreak: 0,
      calmStreak: 0,
      soonSince: undefined,
      calmSince: undefined,
    })
  }
  if (ix.value < 5) ep.cleanSince ??= reading.t
  else delete ep.cleanSince
  if (ep.cleanSince && reading.t - ep.cleanSince > 10 * MIN && !ep.incidentId) {
    // clean for ten minutes: tonight's story is over, the next build-up starts a new one
    Object.assign(ep, { startedAt: reading.t, warnedAt: undefined, warnedFor: undefined, safeAt: undefined })
  }

  // Hysteresis: early in a build-up the fit can wobble between "danger" and "safe". A warning needs
  // the forecast to hold for four readings and two minutes with a good fit; "safe" needs six readings
  // and three minutes, and to settle clearly below the line. The minutes matter for a real box, which
  // reads every 2 seconds; the demo room reads every 30 seconds of its clock. If a room called safe
  // turns dangerous again, it is warned again.
  const soon = f.status === 'danger-soon'
  const calm = f.status === 'safe' || f.status === 'clear'
  ep.soonStreak = soon ? (ep.soonStreak ?? 0) + 1 : 0
  ep.soonSince = soon ? (ep.soonSince ?? reading.t) : undefined
  ep.calmStreak = calm ? (ep.calmStreak ?? 0) + 1 : 0
  ep.calmSince = calm ? (ep.calmSince ?? reading.t) : undefined
  const held = (since: number | undefined, min: number) => since !== undefined && reading.t - since >= min * MIN
  const who = { roomId, person: room.person, heater: room.heater }
  const steadyDanger = ep.soonStreak >= 4 && held(ep.soonSince, 2) && (f.fit?.r2 ?? 0) >= 0.9
  if (steadyDanger && (!ep.warnedAt || ep.safeAt) && !ep.incidentId) {
    await emit('BedtimeWarning', { ...who, at: f.at, window: f.window, airChangesPerHour: f.airChangesPerHour, r2: f.fit?.r2 })
    ep.warnedAt = reading.t
    ep.warnedFor = f.at
    delete ep.safeAt
    log('bedtime-warning', { roomId, at: f.at, window: f.window })
  }
  // "safe after all" only once the forecast settles well under the line and the air has stopped climbing:
  // an early fit can dip under the line for minutes while a shut room is still filling (see web/src/accuracy.ts)
  if (ep.warnedAt && !ep.safeAt && !ep.incidentId && ep.calmStreak >= 6 && held(ep.calmSince, 3) && safeAfterWarning(f, samples, line)) {
    await emit('ForecastSafe', { ...who, settle: f.settle })
    ep.safeAt = reading.t
  }
  if (f.status === 'danger-now' && !ep.incidentId) {
    const incidentId = new Date(reading.t).toISOString()
    await ddb.send(
      new PutCommand({
        TableName: env.incidents,
        Item: { roomId, incidentId, status: 'open', startedAt: reading.t, openedAt: Date.now(), index: ix.value, steps: [] },
      }),
    )
    await emit('AirDangerous', { ...who, incidentId, index: ix.value, hasFan: room.hasFan })
    ep.incidentId = incidentId
    log('air-dangerous', { roomId, incidentId, index: ix.value })
  }
  if (ep.incidentId) {
    if (ix.value < 50) ep.clearSince ??= reading.t
    else delete ep.clearSince
  }

  // ── validation runs: lock the first forecast, then measure it against the real crossing ──
  let validation = room.validation
  if (validation?.active) {
    validation = { ...validation }
    if (!validation.forecastMadeAt && f.status === 'danger-soon' && f.at) {
      Object.assign(validation, { forecastMadeAt: reading.t, forecastAt: f.at, window: f.window })
    }
    if (ix.value >= line) {
      const forecastAt = validation.forecastAt
      await ddb.send(
        new PutCommand({
          TableName: env.validation,
          Item: {
            roomId,
            runId: validation.runId,
            startedAt: validation.startedAt,
            forecastMadeAt: validation.forecastMadeAt,
            forecastAt,
            window: validation.window,
            actualAt: reading.t,
            errorMin: forecastAt ? Math.round(((forecastAt - reading.t) / MIN) * 10) / 10 : null,
            leadMin: validation.forecastMadeAt ? Math.round((reading.t - validation.forecastMadeAt) / MIN) : 0,
            insideWindow: validation.window ? validation.window[0] - 5 * MIN <= reading.t && reading.t <= validation.window[1] + 5 * MIN : false,
            knownAirChanges: room.knownAirChanges ?? null,
          },
        }),
      )
      log('validation', { roomId, runId: validation.runId, forecastAt, actualAt: reading.t })
      validation.active = false
    }
  }

  await patchRoom(roomId, {
    state: { t: reading.t, index: ix.value, driver: ix.driver, parts: ix.parts, reading, forecast: f, updatedAt: Date.now() },
    episode: ep,
    validation,
  })
}
