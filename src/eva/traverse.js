import { MathUtils } from 'three'
import { ease } from '../course.js'
import { hatch, collar, windowStop, route, distance, constrainHull, limit } from './surface.js'
import { safeRim } from './clearance.js'
import { maneuveringPack } from './flight.js'

const { clamp, lerp } = MathUtils
const angle = (r) => Math.atan2(Math.sin(r), Math.cos(r))
const approach = (x, y, k) => x + angle(y - x) * k
const bearing = (p, q) => Math.atan2(p.x - q.x, p.z - q.z)
const glass = { x: 0, z: -6.23 }

// Walking speed is measured along the plating, including the elevated
// impulse spine. Small substeps give the same footing at mobile frame rates.
export function traversal(height, reduced, footfall, hits) {
  const p = { ...hatch, y: height(hatch.x, hatch.z) }
  const flight = maneuveringPack(p, height, hits)
  let clearance = safeRim(hits)
  let waypoints = null,
    goal = null,
    speedX = 0,
    speedZ = 0,
    stride = 0,
    travel = 0
  let slopeX = 0,
    slopeZ = 0,
    tilt = 0,
    bank = 0
  let turning = false
  const probe = { x: 0, z: 0 }
  const gait = { x: 0, z: 0, stride: 0, weight: 0 }
  function stop() {
    goal = waypoints = null
    flight.target = null
    turning = false
    speedX = speedZ = 0
  }
  function boots() {
    const cancel = !!flight.target
    if (!flight.active) flight.launch(speedX, speedZ)
    else if (!cancel) {
      stop()
      flight.land(clearance)
      return
    }
    stop()
  }
  function guide(target) {
    const same = target === goal
    stop()
    if (!same && target) {
      goal = target
      turning = true
      if (flight.active) {
        flight.land(clearance, goal)
        return
      }
      let step = p
      const r = Math.hypot(p.x, p.z)
      const nearby = goal.aim && distance(p, goal) < 3
      if (!nearby && clearance && r > 47 && distance(p, hatch) > 16) {
        // Step directly inboard before rounding a breach near the rim.
        step = { x: (p.x * 44) / r, z: (p.z * 44) / r }
      }
      const radius = Math.hypot(goal.x, goal.z)
      const radial = !nearby && goal.aim && radius > 44
      const inward = radial ? { x: (goal.x * 44) / radius, z: (goal.z * 44) / radius } : goal
      waypoints = route(step, inward)
      if (radial) waypoints.push(goal)
      if (step === p) waypoints.shift()
      // Stop one stride short of the hatch so the cover is in view.
      // Approach from the walker's own side, even from near the rim.
      if (goal === hatch) {
        const last = waypoints.at(-2) || p
        const k = 1.44 / Math.max(1.44, distance(last, hatch))
        waypoints[waypoints.length - 1] = {
          x: lerp(hatch.x, last.x, k),
          z: lerp(hatch.z, last.z, k),
        }
      }
    }
  }
  function orient(dt, view, heading, remain) {
    const aim = goal === windowStop ? glass : (goal.aim ?? goal)
    const yaw = approach(heading, bearing(p, aim), 1 - ease(1.52, 7.1, remain))
    let pitch =
      goal === windowStop
        ? lerp(-0.052, 0.042, ease(5, 21, remain))
        : lerp(-0.805, -0.1, ease(0.7, 7, remain))
    if (goal.aim || flight.active) {
      const dy = (aim.y ?? height(aim.x, aim.z)) - p.y - 1.634
      pitch = lerp(
        pitch,
        Math.atan2(dy, Math.max(0.7, distance(p, aim))) - view.tilt,
        goal.aim ? 1 : ease(0, 2.5, flight.altitude),
      )
    }
    view.yaw += clamp(angle(yaw - view.yaw) * (1 - Math.exp(-4 * dt)), -1.56 * dt, 1.56 * dt)
    view.pitch = lerp(view.pitch, clamp(pitch, -1.48, 1.48), 1 - Math.exp(-3 * dt))
    return Math.abs(angle(yaw - view.yaw)) < 0.006 && Math.abs(pitch - view.pitch) < 0.009
  }
  function walk(dt, vx, vz, boost, view, guarding, lift = 0, brake = false) {
    if ((waypoints || flight.target) && (Math.hypot(vx, vz, lift) > 0.04 || brake)) stop()
    if (flight.active) {
      if (goal && turning) orient(dt, view, bearing(p, flight.target), distance(p, flight.target))
      flight.step(dt, vx, vz, lift, brake, boost, view)
      if (!flight.active) {
        if (goal) waypoints = [{ x: p.x, z: p.z }]
        travel = 0
      }
      const strafe = vx * Math.cos(view.yaw) - vz * Math.sin(view.yaw)
      const k = 1 - Math.exp(-dt * 4.3)
      bank = lerp(bank, reduced ? 0 : -strafe * 0.042, k)
      tilt = lerp(tilt, 0, k)
      slopeX *= 1 - k
      slopeZ *= 1 - k
      gait.weight = 0
      view.x = p.x
      view.z = p.z
      view.y = p.y + 1.634
      view.roll = bank
      view.tilt = tilt
      return
    }
    let pace = boost ? 4.18 : 2.15
    if (waypoints) {
      while (waypoints.length > 1 && distance(p, waypoints[0]) < 0.58) waypoints.shift()
      const next = waypoints[0]
      const d = distance(p, next)
      const remain = distance(p, waypoints.at(-1))
      pace = Math.min(boost ? 4.18 : 3.34, remain * 3.78)
      let aligned = true
      if (turning) {
        const heading = bearing(p, next)
        aligned = orient(dt, view, heading, remain)
        pace *= 1 - ease(0.8, 2.1, Math.abs(angle(heading - view.yaw))) * ease(3, 7, remain)
      }
      vx = (next.x - p.x) / (d || 1)
      vz = (next.z - p.z) / (d || 1)
      if (remain < 0.043) {
        if (aligned) stop()
        vx = vz = 0
      }
    }
    const k = 1 - Math.exp(-dt * 10)
    speedX = lerp(speedX, vx * pace, k)
    speedZ = lerp(speedZ, vz * pace, k)
    const steps = Math.ceil(dt * 75)
    let moved = 0
    for (let i = 0; i < steps; i++) {
      probe.x = p.x + (speedX * dt) / steps
      probe.z = p.z + (speedZ * dt) / steps
      constrainHull(probe)
      if (clearance) {
        const edge = clearance(probe)
        const r = Math.hypot(probe.x, probe.z)
        if (r > edge) {
          // Slide along a lip without letting a sharp change in the
          // local limit pull the walker in faster than their own stride.
          const move = Math.hypot(probe.x - p.x, probe.z - p.z)
          probe.x *= edge / r
          probe.z *= edge / r
          const scale = move / Math.hypot(probe.x - p.x, probe.z - p.z)
          if (scale < 1) {
            probe.x = lerp(p.x, probe.x, scale)
            probe.z = lerp(p.z, probe.z, scale)
          }
        }
      }
      if (guarding) {
        const d = distance(probe, hatch)
        if (d < 1.55) {
          probe.x = hatch.x + ((probe.x - hatch.x) * 1.55) / d
          probe.z = hatch.z + ((probe.z - hatch.z) * 1.55) / d
        }
      }
      const dx = probe.x - p.x,
        dz = probe.z - p.z
      const length = Math.hypot(dx, dz)
      if (length < 0.000005) break
      const dy = height(probe.x, probe.z) - height(p.x, p.z)
      const ratio = Math.max(0.12, length / Math.hypot(length, dy))
      p.x += dx * ratio
      p.z += dz * ratio
      moved += length * ratio
    }
    const y = height(p.x, p.z)
    const smoothing = 1 - Math.exp(-dt * 13)
    p.y = Math.max(y - 0.26, lerp(p.y, y, smoothing))
    travel += moved
    const length = boost ? 1.22 : 0.88
    if (travel > length) {
      stride++
      travel -= length
      footfall(stride % 2 ? -1 : 1)
    }
    const r = 0.77
    const smooth = 1 - Math.exp(-dt * 3.6)
    const grad = (v) => clamp(v / (2 * r), -0.27, 0.27)
    slopeX = lerp(slopeX, grad(height(p.x + r, p.z) - height(p.x - r, p.z)), smooth)
    slopeZ = lerp(slopeZ, grad(height(p.x, p.z + r) - height(p.x, p.z - r)), smooth)
    const cy = Math.cos(view.yaw),
      sy = Math.sin(view.yaw)
    const strength = reduced ? 0 : ease(0.3, 2.5, Math.hypot(speedX, speedZ))
    const phase = (stride + travel / length) * Math.PI
    const speed = Math.max(0.01, Math.hypot(speedX, speedZ))
    gait.x = (speedX * cy - speedZ * sy) / speed
    gait.z = (speedZ * cy + speedX * sy) / speed
    gait.weight = strength
    gait.stride = phase
    tilt = reduced ? 0 : -(slopeZ * cy + slopeX * sy) * 0.55
    bank = reduced ? 0 : (slopeX * cy - slopeZ * sy) * 0.27 + Math.sin(phase) * strength * 0.004
    view.x = p.x
    view.y = p.y + 1.634 + 0.013 * Math.sin(phase * 2) * strength
    view.z = p.z
    view.roll = bank
    view.tilt = tilt
  }
  return {
    p,
    gait,
    flight,
    boots,
    walk,
    stop,
    guide,
    rescan() {
      clearance = safeRim(hits)
    },
    look() {
      turning = false
    },
    get goal() {
      return goal
    },
    get nearHatch() {
      return !flight.active && distance(p, hatch) < 1.87
    },
    get nearGlass() {
      return !flight.active && distance(p, glass) < 8 && p.z < -collar + 1
    },
    get rim() {
      return Math.hypot(p.x, p.z) > limit - 0.3
    },
    get breach() {
      return !!clearance && clearance(p) < limit && Math.hypot(p.x, p.z) > clearance(p) - 0.57
    },
    get moving() {
      return flight.active || !!goal || Math.abs(speedX) + Math.abs(speedZ) > 0.001
    },
  }
}
