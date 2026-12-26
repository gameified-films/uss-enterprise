import { Vector3 } from 'three'
import { collar, limit } from './surface.js'

// Rasterise the upper face of a fitting into a height field at boot scale.
// The map only adds contact over raised details and steep lips. On bare
// plate the original triangle intersection remains authoritative.
const resolution = 8
const radius = 70
const span = radius * resolution
const size = 2 * span + 1
const bin = (value) => span + value * resolution
const toGrid = (p, position, index, mesh, i) => {
  p.fromBufferAttribute(position, index ? index.getX(i) : i).applyMatrix4(mesh.matrixWorld)
  p.x = bin(p.x)
  p.z = bin(p.z)
}

export function* buildFooting(raw, ship) {
  const map = new Float32Array(size * size).fill(-10)
  const a = new Vector3(),
    b = new Vector3(),
    c = new Vector3()
  const hi = ((limit + 0.87) * resolution) ** 2
  const lo = ((collar - 0.06) * resolution) ** 2
  function project() {
    if (Math.max(a.y, b.y, c.y) < -8.7) return
    const x0 = Math.max(1, Math.ceil(Math.min(a.x, b.x, c.x)))
    const x1 = Math.min(size - 2, Math.floor(Math.max(a.x, b.x, c.x)))
    if (x0 > x1) return
    const z0 = Math.max(1, Math.ceil(Math.min(a.z, b.z, c.z)))
    const z1 = Math.min(size - 2, Math.floor(Math.max(a.z, b.z, c.z)))
    if (z0 > z1) return
    b.sub(a)
    c.sub(a)
    const det = b.z * c.x - c.z * b.x
    if (det < 1e-7) return
    const uw = -c.z / det,
      ud = c.x / det,
      vw = b.z / det,
      vd = -b.x / det
    for (let z = z0; z <= z1; z++) {
      const dz = z - a.z
      const row = z * size
      for (let x = x0; x <= x1; x++) {
        const dx = x - a.x
        const u = dx * uw + dz * ud
        if (u < -0.00001 || u > 1.00001) continue
        const v = dx * vw + dz * vd
        if (v < -0.00001 || u + v > 1.00001) continue
        const r = (x - span) ** 2 + (z - span) ** 2
        if (r < lo || r > hi) continue
        const k = row + x
        map[k] = Math.max(map[k], a.y + b.y * u + c.y * v)
      }
    }
  }
  for (const mesh of ship.children) {
    if (!mesh.isMesh) continue
    const { index, attributes } = mesh.geometry
    const v = attributes.position
    for (let i = 0; i < (index?.count ?? v.count); i += 3) {
      toGrid(a, v, index, mesh, i)
      toGrid(b, v, index, mesh, i + 1)
      toGrid(c, v, index, mesh, i + 2)
      project()
    }
    if (v.count > 12000) yield
  }
  yield
  // Two distance sweeps provide a short foothold up the vertical sides
  // of the impulse spine. Never step through a lit inspection bank.
  const pitch = 1.05 / resolution,
    diagonal = pitch * Math.SQRT2
  for (const dir of [1, -1]) {
    const end = dir === 1 ? size - 1 : 0
    for (let z = dir === 1 ? 1 : size - 2; z !== end; z += dir) {
      for (let x = dir === 1 ? 1 : size - 2; x !== end; x += dir) {
        const k = z * size + x,
          row = k - size * dir
        map[k] = Math.max(
          map[k],
          map[k - dir] - pitch,
          map[row] - pitch,
          map[row - 1] - diagonal,
          map[row + 1] - diagonal,
        )
      }
      if (z % 256 === 0) yield
    }
    yield
  }
  function sample(x, z) {
    const u = bin(x),
      v = bin(z),
      ix = Math.floor(u),
      iz = Math.floor(v)
    const f = u - ix,
      g = v - iz,
      k = iz * size + ix
    return (
      (1 - g) * (map[k] * (1 - f) + map[k + 1] * f) + g * (map[k + size] * (1 - f) + map[k + size + 1] * f)
    )
  }
  return (x, z) => {
    const base = raw(x, z)
    if (Math.abs(x) >= 69.85 || Math.abs(z) >= 69.85) return base
    // Avoid a one-sample discontinuity at an overhang. There the
    // rasterised contact surface is used on both sides of the lip.
    const contact = sample(x, z)
    if (z > 23 && z < 69 && Math.abs(x) < 9) return contact
    return Math.max(base, contact)
  }
}
