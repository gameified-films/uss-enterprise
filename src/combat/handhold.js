import * as T from 'three'
import { ease } from '../course.js'
import * as fabric from './glove.js'
import { releaseTime } from './encounter.js'

const vec = (x, y, z) => new T.Vector3(x, y, z)
const up = vec(0, 1, 0)

// Sample actual furniture in deck coordinates. A nearby edge can be caught
// from either side. Seating fixes the player to that station's controls.
export function findHold(eye, seated, seats, side) {
  if (seated?.seated) {
    return { kind: 'armrest', point: vec(0.45 * side, 1.115, seated.z - 0.419), yaw: -side * 0.106, side }
  }
  let nearest,
    range = 0.87
  function offer(kind, x, y, z, yaw) {
    const dx = eye.x - x,
      dz = eye.z - z
    const distance = Math.hypot(dx, dz, eye.y - 0.32 - y)
    if (distance >= range) return
    range = distance
    const direction = dx * Math.sin(yaw) + dz * Math.cos(yaw) < 0 ? -1 : 1
    const facing = yaw + (direction < 0 ? Math.PI : 0)
    const point = vec(x, y, z)
    // The rail path follows its middle. Hook over the far lip from either side.
    if (kind === 'rail') point.addScaledVector(vec(Math.sin(facing), 0, Math.cos(facing)), -0.076)
    nearest = { kind, point, yaw: facing, side }
  }
  for (const seat of seats) {
    if (seat.type === 'captain') {
      offer('chair', 0, 1.65, seat.z + 0.41, 0)
      for (const s of [-1, 1]) offer('armrest', s * 0.472, 1.095, seat.z, (-s * Math.PI) / 2)
      continue
    }
    const wall = seat.type === 'wall'
    const helm = !wall && Math.abs(seat.x) < 1.5
    const base = wall ? 0.32 : helm ? 0.154 : 0
    const c = Math.cos(seat.yaw),
      s = Math.sin(seat.yaw)
    const local = (x, y, z) => vec(seat.x + x * c + z * s, base + y, seat.z - x * s + z * c)
    const desk = wall ? -0.48 : helm ? -0.56 : -0.328
    const top = wall ? 0.858 : helm ? 0.849 : 0.977
    if (seat === seated)
      return { kind: 'console', point: local(side * 0.176, top, desk), yaw: seat.yaw, side }
    const chair = local(0, wall ? 0.85 : 0.949, 0.29)
    offer('chair', chair.x, chair.y, chair.z, seat.yaw)
    if (!helm)
      for (let k = -3; k <= 3; k++) {
        const p = local(k * 0.21, top, desk)
        offer('console', p.x, p.y, p.z, seat.yaw)
      }
  }
  offer('console', 0, 1.091, -1.112, 0)
  for (let i = -13; i <= 13; i++) {
    const x = i * 0.147
    offer('rail', x, 1.391, 2.588 - 0.065 * x * x, Math.atan(0.13 * x))
    if (Math.abs(x) > 1.7) continue
    for (const s of [-1, 1]) offer('console', x, 1.002, -1.776 + s * 0.39 + 0.05 * x * x, 0)
  }
  for (const s of [-1, 1]) {
    const yaw = -s * 2.048
    for (let i = -4; i <= 4; i++)
      for (const edge of [-0.31, 0.31]) {
        offer(
          'console',
          s * 3.302 + Math.cos(yaw) * i * 0.183 + Math.sin(yaw) * edge,
          1.336,
          1.871 - Math.sin(yaw) * i * 0.183 + Math.cos(yaw) * edge,
          yaw,
        )
      }
  }
  return nearest
}

