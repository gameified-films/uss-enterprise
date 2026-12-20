import { ease } from '../course.js'
import { glassZ } from '../layout.js'

// Simulation coordinates are the bridge's coordinates. Forward is -Z.
// Step independently of the renderer so a skipped frame cannot lose a hit.
const dt = 1 / 60
const clamp = (x, min, max) => Math.max(min, Math.min(max, x))
export const reload = 5.8
export const recharge = 10
export const brace = 2.15
export const jump = 5
export const chargeTime = 1.95
export const maxScars = 10
export const maxFaults = 8
export const limits = { left: -56, right: 56, ahead: 62, astern: -45 }
export const warbirdScale = { x: 1.7, y: 1.86, z: 1.64 }
export const dangerWidth = (shot) => (shot.heavy ? 15 : 12)
export const distance = (s) => -s.target.z
export const torpedoTime = (s) => distance(s) / 230
export const charging = (s) => !s.end && s.lock && s.heavy && s.nextVolley - s.time <= chargeTime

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
const cadence = [0.2, 0.18, 0.42, 0.23, 0.37, 0.19, 0.24, 0.44, 0.31]
const core = { x: 0, y: 1.3, z: 12.3 }
export const plasmaTube = { x: 0, y: -0.61, z: 12.52 }
const wing = (side, tip) => (tip ? { x: side * 21.8, y: -1.7, z: 9.6 } : { x: side * 10.5, y: 4, z: 5 })

