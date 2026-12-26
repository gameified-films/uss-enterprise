import * as T from 'three'
import { mesh, box } from '../parts.js'
import { roundedBox } from '../rounded.js'

// Boot-height detail on the existing service covers, floodlights and
// inspection banks. Dimensions are in the ship model's local coordinates.
// Share each rounded profile across a ring before the ship is batched.
export function fittings({ seal, rim, carbon, alloy, chrome, gold, light }) {
  const prototypes = new Map()
  const socket = new T.CylinderGeometry(0.012, 0.012, 0.002, 8)
  const head = new T.CylinderGeometry(0.008, 0.008, 0.003, 6)
  const pieces = []
  function plate(g, m, w, h, d, x, y, z, r) {
    const id = [w, h, d, r].join('/')
    if (!prototypes.has(id)) prototypes.set(id, roundedBox(w, h, d, 1, r))
    return mesh(g, prototypes.get(id), m, x, y, z)
  }
  function screw(g, x, y, z) {
    mesh(g, socket, seal, x, y, z)
    mesh(g, head, chrome, x, y + 0.001, z)
    box(g, carbon, 0.011, 0.001, 0.002, x, y + 0.0025, z)
  }
  return {
    *finish(ship) {
      // A single batch by material would submit every bolt on the far
      // side of the saucer. Keep short sections in two concentric rings.
      const sections = new Map()
      const centre = new T.Vector3()
      for (const part of pieces) {
        part.updateWorldMatrix(true, true)
        new T.Box3().setFromObject(part).getCenter(centre)
        const angle = Math.atan2(centre.x, centre.z) / (Math.PI / 6)
        const sector = ((Math.floor(angle + 0.25) + 12) % 12) + (centre.length() > 14 ? 12 : 0)
        if (!sections.has(sector)) sections.set(sector, [])
        const items = sections.get(sector)
        part.traverse((o) => {
          if (o.isMesh) items.push(o)
        })
        part.removeFromParent()
      }
      const finish = new T.MeshBasicMaterial()
      finish.userData.evaTrim = true
      let i = 0
      for (const items of sections.values()) {
        const part = mesh(ship, section(items), finish)
        part.userData.dynamic = true
        if (++i % 4 === 0) yield
      }
    },
    bank(g, w, n, lit) {
      pieces.push(g)
      const width = w * n * 1.39
      plate(g, rim, width + 0.21, 0.059, 0.307, 0, -0.006, 0, 0.024)
      plate(g, alloy, width + 0.178, 0.027, 0.281, 0, 0.022, 0, 0.012)
      plate(g, seal, width + 0.071, 0.017, 0.205, 0, 0.037, 0, 0.008)
      for (const k of [-1, 1]) {
        for (const sign of [-1, 1]) screw(g, k * (width / 2 + 0.06), 0.035, sign * 0.069)
        box(g, chrome, width + 0.06, 0.006, 0.009, 0, 0.037, k * 0.114)
      }
      for (let j = 0; j < n; j++) {
        const x = (j - (n - 1) / 2) * w * 1.39
        plate(g, rim, w * 1.15, 0.016, 0.172, x, 0.05, 0, 0.007)
        plate(g, carbon, w * 0.96, 0.016, 0.141, x, 0.054, 0, 0.007)
        plate(g, lit(j), w * 0.79, 0.018, 0.119, x, 0.061, 0, 0.008)
        box(g, alloy, 0.005, 0.004, 0.119, x, 0.071, 0)
      }
    },
    cover(g) {
      pieces.push(g)
      plate(g, rim, 0.89, 0.119, 0.72, 0, 0, 0, 0.048)
      plate(g, alloy, 0.822, 0.074, 0.661, 0, 0.071, 0, 0.03)
      plate(g, seal, 0.695, 0.029, 0.557, 0, 0.105, 0, 0.014)
      plate(g, carbon, 0.655, 0.024, 0.517, 0, 0.119, 0, 0.011)
      for (const k of [-1, 1]) {
        for (const sign of [-1, 1]) screw(g, k * 0.365, 0.108, sign * 0.23)
        box(g, chrome, 0.593, 0.007, 0.009, 0, 0.133, k * 0.235)
        plate(g, seal, 0.126, 0.031, 0.361, k * 0.187, 0.14, 0, 0.014)
        for (let i = -3; i <= 3; i++) {
          const louver = box(g, rim, 0.095, 0.011, 0.029, k * 0.187, 0.16, i * 0.044)
          louver.rotation.x = 0.42
        }
      }
      plate(g, alloy, 0.147, 0.041, 0.386, 0, 0.139, 0, 0.018)
      plate(g, seal, 0.118, 0.013, 0.329, 0, 0.161, 0, 0.006)
      plate(g, gold, 0.084, 0.018, 0.298, 0, 0.17, 0, 0.007)
      for (const k of [-1, 1]) box(g, carbon, 0.057, 0.005, 0.01, 0, 0.179, k * 0.113)
    },
    lamp(g) {
      pieces.push(g)
      plate(g, rim, 0.443, 0.127, 0.599, 0, 3.477, 8.79, 0.045)
      plate(g, alloy, 0.383, 0.081, 0.443, 0, 3.533, 8.853, 0.038)
      plate(g, carbon, 0.343, 0.06, 0.329, 0, 3.557, 8.923, 0.026)
      for (let i = -2; i <= 2; i++) {
        plate(g, light, 0.047, 0.043, 0.118, i * 0.053, 3.584, 9.049, 0.007)
        box(g, rim, 0.259, 0.011, 0.012, 0, 3.587, 8.811 + i * 0.023)
      }
      for (const k of [-1, 1]) screw(g, 0.133 * k, 3.531, 8.581)
    },
  }
}

// Bake each profile straight into its final buffers. The shared templates
// stay unmodified and the height sampler still sees every triangle.
function section(items) {
  let count = 0,
    indices = 0
  for (const { geometry: g } of items) {
    count += g.attributes.position.count
    indices += g.index.count
  }
  const xyz = () => new T.BufferAttribute(new Float32Array(count * 3), 3)
  const pos = xyz(),
    normals = xyz()
  const finish = new T.BufferAttribute(new Float32Array(count * 4), 4)
  const emission = new T.BufferAttribute(new Float32Array(count), 1)
  const index = new T.BufferAttribute(new (count > 65535 ? Uint32Array : Uint16Array)(indices), 1)
  const normal = new T.Matrix3(),
    v = new T.Vector3()
  let first = 0,
    offset = 0
  for (const { geometry: g, material, matrixWorld: matrix } of items) {
    const { position: p, normal: n } = g.attributes
    const color = material.color
    const { metal, emit } = material.userData
    normal.getNormalMatrix(matrix)
    for (let i = 0; i < p.count; i++) {
      const k = first + i
      v.fromBufferAttribute(p, i).applyMatrix4(matrix)
      pos.setXYZ(k, v.x, v.y, v.z)
      v.fromBufferAttribute(n, i).applyNormalMatrix(normal)
      normals.setXYZ(k, v.x, v.y, v.z)
      finish.setXYZW(k, color.r, color.g, color.b, metal)
      emission.setX(k, emit)
    }
    for (const i of g.index.array) index.array[offset++] = first + i
    first += p.count
  }
  return new T.BufferGeometry()
    .setIndex(index)
    .setAttribute('position', pos)
    .setAttribute('normal', normals)
    .setAttribute('finish', finish)
    .setAttribute('intensity', emission)
}
