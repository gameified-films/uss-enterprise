import * as T from 'three'
import { ease } from '../course.js'
import { releaseTime } from './encounter.js'

const vec = (x, y, z) => new T.Vector3(x, y, z)
const up = vec(0, 1, 0)

// Sample actual furniture in deck coordinates. A nearby edge can be caught
// from either side. Seating fixes the player to that station's controls.
export function findHold(eye, seated, seats, side) {
  if (seated?.seated) {
    return { kind: 'armrest', point: vec(0.467 * side, 1.119, seated.z - 0.438), yaw: -side * 0.24, side }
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
    capacity = 192
  const attribute = (name, size) => {
    const a = new T.BufferAttribute(new Float32Array(capacity * sides * size), size)
    a.setUsage(T.DynamicDrawUsage)
    geometry.setAttribute(name, a)
    return a
  }
  const position = attribute('position', 3)
  const tint = attribute('color', 3)
  const panel = attribute('panel', 1)
  attribute('normal', 3)
  const indices = new Uint16Array(capacity * sides * 6)
  let built = false
  const material = new T.ShaderMaterial({
    vertexColors: true,
    vertexShader: `
      varying vec3 N, V, dye;
      attribute float panel;
      varying vec3 cloth;
      varying float inset;
      void main(){
        vec4 p = modelMatrix * vec4(position, 1.);
        N = mat3(modelMatrix) * normal;
        V = cameraPosition - p.xyz;
        dye = color;
        cloth = position;
        inset = panel;
        gl_Position = projectionMatrix * viewMatrix * p;
      }`,
    fragmentShader: `
      varying vec3 N, V, dye;
      varying vec3 cloth;
      varying float inset;
      float stripe(float d, float r) {
        float aa = max(.00015, fwidth(d)*.6);
        return 1. - smoothstep(r-aa, r+aa, abs(d));
      }
      void main(){
        vec3 n = normalize(N), v = normalize(V);
        vec3 key = normalize(vec3(-.4,.9,-.3));
        float gold = smoothstep(.21,.54,dye.r);
        float edge = pow(1. - clamp(dot(n,v),0.,1.), 3.);
        float sky = max(0.,dot(n,key));
        float gloss = max(0.,dot(n,normalize(key+v)));
        // Filter the twill at grazing angles. The thread follows the arm.
        vec2 thread = vec2(cloth.x * 1.5 + cloth.z, cloth.z - cloth.x + cloth.y) * 1160.;
        vec2 wave = cos(thread) * (1. - smoothstep(vec2(1.),vec2(3.1),fwidth(thread)));
        float grain = dot(wave,vec2(.12,.085));
        float contact = .48+.52*smoothstep(.0,.036,cloth.y + .05*smoothstep(.12,.2,cloth.z));
        vec3 base = dye*(.44 + .74*sky + grain);
        vec3 reflection = vec3(.52,.75,1.)*(.17*edge+.13*pow(gloss,28.));
        vec3 fire = vec3(.93,.23,.065)*max(0.,dot(n,normalize(vec3(-.7,.1,-.8))))*(.07+.22*edge);
        // Bound the welt and its stitches to the reinforced back panel.
        vec2 p = vec2(abs(cloth.x),cloth.z-.061);
        float welt = max(p.x + .32*p.y - .031,abs(p.y)-.016);
        float line = stripe(welt,.0017);
        float stitch = stripe(welt,.00068)*smoothstep(-.55,.04,cos((p.x+p.y)*1050.));
        float louvers = stripe(abs(p.x-.009)-.0045,.00145) * (1.-smoothstep(.006,.01,abs(p.y)));
        float chevron = stripe(p.y+.004-.41*p.x,.0014) * (1.-smoothstep(.014,.017,p.x));
        float plate = inset * smoothstep(.05,.056,cloth.y);
        base *= 1. - plate*(.76*line + .47*louvers);
        base += plate*(vec3(.24,.29,.34)*stitch + vec3(.6,.34,.09)*chevron);
        vec3 col = contact*(base + reflection + fire + gold*dye*.38*pow(gloss,10.));
        gl_FragColor = vec4(col,1.);
        #include <colorspace_fragment>
      }`,
  })
  const mesh = new T.Mesh(geometry, material)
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
  function sweep(rows, transverse, power = 1, inset = false) {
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
        panel.setX(k, inset ? 1 : 0)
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

const leather = 0x202b3b,
  pad = 0x40526a,
  piping = 0x66748a,
  seam = 0x0b101c
const gold = 0xd9a354,
  ochre = 0x946128
const across = vec(1, 0, 0)

function sleeve(sweep, wrist, elbow) {
  const direction = elbow.clone().sub(wrist).normalize()
  const section = (d, w, h, color) => [wrist.clone().addScaledVector(direction, d), w, h, color]
  // Flatten the wrist and let the sleeve broaden over the forearm.
  const rows = [
    [vec(0, 0.031, 0.088), 0.037, 0.021, leather],
    section(0.001, 0.035, 0.024, leather),
    section(0.017, 0.036, 0.026, seam),
  ]
  for (let i = 0; i < 4; i++) {
    const d = 0.019 + i * 0.008
    rows.push(
      section(d, 0.038, 0.028, seam),
      section(d + 0.003, 0.039, 0.03, pad),
      section(d + 0.006, 0.039, 0.029, leather),
    )
  }
  rows.push(
    section(0.052, 0.038, 0.029, seam),
    section(0.055, 0.044, 0.035, seam),
    section(0.057, 0.045, 0.036, piping),
    section(0.06, 0.045, 0.036, leather),
    section(0.081, 0.046, 0.037, leather),
    section(0.083, 0.046, 0.037, seam),
    section(0.086, 0.052, 0.044, seam),
  )
  for (const start of [0.096, 0.125, 0.154]) {
    const w = 0.054 + (start - 0.096) * 0.11
    for (const [offset, lip, dye] of [
      [-0.004, 0, leather],
      [0, 0, seam],
      [0.001, 0.001, ochre],
      [0.003, 0.0015, 0xffdb8c],
      [0.005, 0.0015, gold],
      [0.012, 0.0015, gold],
      [0.014, 0.001, ochre],
      [0.015, 0, seam],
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
  sweep(rows, across, 0.93)
}

// The palm and fingers are laid out from fingertips to forearm (+Z).
// Mirroring the joint centres keeps the same winding for either hand.
function glove(sweep, side, age, reach, loose, strain) {
  const row = (z, y, w, h, color, x = 0) => [vec(side * x, y, z), w, h, color]
  sweep(
    [
      row(0.004, 0.027, 0.032, 0.001, seam),
      row(0.012, 0.028, 0.045, 0.015, leather),
      row(0.027, 0.029, 0.05, 0.019, leather),
      row(0.053, 0.03, 0.049, 0.022, leather, -0.002),
      row(0.076, 0.032, 0.047, 0.023, leather, -0.004),
      row(0.097, 0.033, 0.039, 0.024, seam),
      row(0.111, 0.034, 0.035, 0.022, leather),
      row(0.12, 0.034, 0.029, 0.001, seam),
    ],
    across,
    0.78,
  )
  // A stitched reinforcement across the metacarpals and a flexible wrist.
  sweep(
    [
      row(0.032, 0.046, 0.034, 0.001, seam),
      row(0.04, 0.046, 0.044, 0.009, seam),
      row(0.044, 0.047, 0.043, 0.011, piping),
      row(0.047, 0.048, 0.041, 0.011, pad),
      row(0.069, 0.052, 0.036, 0.011, leather),
      row(0.082, 0.05, 0.027, 0.008, pad),
      row(0.085, 0.049, 0.026, 0.008, piping),
      row(0.088, 0.049, 0.024, 0.004, seam),
    ],
    across,
    0.52,
    true,
  )
  for (let i = 0; i < 4; i++) {
    const digit = i - 1.5
    const x = side * digit * 0.024
    const open = 1 - reach + ease(releaseTime - 0.065 - i * 0.04, releaseTime + 0.102 - i * 0.023, age)
    const length = [0.98, 1.04, 0.98, 0.81][i]
    const w = [0.0124, 0.0128, 0.012, 0.0108][i]
    const root = vec(x, 0.033 - Math.abs(digit) * 0.002, 0.021 + [0, -0.003, 0.001, 0.009][i])
    const splay = side * digit * (0.024 + 0.128 * open)
    function joint(from, distance, angle, lifted) {
      const a = T.MathUtils.lerp(angle + strain * 0.06, lifted, open)
      return vec(splay, -Math.sin(a), -Math.cos(a))
        .normalize()
        .multiplyScalar(distance * length)
        .add(from)
    }
    const pip = joint(root, 0.043, 0.2, -0.27)
    const dip = joint(pip, 0.027, 1.28, -0.17)
    const tip = joint(dip, 0.021, 2.21, 0.12)
    const between = (a, b, t) => a.clone().lerp(b, t)
    const behind = root.clone().add(vec(-x * 0.19, 0.004, 0.026))
    sweep(
      [
        [tip, 0.0001, 0.0001, seam],
        [between(tip, dip, 0.15), w * 0.65, w * 0.64, leather],
        [between(tip, dip, 0.45), w * 0.86, w * 0.82, leather],
        [between(tip, dip, 0.88), w * 0.81, w * 0.81, seam],
        [dip, w * 0.86, w * 0.88, pad],
        [between(dip, pip, 0.22), w * 0.85, w * 0.86, leather],
        [between(dip, pip, 0.74), w * 0.88, w * 0.84, leather],
        [between(dip, pip, 0.86), w * 0.85, w * 0.85, seam],
        [pip, w * 0.96, w, pad],
        [between(pip, root, 0.12), w * 0.91, w * 0.95, seam],
        [between(pip, root, 0.21), w * 0.92, w * 0.96, leather],
        [between(pip, root, 0.63), w, w * 1.06, leather],
        [root, w * 1.03, w * 1.17, seam],
        [behind, w, w, leather],
      ],
      across,
      0.84,
    )
    const top = (u, h) => between(pip, root, u).addScaledVector(up, h)
    sweep(
      [
        [top(0.13, w * 0.85), w * 0.54, 0.001, seam],
        [top(0.22, w * 0.93), w * 0.74, 0.003, pad],
        [top(0.62, w), w * 0.76, 0.003, pad],
        [top(0.7, w), w * 0.74, 0.002, seam],
        [top(0.78, w), w * 0.74, 0.003, leather],
        [top(0.91, w * 1.12), w * 0.88, 0.006, pad],
        [root.clone().add(vec(0, 0.016, 0.004)), w * 0.9, 0.007, piping],
        [behind.clone().add(vec(0, 0.016, -0.009)), w * 0.84, 0.005, pad],
        [behind.clone().add(vec(0, 0.014, -0.004)), w * 0.67, 0.002, seam],
      ],
      across,
      0.62,
    )
  }
  const thumb = 1 - reach + loose
  sweep(
    [
      row(-0.008, 0.002 + 0.046 * thumb, 0.001, 0.001, seam, -0.063 - 0.045 * thumb),
      row(0, 0.007 + 0.045 * thumb, 0.012, 0.012, pad, -0.067 - 0.041 * thumb),
      row(0.014, 0.017 + 0.04 * thumb, 0.015, 0.014, leather, -0.071 - 0.032 * thumb),
      row(0.025, 0.023 + 0.033 * thumb, 0.014, 0.014, seam, -0.071 - 0.027 * thumb),
      row(0.031, 0.026 + 0.03 * thumb, 0.016, 0.016, pad, -0.07 - 0.023 * thumb),
      row(0.045, 0.026 + 0.02 * thumb, 0.016, 0.016, leather, -0.066 - 0.018 * thumb),
      row(0.061, 0.026 + 0.012 * thumb, 0.02, 0.02, leather, -0.055 - 0.012 * thumb),
      row(0.082, 0.028, 0.02, 0.02, leather, -0.039),
      row(0.1, 0.032, 0.012, 0.014, leather, -0.023),
    ],
    across,
  )
}

export function makeGlove() {
  const group = new T.Group()
  group.name = 'Emergency handhold'
  const { mesh, sweep, finish } = suitSurface()
  group.add(mesh)
  return ({ point, yaw, side }, eye, age) => {
    const reach = ease(0.075, 0.36, age)
    const loose = ease(releaseTime - 0.055, releaseTime + 0.34, age)
    const strain = ease(0.39, 1.32, age)
    const drop = ease(releaseTime + 0.135, releaseTime + 0.34, age)
    group.rotation.y = yaw
    group.position.copy(point)
    const approach = eye.position.clone().sub(point).applyAxisAngle(up, -yaw)
    const offset = vec(
      side * (0.0012 * strain * Math.sin(41 * age) + 0.08 * drop),
      0.106 * (1 - reach + loose) - 0.23 * drop,
      0.17 * (1 - reach) - 0.007 * strain - 0.18 * loose,
    )
    group.position.add(offset.applyAxisAngle(up, yaw))
    const wrist = vec(0, 0.034 + 0.006 * strain, 0.107)
    const elbow = vec(
      approach.x * 0.58 + side * 0.267,
      (0.013 + 0.022 * strain) * Math.min(1, approach.z * 2),
      Math.max(0.43, approach.z + 0.14),
    )
    glove(sweep, side, age, reach, loose, strain)
    sleeve(sweep, wrist, elbow)
    finish()
    return group
  }
}