// A salvo leaves its last known intercept when the green flash appears.
// Lateral movement after that flash can slip the entire salvo.
export function encounter(seed = 0, sound = () => {}) {
  const s = {
    time: 0,
    phase: 'contact',
    end: 0,
    x: 0,
    forward: 0,
    vx: 0,
    speed: 0,
    shield: 100,
    hull: 100,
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
    target: { x: 0, y: 0, z: -174, yaw: 0, bank: 0, pitch: 0 },
    lock: false,
    nextVolley: 5.3,
    volley: 0,
    heavy: false,
    incoming: [],
    shots: [],
    pulses: [],
    burns: [],
    events: [],
    scars: [],
    faults: [],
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
  let nextVeil = 13,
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
    s.shots.length = s.pulses.length = s.incoming.length = pending.length = 0
    s.lock = false
    s.escape = s.guard = 0
    s.shake = result === 'retreat' ? 0 : 1
    emit(result, { ...s.target })
    if (result === 'victory') {
      for (const [i, x] of [-10, 17, -21, 6].entries())
        follow({ x, y: i % 2 ? 1 : 3, z: 5 }, 0.16 + i * 0.195, 2.3 + i * 0.29, true)
    } else if (result === 'defeat') {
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
    const close = ease(0, 4.4, t)
    const harm = 1 - s.enemyHull * 0.01
    const run = 0.32 * t + 0.36 * shift
    const cross = 0.253 * t + shift + 1.29 * Math.max(0, counter - 1 + ease(0, 2.12, t - veil))
    const setup = 1 - ease(0.48, 2.55, s.nextVolley - t)
    const evade = s.shots.length || s.disruption > 0 ? 1 : 0
    dodge += (evade - dodge) * dt * 2.7
    steer += (mirror * (s.volley % 2 ? -1 : 1) * (0.055 * evade + 0.034 * setup) - steer) * dt * 1.52
    list += (harm * (0.22 + 0.11 * Math.cos(t * 1.12)) - list) * dt * 1.31
    heave += (setup * (s.heavy ? -12 : -7) + 18 * evade + 15 * harm - heave) * dt * 1.18
    const angle =
      mirror * (0.148 * Math.sin(cross) + 0.039 * Math.sin(0.65 * t) - 0.215 * (1 - close)) + steer
    const range = Math.max(122, 176 + 38 * Math.cos(run) + heave + 61 * (1 - close) - s.forward)
    const target = s.target
    target.z = -range
    // Leave clearance for the outboard engines at point-blank range.
    const arc = 0.14 + 0.15 * ease(122, 200, range)
    target.x = arc * Math.tanh((angle - 0.139 * Math.tanh(s.x * 0.032)) / arc) * range
    target.y =
      1.6 +
      (0.055 + 0.029 * Math.sin(0.46 * t + 0.5 * shift) + 0.019 * dodge * ease(0, 12, heave) - 0.038 * list) *
        range
    const bearing = -Math.atan2(target.x, range)
    const bank = (0.205 * Math.cos(cross) + 0.086 * Math.sin(0.59 * t)) * (1 - 0.68 * harm)
    // Limited slew through the attack cone, including at a cloak boundary.
    const face = bearing + mirror * (1 - setup * 0.79) * (0.57 * Math.cos(cross) + 0.19 * Math.cos(0.52 * t))
    target.yaw += clamp((face - target.yaw) * dt * 1.44, -dt * 0.44, dt * 0.44)
    target.pitch = 0.095 + 0.108 * Math.sin(0.47 * t) + 0.068 * list * Math.sin(2.1 * t)
    target.bank += (mirror * (bank + list) + steer * 1.25 - target.bank) * dt * 1.28
    if (!enrage && s.enemyHull <= 47) {
      enrage = true
      nextVeil = Math.min(nextVeil, t + 0.8)
      s.heavy = true
      tell('Warbird diverting power', 1.7)
      emit('alert')
    }
    if (t >= nextVeil && !s.incoming.length) {
      veil = t
      nextVeil = t + 13.9 + 2.2 * random()
      s.nextVolley = Math.max(s.nextVolley, t + 3.8)
      counter++
      emit('cloak')
      tell('Cloaking field detected')
    }
    const age = t - veil
    s.visibility = ease(0.4, 2.35, t) * (1 - ease(0, 0.65, age) + ease(1.76, 2.58, age))
    if (s.visibility < 0.44 && age < 3) s.enemyShield = Math.min(100, s.enemyShield + dt * (enrage ? 24 : 14))
    const lock = s.visibility > 0.66
    if (lock && !s.lock) emit('lock')
    s.lock = lock
    if (charging(s) && !warning) {
      warning = true
      emit('charging', { ...s.target })
    }
    if (t < 2.35) s.phase = 'contact'
    else if (age < 2.58) s.phase = 'cloak'
    else s.phase = s.enemyHull <= 46 ? 'frenzy' : 'attack'
  }
  function strike(type, local) {
    const point = socket(s.target, local)
    const torp = type === 'torpedo'
    const ratio = clamp((215 + s.target.z) / 105, 0, 1)
    const shielded = s.enemyShield > 0
    // Timing a torpedo to land inside the heavy charge discharges the
    // warbird's field. Even a shielded ship loses its pending salvo.
    const interrupt = torp && charging(s)
    const power = torp
      ? shielded
        ? interrupt
          ? 35
          : 9
        : 19
      : (shielded ? 7.45 : 1.52) * (0.66 + 0.61 * ratio)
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
    const duration = clamp((distance(s) + z) / 508, 0.132, 0.355)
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
      s.shield = Math.min(100, s.shield + 14)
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
    // The warbird on its second pass starts leading an already moving ship.
    // A fresh course change after the launch still defeats the lock.
    const lead = s.phase === 'frenzy' ? 0.88 : 0.38
    const lock = s.x + s.vx * lead
    const count = heavy ? 1 : s.phase === 'frenzy' || s.volley % 3 === 2 ? 3 : 2
    const duration = (heavy ? 1.62 : 1.27) + 0.0026 * (distance(s) - 160)
    const power = 1 + 0.39 * (1 - ease(112, 148, distance(s)))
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
    s.nextVolley = s.time + (s.phase === 'frenzy' ? 2.32 : 3.35) + 0.55 * random()
    s.heavy = s.phase === 'frenzy' ? !heavy : (s.volley + 1) % 3 === 0
  }
  // An unbraced heavy discharge can trip a relay through the shields.
  // Only a penetrating strike also takes hull health. Keep the damage
  // attached to the room until this encounter is repaired or abandoned.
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
        s.shield = Math.min(100, s.shield + 4)
      } else {
        s.shield = Math.max(0, s.shield - Math.round((heavy ? 42 : 16) * shot.power))
        s.lastHit = s.time
      }
      if (!s.shield) tell('Shields down · Hull exposed', 1.6)
      s.shake = guarded ? 0.12 : heavy ? 0.83 : 0.43
      emit('shield', contact, { heavy, guarded, shot })
      if (heavy && !guarded) overload(shot, contact, true)
    } else {
      s.hull = Math.max(0, s.hull - Math.round((heavy ? 36 : 15) * shot.power))
      s.lastHit = s.time
      s.shake = heavy ? 1.35 : 0.96
      const p = impactPoint(s, shot)
      const scale = heavy ? 1.42 : 1
      s.breaches++
      emit('breach', p, { heavy, shot })
      if (!shot.bridge) {
        if (s.scars.length === maxScars) s.scars.shift()
        s.scars.push({ ...p, scale, born: s.time })
        const x = p.x + (p.x > 0 ? -3 : 3)
        const z = p.z + 4.6
        follow({ x, y: deck(x, z) + 0.45, z }, 0.32 + Math.abs(x % 4) * 0.055, heavy ? 1.06 : 0.74, false)
        const quadrant = p.z > 0 ? 'Aft' : p.x > 0 ? 'Starboard' : 'Port'
        tell(quadrant + ' hull breach', 1.6)
      }
      if (shot.bridge || heavy || p.z > 0 || (!s.faults.length && s.hull <= 85)) overload(shot, p, false)
      if (!s.hull) end('defeat')
    }
  }
  function step(input) {
    s.time = ++ticks * dt
    s.shake *= Math.exp(-5.9 * dt)
    maneuver(input)
    while (s.events.length && s.time - s.events[0].born > 6) s.events.shift()
    cookOff()
    if (!playing()) return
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
    if (s.time - s.lastHit > 4.5) s.shield = Math.min(100, s.shield + dt * 4)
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
    order,
    advance(seconds, input = {}) {
      clock += Math.max(seconds, 0)
      while (ticks + 1 <= clock * 60 + 0.000001) step(input)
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
  const flank = ease(31, 53, Math.abs(impact.x))
  const arc = Math.sin(Math.PI * u)
  return {
    x: origin.x + (impact.x - origin.x) * u + Math.sign(impact.x) * flank * arc * 34,
    y: origin.y + (impact.y - origin.y) * u + flank * arc * 10,
    z: origin.z + (impact.z - origin.z) * u,
  }
}
