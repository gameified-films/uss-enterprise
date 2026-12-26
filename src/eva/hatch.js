import * as T from 'three'
import { batch, box, cyl, group, horizontal, pipe, pi, tau } from '../parts.js'
import { bolt, ring } from './finishes.js'
import { roof, stepHeight } from './sequence.js'
import { ease } from '../course.js'
import { rail, railGrip } from './suit.js'
import { fairlead } from './lifeline.js'

function rectangle(path, w, h, radius) {
  const x = w / 2,
    y = h / 2,
    r = radius
  path.moveTo(x - r, -y)
  path.absarc(x - r, -y + r, r, -pi / 2, 0)
  path.absarc(x - r, y - r, r, 0, pi / 2)
  path.absarc(-x + r, y - r, r, pi / 2, pi)
  path.absarc(-x + r, -y + r, r, pi, 1.5 * pi)
  path.closePath()
  return path
}
function bezel(root, m, width, depth, radius, profile, top, h, bevel = 0.003) {
  const outline = rectangle(new T.Shape(), width, depth, radius)
  outline.holes.push(rectangle(new T.Path(), width - 2 * profile, depth - 2 * profile, radius - profile))
  horizontal(root, m, outline, top, h, bevel)
}

// Only the aft fitting is replaced. The cut follows the same local axes
// in the plating shader and here. All hardware stows inside the cover.
export function hatchway(g, m, slope) {
  const trim = group(g, 0, roof, 0)
  trim.rotation.x = -Math.atan(slope)
  bezel(trim, m.trim, 2.344, 1.94, 0.225, 0.121, 0.005, 0.072)
  bezel(trim, m.silver, 2.319, 1.915, 0.219, 0.082, 0.009, 0.042)
  bezel(trim, m.rubber, 2.147, 1.752, 0.151, 0.054, 0.004, 0.128)
  bezel(trim, m.chrome, 2.115, 1.72, 0.143, 0.012, 0.007, 0.032)
  bezel(trim, m.graphite, 2.28, 1.91, 0.225, 0.153, -0.124, 0.13)
  bezel(trim, m.chrome, 2.19, 1.89, 0.22, 0.104, -0.171, 0.035)
  bezel(trim, m.silver, 2.45, 2.097, 0.33, 0.186, -0.246, 0.079)
  bezel(trim, m.trim, 2.36, 2.027, 0.281, 0.123, -0.308, 0.033)
  for (const side of [-1, 1]) {
    for (let j = -4; j <= 4; j++) bolt(trim, m, 0.211 * j, 0.009, side * 0.914, 0.67, true)
    for (let j = -3; j <= 3; j++) bolt(trim, m, side * 1.106, 0.009, j * 0.218, 0.72, true)
    box(trim, m.graphite, 0.432, 0.014, 0.045, 0, 0.008, side * 0.928, 0.006)
    box(trim, m.sealLight, 0.386, 0.013, 0.025, 0, 0.014, side * 0.928, 0.005)
    box(trim, m.sealLight, 0.33, 0.013, 0.03, 0, -0.35, side * 0.933, 0.006)
  }
  fairlead(trim, m)
  batch(trim)
  const leaves = [-1, 1].map((s) => {
    const leaf = group(trim)
    box(leaf, m.graphite, 1.077, 0.108, 1.768, 0.54 * s, -0.061, 0, 0.014)
    for (const side of [-1, 1]) {
      const face = group(leaf, 0, side === 1 ? -0.014 : -0.112, 0)
      if (side < 0) face.rotation.x = pi
      box(face, m.ceramic, 1.034, 0.025, 1.701, 0.522 * s, 0, 0, 0.011)
      for (const j of [-1, 1]) {
        box(face, m.trim, 0.0023, 0.003, 1.56, 0.046 * s, 0.012, 0)
        box(face, m.trim, 0.935, 0.003, 0.003, 0.518 * s, 0.012, j * 0.78)
        for (let i = 0; i < 2; i++) {
          const v = box(face, m.red, 0.102, 0.004, 0.023, s * (0.318 + 0.114 * i), 0.013, j * 0.032)
          v.rotation.y = j * s * 0.69
        }
        for (const x of [0.084, 0.528, 0.922]) bolt(face, m, s * x, 0.011, j * 0.74, 0.64, true)
      }
      // In portrait the pull handles fall outside the visor. Repeat
      // the interlock light beside the central seam on the inside.
      if (side < 0) {
        const x = 0.132 * s
        box(face, m.trim, 0.105, 0.012, 0.261, x, 0.014, 0, 0.006)
        box(face, m.rubber, 0.084, 0.012, 0.24, x, 0.018, 0, 0.006)
        for (let j = -2; j <= 2; j++) {
          box(face, m.sealLight, 0.046, 0.009, 0.023, x, 0.024, j * 0.04, 0.004)
        }
      }
      const grip = group(face, s * 0.759, 0.012, 0)
      box(grip, m.trim, 0.184, 0.008, 0.515, 0, 0, 0, 0.004)
      box(grip, m.rubber, 0.157, 0.009, 0.479, 0, 0.002, 0, 0.004)
      box(grip, m.brass, 0.098, 0.01, 0.417, 0, 0.005, 0, 0.004)
      for (const sign of [-1, 1]) {
        box(grip, m.gold, 0.012, 0.009, 0.436, 0.057 * sign, 0.013, 0, 0.004)
        box(grip, m.gold, 0.125, 0.009, 0.018, 0, 0.013, sign * 0.21, 0.004)
      }
      box(grip, m.gold, 0.032, 0.011, 0.37, 0.033 * s, 0.013, 0, 0.004)
    }
    return batch(leaf)
  })
  const indicator = m.sealLight.userData.finish.uniforms.light.value
  return (s) => {
    const ready = s.feet && s.tether === 1 && s.pressure === 0 && s.inner === 0 && s.phase !== 'fill'
    indicator.setHex(ready ? 0x58edff : 0xff9852)
    leaves.forEach((leaf, i) => {
      leaf.position.x = (i * 2 - 1) * 1.055 * ease(0.09, 1, s.outer)
      leaf.position.y = -0.042 * ease(0, 0.14, s.outer)
    })
  }
}