// Sweep cross sections through the knuckles and wrist. Keep one indexed
// surface for the whole arm, including pads, seams and rank braid.
function suitSurface() {
  const geometry = new T.BufferGeometry()
  const sides = 24,
    capacity = 288
  const attribute = (name, size) => {
    const a = new T.BufferAttribute(new Float32Array(capacity * sides * size), size)
    a.setUsage(T.DynamicDrawUsage)
    geometry.setAttribute(name, a)
    return a
  }
  const position = attribute('position', 3)
  const tint = attribute('color', 3)
  const tailor = attribute('tailor', 4)
  attribute('normal', 3)
  const indices = new Uint16Array(capacity * sides * 6)
  let built = false
  const mesh = new T.Mesh(geometry, fabric.gloveMaterial())
  mesh.frustumCulled = false
  let vertices = 0,
    count = 0
  const c = new T.Color()
  const ring = Array.from({ length: sides }, (_, i) => {
    const angle = (i * Math.PI * 2) / sides
    return [Math.cos(angle), Math.sin(angle)]
  })
  // Each row is [centre, half width, half thickness, material].
  // Project the transverse axis onto the plane normal to the centreline.
  const axis = vec(),
    right = vec(),
    dorsal = vec()
  function sweep(rows, transverse, power = 1, piece = fabric.leather) {
    for (let i = 0; i < rows.length; i++) {
      const [p, w, h, color] = rows[i]
      axis.subVectors(rows[Math.min(i + 1, rows.length - 1)][0], rows[Math.max(0, i - 1)][0]).normalize()
      dorsal.crossVectors(axis, transverse).normalize()
      right.crossVectors(dorsal, axis)
      c.setHex(color)
      const first = vertices
      for (let j = 0; j < sides; j++) {
        const [a, b] = ring[j]
        const x = w * Math.sign(a) * Math.abs(a) ** power
        const y = h * Math.sign(b) * Math.abs(b) ** power
        const k = vertices++
        position.setXYZ(
          k,
          p.x + right.x * x + dorsal.x * y,
          p.y + right.y * x + dorsal.y * y,
          p.z + right.z * x + dorsal.z * y,
        )
        if (built) continue
        tint.setXYZ(k, c.r, c.g, c.b)
        tailor.setXYZW(k, a, b, i / (rows.length - 1), piece)
        if (!i) continue
        const next = first + ((j + 1) % sides)
        indices.set([k - sides, next - sides, k, k, next - sides, next], count)
        count += 6
      }
    }
  }
  function finish() {
    if (vertices > position.count) throw Error('Handhold exceeded its vertex budget')
    if (!built) {
      geometry.setIndex(new T.BufferAttribute(indices.subarray(0, count), 1))
      built = true
    }
    geometry.computeVertexNormals()
    position.needsUpdate = true
    vertices = count = 0
  }
  return { mesh, sweep, finish }
}

const leather = 0x222a36,
  pad = 0x414e5f,
  piping = 0x66748a,
  seam = 0x090e18
const gold = 0xd9a354,
  ochre = 0x946128
const across = vec(1, 0, 0)
const between = (a, b, t) => a.clone().lerp(b, t)

function sleeve(sweep, wrist, elbow) {
  const direction = elbow.clone().sub(wrist).normalize()
  const dorsal = vec().crossVectors(direction, across).normalize()
  const section = (d, w, h, color, rise = 0) => [
    wrist.clone().addScaledVector(direction, d).addScaledVector(dorsal, rise),
    w,
    h,
    color,
  ]
  // Anchor the cuff to the same wrist that flexes under the palm.
  const rows = [
    section(-0.017, 0.026, 0.014, seam),
    section(-0.005, 0.0355, 0.021, leather),
    section(0.003, 0.034, 0.023, leather),
    section(0.006, 0.035, 0.024, pad),
    section(0.01, 0.035, 0.023, leather),
    section(0.013, 0.034, 0.023, seam),
    section(0.015, 0.038, 0.026, piping),
    section(0.018, 0.039, 0.027, leather),
    section(0.042, 0.04, 0.029, leather),
    section(0.044, 0.04, 0.029, pad),
    section(0.046, 0.039, 0.028, seam),
    section(0.05, 0.038, 0.028, leather),
    section(0.055, 0.037, 0.027, seam),
    section(0.058, 0.044, 0.034, seam),
    section(0.06, 0.045, 0.035, pad),
    section(0.063, 0.045, 0.035, leather),
    section(0.084, 0.047, 0.038, leather),
    section(0.086, 0.048, 0.04, seam),
  ]
  for (const start of [0.096, 0.125, 0.154]) {
    const w = 0.05 + (start - 0.096) * 0.132
    for (const [offset, lip, dye] of [
      [-0.004, 0, leather],
      [0, 0, seam],
      [0.001, 0.001, ochre],
      [0.003, 0.0015, 0xffdb8c],
      [0.005, 0.0015, gold],
      [0.011, 0.0015, gold],
      [0.013, 0.001, ochre],
      [0.014, 0, seam],
    ])
      rows.push(section(start + offset, w + lip, w - 0.007 + lip, dye))
  }
  rows.push(section(0.185, 0.061, 0.055, leather), section(0.188, 0.062, 0.056, seam))
  for (let i = 0; i < 9; i++) {
    const d = 0.19 + 0.037 * i
    const w = 0.065 + 0.005 * Math.sin(i * 0.8)
    rows.push(section(d, w, w - 0.006, ochre), section(d + 0.012, w + 0.004, w, 0xc28a31))
  }
  rows.push(section(0.77, 0.079, 0.071, ochre))
  sweep(rows, across, 0.93, fabric.cuff)
  sweep(
    [
      section(0.01, 0.021, 0.001, seam, 0.02),
      section(0.013, 0.027, 0.004, pad, 0.022),
      section(0.016, 0.028, 0.005, leather, 0.024),
      section(0.031, 0.028, 0.006, leather, 0.025),
      section(0.044, 0.028, 0.005, leather, 0.026),
      section(0.047, 0.027, 0.004, pad, 0.025),
      section(0.049, 0.022, 0.001, seam, 0.022),
    ],
    across,
    0.52,
    fabric.strap,
  )
}

