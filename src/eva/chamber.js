import * as T from 'three'
import { batch, group, box, pi } from '../parts.js'
import { finishes, bolt, strip, stencil } from './finishes.js'
import { gauge, lockers, spool } from './equipment.js'
import { hatchway, platform } from './hatch.js'
import { roof } from './sequence.js'
import { hatch, chamberYaw } from './surface.js'
import { footwear } from './suit.js'
import { lifeline } from './lifeline.js'

function grate(g, m, w, h, x, y, z) {
  const panel = group(g, x, y, z)
  box(panel, m.trim, w, h, 0.038, 0, 0, 0, 0.017)
  box(panel, m.rubber, w - 0.049, h - 0.049, 0.026, 0, 0, 0.013, 0.012)
  const n = Math.floor((w - 0.052) / 0.026)
  for (let i = 0; i <= n; i++) box(panel, m.silver, 0.006, h - 0.051, 0.017, (i - n / 2) * 0.026, 0, 0.021)
  const rows = Math.floor(h / 0.081)
  for (let j = 1; j < rows; j++) box(panel, m.trim, w - 0.059, 0.009, 0.014, 0, (j / rows - 0.5) * h, 0.024)
  for (const s of [-1, 1])
    for (const t of [-1, 1]) bolt(panel, m, s * (w / 2 - 0.024), t * (h / 2 - 0.024), 0.022, 0.63)
  return panel
}

function floor(g, m) {
  box(g, m.graphite, 3.61, 0.15, 5.48, 0, -0.116, 1.037)
  for (let i = -1; i <= 1; i++)
    for (let j = -1; j <= 1; j++) {
      grate(g, m, 1.01, 1.046, i * 1.041, -0.037, j * 1.097).rotation.x = -pi / 2
    }
  for (const side of [-1, 1]) {
    box(g, m.silver, 0.149, 0.047, 3.35, side * 1.561, -0.021, 0, 0.012)
    box(g, m.blue, 0.006, 0.012, 3.06, side * 1.506, -0.002, 0)
    box(g, m.gold, 0.013, 0.014, 1.453, side * 0.52, 0.001, 1.072)
  }
  box(g, m.silver, 1.97, 0.052, 0.274, 0, -0.017, 1.662, 0.014)
  for (let i = 0; i < 5; i++) box(g, m.trim, 1.895, 0.007, 0.014, 0, 0.012, 1.592 + 0.035 * i)
}

function sidewalls(g, m) {
  box(g, m.trim, 3.361, 2.784, 0.134, 0, 1.316, -1.621)
  for (let j = 0; j < 7; j++) {
    const edge = j === 0 || j === 6
    box(g, m.pad, edge ? 2.98 : 3.106, 0.352, 0.25, 0, 0.265 + 0.343 * j, -1.531, 0.096, 4)
  }
  for (const s of [-1, 1]) {
    box(g, m.red, 3.052, 0.023, 0.005, 0, 1.301 + s * 0.026, -1.404)
    box(g, m.silver, 0.273, 2.493, 0.158, 1.513 * s, 1.321, -1.348, 0.064).rotation.y = (-s * pi) / 4
    box(g, m.trim, 0.174, 2.818, 3.402, s * 1.627, 1.337, 0)
    const w = group(g, 1.558 * s, 0, 0, (-s * pi) / 2)
    for (let i = -1; i <= 1; i++) {
      box(w, m.ceramic, 1.062, 2.253, 0.144, i * 1.07, 1.32, 0, 0.069, 3)
      for (const t of [-1, 1]) box(w, m.red, 1.07, 0.023, 0.004, i * 1.07, 1.301 + t * 0.026, 0.073)
    }
    const header = group(w, 0, 2.49, 0.197)
    header.rotation.x = pi / 4
    box(header, m.silver, 3.25, 0.51, 0.15, 0, 0, 0, 0.056)
    strip(header, m, m.blue, 0, 0, 0.08, 1.04, 0.04)
    for (const z of [-1, 1]) strip(header, m, m.white, 0.98 * z, 0, 0.08, 0.62, 0.074)
    box(w, m.silver, 3.38, 0.303, 0.216, 0, 0.149, 0.066, 0.044)
    box(w, m.trim, 3.27, 0.034, 0.163, 0, 0.308, 0.043, 0.012)
    grate(w, m, 0.841, 0.201, 0.06, 0.156, 0.18)
    for (const z of [-1, 1]) strip(w, m, z * s < 0 ? m.blue : m.white, z * 0.912, 0.156, 0.17, 0.596, 0.065)
  }
  box(g, m.silver, 3.1, 0.146, 0.495, 0, 2.425, -1.389, 0.044).rotation.x = -pi / 4
  // The four soffits leave a real opening right through the pressure shell.
  for (const s of [-1, 1]) {
    box(g, m.ceramic, 0.519, 0.169, 3.58, 1.389 * s, 2.612, 0, 0.031)
    box(g, m.ceramic, 2.424, 0.16, 0.728, 0, 2.615, 1.307 * s, 0.026)
    const light = group(g, 0, 2.522, 1.225 * s)
    light.rotation.x = pi / 2
    strip(light, m, m.white, 0, 0, 0, 1.453, 0.083)
    for (let j = -3; j <= 3; j++) bolt(light, m, 0.264 * j, 0.126, 0.011, 0.71)
    box(g, m.trim, 0.182, 0.196, 1.961, 1.102 * s, 2.72, 0, 0.027)
    box(g, m.trim, 2.198, 0.215, 0.154, 0, 2.73, 0.924 * s, 0.029)
    for (const j of [-1, 1]) {
      const brace = group(g, s * 1.423, 1.768, j * 1.369, s < 0 ? -pi / 4 : pi / 4)
      box(brace, m.silver, 0.145, 1.336, 0.115, 0, 0, 0, 0.043)
    }
  }
}

