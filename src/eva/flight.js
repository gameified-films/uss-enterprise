import { MathUtils } from 'three'
import { ease } from '../course.js'
import { collar, distance, hatch, limit } from './surface.js'

const { clamp, lerp } = MathUtils
// The port reel covers the upper saucer. Stop short of the hot intakes
// aft, but let a flyer drift beyond the edge and look back at the bow.
export const envelope = { reach: 99, aft: 68.8, ceiling: 55 }

// The walk mesh ends at the command deck and the saucer rim. Protect the
// pressure shell, its vents and the raised dome with a smooth clearance
// envelope. This is suit collision only. It never changes the ship mesh.
export function flightFloor(height, x, z) {
  const r = Math.hypot(x, z)
  if (r < collar) {
    const crown = 3.44 - 1.36 * ease(2.89, 5.26, r)
    if (r < 7.38) return crown
    return lerp(crown, height((x * collar) / r, (z * collar) / r), ease(7.38, collar, r))
  }
  if (r <= limit) return height(x, z)
  return lerp(height((x * limit) / r, (z * limit) / r), -8.05, ease(limit, 72, r))
}

function landingSite(p, edge, scars) {
  const r = Math.hypot(p.x, p.z)
  const site = { x: p.x, z: p.z }
  const radius = clamp(r, collar + 0.75, Math.min(limit - 0.96, (edge?.(p) ?? limit) - 0.86))
  site.x = r ? (p.x * radius) / r : 0
  site.z = r ? (p.z * radius) / r : -radius
  // Interior wounds still have a lower deck. Prefer unbroken outer skin
  // when the magnets are seeking a fresh foothold over a scar.
  if (scars?.length) {
    const clear = (q) =>
      scars.every((hit) => {
        const dx = q.x - hit.x,
          dz = q.z - hit.z
        const norm = Math.hypot(hit.x, hit.z) * hit.scale
        const side = (dx * hit.z - dz * hit.x) / norm
        const along = (dx * hit.x + dz * hit.z) / norm
        return Math.hypot(side / 4.8, along / 9.5) > 1
      })
    if (!clear(site)) {
      const probe = {}
      for (let step = 1; step <= 36; step++) {
        for (let i = 0; i < 32; i++) {
          const a = (i * Math.PI) / 16
          probe.x = site.x + step * 0.75 * Math.cos(a)
          probe.z = site.z + step * 0.75 * Math.sin(a)
          const d = Math.hypot(probe.x, probe.z)
          if (d < collar + 0.75 || d > (edge?.(probe) ?? limit) - 0.86) continue
          if (clear(probe)) return probe
        }
      }
    }
  }
  return site
}

