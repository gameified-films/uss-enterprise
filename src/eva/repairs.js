import { MathUtils } from 'three'
import { glassZ, shellHeight } from '../layout.js'
import { ease } from '../course.js'
import { safeRim } from './clearance.js'
import { distance, limit } from './surface.js'

// The arc and the temporary shader mask use the same radius. Leave a
// positive scale for the last frame because the plating shader divides by it.
export const weldScale = (progress) => 1 - 0.985 * ease(0.07, 0.96, progress)

// Every repair refers to a specific surviving hit on this voyage. The
// service position is on the inboard lip, even when adjacent cuts overlap.
export function repairSites(height, ship) {
  const edge = safeRim(ship?.scars)
  const sites = []
  for (const hit of ship?.scars ?? []) {
    if (!hit.loss) continue
    const r = Math.hypot(hit.x, hit.z)
    const offset = (10.45 + 5.7 * ease(56, 62, r)) * hit.scale
    const radius = Math.min(r - offset, (edge?.(hit) ?? limit) - 1.24)
    const aim = { x: hit.x, y: height(hit.x, hit.z) + 0.11, z: hit.z }
    const side = hit.x < 0 ? 'Port' : 'Starboard'
    sites.push({
      hit,
      aim,
      x: (hit.x * radius) / r,
      z: (hit.z * radius) / r,
      label: side + (r > 56 ? ' rim' : ' hull'),
    })
  }
  for (const hit of ship?.frameHits ?? []) {
    if (!hit.loss) continue
    const x = hit.x
    const aim = { x, y: 3.065 * shellHeight, z: glassZ(x) - 0.068 }
    sites.push({ hit, aim, x, z: -10.2, frame: true, label: 'Bridge frame' })
  }
  return sites
}

const arc = (v) => Math.atan2(Math.sin(v), Math.cos(v))

export function serviceKit(feet, height, ship, patch, sound) {
  let sites = repairSites(height, ship)
  let from, align
  const s = { target: null, nearby: null, work: null, progress: 0, time: 0, report: 0, restored: 0 }
  function scan() {
    s.nearby = null
    if (feet.flight.active || feet.goal || feet.nearHatch) return
    let best = Infinity
    for (const site of sites) {
      const range = distance(feet.p, site.aim)
      const howFar = distance(feet.p, site)
      const approach = site.frame ? 5.8 : distance(site, site.aim) + 0.75
      if ((howFar < 2.75 || range < approach) && howFar < best) {
        s.nearby = site
        best = howFar
      }
    }
  }
  function cancel() {
    if (s.work) sound('toolOff')
    s.work = null
    s.progress = s.time = 0
  }
  function locate() {
    if (s.work || !sites.length) return
    s.report = 0
    const last = feet.goal
    if (last?.aim) {
      feet.stop()
      s.target = null
      return
    }
    s.target = sites.reduce((a, b) => (distance(a, feet.p) <= distance(b, feet.p) ? a : b))
    feet.guide(s.target)
  }
  function start(view) {
    if (s.work) return cancel()
    if (!s.nearby || feet.flight.active || feet.goal) return
    feet.stop()
    s.work = s.target = s.nearby
    s.report = s.progress = s.time = 0
    const aim = s.work.aim
    from = { yaw: view.yaw, pitch: view.pitch }
    const yaw = Math.atan2(view.x - aim.x, view.z - aim.z)
    align = 0.38 + Math.abs(arc(yaw - view.yaw)) * 0.44
    sound('toolOn')
  }
  function tick(dt, view) {
    s.report = Math.max(0, s.report - dt)
    if (
      s.target &&
      !s.work &&
      feet.goal !== s.target &&
      (feet.goal || feet.flight.active || distance(feet.p, s.target) > 3)
    )
      s.target = null
    if (!s.work) {
      scan()
      return
    }
    s.time += dt
    const { aim, hit } = s.work
    const alpha = ease(0, align, s.time)
    const yaw = Math.atan2(view.x - aim.x, view.z - aim.z)
    const pitch = Math.atan2(aim.y - view.y, Math.max(0.28, distance(view, aim))) - view.tilt
    view.yaw = from.yaw + arc(yaw - from.yaw) * alpha
    view.pitch = MathUtils.lerp(from.pitch, MathUtils.clamp(pitch, -1.46, 1.46), alpha)
    s.progress = MathUtils.clamp((s.time - align) / (hit.loss >= 25 ? 4.25 : 3.05), 0, 1)
    if (s.progress < 1) return
    if (patch(hit)) {
      s.restored = hit.loss
      s.report = 3.1
      feet.rescan()
      sites = repairSites(height, ship)
      sound('sealed')
    } else sound('toolOff')
    s.target = s.work = null
    s.progress = s.time = 0
    scan()
  }
  return Object.assign(s, { cancel, locate, start, tick, remaining: () => sites.length })
}
