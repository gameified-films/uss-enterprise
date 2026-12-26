import * as T from 'three'
import { group, box, plane, cyl, mesh, pipe, rod, pi, tau, batch, texture } from '../parts.js'
import { ring, strip, bolt, button, stencil, drum } from './finishes.js'
import { ease } from '../course.js'
import { helmetGrip } from './suit.js'

export function gauge(g, m, x, y, z) {
  const front = group(g, x, y, z)
  box(front, m.silver, 0.687, 0.475, 0.068, 0, 0, 0, 0.031)
  box(front, m.rubber, 0.648, 0.448, 0.048, 0, 0, 0.029, 0.024)
  const map = texture(768, 512, () => {})
  const mat = new T.MeshBasicMaterial({ map })
  plane(front, mat, 0.601, 0.406, 0, 0, 0.055)
  const ctx = map.image.getContext('2d')
  let last = -1
  return (s) => {
    const kPa = Math.round(s.pressure * 101)
    const code = kPa + (s.inner ? 102 : 0) + (s.outer ? 204 : 0)
    if (last === code) return
    last = code
    const c = ctx
    const bg = c.createRadialGradient(365, 360, 0, 365, 331, 507)
    bg.addColorStop(0, '#092e4e')
    bg.addColorStop(1, '#040c16')
    c.fillStyle = bg
    c.fillRect(0, 0, 768, 512)
    function label(str, x, y, size, color = '#9cefff') {
      c.fillStyle = color
      c.font = 'bold ' + size + 'px Arial'
      c.textAlign = 'center'
      c.fillText(str, x, y)
    }
    function line(x1, y1, x2, y2, color, width) {
      c.beginPath()
      c.moveTo(x1, y1)
      c.lineTo(x2, y2)
      c.lineWidth = width
      c.strokeStyle = color
      c.stroke()
    }
    for (let j = 0; j <= 50; j++) {
      const a = ((j - 25) / 25) * 1.91
      const x = (d) => 278 + d * Math.sin(a)
      const y = (d) => 299 - d * Math.cos(a)
      const r = j % 5 ? 188 : 167
      line(x(r), y(r), x(201), y(201), j <= s.pressure * 50 ? '#55edff' : '#265579', 6)
      if (j % 10 === 0) label(String(j * 2), x(146), y(146), 19)
    }
    const a = s.pressure * 3.82 - 1.91
    line(278, 299, 278 + Math.sin(a) * 172, 299 - Math.cos(a) * 172, '#f9fbff', 5)
    label(kPa + ' kPa', 278, 396, 51, '#d9ffff')
    label('CHAMBER   /   01', 278, 62, 25)
    line(515, 90, 515, 424, '#305779', 3)
    label('INNER', 625, 142, 24)
    label(s.inner ? 'OPEN' : 'SEALED', 625, 194, 34, s.inner ? '#ffb775' : '#53ffd9')
    label('OUTER', 625, 293, 24)
    label(s.outer ? 'OPEN' : 'SEALED', 625, 345, 34, s.outer ? '#ffb775' : '#53ffd9')
    line(35, 455, 734, 455, '#357994', 3)
    label('N C C   1 7 0 1      /      P O R T    E V A', 381, 491, 19, '#61b2cc')
    map.needsUpdate = true
  }
}

export function spool(g, m) {
  const root = group(g, 0, 1.014, 0.021)
  box(root, m.silver, 0.699, 0.717, 0.091, 0, 0, 0, 0.038)
  box(root, m.rubber, 0.633, 0.649, 0.06, 0, 0, 0.034, 0.029)
  drum(root, m, 0, 0.068, 0.074, 0.212)
  const hook = group(root, 0.036, -0.214, 0.23)
  button(hook, m.gold, 0.033, 0.04, 0, 0.09, 0, 16)
  pipe(
    hook,
    m.chrome,
    [
      [0, 0.071, 0],
      [0.05, 0.046, 0],
      [0.062, -0.045, 0],
      [0, -0.109, 0],
      [-0.046, -0.061, 0],
      [-0.022, 0.049, 0],
    ],
    0.011,
    true,
    10,
    32,
  )
  rod(hook, m.gold, [-0.042, -0.037, 0], [-0.031, 0.024, 0], 0.016)
  batch(hook)
  hook.removeFromParent()
  batch(root)
  return hook
}