// The palm and fingers point toward -Z. Mirror the joint centres, keeping
// the same winding for either hand. Bend the wrist without moving the grip.
function glove(sweep, side, age, reach, strain, wrist, armrest) {
  const row = (z, y, w, h, color, x = 0) => [
    vec(side * x, y + (wrist.y - 0.036) * ease(0.035, 0.105, z), z),
    w,
    h,
    color,
  ]
  sweep(
    [
      row(0.004, 0.022, 0.027, 0.002, seam),
      row(0.011, 0.024, 0.04, 0.013, leather),
      row(0.021, 0.025, 0.047, 0.018, leather),
      row(0.035, 0.026, 0.05, 0.021, leather),
      row(0.051, 0.027, 0.049, 0.022, leather, -0.002),
      row(0.071, 0.029, 0.046, 0.023, leather, -0.005),
      row(0.085, 0.032, 0.041, 0.023, leather, -0.004),
      row(0.097, 0.035, 0.039, 0.024, leather, -0.002),
      row(0.101, 0.035, 0.039, 0.025, leather, -0.002),
      row(0.104, 0.036, 0.038, 0.025, leather),
      row(0.109, 0.036, 0.036, 0.024, leather),
      row(0.116, 0.036, 0.034, 0.021, seam),
      row(0.12, 0.036, 0.019, 0.001, seam),
    ],
    across,
    0.83,
  )
  sweep(
    [
      row(0.033, 0.042, 0.033, 0.002, seam),
      row(0.039, 0.044, 0.044, 0.007, seam),
      row(0.043, 0.044, 0.044, 0.01, pad),
      row(0.048, 0.045, 0.041, 0.011, pad),
      row(0.064, 0.047, 0.037, 0.011, pad),
      row(0.079, 0.049, 0.033, 0.01, pad),
      row(0.088, 0.05, 0.029, 0.009, pad),
      row(0.091, 0.05, 0.027, 0.008, leather),
      row(0.094, 0.05, 0.024, 0.005, seam),
    ],
    across,
    0.62,
    fabric.back,
  )
  for (let i = 0; i < 4; i++) {
    const x = side * [-0.034, -0.0105, 0.0128, 0.034][i]
    const slip = releaseTime - [0.058, 0.068, 0.115, 0.19][i]
    const open = 1 - reach + ease(slip, slip + 0.174, age)
    const length = [0.99, 1.07, 1.01, 0.84][i]
    const w = [0.0118, 0.0121, 0.0113, 0.0099][i]
    const root = vec(x, [0.027, 0.03, 0.028, 0.024][i], [0.019, 0.016, 0.02, 0.026][i])
    const splay = side * (i - 1.5) * (0.018 + 0.167 * open)
    // The last joints uncurl a little behind the first one. Segment
    // lengths are constant, including the final reflex after letting go.
    function joint(from, distance, bent, lifted, lag) {
      const a = T.MathUtils.lerp(bent + strain * 0.039, lifted, open ** lag)
      return vec(splay, -Math.sin(a), -Math.cos(a))
        .normalize()
        .multiplyScalar(distance * length)
        .add(from)
    }
    const pip = joint(root, 0.043, 0.265, -0.25 + 0.087 * Math.sin(2 * i), 0.85)
    const dip = joint(pip, 0.027, 1.36, -0.06 + 0.055 * i, 1.25)
    const tip = joint(dip, 0.021, 2.19, 0.21 + 0.075 * i, 1.62)
    const behind = root.clone().add(vec(-x * 0.18, 0.003, 0.026))
    const jointRow = (p, width, height, color = leather) => [p, width * w, height * w, color]
    sweep(
      [
        jointRow(tip, 0.02, 0.02, seam),
        jointRow(between(tip, dip, 0.085), 0.46, 0.41),
        jointRow(between(tip, dip, 0.24), 0.73, 0.68),
        jointRow(between(tip, dip, 0.51), 0.84, 0.78),
        jointRow(between(tip, dip, 0.79), 0.81, 0.78),
        jointRow(between(tip, dip, 0.92), 0.8, 0.76, seam),
        jointRow(dip, 0.86, 0.86, pad),
        jointRow(between(dip, pip, 0.13), 0.88, 0.85),
        jointRow(between(dip, pip, 0.29), 0.84, 0.81),
        jointRow(between(dip, pip, 0.65), 0.87, 0.83),
        jointRow(between(dip, pip, 0.77), 0.86, 0.81, seam),
        jointRow(between(dip, pip, 0.9), 0.92, 0.9),
        jointRow(pip, 0.97, 0.99, pad),
        jointRow(between(pip, root, 0.11), 0.97, 0.97),
        jointRow(between(pip, root, 0.16), 0.91, 0.93, seam),
        jointRow(between(pip, root, 0.23), 0.91, 0.93),
        jointRow(between(pip, root, 0.55), 0.95, 1),
        jointRow(between(pip, root, 0.76), 1, 1.06),
        jointRow(root, 1.06, 1.22),
        jointRow(behind, 1.16, 1.18),
      ],
      across,
      0.91,
      fabric.digit,
    )
    const top = (u, h) => between(pip, root, u).addScaledVector(up, h * w)
    const cap = (u, h) => between(root, behind, u).addScaledVector(up, h * w)
    sweep(
      [
        jointRow(top(0.15, 0.69), 0.48, 0.12, seam),
        jointRow(top(0.22, 0.79), 0.71, 0.31, pad),
        jointRow(top(0.45, 0.88), 0.73, 0.35, pad),
        jointRow(top(0.58, 0.92), 0.7, 0.29, leather),
        jointRow(top(0.66, 0.85), 0.61, 0.18, seam),
        jointRow(top(0.72, 0.99), 0.7, 0.32, leather),
        jointRow(top(0.85, 1.13), 0.89, 0.47, pad),
        jointRow(cap(0, 1.24), 0.94, 0.57, piping),
        jointRow(cap(0.26, 1.18), 0.92, 0.58, pad),
        jointRow(cap(0.55, 1.15), 0.85, 0.47, pad),
        jointRow(cap(0.79, 1.09), 0.68, 0.32, leather),
        jointRow(cap(0.92, 0.94), 0.56, 0.18, seam),
      ],
      across,
      0.69,
      fabric.guard,
    )
  }
  // Oppose the fingers with the thumb. Wrap the inside of the armrest
  // or brace against the wider top of a console or rail.
  const open = 1 - reach + ease(releaseTime - 0.04, releaseTime + 0.176, age)
  const heel = vec(-side * 0.027, 0.028, 0.084)
  const joint = (p, length, closed, spread) =>
    p.clone().addScaledVector(closed.lerp(spread, open).normalize(), length)
  const base = joint(heel, 0.038, vec(-side * 0.82, -0.1, -0.57), vec(-side * 0.96, -0.05, -0.28))
  const mid = joint(
    base,
    0.034,
    vec(-side * (armrest ? 0.82 : 0.48), -0.12, -0.74),
    vec(-side * 0.86, 0.25, -0.53),
  )
  const tip = joint(
    mid,
    0.031,
    armrest ? vec(-side * 0.31, -0.94, -0.16) : vec(side * 0.25, -0.19, -0.97),
    vec(-side * 0.64, 0.24, -0.74),
  )
  // A web between the thumb and the index knuckle closes the palm
  // when the thumb opposes the fingers and spreads as it rolls out.
  sweep(
    [
      row(0.023, 0.018, 0.006, 0.002, seam, -0.036),
      row(0.036, 0.02, 0.016, 0.013, leather, -0.039),
      row(0.049, 0.023, 0.019, 0.018, leather, -0.04 - 0.005 * open),
      row(0.059, 0.025, 0.019, 0.019, leather, -0.044 - 0.004 * open),
      row(0.075, 0.025, 0.02, 0.02, leather, -0.036 - 0.004 * open),
      row(0.093, 0.029, 0.017, 0.017, leather, -0.026),
      row(0.104, 0.032, 0.009, 0.006, leather, -0.019),
    ],
    across,
  )
  // Orient the seam up the outside of the thumb, not across the palm.
  const transverse = vec(0.78, -0.53 * side, -0.46 * side).normalize()
  sweep(
    [
      [tip, 0.0004, 0.0004, seam],
      [between(tip, mid, 0.074), 0.008, 0.007, leather],
      [between(tip, mid, 0.22), 0.012, 0.011, leather],
      [between(tip, mid, 0.41), 0.013, 0.012, pad],
      [between(tip, mid, 0.71), 0.0125, 0.012, leather],
      [between(tip, mid, 0.86), 0.012, 0.0115, seam],
      [mid, 0.014, 0.014, pad],
      [between(mid, base, 0.14), 0.014, 0.013, pad],
      [between(mid, base, 0.27), 0.013, 0.013, seam],
      [between(mid, base, 0.4), 0.014, 0.014, leather],
      [between(mid, base, 0.8), 0.016, 0.015, leather],
      [base, 0.018, 0.016, leather],
      [between(base, heel, 0.21), 0.019, 0.018, leather],
      [between(base, heel, 0.63), 0.022, 0.021, leather],
      [heel, 0.02, 0.021, leather],
      [between(heel, wrist, 0.66), 0.01, 0.013, seam],
    ],
    transverse,
    0.92,
    fabric.digit,
  )
}

