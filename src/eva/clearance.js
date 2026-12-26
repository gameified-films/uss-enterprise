import { limit } from './surface.js'
import { ease } from '../course.js'

// Interior hits expose a lower deck. A rim hit can remove the deck
// entirely. Keep the player on the inboard side of those torn edges.
// Rebuild the small list of limits after each completed hull weld.
export function safeRim(hits = []) {
  const cuts = []
  for (const hit of hits) {
    const r = Math.hypot(hit.x, hit.z)
    if (r <= 56) continue
    const depth = ease(56, 62, r)
    const span = (0.26 + 0.74 * depth) * hit.scale
    cuts.push({ x: hit.x / r, z: hit.z / r, r, width: 1.26 + 5.2 * span, depth: 1.45 + 10.9 * span })
  }
  if (!cuts.length) return null
  return (p) => {
    const radius = Math.hypot(p.x, p.z)
    if (radius < 38) return limit
    const x = p.x / radius,
      z = p.z / radius
    let distance = limit
    for (const cut of cuts) {
      if (x * cut.x + z * cut.z < 0.75) continue
      const d = Math.abs(x * cut.z - z * cut.x) * (cut.r - cut.depth)
      if (d >= cut.width + 6) continue
      distance = Math.min(
        distance,
        cut.r - cut.depth + (limit - cut.r + cut.depth) * ease(cut.width, cut.width + 6, d),
      )
    }
    return distance
  }
}