function oxygen(g, m, x) {
  const tank = group(g, x, 1.29, 0.12)
  cyl(tank, m.snow, 0.116, 0.116, 1.11, 0, 0, 0, 38)
  for (const side of [-1, 1]) {
    mesh(tank, new T.SphereGeometry(0.116, 32, 18), m.snow, 0, side * 0.551, 0)
    ring(tank, m.chrome, 0.116, 0.006, 0, side * 0.406, 0, true)
    cyl(tank, m.trim, 0.123, 0.124, 0.044, 0, side * 0.31, 0)
  }
  cyl(tank, m.gold, 0.048, 0.057, 0.094, 0, 0.682, 0)
  cyl(tank, m.brass, 0.061, 0.062, 0.089, 0, 0.761, 0, 12)
  cyl(tank, m.gold, 0.068, 0.062, 0.043, 0, 0.821, 0)
  button(tank, m.chrome, 0.043, 0.061, 0, 0.759, 0.064)
  button(tank, m.blue, 0.028, 0.004, 0, 0.759, 0.096)
  strip(tank, m, m.blue, 0, 0.081, 0.106, 0.178, 0.018, true)
  stencil(tank, 'O₂', 0.111, 0.045, 0, -0.128, 0.119)
}

function caseBox(g, m, y) {
  const c = group(g, -0.927, y, 0.072)
  box(c, m.ceramic, 0.709, 0.564, 0.266, 0, 0, 0, 0.066, 4)
  box(c, m.trim, 0.711, 0.064, 0.274, 0, 0.125, 0, 0.03)
  box(c, m.snow, 0.709, 0.195, 0.273, 0, 0.2, 0.001, 0.042)
  box(c, m.silver, 0.592, 0.259, 0.035, 0, -0.091, 0.131, 0.016)
  for (const s of [-1, 1]) {
    box(c, m.trim, 0.076, 0.173, 0.044, s * 0.204, 0.12, 0.151, 0.019)
    box(c, m.gold, 0.055, 0.118, 0.035, s * 0.204, 0.126, 0.17, 0.013)
    bolt(c, m, s * 0.204, 0.152, 0.19, 0.5)
  }
  pipe(
    c,
    m.gold,
    [
      [-0.125, -0.115, 0.143],
      [-0.117, -0.122, 0.212],
      [0, -0.124, 0.219],
      [0.117, -0.122, 0.212],
      [0.125, -0.115, 0.143],
    ],
    0.019,
  )
}

function helmet(g, m) {
  const h = group(g, 0.827, 1.769, 0.095)
  function globe(mat, x, y, z, w, hgt, depth) {
    mesh(h, new T.SphereGeometry(1, 48, 32), mat, x, y, z).scale.set(w, hgt, depth)
  }
  globe(m.snow, 0, 0, 0, 0.241, 0.25, 0.237)
  // A continuous metal bezel around a cropped ellipsoid avoids fighting
  // between several nearly coincident spherical layers at the rim.
  const mask = group(h, 0, 0.012, 0.098)
  mask.rotation.x = pi / 2
  mask.scale.z = 0.815
  const glass = mesh(mask, new T.SphereGeometry(0.226, 92, 38, 0, tau, 0, 1.068), m.visor)
  glass.scale.y = 0.94
  for (const [r, d, y, mat] of [
    [0.211, 0.021, 0.069, m.trim],
    [0.202, 0.012, 0.096, m.gold],
    [0.197, 0.005, 0.105, m.graphite],
  ]) {
    ring(mask, mat, r, d, 0, y, 0, true, 96)
  }
  cyl(mask, m.trim, 0.211, 0.23, 0.068, 0, 0.043, 0, 96)
  for (const s of [-1, 1]) {
    const side = group(h, s * 0.216, 0, 0.036, (s * pi) / 2)
    button(side, m.trim, 0.119, 0.035, 0, 0, 0)
    button(side, m.silver, 0.092, 0.047, 0, 0, 0.017)
    button(side, m.red, 0.078, 0.01, 0, 0, 0.044)
    button(side, m.snow, 0.067, 0.011, 0, 0, 0.05)
    ring(side, m.trim, 0.049, 0.004, 0, 0, 0.057)
    box(h, m.trim, 0.066, 0.05, 0.082, s * 0.139, 0.175, 0.124, 0.011)
    box(h, m.blue, 0.044, 0.022, 0.016, s * 0.139, 0.175, 0.166, 0.006)
  }
  for (const [y, r, mat] of [
    [-0.213, 0.181, m.chrome],
    [-0.237, 0.186, m.red],
    [-0.253, 0.183, m.rubber],
  ]) {
    cyl(h, mat, r, r, 0.026, 0, y, 0.013)
  }
  ring(h, m.chrome, 0.169, 0.007, 0, -0.266, 0.013, true)
  ring(h, m.trim, 0.151, 0.01, 0, -0.266, 0.013, true)
  for (let i = 0; i < 32; i++) {
    const a = (i * tau) / 32
    const stud = group(h, Math.sin(a) * 0.158, -0.269, 0.013 + Math.cos(a) * 0.158, a)
    box(stud, i % 4 ? m.graphite : m.gold, 0.012, 0.007, 0.014, 0, 0, 0, 0.002)
  }
  box(h, m.snow, 0.113, 0.063, 0.055, 0, -0.189, 0.162, 0.018)
  for (let i = -2; i <= 2; i++) box(h, m.graphite, 0.008, 0.034, 0.009, i * 0.014, -0.189, 0.192)
  return h
}