export function makeGlove() {
  const group = new T.Group()
  group.name = 'Emergency handhold'
  const { mesh, sweep, finish } = suitSurface()
  group.add(mesh)
  return ({ point, yaw, side, kind }, eye, age) => {
    const reach = ease(0.075, 0.36, age)
    const loose = ease(releaseTime - 0.055, releaseTime + 0.34, age)
    const strain = ease(0.39, 1.32, age)
    const drop = ease(releaseTime + 0.135, releaseTime + 0.34, age)
    group.rotation.set(0.18 * loose, yaw, -side * loose * 0.42, 'YXZ')
    group.position.copy(point)
    const approach = eye.position.clone().sub(point).applyAxisAngle(up, -yaw)
    const offset = vec(
      side * (0.0012 * strain * Math.sin(41 * age) + 0.08 * drop),
      0.106 * (1 - reach + loose) - 0.23 * drop,
      0.17 * (1 - reach) - 0.004 * strain - 0.18 * loose,
    )
    group.position.add(offset.applyAxisAngle(up, yaw))
    const armrest = kind === 'armrest'
    // Only the captain's right armrest has a raised rotary control.
    const lift = armrest && side > 0 ? 0.026 : 0
    const wrist = vec(0, 0.036 + (lift + strain * 0.007) * (1 - loose), 0.107)
    const elbow = vec(
      approach.x * 0.58 + side * 0.267,
      (0.045 + 0.022 * strain) * Math.min(1, approach.z * 2),
      Math.max(0.43, approach.z + 0.14),
    )
    glove(sweep, side, age, reach, strain, wrist, armrest)
    sleeve(sweep, wrist, elbow)
    finish()
    return group
  }
}
