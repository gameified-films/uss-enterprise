import { MathUtils } from 'three'
import { ease } from '../course.js'
import { settleSeconds } from '../inertia.js'
import { chamberYaw, hatch, intoShip, windowStop, distance } from './surface.js'
import { traversal } from './traverse.js'
import { serviceKit } from './repairs.js'

// The platform, both seals, pressure gauge, sound and player all follow
// one clock. A pause cannot leave a CSS timer or a door travelling alone.
export const roof = 2.87
export const stepHeight = 0.31
export const durations = {
  ride: 3.35,
  suit: 2.76,
  clip: 1.58,
  cycle: 3.93,
  open: 1.17,
  rise: 3.65,
  board: 1.85,
  descend: 3.55,
  fill: 3.96,
  stow: 2.4,
  return: 2.9,
}
const { clamp, lerp } = MathUtils
const turn = (a, b, weight) => a + Math.atan2(Math.sin(b - a), Math.cos(b - a)) * weight
export const readyToWalk = (warp) =>
  !warp.running &&
  !warp.battle.active &&
  !warp.encounter &&
  (!warp.roll?.angle || warp.roll.seconds >= settleSeconds)

export function sequence(height, reduced, sound) {
  let ground, base
  const pose = { x: 0, y: 1.58, z: 3.24, yaw: 0, pitch: -0.08, roll: 0, tilt: 0 }
  const s = {
    phase: 'ride',
    time: 0,
    clock: 0,
    pressure: 1,
    inner: 0,
    outer: 0,
    lift: 0,
    helmet: 0,
    tether: 0,
    grip: 0,
    blind: 0,
    mounted: 0,
    pose,
    outside: false,
    reduced,
    feet: null,
    cabinReady: !!height,
  }
  function attach(surface, ship, patch) {
    s.cabinReady = true
    ground = surface(hatch.x, hatch.z)
    base = ground - roof
    s.feet = traversal(surface, reduced, (side) => sound('step', side), ship?.scars)
    s.kit = serviceKit(s.feet, surface, ship, patch, sound)
  }
  if (height) attach(height)
  let from = { ...pose },
    turning = true,
    recalled = false,
    stride = 0,
    target = null
  let vx = 0,
    vz = 0,
    sealFrom = 0,
    pumpFrom = 0
  function start(phase) {
    s.phase = phase
    s.time = 0
    if (phase === 'fill') {
      sealFrom = s.outer
      pumpFrom = s.pressure
    }
    turning = true
    from = { ...pose }
    vx = vz = 0
    s.feet?.stop()
    sound(phase)
  }
  function next() {
    switch (s.phase) {
      case 'locker':
        start('suit')
        break
      case 'suited':
        start('clip')
        break
      case 'secured':
        start('cycle')
        break
      case 'vacuum':
        if (s.feet) start('open')
        break
      case 'deck':
        if (s.feet.nearHatch && !s.feet.goal) start('board')
        else s.kit.start(pose)
        break
      case 'landed':
        start('stow')
        break
      case 'lift':
        start('return')
        break
    }
  }
  function back() {
    if (s.phase === 'deck') {
      s.kit.cancel()
      if (s.feet.goal === hatch) {
        recalled = false
        s.feet.stop()
      } else if (s.feet.nearHatch) {
        s.feet.stop()
        next()
      } else s.feet.guide(hatch)
      return
    }
    if (s.phase === 'locker' || s.phase === 'lift') start('return')
    else if (['suited', 'secured', 'landed'].includes(s.phase)) {
      recalled = true
      start('stow')
    } else if (s.phase === 'vacuum' || s.phase === 'open' || (s.phase === 'cycle' && s.mounted === 1)) {
      recalled = true
      start('fill')
    } else if (['ride', 'suit', 'clip', 'cycle', 'rise'].includes(s.phase)) recalled = true
  }
  function recover() {
    recalled = true
    if (s.phase === 'deck') {
      s.kit.cancel()
      if (s.feet.nearHatch) start('board')
      else if (s.feet.goal !== hatch) s.feet.guide(hatch)
    } else back()
  }
  function face(yaw, pitch, alpha) {
    if (!turning) return
    if (reduced) return
    pose.yaw = turn(from.yaw, yaw, alpha)
    pose.pitch = lerp(from.pitch, pitch, alpha)
  }
  function cut(yaw, pitch) {
    if (!turning) return
    pose.yaw = yaw
    pose.pitch = pitch
  }
  function still(t, at, yaw, pitch) {
    if (!reduced || !turning) return
    if (t >= at) cut(yaw, pitch)
    s.blind = ease(at - 0.19, at - 0.01, t) * (1 - ease(at + 0.01, at + 0.21, t))
  }
  function move(x, y, z, weight) {
    pose.x = lerp(from.x, x, weight)
    pose.y = lerp(from.y, y, weight)
    pose.z = lerp(from.z, z, weight)
    pose.roll = from.roll * (1 - weight)
    pose.tilt = from.tilt * (1 - weight)
  }
  function cross(outward) {
    if (outward) {
      const pos = intoShip(pose.x, pose.z)
      pose.x = pos.x
      pose.z = pos.z
      pose.y += base
      pose.yaw += chamberYaw
      s.feet.p.x = hatch.x
      s.feet.p.z = hatch.z
      s.feet.p.y = ground
      s.outside = true
    } else {
      pose.x = pose.z = 0
      pose.y -= base
      pose.yaw -= chamberYaw
      s.outside = false
    }
  }
  // The suit rack and reel are recessed. Keep the shoulders clear of
  // both doorway returns and the platform rails when moving manually.
  function cabin(dt, x, z) {
    const k = 1 - Math.exp(-14 * dt)
    vx = lerp(vx, x * 1.32, k)
    vz = lerp(vz, z * 1.32, k)
    const prevX = pose.x,
      prevZ = pose.z
    pose.z = clamp(pose.z + vz * dt, 0.87, s.inner > 0.99 ? 3.4 : 1.4)
    const w = lerp(0.859, 0.72, ease(1.11, 1.5, pose.z))
    pose.x = clamp(pose.x + vx * dt, -w, w)
    stride += Math.hypot(pose.x - prevX, pose.z - prevZ)
    if (stride > 0.77) {
      stride = 0
      sound('deckStep')
    }
  }
  function advance(dt, x, z, boost, up, brake) {
    const prev = s.time
    s.time += dt
    s.clock += dt
    const done = s.time >= durations[s.phase] - 1e-7
    const t = done ? durations[s.phase] : s.time
    const at = (n, event) => {
      if (prev < n && t >= n) sound(event)
    }
    switch (s.phase) {
      case 'ride':
        if (!s.cabinReady && t > 1.06) {
          s.time = 1.06
          s.blind = 1
          break
        }
        s.blind = ease(0.48, 1.06, t) * (1 - ease(1.28, 1.79, t))
        s.inner = ease(1.85, 3.17, t)
        at(1.84, 'door')
        if (done) start(recalled ? 'return' : 'locker')
        break
      case 'locker':
      case 'suited':
      case 'secured':
      case 'lift':
        cabin(dt, x, z)
        break
      case 'vacuum':
      case 'landed':
        // Hold the magnetic lock until stow steps off the platform.
        break
      case 'suit': {
        const toRack = reduced ? Number(t >= 0.45) : ease(0, 1.29, t)
        move(0.228, 1.579, 1.15, toRack)
        face(-1.254, 0.098, ease(0.25, 1.18, t))
        still(t, 0.45, -1.254, 0.098)
        s.inner = 1 - ease(1.28, 2.11, t)
        s.helmet = ease(1.84, 2.45, t)
        if (t > 0.72) s.blind = ease(1.79, 2.03, t) * (1 - ease(2.21, 2.62, t))
        // Use the moment the visor fills the frame to turn to the reel.
        if (t >= 2.1) {
          pose.x = -0.225
          pose.y = 1.54
          pose.z = 1.07
          cut(0.802, -0.165)
        }
        at(1.27, 'seal')
        if (done) start(recalled ? 'stow' : 'suited')
        break
      }
      case 'clip':
        move(-0.554, 1.419, 0.873, ease(0, 0.81, t))
        face(0.697, -0.49, ease(0.04, 0.84, t))
        s.tether = ease(0.78, 1.465, t)
        at(1.26, 'latch')
        if (done) start(recalled ? 'stow' : 'secured')
        break
      case 'cycle':
        move(0, 1.62 + stepHeight, 0, ease(0, 1.39, t))
        face(0, 1.376, ease(0.18, 3.49, t))
        still(t, 1.45, 0, 1.44)
        s.mounted = ease(0.72, 1.4, t)
        s.pressure = 1 - ease(1.39, 3.83, t)
        at(1.38, 'evacuate')
        if (recalled && s.mounted === 1) start('fill')
        else if (done) start('vacuum')
        break
      case 'open':
        s.outer = ease(0.06, 1.17, t)
        if (done) start('rise')
        break
      case 'rise':
        s.lift = ease(0.18, 3.27, t)
        pose.y = lerp(1.62 + stepHeight, roof + 1.634, s.lift)
        s.grip = ease(0, 0.33, t) * (1 - ease(2.47, 3.06, t))
        if (reduced) still(t, 0.24, 0.37, 0.113)
        else {
          face(0.85, 0.113, ease(1.45, 3.58, t))
          if (turning)
            pose.pitch = lerp(lerp(from.pitch, -0.274, ease(0, 1.96, t)), 0.113, ease(2.12, 3.41, t))
        }
        at(0.18, 'piston')
        at(3.12, 'boots')
        if (done) {
          cross(true)
          start(recalled ? 'board' : 'deck')
        }
        break
      case 'deck': {
        const flight = s.feet.flight
        const flying = flight.active
        if (Math.hypot(x, z) > 0.04 || (flying && (up || brake))) {
          recalled = false
          s.kit.cancel()
        }
        s.feet.walk(dt, x, z, boost, pose, s.lift < 1 && s.outer > 0, up, brake)
        if (flying && !flight.active) sound('boots')
        s.kit.tick(dt, pose)
        if (recalled && !s.feet.moving) {
          if (s.feet.nearHatch) start('board')
          else recalled = false
          break
        }
        // Leave the platform as a pressure plug until both boots are
        // off the cover. Retraction and closure run in that order.
        const away = distance(s.feet.p, hatch) > 1.62 || flight.altitude > 1.72
        if (!away && s.lift === 1) break
        if (s.lift > 0.82) s.lift = Math.max(0.82, s.lift - dt * 0.53)
        else s.outer = Math.max(0, s.outer - dt * 1.25)
        break
      }
      case 'board': {
        if (!target) target = { outer: s.outer, lift: s.lift }
        s.outer = lerp(target.outer, 1, ease(0, 0.61, t))
        s.lift = lerp(target.lift, 1, ease(0.63, 1.18, t))
        move(hatch.x, ground + 1.634, hatch.z, ease(0.82, 1.82, t))
        face(chamberYaw, -0.37, ease(0, 1.75, t))
        if (done) {
          cross(false)
          start('descend')
        }
        break
      }
      case 'descend':
        s.lift = 1 - ease(0.23, 3.35, t)
        pose.y = lerp(1.62 + stepHeight, roof + 1.634, s.lift)
        s.grip = ease(0.22, 0.61, t) * (1 - ease(2.9, 3.47, t))
        face(0, -0.12, ease(0, 2.9, t))
        if (done) start('fill')
        break
      case 'fill':
        s.outer = sealFrom * (1 - ease(0, 1.09, t))
        s.pressure = lerp(pumpFrom, 1, ease(1.19, 3.95, t))
        // Watch the gauge on the port reel come back up to cabin pressure.
        face(1.72, -0.15, ease(0.13, 1.91, t))
        still(t, 1.08, 1.72, -0.15)
        at(1.14, 'pressurize')
        if (done) start(recalled ? 'stow' : 'landed')
        break
      case 'stow':
        move(0, 1.58, 1.28, ease(0, 1.13, t))
        face(Math.PI, -0.095, ease(0.05, 2.2, t))
        s.mounted = Math.min(s.mounted, 1 - ease(0.12, 0.7, t))
        s.tether = Math.min(s.tether, 1 - ease(0.12, 0.68, t))
        s.helmet = 1 - ease(0.79, 1.43, t)
        s.blind = ease(0.74, 1.09, t) * (1 - ease(1.16, 1.58, t))
        if (reduced && t > 1.12) cut(Math.PI, -0.095)
        s.inner = ease(1.45, 2.4, t)
        at(1.43, 'door')
        if (done) start(recalled ? 'return' : 'lift')
        break
      case 'return':
        move(0, 1.58, 3.24, ease(0, 1.1, t))
        s.inner = 1 - ease(0.96, 1.66, t)
        s.blind = ease(1.22, 1.87, t) * (1 - ease(2.19, 2.86, t))
        at(1.12, 'ride')
        if (done) start('home')
        break
    }
  }
  return Object.assign(s, {
    next,
    back,
    attach,
    recover,
    look(dx, dy) {
      if (s.kit?.work) return
      turning = false
      if (reduced && !['ride', 'return', 'suit', 'stow'].includes(s.phase)) s.blind = 0
      s.feet?.look()
      pose.yaw += dx
      pose.pitch = clamp(pose.pitch + dy, -1.48, 1.48)
    },
    guide() {
      if (s.phase === 'deck') {
        recalled = false
        s.kit.cancel()
        s.feet.guide(windowStop)
      }
    },
    boots() {
      if (s.phase !== 'deck') return
      s.kit.cancel()
      recalled = false
      const f = s.feet.flight
      if (!f.active) sound('release')
      s.feet.boots()
      if (f.target) sound('radio')
    },
    locate() {
      if (s.phase !== 'deck' || !s.kit.remaining()) return
      recalled = false
      s.kit.locate()
    },
    tick(dt, x = 0, z = 0, boost = false, up = 0, brake = false) {
      const c = Math.cos(pose.yaw),
        sn = Math.sin(pose.yaw)
      for (let t = 0; t < dt; t += 1 / 30)
        advance(Math.min(1 / 30, dt - t), x * c + z * sn, z * c - x * sn, boost, up, brake)
      s.recalled = recalled
    },
  })
}