export function lockers(g, m) {
  for (const [x, w] of [
    [-0.926, 0.84],
    [-0.189, 0.59],
    [0.808, 1.267],
  ]) {
    box(g, m.trim, w, 1.797, 0.087, x, 1.332, 0, 0.042)
    box(g, m.rubber, w - 0.051, 1.736, 0.061, x, 1.332, 0.034, 0.029)
    box(g, m.graphite, w - 0.098, 1.682, 0.061, x, 1.332, 0.047, 0.029)
    strip(g, m, m.white, x, 2.119, 0.099, w - 0.205, 0.027)
    for (const s of [-1, 1])
      for (const k of [-1, 1]) bolt(g, m, x + (w * 0.5 - 0.019) * s, 1.332 + 0.819 * k, 0.045, 0.64)
  }
  for (const x of [-0.321, -0.058]) oxygen(g, m, x)
  caseBox(g, m, 1.646)
  caseBox(g, m, 0.955)
  box(g, m.silver, 1.155, 0.065, 0.414, 0.81, 1.448, 0.133, 0.019)
  box(g, m.trim, 0.537, 0.142, 0.028, 0.808, 1.288, 0.308, 0.014)
  stencil(g, 'EVA   /   01', 0.45, 0.086, 0.808, 1.287, 0.325, '#e6faff')
  const kit = group(g)
  const shell = helmet(g, m)
  batch(shell)
  shell.removeFromParent()
  for (let i = 0; i < 3; i++) {
    const y = 0.668 + 0.214 * i
    box(kit, m.cloth, 0.867, 0.206, 0.322, 0.812, y, 0.157, 0.086, 4)
    for (const s of [-1, 1])
      box(kit, i === 1 ? m.red : m.trim, 0.043, 0.206, 0.336, 0.814 + s * 0.237, y, 0.163, 0.021)
  }
  batch(kit)
  kit.removeFromParent()
  batch(g)
  g.add(kit, shell)
  const grips = [-1, 1].map((side) => helmetGrip(g, shell, side))
  return (s) => {
    // Draw the helmet out past the overhang before tipping its neck
    // ring towards the wearer. The seal hides the final change of view.
    kit.visible = shell.visible = s.helmet < 0.5
    const time = s.phase === 'suit' && !s.reduced ? s.time : 0
    const reach = ease(1.17, 2.09, time)
    const turn = ease(1.43, 2.04, time)
    shell.position.set(
      0.827 + 0.227 * reach,
      1.769 + 0.124 * Math.sin(Math.PI * reach) - 0.167 * reach,
      0.095 + 0.896 * reach,
    )
    shell.rotation.set(-1.409 * turn, 0.312 * turn, -0.088 * Math.sin(Math.PI * reach), 'YXZ')
    for (const grip of grips) grip(time)
  }
}
