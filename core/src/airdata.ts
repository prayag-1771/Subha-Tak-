import { learnAirChanges } from './forecast.ts'
import { featureRow, randomNight, randomRoom, shutAirChanges, type RoomDescription } from './leak.ts'
import { HEATER_KW } from './oxygen.ts'
import { smokeGasIndex } from './risk.ts'
import { DEFAULT_BASELINE, RoomSim, rng, type Heater, type RoomControls } from './room.ts'

/** One room as the air model learns from it: what the family said, and the rate its box learned on a shut night. */
export interface LearnedRoom {
  room: RoomDescription
  /** The rate the room really had that night (the simulation knows it; a real box never does). */
  truth: number
  /** The rate the box learned from the night's curve, the same way the cloud learns it. Undefined: the curve did not pin it down. */
  learned?: number
}

/**
 * A shut night in a described room, played with the room model and learned the way a box learns: the curve from
 * the heater going on until the room changes (the air starts to fall), fitted with learnAirChanges. The weather,
 * how well the room was built, the heater's knob and the sensors' noise are all drawn, and none of them is in the
 * description: the model has to learn the rate a family's answers usually mean, not the rate of one night.
 */
export function learnedRoom(seed: number): LearnedRoom {
  const r = rng(seed * 7_919 + 17)
  const room = randomRoom(r)
  const night = randomNight(r)
  const truth = shutAirChanges(room, night.weather, night.build)
  const heater: Heater = r() < 0.5 ? 'gas-heater' : 'angithi'
  const [lo, , hi] = HEATER_KW[heater]
  const sim = new RoomSim(0, DEFAULT_BASELINE, seed)
  sim.kw = lo + r() * (hi - lo)
  const c: RoomControls = { heater, window: 'closed', door: 'closed', fan: false, sleepers: 1 + Math.floor(r() * 4), size: room.size, leak: truth }
  const pts: { t: number; v: number }[] = []
  let top = 0
  for (let m = 1; m <= 5 * 60; m++) {
    const v = smokeGasIndex(sim.step(60_000, c), DEFAULT_BASELINE).value
    top = Math.max(top, v)
    if (top > 20 && v < 0.9 * top) break
    pts.push({ t: m * 60_000, v })
  }
  return { room, truth, learned: learnAirChanges(pts)?.airChangesPerHour }
}

/** A CSV row the way SageMaker's XGBoost reads it: the label first (log of the learned rate), then the answers. */
export const trainingRow = (x: LearnedRoom) => [Math.log(x.learned!).toFixed(4), ...featureRow(x.room)].join(',')
