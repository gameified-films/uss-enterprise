import { ease } from '../course.js'
import { glassZ, helmZ, span } from '../layout.js'
import { bridgeCrew } from './crew.js'

// Simulation coordinates are the bridge's coordinates. Forward is -Z.
// Step independently of the renderer so a skipped frame cannot lose a hit.
const dt = 1 / 60
const clamp = (x, min, max) => Math.max(min, Math.min(max, x))
export const reload = 5.8
export const recharge = 10
export const brace = 2.15
export const jump = 5
// The camera crosses the pane on the same tick the cabin empties.
export const ventTime = 2.7
// The room remains visible through the tear briefly as the eye pulls away.
export const cabinTime = 0.4
// Nine ticks from the shattered pane to the sloped flight console.
export const consoleDelay = 9 / 60
export const crossDelay = 10 / 60
export const releaseTime = 1.55
export const tumbleTime = 8.5
export const chargeTime = 2.75
export const maxFaults = 8
export const limits = { left: -56, right: 56, ahead: 62, astern: -45 }
export const warbirdScale = { x: 1.7, y: 1.86, z: 1.64 }
export const dangerWidth = (shot) => (shot.heavy ? 15 : 12)
export const distance = ({ target: p }) => Math.hypot(p.x, p.y, p.z)
export const torpedoTime = (s) => distance(s) / 288
export const charging = (s) =>
  s.heavy && (s.failure ? !s.failure.opened : !s.end && s.lock) && s.nextVolley - s.time <= chargeTime

export function deck(x, z) {
  return -1.12 - 0.105 * Math.hypot(x, z) - 0.00085 * x * x
}

// Position of a socket on the warbird. Same YXZ rotation as its model.
// Keep the simulation independent of Three and the active camera.
export function socket(t, local) {
  const x = local.x * warbirdScale.x
  const y = local.y * warbirdScale.y
  const z = local.z * warbirdScale.z
  const a = Math.cos(t.bank) * x - Math.sin(t.bank) * y
  const b = Math.sin(t.bank) * x + Math.cos(t.bank) * y
  const c = Math.sin(t.pitch) * b + Math.cos(t.pitch) * z
  return {
    x: t.x + Math.cos(t.yaw) * a + Math.sin(t.yaw) * c,
    y: t.y + Math.cos(t.pitch) * b - Math.sin(t.pitch) * z,
    z: t.z + Math.cos(t.yaw) * c - Math.sin(t.yaw) * a,
  }
}

// Each pair is a real emitter on the sloping forward saucer.
const banks = [
  [12.8, -46],
  [8.1, -56.6],
  [17.4, -51.3],
]
const finishingSalvos = [0.46, 2.04, 3.52, 5.78]
const cadence = [0.2, 0.18, 0.42, 0.23, 0.37, 0.19, 0.24, 0.44, 0.31]
const core = { x: 0, y: 1.3, z: 12.3 }
export const plasmaTube = { x: 0, y: -0.61, z: 12.52 }
const wing = (side, tip) => (tip ? { x: side * 21.8, y: -1.7, z: 9.6 } : { x: side * 10.5, y: 4, z: 5 })

// Seconds from crossing the pane, gun, flight time and hull coordinates.
// The warbird rakes the bow, disables one intake and circles for a second
// hit on its housing. Each shot has its own frozen launch position.
const bombardment = [
  [0.02, -1, 0.88, -6, -26],
  [0.27, 1, 0.97, 19, -41],
  [0.79, -1, 1.08, -39, -27],
  [1.23, 0, 1.56, -33, 76],
  [1.71, 1, 1.25, 44, -16],
  [2.02, -1, 1.18, -45, -40],
  [2.98, 1, 1.18, 23, -16],
  [3.28, -1, 1.04, -56, -15],
  [3.63, 0, 1.33, -33, 103],
  [4.87, -1, 1.12, -44, -22],
  [5.14, 1, 1.27, 42, -42],
  [5.98, 0, 1.43, -19, -39],
  [6.49, -1, 1.06, -51, -29],
  [6.86, 1, 1.21, 28, -34],
  [7.43, -1, 0.92, -15, -54],
  [7.93, 1, 1.07, 48, -6],
  [8.24, 0, 1.23, -26, -19],
]

// Across a voyage at most eight direct hits deplete 100 HP,
// with up to two wing shots in flight. Reserve both barrels of every
// finishing pass and the full exterior barrage, including engine shots.
export const maxScars = Math.ceil(100 / 13) + 2 + 2 * finishingSalvos.length + bombardment.length

// Carry only the Enterprise between encounters. Keep the clock with the
// damage so cooling metal and settled fragments don't replay on arrival.
export function shipCondition(s) {
  const { time, hull, shield, scars, frameHits, faults } = s
  return { time, hull, shield, scars, frameHits, faults }
}

