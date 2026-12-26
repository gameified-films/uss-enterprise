import { Vector3 } from 'three'

// The upper, port-side fitting at station 22. Keep the circular loft in
// cinematic/enterprise.js as the sole source of both height and curvature.
export const scale = 70 / 27.1
const radius = 21.83 * scale
export const hatch = { x: -radius / 2, z: Math.sqrt(0.75) * radius }
export const windowStop = { x: 0, z: -11.45 }
export const collar = 9.35
export const limit = 68.65
export const chamberYaw = (5 * Math.PI) / 6
const c = Math.cos(chamberYaw)
const s = Math.sin(chamberYaw)
export const intoShip = (x, z) => ({ x: hatch.x + c * x + s * z, z: hatch.z + c * z - s * x })
export const distance = (a, b) => Math.hypot(a.x - b.x, a.z - b.z)

// Bin upward-facing triangles once, before replacing the source materials.
// A downward intersection now costs a handful of barycentric tests, even
// where the elliptical terraces and impulse spine overlap the main loft.
export function walkingSurface(ship) {
  const bins = new Map()
  const grid = (n) => Math.floor(n * 0.5)
  const a = new Vector3(),
    b = new Vector3(),
    d = new Vector3()
  function add() {
    const x0 = Math.min(a.x, b.x, d.x),
      x1 = Math.max(a.x, b.x, d.x)
    const z0 = Math.min(a.z, b.z, d.z),
      z1 = Math.max(a.z, b.z, d.z)
    if (x0 > 70 || x1 < -70 || z0 > 70 || z1 < -70 || Math.max(a.y, b.y, d.y) < -9) return
    b.sub(a)
    d.sub(a)
    const den = b.z * d.x - b.x * d.z
    if (den < 1e-7) return
    const tri = [a.x, a.y, a.z, -d.z / den, d.x / den, b.z / den, -b.x / den, b.y, d.y]
    for (let i = grid(x0); i <= grid(x1); i++) {
      for (let j = grid(z0); j <= grid(z1); j++) {
        const key = i * 128 + j
        if (!bins.has(key)) bins.set(key, [])
        bins.get(key).push(tri)
      }
    }
  }
  ship.updateMatrixWorld(true)
  ship.traverse((o) => {
    const m = o.material?.userData
    if (!m?.drydock && !m?.walkable) return
    const { attributes, index } = o.geometry
    const v = attributes.position
    function read(point, i) {
      point.fromBufferAttribute(v, index ? index.getX(i) : i).applyMatrix4(o.matrixWorld)
    }
    for (let i = 0; i < (index?.count ?? v.count); i += 3) {
      read(a, i)
      read(b, i + 1)
      read(d, i + 2)
      add()
    }
  })

  function height(x, z) {
    const bin = bins.get(grid(x) * 128 + grid(z))
    let y = -9
    if (bin)
      for (const t of bin) {
        const dx = x - t[0],
          dz = z - t[2]
        const u = dx * t[3] + dz * t[4]
        const v = dx * t[5] + dz * t[6]
        if (u >= -1e-6 && v >= -1e-6 && u + v <= 1.000001) y = Math.max(y, t[1] + u * t[7] + v * t[8])
      }
    return y
  }
  return height
}

// Prevent stepping off the rim or into the enclosed deck. Glancing
// contact slides along the boundary instead of pinning the walker.
export function constrainHull(p) {
  const r = Math.hypot(p.x, p.z)
  const ratio = Math.min(limit, Math.max(collar, r)) / (r || 1)
  p.x *= ratio
  p.z = r ? p.z * ratio : -collar
}

// Find a continuous route on either side of the command deck. The same
// polyline guides the walk and keeps the line out of the pressure shell.
export function route(a, b, clearance = 10.6) {
  const start = Math.atan2(a.z, a.x)
  const end = Math.atan2(b.z, b.x)
  const delta = Math.atan2(Math.sin(end - start), Math.cos(end - start))
  const first = Math.acos(Math.min(1, clearance / Math.hypot(a.x, a.z)))
  const last = Math.acos(Math.min(1, clearance / Math.hypot(b.x, b.z)))
  const arc = Math.abs(delta) - first - last
  const points = [{ x: a.x, z: a.z }]
  if (arc > 0) {
    const count = Math.ceil(arc / 0.14)
    for (let i = 0; i <= count; i++) {
      const angle = start + Math.sign(delta) * (first + (arc * i) / count)
      points.push({ x: Math.cos(angle) * clearance, z: Math.sin(angle) * clearance })
    }
  }
  points.push({ x: b.x, z: b.z })
  return points
}