function pressureDoor(root, m) {
  const surround = group(root, 0, 0, 1.732)
  box(surround, m.graphite, 3.341, 0.3, 0.467, 0, 2.6, 0)
  box(surround, m.silver, 2.776, 0.242, 0.471, 0, 2.459, 0, 0.069)
  strip(surround, m, m.white, 0, 2.39, 0.256, 1.475, 0.025)
  for (const s of [-1, 1]) {
    box(surround, m.silver, 0.855, 2.598, 0.444, 1.443 * s, 1.271, 0, 0.087)
    box(surround, m.graphite, 0.187, 2.439, 0.45, 1.093 * s, 1.227, 0, 0.065)
    box(surround, m.ceramic, 0.241, 2.482, 0.45, 1.334 * s, 1.22, 0.048, 0.068)
    box(surround, m.trim, 0.066, 2.345, 0.388, 1.001 * s, 1.16, 0, 0.021)
    strip(surround, m, m.blue, s * 1.327, 1.292, 0.281, 1.34, 0.027, true)
    for (const z of [-1, 1]) {
      const face = group(surround, 0, 0, z * 0.234, z > 0 ? 0 : pi)
      for (const y of [0.303, 2.011]) {
        box(face, m.brass, 0.117, 0.172, 0.072, s * 1.076, y, 0, 0.027)
        box(face, m.gold, 0.078, 0.127, 0.043, s * 1.076, y, 0.047, 0.012)
      }
      for (const y of [0.674, 1.688]) strip(face, m, m.orange, s * 1.076, y, 0, 0.381, 0.042, true)
    }
  }
  batch(surround)
  const leaves = [-1, 1].map((s) => {
    const leaf = group(root, 0, 0, 1.732)
    box(leaf, m.graphite, 1.045, 2.409, 0.126, 0, 1.184, 0, 0.025)
    for (const k of [-1, 1]) {
      const face = group(leaf, 0, 0, 0, k > 0 ? 0 : pi)
      box(face, m.ceramic, 0.993, 2.342, 0.068, 0, 1.182, 0.07, 0.032)
      box(face, m.trim, 0.027, 2.338, 0.019, s * k * 0.371, 1.182, 0.104)
      for (const y of [0.22, 2.15]) box(face, m.trim, 0.92, 0.004, 0.014, 0, y, 0.105)
      for (const n of [-1, 1]) box(face, m.red, 0.981, 0.018, 0.007, 0, 1.306 + n * 0.022, 0.107)
      stencil(
        face,
        k === 1 ? (s < 0 ? 'PORT' : 'AIRLOCK') : s > 0 ? 'TURBO' : 'LIFT',
        0.6,
        0.168,
        -s * k * 0.073,
        1.542,
        0.114,
      )
      strip(face, m, m.blue, s * k * 0.272, 0.754, 0.117, 0.366, 0.029, true)
    }
    return batch(leaf)
  })
  const vestibule = group(root)
  box(vestibule, m.trim, 3.6, 0.097, 2.13, 0, -0.046, 2.813)
  box(vestibule, m.ceramic, 3.6, 0.149, 2.277, 0, 2.709, 2.822)
  box(vestibule, m.white, 2.08, 0.03, 1.35, 0, 2.623, 2.861)
  for (const s of [-1, 1]) {
    box(vestibule, m.silver, 0.239, 2.86, 2.252, s * 1.6, 1.307, 2.818)
    box(vestibule, m.ceramic, 0.196, 1.691, 2.022, s * 1.518, 1.812, 2.964, 0.069)
    box(vestibule, m.chrome, 0.058, 0.059, 2.25, s * 1.408, 0.93, 2.879, 0.022)
    box(vestibule, m.blue, 0.013, 0.008, 2.084, s * 1.122, 0.008, 2.899)
    box(vestibule, m.graphite, 0.797, 0.016, 1.92, s * 0.5, 0.009, 2.972, 0.007)
  }
  const rear = group(vestibule, 0, 0, 3.975, pi)
  box(rear, m.trim, 3.36, 2.728, 0.148, 0, 1.317, 0)
  box(rear, m.graphite, 1.991, 2.683, 0.137, 0, 1.319, 0.08)
  for (const s of [-1, 1]) {
    box(rear, m.ceramic, 0.959, 2.664, 0.139, s * 0.497, 1.329, 0.115, 0.048)
    strip(rear, m, m.white, s * 1.083, 1.325, 0.126, 2.039, 0.036, true)
  }
  box(rear, m.graphite, 1.142, 0.297, 0.022, 0, 1.584, 0.196, 0.01)
  stencil(rear, 'T U R B O L I F T', 0.991, 0.225, 0, 1.584, 0.209, '#c4eaff')
  batch(vestibule)
  return (s) => {
    for (const [i, leaf] of leaves.entries()) leaf.position.x = (2 * i - 1) * (0.524 + s.inner * 1.065)
  }
}