// A completed spacewalk repair spends one specific hit. Never use an
// array index that can be reassigned after closing an adjacent breach.
export function weldHit(ship, hit) {
  if (!ship?.hull || !hit?.loss || ship.phase) return false
  const list = ship.scars.includes(hit) ? ship.scars : ship.frameHits
  const index = list?.indexOf(hit) ?? -1
  if (index < 0) return false
  list.splice(index, 1)
  ship.hull = Math.min(100, ship.hull + hit.loss)
  return true
}

export function restoreShields(ship, seconds) {
  ship.shield = Math.min(100, ship.shield + 5 * seconds)
}

// A salvo leaves its last known intercept when the green flash appears.
// Lateral movement after that flash can slip the entire salvo.
export function encounter(seed = 0, sound = () => {}, assignments = {}, ship = null) {
  // A new tactical clock starts at zero. Keep each existing wound's age.
  const carry = (damage) => damage?.map((hit) => ({ ...hit, born: hit.born - ship.time })) ?? []
  const s = {
    time: 0,
    phase: 'contact',
    end: 0,
    failure: null,
    x: 0,
    forward: 0,
    vx: 0,
    speed: 0,
    shield: ship?.shield ?? 100,
    hull: ship?.hull ?? 100,
    heat: 0,
    overheat: false,
    nextPulse: 0,
    torpedo: 0,
    recharge: 0,
    guard: 0,
    escape: 0,
    lastHit: -10,
    shake: 0,
    roll: 0,
    enemyShield: 100,
    enemyHull: 100,
    visibility: 0,
    target: { x: 0, y: 0, z: -430, yaw: 0, bank: 0, pitch: 0 },
    closure: 0,
    pass: 'Approach',
    parallax: { x: 0, y: 0 },
    framing: { weight: 0, yaw: 0, pitch: 0, push: 0, bearing: 0 },
    lock: false,
    nextVolley: 5.3,
    volley: 0,
    heavy: false,
    incoming: [],
    shots: [],
    pulses: [],
    burns: [],
    events: [],
    scars: carry(ship?.scars),
    frameHits: carry(ship?.frameHits),
    faults: carry(ship?.faults),
    breaches: 0,
    dodged: 0,
    blocked: 0,
    interrupted: 0,
    disruption: 0,
    hits: 0,
    message: '',
    expires: 0,
  }
  let ticks = 0,
    clock = 0,
    id = 0,
    side = -1,
    barrel = 0,
    steer = 0,
    list = 0,
    dodge = 0,
    heave = 0
  const pending = []
  let nextVeil = 16 + 2.2 * seed,
    veil = -100,
    counter = 0
  let enrage = false,
    warning = false
  let thrust = 0,
    throttle = 0
  let patrol = Math.floor(seed * 4294967296)
  function random() {
    patrol = (Math.imul(1664525, patrol) + 1013904223) >>> 0
    return patrol / 4294967296
  }
  const shift = seed * Math.PI * 2
  const mirror = seed < 0.5 ? 1 : -1
  const crew = bridgeCrew(s, seed, assignments, order, charging, torpedoTime)
  // Pick a new run while the ship is hidden. Keep its motion continuous
  // through the shroud, including the range seen by torpedoes in flight.
  const runs = [
    { name: 'Attack run', range: 249, sweep: 0.182, lift: 0.018, bank: 0.21 },
    { name: 'Flanking pass', range: 305, sweep: 0.334, lift: -0.014, bank: 0.39 },
    { name: 'High pass', range: 284, sweep: 0.246, lift: 0.049, bank: 0.28 },
  ]
  let run = Math.floor(seed * runs.length) % runs.length
  let previous = runs[run]
  let lastRange = 0
  const playing = () => !s.end
  const tell = (msg, sec = 1.2) => {
    s.message = msg
    s.expires = s.time + sec
  }
  function emit(kind, point = null, extra = {}) {
    const event = { kind, point, born: s.time, id: ++id, ...extra }
    s.events.push(event)
    sound(event)
  }
  function end(result) {
    s.phase = result
    s.end = s.time
    s.shots.length = s.pulses.length = 0
    if (result !== 'defeat') s.incoming.length = pending.length = 0
    s.heavy = false
    s.lock = false
    s.escape = s.guard = 0
    s.shake = result === 'retreat' ? 0 : 1
    emit(result, { ...s.target })
    if (result === 'victory') {
      // Walk the detonation out along both wings before the core gives way.
      for (const [i, x] of [-10, 13, -21, 22, 0, -13, 17].entries()) {
        const scale = i === 4 ? 7.4 : 2.5 + (i % 3) * 0.65
        follow({ x, y: i % 2 ? 1 : 3, z: 5 }, 0.1 + i * 0.19, scale, true)
      }
    } else if (result === 'defeat') {
      const x = mirror * 0.79
      s.failure = {
        stage: 'disabled',
        from: { ...s.target },
        point: { x, y: 2.1, z: glassZ(x) },
        strikes: 0,
        volleys: 0,
        fractured: 0,
        opened: 0,
        outside: 0,
        rounds: 0,
        nacelle: null,
        settled: 0,
        pressure: 1,
      }
      s.nextVolley = s.time + finishingSalvos[0]
      for (const [i, x] of [-15, 12, -3].entries()) {
        const z = -58 + i * 9
        follow({ x, y: deck(x, z), z }, 0.14 + i * 0.27, 1.35 + i * 0.22, false)
      }
    }
  }
  function follow(point, delay, scale, hostile) {
    pending.push({ due: s.time + delay, point, scale, hostile })
  }
  function cookOff() {
    for (let i = pending.length - 1; i >= 0; i--) {
      const e = pending[i]
      if (s.time < e.due) continue
      pending.splice(i, 1)
      const local = e.hostile ? e.point : null
      emit('secondary', local ? socket(s.target, local) : e.point, { local, scale: e.scale })
    }
  }
  function maneuver(input) {
    const damp = 1 - Math.exp(-dt * 3.3)
    const dx = playing() ? input.x || 0 : 0
    const dz = playing() ? input.forward || 0 : 0
    s.vx += (dx * 22 - s.vx) * damp
    s.speed += (dz * 20 - s.speed) * damp * 0.66
    s.x = clamp(s.x + dt * s.vx, limits.left, limits.right)
    s.forward = clamp(s.forward + dt * s.speed, limits.astern, limits.ahead)
    if (s.x <= limits.left || s.x >= limits.right) s.vx = 0
    if (s.forward <= limits.astern || s.forward >= limits.ahead) s.speed = 0
    s.roll += ((0.065 * s.vx) / 22 - s.roll) * damp
    // Planetary parallax follows our displacement at orbital scale. Keep
    // it independent of target lock, enemy maneuvers and camera motion.
    s.parallax.x += (s.x / 3000 - s.parallax.x) * dt * 1.38
    s.parallax.y += (s.forward / 1380 - s.parallax.y) * dt * 1.06
    // Fire a short engine surge on acceleration and reversal, never while
    // pushing against an orbital limit or drifting with the controls up.
    const active = (dx * s.vx > 0 ? Math.sign(dx) : 0) + (dz * s.speed > 0 ? 3 * Math.sign(dz) : 0)
    if (active && active !== thrust && s.time >= throttle) {
      emit('impulse', null, { side: dx })
      throttle = s.time + 0.85
    }
    thrust = active
  }
  function track() {
    const t = s.time
    // Slow, closing scissors passes. The warbird commits its nose during
    // the charge, then banks away from the last volley or torpedo.
    const close = ease(0, 8.8, t)
    const harm = 1 - s.enemyHull * 0.01
    const approach = runs[run]
    const turn = ease(0, 5.8, t - veil)
    const mix = (key) => previous[key] + (approach[key] - previous[key]) * turn
    const cycle = (0.225 + seed * 0.051) * t + 0.64 * shift
    const cross = 0.206 * t + shift + 1.22 * Math.max(0, counter - 1 + ease(0, 3.75, t - veil))
    const setup = 1 - ease(0.48, 2.55, s.nextVolley - t)
    const evade = s.shots.length || s.disruption > 0 ? 1 : 0
    dodge += (evade - dodge) * dt * 2.7
    steer += (mirror * (s.volley % 2 ? -1 : 1) * (0.055 * evade + 0.034 * setup) - steer) * dt * 1.52
    list += (harm * (0.22 + 0.11 * Math.cos(t * 1.12)) - list) * dt * 1.31
    heave += (setup * (s.heavy ? -17 : -9) + 24 * evade - 19 * harm - heave) * dt * 0.84
    const angle =
      mirror * (mix('sweep') * Math.sin(cross) + 0.038 * Math.sin(0.51 * t) - 0.23 * (1 - close)) + steer
    const course = mix('range') + 48 * Math.cos(cycle) + 17 * Math.sin(0.13 * t + shift)
    const separation = 432 + close * (course - 432) + heave - s.forward
    // Ease out of a close approach without sticking at a hard minimum.
    const range = 182 + 25 * Math.log1p(Math.exp((separation - 182) / 25))
    const target = s.target
    target.z = -range
    const arc = 0.254 + 0.139 * ease(180, 320, range)
    target.x = arc * Math.tanh((angle - s.x / range) / arc) * range
    target.y =
      1.6 + (0.039 + mix('lift') + 0.034 * Math.sin(0.36 * t + shift) + 0.02 * dodge - 0.038 * list) * range
    const now = distance(s)
    if (lastRange) s.closure += ((lastRange - now) / dt - s.closure) * dt * 1.74
    lastRange = now
    s.pass = t < 5 ? 'Approach' : approach.name
    const bearing = -Math.atan2(target.x, range)
    const bank = (mix('bank') * Math.cos(cross) + 0.086 * Math.sin(0.59 * t)) * (1 - 0.68 * harm)
    // Limited slew through the attack cone, including at a cloak boundary.
    const face = bearing + mirror * (1 - setup * 0.79) * (0.86 * Math.cos(cross) + 0.24 * Math.cos(0.47 * t))
    target.yaw += clamp((face - target.yaw) * dt * 1.44, -dt * 0.44, dt * 0.44)
    target.pitch = 0.095 + 0.108 * Math.sin(0.47 * t) + 0.068 * list * Math.sin(2.1 * t)
    target.bank += (mirror * (bank + list) + steer * 1.25 - target.bank) * dt * 1.28
    if (!enrage && s.enemyHull <= 47) {
      enrage = true
      // A hit can land during the fade. Restarting an unfinished pass
      // would instantly reveal the ship at the next run's range.
      if (turn === 1) nextVeil = Math.min(nextVeil, t + 0.8)
      s.heavy = true
      tell('Warbird diverting power', 1.7)
      emit('alert')
    }
    if (t >= nextVeil && !s.incoming.length) {
      veil = t
      previous = runs[run]
      run = (run + 1 + Math.floor(2 * random())) % runs.length
      nextVeil = t + 14.8 + 5.1 * random()
      s.nextVolley = Math.max(s.nextVolley, t + 5.1)
      counter++
      emit('cloak')
      tell('Cloaking field detected')
    }
    const age = t - veil
    s.visibility = ease(0.4, 2.35, t) * (1 - ease(0, 0.89, age) + ease(2.48, 3.64, age))
    if (s.visibility < 0.44 && age < 3.6)
      s.enemyShield = Math.min(100, s.enemyShield + dt * (enrage ? 14 : 11))
    const lock = s.visibility > 0.66
    if (lock && !s.lock) emit('lock')
    s.lock = lock
    if (charging(s) && !warning) {
      warning = true
      emit('charging', { ...s.target })
    }
    if (t < 2.35) s.phase = 'contact'
    else if (age < 3.64) s.phase = 'cloak'
    else s.phase = s.enemyHull <= 46 ? 'frenzy' : 'attack'
  }
  function strike(type, local) {
    const point = socket(s.target, local)
    const torp = type === 'torpedo'
    const ratio = 1 - ease(180, 397, distance(s))
    const shielded = s.enemyShield > 0
    // Timing a torpedo to land inside the heavy charge discharges the
    // warbird's field. Even a shielded ship loses its pending salvo.
    const interrupt = torp && charging(s)
    const power = torp
      ? shielded
        ? interrupt
          ? 24
          : 6
        : 10.9
      : (shielded ? 5.2 : 1.06) * (0.66 + 0.49 * ratio)
    if (shielded) {
      s.enemyShield = Math.max(0, s.enemyShield - power)
      if (!s.enemyShield) tell('Shields breached · Fire torpedo', 2)
    } else s.enemyHull = Math.max(0, s.enemyHull - power)
    emit('strike', point, { shielded, torp, local })
    if (!shielded) {
      if (s.burns.length === 6) s.burns.shift()
      s.burns.push({ ...local, born: s.time, size: torp ? 6.8 : 3.2 })
      if (torp || s.hits % 5 === 2)
        follow(
          { ...local, x: local.x * 0.74, z: local.z - 1.6 },
          torp ? 0.31 : 0.46,
          torp ? 1.26 : 0.65,
          true,
        )
    }
    s.hits++
    if (!s.enemyHull) end('victory')
    else if (interrupt) {
      s.nextVolley = s.time + 3.7
      s.disruption = 1.65
      s.interrupted++
      s.heavy = warning = false
      emit('disrupt', { ...s.target })
      tell('Heavy plasma interrupted', s.disruption)
    }
  }
  function pulse() {
    if (!s.lock || s.overheat || s.time < s.nextPulse || !playing()) return
    side *= -1
    const bank = barrel % banks.length
    const [radius, z] = banks[bank]
    const x = side * radius
    const origin = { x, y: deck(x, z) + 0.58, z }
    const local = bank === 1 ? core : wing(side, bank === 2)
    const duration = clamp((distance(s) + z) / 840, 0.15, 0.49)
    s.nextPulse = s.time + cadence[barrel++ % cadence.length]
    s.heat = Math.min(100, s.heat + 11.4)
    s.pulses.push({ origin, local, born: s.time, duration, side })
    emit('phaser', origin, { side, bank, duration })
    if (s.heat >= 100) {
      s.overheat = true
      tell('Phasers overheated', 1.9)
      emit('hot')
    }
  }
  function order(action) {
    if (!playing()) return
    if (action === 'fire') pulse()
    if (action === 'torpedo' && s.torpedo <= 0) {
      if (!s.lock) return tell('Waiting for target lock')
      s.torpedo = reload
      const shot = {
        born: s.time,
        duration: torpedoTime(s),
        local: core,
        origin: { x: 0, y: -5.6, z: -50 },
        id: ++id,
      }
      s.shots.push(shot)
      emit('torpedo', shot.origin)
    }
    if (action === 'boost' && s.recharge <= 0) {
      s.guard = brace
      s.recharge = recharge
      s.shield = Math.min(100, s.shield + 8)
      emit('boost')
    }
    if (action === 'escape') {
      s.escape = s.escape ? 0 : jump
      tell(s.escape ? 'Warp core charging' : 'Withdrawal cancelled')
      emit('route')
    }
  }
  // The ship's drawing, the physical projectile and the hit all use this
  // location. Pair a near hit with a wide one on the other side. Every
  // few passes the trailing shot cuts in above the saucer at deck one.
  function aim(i, side, heavy) {
    const spread = heavy ? 0 : random()
    const bridge =
      i === 1 && s.volley > 2 && (s.volley % 3 === 2 || (s.phase === 'frenzy' && s.volley % 3 === 0))
    if (bridge) return { bridge, point: { x: side * 1.62, y: 3.19, z: -6.36 } }
    const heading = (s.volley + Math.floor(seed * 6)) % 4
    const rim = i === 0 && !heavy && s.volley % 3 !== 2
    const radius = heavy
      ? 27 + 6 * heading
      : rim
        ? 63 + 3 * spread
        : i === 2
          ? 58 + spread * 6
          : i
            ? 32 + 16 * spread
            : 46 + 9 * spread
    const angle = heavy
      ? 0.32 + 0.11 * heading
      : rim
        ? 0.13 + 0.087 * heading
        : i === 2
          ? 1.61 + 0.52 * spread
          : i
            ? 0.12 + 0.29 * spread
            : 0.68 + 0.53 * spread
    const x = side * radius * Math.sin(angle)
    const z = -radius * Math.cos(angle)
    return { bridge, radius, angle: side * angle, point: { x, y: deck(x, z), z } }
  }
  function fireVolley() {
    warning = false
    s.volley++
    const heavy = s.heavy
    // After cloaking, lead the target farther and sometimes cut off a
    // return toward center. The marked lane stays fixed once the guns fire.
    const frenzy = s.phase === 'frenzy'
    // Once it has cloaked, the warbird can press a phaser cooldown.
    // At low hull it commits to every pass. Sample this only at launch.
    const press = counter > 0 && (frenzy || s.overheat)
    const lead = (counter ? 0.24 : 0) + (frenzy ? 0.92 : 0.34) + 0.37 * random()
    const cut = counter && !heavy && s.dodged && s.volley % 3 !== 1 ? clamp(s.x, -18, 18) : 0
    const lock = clamp(s.x + s.vx * lead - cut, limits.left, limits.right)
    const count = heavy ? 1 : frenzy || s.volley % 3 === 2 ? 3 : 2
    const duration = (heavy ? 1.68 : 1.29) - (counter ? 0.21 : 0) + 0.002 * (distance(s) - 215)
    const power = (counter ? 1.1 : 1) + (press ? 0.07 : 0) + 0.28 * (1 - ease(175, 258, distance(s)))
    for (let i = 0; i < count; i++) {
      const side = mirror * ((s.volley + i) % 2 ? 1 : -1)
      const local = heavy ? plasmaTube : wing(side, true)
      const born = s.time + [0, 0.21, 0.49][i]
      s.incoming.push({
        id: ++id,
        born,
        local,
        origin: null,
        ...aim(i, side, heavy),
        heavy,
        lock,
        duration,
        power,
      })
    }
    const interval = (frenzy ? 3.16 : 3.88) + 1.15 * random() - (counter ? 0.54 : 0)
    s.nextVolley = s.time + interval - (press ? 0.2 : 0)
    s.heavy =
      !heavy && (s.phase === 'frenzy' || (s.volley + 1) % 3 === 0 || (s.volley > 3 && random() < 0.19))
  }
  // An unbraced heavy discharge can trip a relay through the shields.
  // Only a penetrating strike also takes hull health. Keep the damage
  // attached to the room for the rest of the voyage.
  function overload(shot, point, shielded) {
    const side = Math.sign(point.x) || 1
    const spent = s.faults.some((f) => f.site === 'relay' && f.side === side)
    const site = shot.bridge ? 'canopy' : point.z > 0 ? 'aft' : shielded && !spent ? 'relay' : 'helm'
    const fault = { site, side, born: s.time, seed: shot.id, heavy: shot.heavy }
    const previous = s.faults.findIndex((f) => f.site === site && f.side === side)
    if (previous >= 0) s.faults.splice(previous, 1)
    s.faults.push(fault)
    emit('overload', faultOrigin(fault), fault)
    const name = side < 0 ? 'Port' : 'Starboard'
    if (site === 'aft') tell(side < 0 ? 'Operations relay blown' : 'Engineering relay blown', 1.6)
    else if (shot.bridge) tell(name + ' bridge hit', 1.85)
    else if (site === 'relay') tell((!s.shield ? 'Shields down · ' : '') + name + ' relay blown', 1.7)
    else tell(side < 0 ? 'Helm console damaged' : 'Navigation console damaged', 1.6)
  }
  function hit(shot) {
    const heavy = shot.heavy
    if (clearance(s, shot) > 0) {
      s.dodged++
      tell('Evasive maneuver', 0.8)
      emit('miss', impactPoint(s, shot), { shot, heavy, side: Math.sign(shot.lock - s.x) })
      return
    }
    const guarded = s.guard > 0
    // A shield absorbs the full bolt that breaks it. Only the following
    // hits can actually tear away material on the hull.
    if (guarded || s.shield > 0) {
      const contact = impactPoint(s, shot)
      if (guarded) {
        s.blocked++
        s.shield = Math.min(100, s.shield + 2)
      } else {
        s.shield = Math.max(0, s.shield - Math.round((heavy ? 42 : 15) * shot.power))
        s.lastHit = s.time
      }
      if (!s.shield) tell('Shields down · Hull exposed', 1.6)
      s.shake = guarded ? 0.12 : heavy ? 0.83 : 0.43
      emit('shield', contact, { heavy, guarded, shot })
      if (heavy && !guarded) overload(shot, contact, true)
    } else {
      // Keep the exact cost of each penetration. A hit above the glass
      // damages the pressure frame without opening a second hole below it.
      const loss = Math.min(s.hull, Math.round((heavy ? 31 : 13) * shot.power))
      s.hull -= loss
      s.lastHit = s.time
      s.shake = heavy ? 1.35 : 0.96
      const p = impactPoint(s, shot)
      const scale = heavy ? 1.42 : 1
      s.breaches++
      emit('breach', p, { heavy, shot })
      if (shot.bridge) {
        if (loss) s.frameHits.push({ ...p, loss, born: s.time })
      } else {
        s.scars.push({ ...p, scale, loss, born: s.time })
        const x = p.x + (p.x > 0 ? -3 : 3)
        const z = p.z + 4.6
        follow({ x, y: deck(x, z) + 0.45, z }, 0.32 + Math.abs(x % 4) * 0.055, heavy ? 1.06 : 0.74, false)
        const quadrant = p.z > 0 ? 'Aft' : p.x > 0 ? 'Starboard' : 'Port'
        tell(quadrant + ' hull breach', 1.6)
      }
      if (shot.bridge || heavy || p.z > 0 || s.failure?.strikes === 0 || (!s.faults.length && s.hull <= 85))
        overload(shot, p, false)
      if (s.failure) {
        const f = s.failure
        f.strikes++
        if (shot.glass && !f.fractured) {
          f.fractured = s.time
          f.stage = 'fractured'
        }
        if (shot.glass && heavy) {
          f.stage = 'venting'
          f.opened = s.time
          f.console = { x: Math.sign(p.x) * 1.12, y: 1.113, z: helmZ * span - 0.09 }
          emit('vent', p, { console: f.console })
        }
      } else if (!s.hull) end('defeat')
    }
  }
  function bombard(f) {
    const elapsed = s.time - f.outside
    const ship = s.target
    const bank = ease(2.3, tumbleTime, elapsed)
    ship.x -= mirror * (12 * ease(0, 4, elapsed) + 79 * bank)
    ship.y += 25 * ease(0, 5, elapsed) - 19 * bank
    ship.z += 166 * bank - 21 * ease(0.4, 4, elapsed)
    ship.bank = -mirror * 0.49 * Math.sin(bank * Math.PI)
    ship.yaw = -Math.atan2(ship.x, -ship.z)
    ship.pitch = Math.atan2(ship.y, Math.hypot(ship.x, ship.z))
    while (f.rounds < bombardment.length && elapsed + 1e-6 >= bombardment[f.rounds][0]) {
      const [, gun, duration, side, z] = bombardment[f.rounds++]
      const engine = z > 70
      const x = mirror * side
      const point = { x, y: engine ? (z === 76 ? 1.8 : 7.7) : deck(x, z) + 0.65, z }
      const local = gun ? wing(gun * mirror, true) : plasmaTube
      s.incoming.push({
        id: ++id,
        born: s.time,
        duration,
        local,
        origin: socket(ship, local),
        point,
        heavy: !gun,
        engine,
        bombard: true,
      })
    }
    // The flight times differ. Resolve by impact tick even if the newest
    // bolt overtakes an earlier one. Vacuum impacts have no sound event.
    for (let i = s.incoming.length - 1; i >= 0; i--) {
      const shot = s.incoming[i]
      if (s.time - shot.born + 1e-6 < shot.duration) continue
      s.incoming.splice(i, 1)
      const { point, heavy, engine } = shot
      s.breaches++
      if (engine) {
        if (!f.nacelle) f.nacelle = { side: Math.sign(point.x), hit: s.time, severed: 0 }
        else f.nacelle.severed = s.time
      } else {
        s.scars.push({ ...point, scale: heavy ? 1.65 : 1.04, born: s.time })
      }
      s.events.push({ id: ++id, kind: 'bombard', shot, point, heavy, born: s.time })
    }
  }
  // After propulsion fails the warbird lines up on the exposed bridge. The
  // last three salvos concentrate on one pane. It only opens on actual impact.
  function finishAttack(f) {
    const age = s.time - s.end
    const closing = ease(0, 8.5, age)
    const t = s.target
    t.x = f.from.x + (-mirror * 21 - f.from.x) * closing
    t.y = f.from.y + (15 - f.from.y) * closing
    t.z = f.from.z + (-178 - f.from.z) * closing
    t.bank = f.from.bank * (1 - closing) - mirror * 0.22 * Math.sin(Math.PI * closing)
    t.yaw += (-Math.atan2(t.x, -t.z) - t.yaw) * dt * 1.2
    t.pitch += (0.081 - t.pitch) * dt
    s.visibility = Math.min(1, s.visibility + dt)
    if (f.opened) {
      const age = s.time - f.opened
      const air = Math.max(0, 1 - age / ventTime)
      f.pressure = air * (0.86 + 0.14 * air)
      if (!f.outside && age + 1e-6 >= ventTime) {
        f.stage = 'tumbling'
        f.pressure = 0
        f.outside = s.time
      }
      if (f.outside) bombard(f)
      if (f.outside && s.time - f.outside + 1e-6 >= tumbleTime) {
        f.stage = 'lost'
        f.settled = s.time
      }
      return
    }
    if (s.nextVolley && s.time >= s.nextVolley) {
      const pass = f.volleys++
      const heavy = f.volleys === finishingSalvos.length
      s.volley++
      for (let i = 0; i < (heavy ? 1 : 2); i++) {
        const side = mirror * ((pass + i) % 2 ? 1 : -1)
        const glass = heavy || (pass > 0 && i === 1)
        const aimAt = glass ? { bridge: true, glass: true, point: f.point } : aim(i, side, false)
        s.incoming.push({
          id: ++id,
          born: s.time + i * 0.26,
          local: heavy ? plasmaTube : wing(side, true),
          origin: null,
          ...aimAt,
          heavy,
          lock: s.x,
          duration: heavy ? 1.46 : 1.18,
          power: 1,
        })
      }
      s.nextVolley = heavy ? 0 : s.end + finishingSalvos[f.volleys]
      s.heavy = f.volleys === finishingSalvos.length - 1
      if (s.heavy) emit('charging', { ...s.target })
    }
    flySalvo()
  }
  // A slow optical push on the tactical glass during crew-run passes.
  // Hold the last bearing under cloak, then pick up the returning contact.
  function compose() {
    const { framing: shot, target, crew } = s
    const { helm, tactical, shields } = crew.assigned
    const watch = helm && tactical && shields && s.phase !== 'retreat'
    shot.weight += ((watch ? 1 : 0) - shot.weight) * dt * 1.36
    const approach = 0.5 - 0.5 * Math.cos(s.time * 0.46)
    const close = ease(205, 380, distance(s))
    const push = s.end ? 0 : 0.065 + (0.115 + 0.19 * close) * approach
    shot.push += (push - shot.push) * dt * 1.05
    if (s.visibility < 0.3 && s.time > 2.35) return
    const bearing = Math.atan2(target.x, -target.z)
    shot.bearing += (bearing - shot.bearing) * Math.min(1, dt * 6)
    const pan = 0.28 + 0.42 * approach
    shot.yaw += (-bearing * pan - shot.yaw) * dt * 1.45
    shot.pitch += (0.049 + 0.53 * Math.atan2(target.y - 1.82, -target.z) - shot.pitch) * dt * 1.35
  }
  function step(input) {
    s.time = ++ticks * dt
    s.shake *= Math.exp(-5.9 * dt)
    if (playing()) input = crew.resolve(input)
    maneuver(input)
    compose()
    while (s.events.length && s.time - s.events[0].born > 6) s.events.shift()
    cookOff()
    if (s.failure && !s.failure.settled) return finishAttack(s.failure)
    if (!playing()) return restoreShields(s, dt)
    track()
    for (const key of ['torpedo', 'recharge', 'guard', 'escape', 'disruption']) {
      if (s[key] > 0) {
        s[key] = Math.max(0, s[key] - dt)
        if (s[key] < 0.00001) s[key] = 0
        if (key === 'escape' && s.escape === 0) return end('retreat')
      }
    }
    if (s.time > s.nextPulse + 0.07 || s.overheat) s.heat = Math.max(0, s.heat - dt * (s.overheat ? 23 : 39))
    if (s.overheat && s.heat < 24) {
      s.overheat = false
      emit('ready')
    }
    if (s.time - s.lastHit > 6.5) s.shield = Math.min(100, s.shield + dt * 1.25)
    if (input.fire) pulse()
    if (!playing()) return
    for (let i = 0; i < s.pulses.length && playing(); ) {
      const bolt = s.pulses[i]
      if (s.time - bolt.born + 1e-6 < bolt.duration) {
        i++
        continue
      }
      s.pulses.splice(i, 1)
      if (s.lock) strike('phaser', bolt.local)
    }
    if (s.shots.length && s.time - s.shots[0].born >= s.shots[0].duration) {
      s.shots.shift()
      if (s.lock) strike('torpedo', core)
      else tell('Torpedo lost in cloak')
    }
    if (!playing()) return
    if (s.nextVolley <= s.time) fireVolley()
    flySalvo()
  }
  function flySalvo() {
    // Timed wing releases take their actual launch position. Only the
    // original lateral lock is shared by the whole salvo.
    for (const shot of s.incoming) {
      if (shot.origin || shot.born > s.time) continue
      shot.origin = socket(s.target, shot.local)
      emit(shot.heavy ? 'heavy' : 'plasma', shot.origin, { shot, heavy: shot.heavy })
    }
    while (s.incoming.length && s.time - s.incoming[0].born >= s.incoming[0].duration) hit(s.incoming.shift())
  }
  return {
    state: s,
    order: crew.captain,
    delegate: crew.delegate,
    advance(seconds, input = {}) {
      if (s.failure?.settled) return
      clock += Math.max(seconds, 0)
      while (!s.failure?.settled && ticks + 1 <= clock * 60 + 0.000001) step(input)
    },
  }
}