function tread(g, m, x, z) {
  const mark = group(g, x, 0.008, z, x * 0.53)
  for (let i = 0; i < 7; i++) {
    const w = i === 0 || i === 6 ? 0.081 : i === 4 ? 0.093 : 0.107
    for (const s of [-1, 1]) {
      const o = box(mark, m.pad, 0.43 * w, 0.003, 0.021, 0.267 * s * w, 0, i * 0.038 - 0.114, 0.001)
      o.rotation.y = 0.25 * s
    }
  }
}

export function platform(g, m, slope) {
  const base = group(g)
  for (const [r, y, d, mat] of [
    [0.913, 0.009, 0.028, m.trim],
    [0.87, 0.023, 0.025, m.rubber],
    [0.779, 0.037, 0.031, m.chrome],
    [0.72, 0.022, 0.058, m.trim],
    [0.687, 0.032, 0.053, m.graphite],
  ])
    cyl(base, mat, r, r, d, 0, y, 0, 88)
  for (let j = 0; j < 32; j++) {
    const a = (j * tau) / 32
    bolt(base, m, Math.sin(a) * 0.814, 0.042, Math.cos(a) * 0.814, 0.89, true)
    if (j % 2 === 1) {
      const shoe = group(base, 0, 0, 0, a)
      box(shoe, m.orange, 0.048, 0.009, 0.018, 0, 0.041, 0.869)
    }
  }
  batch(base)
  const jack = group(g)
  cyl(jack, m.graphite, 0.469, 0.51, 1, 0, 0.5, 0, 48)
  for (let i = 1; i < 15; i++) ring(jack, m.rubber, 0.498, 0.023, 0, i / 15, 0, true)
  for (const x of [-0.532, 0.532]) {
    for (const z of [-0.277, 0.277]) {
      cyl(jack, m.chrome, 0.045, 0.054, 1, x, 0.5, z)
      cyl(jack, m.trim, 0.069, 0.073, 0.18, x, 0.09, z)
      cyl(jack, m.gold, 0.058, 0.057, 0.046, x, 0.195, z)
    }
  }
  batch(jack)
  const table = group(g)
  for (const [r, y, d, mat] of [
    [0.719, -0.098, 0.072, m.graphite],
    [0.745, -0.108, 0.029, m.chrome],
    [0.748, -0.061, 0.092, m.silver],
    [0.745, -0.016, 0.025, m.chrome],
    [0.686, -0.006, 0.016, m.graphite],
    [0.658, -0.003, 0.014, m.rubber],
  ])
    cyl(table, mat, r, r, d, 0, y, 0, 96)
  for (let i = 0; i < 38; i++) {
    const a = (i * tau) / 38
    const b = group(table, 0, 0, 0, a)
    bolt(b, m, 0, -0.003, 0.71, 0.6, true)
    if (i % 5 === 2 || i === 36) {
      box(b, m.graphite, 0.151, 0.042, 0.013, 0, -0.061, 0.747, 0.006)
      box(b, m.blue, 0.123, 0.019, 0.013, 0, -0.061, 0.751, 0.005)
    }
  }
  for (let j = -13; j <= 13; j++) {
    const span = Math.sqrt(0.412 - (j * 0.046) ** 2)
    for (const a of [-1, 1]) {
      const grid = group(table, 0, 0, 0, a * 0.64)
      box(grid, m.trim, span * 2, 0.0025, 0.005, 0, 0.004, 0.046 * j)
    }
  }
  for (const side of [-1, 1]) {
    tread(table, m, 0.147 * side, 0.01)
    for (const z of [rail.z, 0.294]) {
      const x = side * (z < 0 ? 0.41 : 0.525)
      cyl(table, m.brass, 0.058, 0.08, 0.032, x, 0.014, z)
      cyl(table, m.gold, 0.05, 0.051, 0.032, x, 0.046, z)
      cyl(table, m.rubber, 0.036, 0.042, 0.02, x, 0.067, z)
    }
  }
  batch(table)
  const bars = group(table)
  for (const side of [-1, 1]) {
    const a = side * 0.525,
      b = side * 0.41
    const h = rail.y,
      f = rail.z
    const path = [
      [a, 0, 0.294],
      [a, h - 0.49, 0.294],
      [a, h - 0.142, 0.294],
      [a, h - 0.054, 0.285],
      [a, h - 0.01, 0.237],
      [a, h, 0.174],
      [a, h, f + 0.144],
      [a, h, f + 0.067],
      [a - side * 0.022, h, f + 0.021],
      [a - side * 0.072, h, f],
      [side * 0.256, h, f],
      [side * 0.212, h - 0.05, f],
      [side * 0.253, h - 0.097, f],
      [b - side * 0.042, h - 0.114, f],
      [b, h - 0.19, f],
      [b, h - 0.49, f],
      [b, 0, f],
    ]
    pipe(bars, m.gold, path, 0.027, false, 18, 94)
    for (const z of [f, 0.294]) {
      const x = z === f ? b : a
      cyl(bars, m.brass, 0.031, 0.031, 0.413, x, 0.476, z, 24)
      for (const y of [0.256, 0.696]) ring(bars, m.gold, 0.03, 0.003, x, y, z, true, 24)
      for (let i = 0; i < 31; i++) ring(bars, m.brass, 0.031, 0.0017, x, 0.28 + 0.013 * i, z, true, 20)
    }
  }
  batch(bars)
  const grip = railGrip(table)
  return (s) => {
    table.position.y = stepHeight + s.lift * (roof - stepHeight)
    table.rotation.x = -Math.atan(slope) * ease(0.8, 1, s.lift)
    jack.scale.y = table.position.y - 0.067
    bars.scale.y = s.outside ? 0.001 : 1
    if (s.phase === 'rise') bars.scale.y = 1 - 0.999 * ease(2.94, 3.55, s.time)
    if (s.phase === 'descend') bars.scale.y = 0.001 + 0.999 * ease(0, 0.38, s.time)
    bars.visible = bars.scale.y > 0.004
    grip(s)
  }
}