export function* chamber(scene, grain, ground, slope, height) {
  const bay = group(scene, hatch.x, ground - roof, hatch.z, chamberYaw)
  const inverse = { value: new T.Matrix4() }
  const m = finishes(inverse, grain)
  const cabin = group(bay)
  const set = group(cabin)
  floor(set, m)
  sidewalls(set, m)
  yield
  batch(set)
  yield
  const reel = group(cabin, -1.468, 0, 0.051, pi / 2)
  const updateGauge = gauge(reel, m, -0.176, 1.782, 0.05)
  const hook = spool(reel, m)
  for (const x of [-0.668, 0.424]) strip(reel, m, m.blue, x, 1.718, 0.014, 0.383, 0.031, true)
  const rack = group(cabin, 1.468, 0, 0, -pi / 2)
  const kit = lockers(rack, m)
  yield
  const door = pressureDoor(cabin, m)
  yield
  const lift = platform(cabin, m, slope)
  yield
  const boots = footwear(bay, m)
  yield
  const leaves = hatchway(bay, m, slope)
  yield
  bay.updateMatrixWorld(true)
  inverse.value.copy(bay.matrixWorld).invert()
  const rope = lifeline(scene, bay, height, hook)
  bay.traverse((o) => {
    if (o.material?.userData.finish) o.material = o.material.userData.finish
  })
  return {
    bay,
    finishes: m,
    inverse,
    update(s) {
      m.pressure.value = s.pressure
      m.daylight.value = s.outside ? 1 : s.outer
      // The two outer leaves, fairlead, line and boots remain outside
      // the hidden branch. Turn it back on before either leaf slides.
      cabin.visible = !s.outside || s.outer > 0
      if (cabin.visible) {
        kit(s)
        updateGauge(s)
        door(s)
        lift(s)
      }
      boots(s, inverse.value, height)
      rope(s)
      leaves(s)
    },
  }
}