// Cable trays along the glass and over the forward and aft workstations. The sound
// source, local illumination and falling casing share one attachment.
export function faultOrigin({ site, side }) {
  if (site === 'aft') return { x: side * 3.88, y: 3.117, z: 4.21 }
  if (site === 'helm') return { x: side * 3.61, y: 3.118, z: -3.4 }
  const x = side * (site === 'canopy' ? 1.67 : 1.27)
  return { x, y: 3.024, z: glassZ(x) + 0.22 }
}

// Run the same projection in both the flight renderer and impact resolver.
// A shielded bolt stops several metres above and ahead of the rim.
export function clearance(s, shot) {
  return Math.abs(s.x - shot.lock) - dangerWidth(shot)
}
export function impactPoint(s, shot) {
  if (shot.glass || shot.bombard) return shot.point
  const offset = s.x - shot.lock
  const shields = s.guard > 0 || s.shield > 0
  const slip = ease(0, 15, clearance(s, shot))
  // Rotate a partial dodge around the disc, even for an aft quarter hit.
  // The forward shield intercepts flank shots before they curve around.
  const angle = shot.bridge ? 0 : shot.angle - (offset * 0.63) / shot.radius
  const x = shot.bridge ? shot.point.x - offset * 0.07 : shot.radius * Math.sin(angle)
  const z = shot.bridge ? shot.point.z : -shot.radius * Math.cos(angle)
  // Follow the lost intercept away over the rim, without jumping to a
  // new endpoint on the first frame outside the hit radius.
  return {
    x: (shields ? clamp(x, -25, 25) : x) - offset * 0.86 * slip,
    y: (shields ? (shot.bridge ? 3 : -2.6) : shot.bridge ? shot.point.y : deck(x, z)) + 11 * slip,
    z: shields ? Math.min(-47, shot.point.z - 14) : z,
  }
}

// Guide the flanking shots up and around the saucer instead of sending
// a straight path through the bow to get to the aft side. The vapor trail
// samples this same curve with a slightly earlier flight time.
export function incomingPoint(origin, impact, u) {
  const engine = impact.z > 70
  const flank = engine ? 0 : ease(31, 53, Math.abs(impact.x))
  const arc = Math.sin(Math.PI * u)
  return {
    x: origin.x + (impact.x - origin.x) * u + Math.sign(impact.x) * flank * arc * 34,
    y: origin.y + (impact.y - origin.y) * u + (engine ? 17 : flank * 10) * arc,
    z: origin.z + (impact.z - origin.z) * u,
  }
}