// The pilot issues acceleration, not displacement. Cutting the jets
// retains velocity. The brake fires the opposing jets along all three axes.
export function maneuveringPack(p, height, scars) {
  const v = { x: 0, y: 0, z: 0 }
  const f = {
    active: false,
    target: null,
    altitude: 0,
    speed: 0,
    thrust: 0,
    braking: false,
    limited: false,
    velocity: v,
  }
  function launch(x, z) {
    f.active = true
    f.target = null
    v.x = x
    v.z = z
    v.y = 1.28
    p.y = Math.max(p.y, height(p.x, p.z))
    f.speed = Math.hypot(v.x, v.y, v.z)
  }
  function land(edge, goal) {
    f.target = goal ? { x: goal.x, z: goal.z } : landingSite(p, edge, scars)
    // Keep the lid visible and stay off the platform while it closes.
    if (goal === hatch) f.target.z -= 1.44
    f.target.y = height(f.target.x, f.target.z)
  }
  function approach(dt) {
    const t = f.target
    const d = distance(t, p)
    // Release the cruise height progressively. Long traversals clear the
    // crown. The landing flare bleeds off vertical speed over the last metre.
    const cruise = lerp(t.y, 6.4, ease(1.1, 25, d))
    const dy = cruise - p.y
    const speed = Math.min(12, d * 2.4, Math.sqrt(11 * d))
    const maxVertical = Math.min(10, Math.sqrt(10 * Math.abs(dy)))
    const k = 1 - Math.exp(-dt * 5.6)
    const ax = ((t.x - p.x) * speed) / (d || 1) - v.x
    const az = ((t.z - p.z) * speed) / (d || 1) - v.z
    const ay = clamp(dy * (dy < 0 ? 1.86 : 3), -maxVertical, maxVertical) - v.y
    const amount = Math.hypot(ax, ay, az)
    const weight = Math.min(k, (dt * 10) / (amount || 1))
    v.x += ax * weight
    v.y += ay * weight
    v.z += az * weight
    f.thrust = clamp((amount * weight) / dt / 9, 0.08, 1)
    if (d < 0.042 && Math.abs(p.y - t.y) < 0.048 && f.speed < 0.22) {
      Object.assign(p, t)
      f.target = null
      f.active = f.braking = f.limited = false
      v.x = v.y = v.z = f.altitude = f.speed = f.thrust = 0
    }
  }
  function step(dt, x, z, lift, brake, boost, view) {
    f.braking = brake
    f.limited = false
    if (f.target) {
      approach(dt)
      if (!f.active) return
    } else if (brake) {
      const k = Math.max(0, 1 - (13.5 * dt) / (f.speed || 0.001))
      f.thrust = Math.min(1, f.speed)
      v.x *= k
      v.y *= k
      v.z *= k
    } else {
      // Forward jet follows the visor. Strafe stays parallel to the deck,
      // Space/C always rise or descend along the ship's vertical.
      const sx = Math.sin(view.yaw),
        cz = Math.cos(view.yaw)
      const forward = -x * sx - z * cz
      const trim = (1 - Math.cos(view.pitch)) * forward
      x += sx * trim
      z += cz * trim
      const y = lift + Math.sin(view.pitch) * forward
      f.thrust = Math.min(1, Math.hypot(x, y, z))
      const burn = ((boost ? 9.6 : 5.48) * dt) / Math.max(1, Math.hypot(x, y, z))
      v.x += x * burn
      v.z += z * burn
      v.y += y * burn
      const k = Math.min(1, (boost ? 15.2 : Math.max(9.1, f.speed)) / (Math.hypot(v.x, v.y, v.z) || 1))
      v.x *= k
      v.y *= k
      v.z *= k
    }
    p.x += v.x * dt
    p.z += v.z * dt
    p.y += v.y * dt
    // Remove only the outward component at a reel limit so the pilot can
    // slide along it or push back without fighting stored acceleration.
    const r = Math.hypot(p.x, p.z)
    if (r > envelope.reach) {
      const nx = p.x / r,
        nz = p.z / r
      const outward = Math.max(0, nx * v.x + nz * v.z)
      p.x = nx * envelope.reach
      p.z = nz * envelope.reach
      v.x -= nx * outward
      v.z -= nz * outward
      f.limited = true
    }
    if (p.z > envelope.aft) {
      p.z = envelope.aft
      v.z = Math.min(v.z, 0)
      f.limited = true
    }
    if (p.y > envelope.ceiling) {
      p.y = envelope.ceiling
      v.y = Math.min(v.y, 0)
      f.limited = true
    }
    const floor = flightFloor(height, p.x, p.z)
    const settling = f.target ? 1 - ease(0, 2.1, distance(p, f.target)) : 0
    const minimum = floor + (1 - settling) * 0.36
    if (p.y < minimum && v.y <= 0) {
      v.y = 0
      p.y = Math.max(p.y, lerp(p.y, minimum, 1 - Math.exp(-dt * 8)))
    }
    p.y = Math.max(floor, p.y)
    f.altitude = p.y - floor
    f.speed = Math.hypot(v.x, v.y, v.z)
    f.limited ||=
      !f.target &&
      (r >= envelope.reach - 0.05 || p.z >= envelope.aft - 0.05 || p.y >= envelope.ceiling - 0.05)
  }
  return Object.assign(f, { launch, land, step })
}
