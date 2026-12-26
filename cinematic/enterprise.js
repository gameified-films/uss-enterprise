import * as T from 'three'
import { group, mesh, box, cyl, pipe, rod, batch, tau, pi } from '../src/parts.js'
import { shellMap, skinMap } from './paint.js'

// Ship coordinates. The origin is the saucer's midplane. Negative Z is
// forward, positive X starboard. Stations follow the 2009 elevations.
// Combat uses the same lofts, livery and fittings with fewer subdivisions
// and omits subpixel fasteners. Leave the recording model at print density.
export function flagship(live = null) {
  const parts = assembleShip(live)
  let result
  do result = parts.next()
  while (!result.done)
  return result.value
}

// The lift can assemble sections over several frames without changing
// the synchronous API used by the cinematic and the Kharon encounter.
export function* assembleShip(live = null) {
  const g = new T.Group(),
    lamps = [],
    nacelles = []
  function finish(rgb, metal = 0.45, map = null, emit = 0, zone = 0) {
    const m = new T.MeshBasicMaterial({ color: rgb, map })
    m.userData = { metal, emit, zone }
    return m
  }
  const tiles = live ? null : skinMap()
  const white = finish(0xe2e3ea, 0.34),
    hull = finish(0xf8fcff, 0.41, tiles)
  if (live?.eva) hull.userData.walkable = true
  const alloy = finish(0x989fae, 0.65),
    rim = finish(0x525b70, 0.74),
    carbon = finish(0x151b2b, 0.48)
  const chrome = finish(0xeef7ff, 0.95),
    seal = finish(0x080c12, 0.3)
  const amber = finish(0xffcd85, 0.22, null, 1.52),
    light = finish(0xc7edff, 0.17, null, 2.2)
  const ion = finish(0x48b4ff, 0.2, null, 1.9),
    red = finish(0xff1c12, 0, null, 2.6)
  const cyan = finish(0x67ffe1, 0, null, 2.4),
    gold = finish(0xd19953, 0.55)
  const top = finish(0xffffff, 0.38, live?.deferMaps ? null : (live?.top ?? shellMap(true)), 0, 1),
    bottom = finish(0xefedf3, 0.44, live ? null : shellMap(false), 0, 1)
  top.userData.drydock = true
  const body = finish(0xffffff, 0.38, live?.deferMaps ? null : (live?.body ?? skinMap('drive')), 0, 1)
  const drive = finish(0xffffff, 0.46, live?.deferMaps ? null : (live?.drive ?? skinMap('engine')), 0, 1)
  const plasma = finish(0x42baff, 0.1, null, 1, 2),
    dish = finish(0x49a5ff, 0.1, null, 1, 3)
  const glass = finish(0x4697da, 0.8, null, 0.22)
  const ball = new T.SphereGeometry(1, 16, 10)
  const polished = live ? new T.SphereGeometry(1, 32, 18) : new T.SphereGeometry(1, 112, 76)
  function bulb(p, m, x, y, z, a, b = a, d = a) {
    const o = mesh(p, a > 1.04 ? polished : ball, m, x, y, z)
    o.scale.set(a, b, d)
    return o
  }
  function lamp(p, m, x, y, z, size, power, blink = 0) {
    bulb(p, m, x, y, z, size)
    lamps.push({ pos: p.localToWorld(new T.Vector3(x, y, z)), color: m.color.clone(), power, blink })
  }
  // Swept elliptical frames. A section is [longitudinal position, radius,
  // second radius, vertical or longitudinal offset, transverse offset].
  function loft(p, m, rows, vertical = false, steps = 96, planar = false, clip = null) {
    if (live) steps = Math.max(24, Math.round(steps * 0.39))
    const v = [],
      uv = [],
      ix = []
    for (let k = 0; k < rows.length; k++) {
      const [t, rx, ry = rx, off = 0, xoff = 0] = rows[k]
      for (let i = 0; i <= steps; i++) {
        const a = (i * tau) / steps,
          x = rx * Math.sin(a) + xoff,
          y = ry * Math.cos(a) + off
        const z = clip ? clip(t, k, a) : t
        if (vertical) v.push(x, z, y)
        else v.push(x, y, z)
        if (planar) uv.push(0.5 - x / 55, 0.5 + y / 55)
        else uv.push((t - rows[0][0]) / (rows.at(-1)[0] - rows[0][0]), 1 - i / steps)
        const j = k * (steps + 1) + i,
          l = j + steps + 1
        if (i < steps && k + 1 < rows.length) {
          if (vertical) ix.push(j, j + 1, l, l, j + 1, l + 1)
          else ix.push(j, l, j + 1, l, l + 1, j + 1)
        }
      }
    }
    const geo = new T.BufferGeometry()
    geo.setIndex(ix)
    geo.setAttribute('position', new T.Float32BufferAttribute(v, 3))
    geo.setAttribute('uv', new T.Float32BufferAttribute(uv, 2))
    geo.computeVertexNormals()
    const n = geo.attributes.normal
    for (let k = 0; k < rows.length; k++) {
      const a = k * (steps + 1),
        b = a + steps
      const f = new T.Vector3()
        .fromBufferAttribute(n, a)
        .add(new T.Vector3().fromBufferAttribute(n, b))
        .normalize()
      n.setXYZ(a, f.x, f.y, f.z)
      n.setXYZ(b, f.x, f.y, f.z)
    }
    return mesh(p, geo, m)
  }
  function disk(p, m, r, y, d, n = 112) {
    return cyl(p, m, r, r, d, 0, y, 0, live ? 32 : n)
  }
  function axial(p, m, r, z, d, n = 96) {
    const b = disk(p, m, r, 0, d, n)
    b.position.z = z
    b.rotation.x = pi / 2
    return b
  }
  function ring(p, m, r, z, thick, flat = false, n = 96) {
    const o = mesh(
      p,
      new T.TorusGeometry(r, thick, live ? 4 : 7, live ? Math.round(n * 0.4) : n),
      m,
      0,
      flat ? z : 0,
      flat ? 0 : z,
    )
    if (flat) o.rotation.x = pi / 2
    return o
  }
  function pane(p, rad, y, a, w = 0.196, h = 0.119, m = light) {
    const f = group(p, rad * Math.sin(a), y, rad * Math.cos(a), a)
    box(f, carbon, w + 0.067, h + 0.056, 0.03, 0, 0, 0)
    box(f, m, w, h, 0.023, 0, 0, 0.015)
    if (w > 0.26) box(f, alloy, 0.018, h, 0.012, 0, 0, 0.03)
  }
  // Saucer. The upper and lower skins carry independent polar plating.
  const upper = loft(
    g,
    top,
    [
      [1.04, 27.1],
      [1.207, 26.99],
      [1.234, 26.65],
      [1.24, 25.2],
      [1.39, 22.7],
      [1.71, 19.3],
      [2.096, 15.9],
      [2.47, 13.5],
      [2.9, 11.3],
      [3.125, 10.33],
      [3.154, 9.9],
      [3.325, 9.18],
      [3.67, 7.7],
      [3.806, 6.65],
      [3.81, 0.04],
    ],
    true,
    256,
    true,
  )
  // The chamber can be fitted to the real pressure surface before
  // assembling any of the details beyond the sealed hatch.
  if (live?.deferMaps) {
    const maps = yield upper
    top.map = maps.top
    drive.map = maps.drive
    body.map = maps.body
    yield
  }
  loft(
    g,
    bottom,
    [
      [-4.585, 0.02],
      [-4.51, 3.46],
      [-4, 5.95],
      [-3.43, 7.71],
      [-2.916, 9.01],
      [-2.399, 10.4],
      [-1.939, 12.58],
      [-1.68, 15.2],
      [-1.53, 19.16],
      [-1.302, 23.37],
      [-1.218, 26.45],
      [-1.047, 26.7],
    ],
    true,
    256,
    true,
  )
  const girdle = [
    [-1.06, 26.693],
    [-0.945, 26.796],
    [-0.81, 26.823],
    [-0.65, 26.867],
    [-0.277, 26.954],
    [-0.213, 26.954],
    [-0.058, 26.99],
    [0.04, 27.026],
    [0.305, 27.09],
    [0.432, 27.106],
    [0.92, 27.195],
    [1.061, 27.11],
  ]
  for (let k = 1; k < girdle.length; k++)
    loft(
      g,
      [null, rim, alloy, hull, hull, carbon, alloy, rim, hull, alloy, hull, alloy][k],
      girdle.slice(k - 1, k + 1),
      true,
      224,
    )
  for (const [y, r, m, b] of [
    [1.041, 27.141, chrome, 0.027],
    [0.913, 27.197, seal, 0.021],
    [0.28, 27.09, rim, 0.021],
    [-0.221, 26.98, chrome, 0.019],
    [-0.78, 26.84, rim, 0.032],
    [-1.16, 26.591, chrome, 0.034],
    [3.149, 10.36, rim, 0.049],
    [-3.78, 6.637, alloy, 0.048],
    [-2.402, 10.39, rim, 0.045],
  ])
    ring(g, m, r, y, b, true, 224)
  for (let i = 0; i < 20; i++) {
    const a = (tau * i) / 20
    if (i !== 0) {
      for (let j = -4; j <= 4; j++) {
        if ((i === 10 || i === 9 || i === 11) && Math.abs(j) < 2 && i !== 10) continue
        pane(
          g,
          27.158,
          0.659,
          a + j * 0.0161,
          0.219,
          0.131,
          (i * 91 + j * 11) % 5 === 0 ? carbon : (i + j) % 3 ? light : amber,
        )
        if (i % 2 && j % 2 === 0) pane(g, 26.918, -0.471, a + j * 0.0161, 0.238, 0.1, j === 4 ? rim : light)
      }
    }
    const q = group(g, 0, 0, 0, a + 0.109)
    box(q, alloy, 0.046, 2.01, 0.12, 0, 0.057, 26.976).rotation.x = 0.208
    if ((i + 1) % 5 === 0) {
      const post = group(g, 0, 0, 0, a + 0.156)
      for (const y of [-0.51, 0.58]) {
        const z = 26.996 + y * 0.21
        box(post, rim, 1.04, 0.446, 0.1, 0, y, z)
        box(post, gold, 0.9, 0.328, 0.15, 0, y, z + 0.01)
        box(post, carbon, 0.49, 0.29, 0.2, 0, y, z + 0.014)
      }
    }
    if (i % 2 === 0) {
      const q2 = group(g, 0, 0, 0, a)
      bulb(q2, rim, 0, -1.38, 23.27, 0.17, 0.089, 0.17)
      lamp(q2, light, 0, -1.462, 23.27, 0.061, 0.29)
    }
  }
  // Paired inspection windows, hatch locks, seam strips and warm
  // floodlight banks. The rows are on the actual sloped surfaces.
  yield
  const details = live?.fittings?.({ seal, rim, carbon, alloy, chrome, gold, light })
  for (let i = 0; i < 24; i++) {
    if (details && i % 6 === 0) yield
    const a = (i * tau) / 24
    const frame = group(g, 0, 0, 0, a)
    for (const [z, y, slope, w, num] of [
      [24.91, -1.293, -0.044, 0.205, 7],
      [18.12, -1.62, -0.066, 0.183, 6],
      [11.26, -2.258, -0.226, 0.122, 5],
      [19.25, 1.717, 0.114, 0.19, 6],
      [7.52, 3.722, 0.112, 0.152, 5],
    ]) {
      if (y > 0 && z > 10 && ((i > 8 && i < 16) || i === 0)) continue
      if (y < 0 && z < 23 && (i < 2 || i > 22)) continue
      const s = Math.sign(y)
      const row = group(frame, 0, y, z)
      row.rotation.x = slope
      if (details && y > 0) {
        details.bank(row, w, num, (j) =>
          (j * 3 + i * 7 + num) % 5 === 0 ? rim : (j * i) % 3 ? light : amber,
        )
        continue
      }
      box(row, alloy, w * num * 1.39 + 0.21, 0.072, 0.307, 0, 0, 0)
      box(row, carbon, w * num * 1.39 + 0.076, 0.035, 0.205, 0, s * 0.039, 0)
      for (let j = 0; j < num; j++) {
        const x = (j - (num - 1) / 2) * w * 1.39
        box(
          row,
          (j * 3 + i * 7 + num) % 5 === 0 ? rim : (j * i) % 3 ? light : amber,
          w * 0.79,
          0.021,
          0.119,
          x,
          s * 0.06,
          0,
        )
      }
    }
    if (i % 2 === 0) {
      for (const y of [-1.44, 1.5]) {
        // The upper port fitting is the moving two-leaf cover during EVA.
        if (live?.eva && i === 22 && y > 0) continue
        const s = Math.sign(y)
        const fitting = group(frame, 0, y, 21.83)
        fitting.rotation.x = s * 0.09
        if (details && y > 0) {
          details.cover(fitting)
          continue
        }
        box(fitting, rim, 0.89, 0.119, 0.72, 0, 0, 0)
        box(fitting, alloy, 0.714, 0.062, 0.627, 0, s * 0.078, 0)
        box(fitting, carbon, 0.429, 0.072, 0.42, 0, s * 0.114, 0)
        for (let k = -1; k <= 1; k++)
          box(fitting, k === 0 ? gold : seal, 0.089, 0.055, 0.318, k * 0.146, s * 0.152, 0)
      }
    }
    for (const yy of [-1, 1]) {
      const x = yy * 0.253
      box(frame, rim, 0.38, 0.13, 0.06, x, 0.046, 27.085)
      box(frame, i % 3 ? alloy : light, 0.23, 0.076, 0.049, x, 0.051, 27.133)
    }
  }
  for (const sign of [-1, 1]) {
    for (let j = 0; j < 3; j++) {
      const shoe = group(g, 0, 0, 0, Math.PI + sign * (0.138 + j * 0.322))
      if (details) details.lamp(shoe)
      else {
        box(shoe, alloy, 0.443, 0.127, 0.599, 0, 3.477, 8.79)
        box(shoe, seal, 0.349, 0.116, 0.342, 0, 3.513, 8.922)
        box(shoe, light, 0.253, 0.044, 0.119, 0, 3.584, 9.049)
      }
      lamp(shoe, light, 0, 3.578, 9.128, 0.044, 0.417)
    }
  }
  // Upper command superstructure and lower planetary sensor dome.
  if (details) yield* details.finish(g)
  loft(
    g,
    hull,
    [
      [3.756, 6.66, 7.21, 0.53],
      [3.84, 6.42, 7.01, 0.5],
      [4.06, 5.98, 6.63, 0.536],
      [4.137, 5.61, 6.096, 0.41],
      [4.148, 3.86, 4.011],
      [4.379, 3.471, 3.961, 0.2],
      [4.398, 0.01],
    ],
    true,
  )
  // Keep the original crown elevation in both the live and recording models.
  loft(
    g,
    white,
    [
      ...(live
        ? [[5.049, 2.6]]
        : [
            [4.38, 3.531],
            [4.442, 3.19],
            [4.91, 2.636],
          ]),
      [5.049, 2.295],
      [5.081, 1.56],
      [5.286, 1.475],
      [5.394, 1.103],
      [5.44, 0.01],
    ],
    true,
    live ? 236 : 96,
  )
  ring(g, alloy, 5.966, 3.991, 0.042, true)
  ring(g, rim, 3.336, 4.405, 0.085, true)
  if (!live) ring(g, carbon, 2.37, 5.003, 0.043, true)
  ring(g, alloy, 1.431, 5.24, 0.031, true)
  ring(g, chrome, 1.044, 5.44, 0.042, true)
  bulb(g, glass, 0, 5.412, 0, 1.127, 0.218, 1.127)
  bulb(g, light, 0, 5.545, 0, 0.59, 0.082, 0.59)
  if (!live) {
    for (let i = -4; i <= 4; i++) {
      pane(g, 2.899, 4.769, pi + i * 0.109, 0.267, 0.181, i === 0 ? ion : light)
    }
    for (let i = 0; i < 24; i++)
      if (i % 3 !== 1) pane(g, 3.108, 4.532, (i * tau) / 24, 0.189, 0.109, i % 3 ? light : carbon)
  }
  for (let i of [-1, 1]) {
    const m = i > 0 ? cyan : red
    lamp(g, m, 27.042 * i, 1.182, 0, 0.095, 0.96, 1)
    lamp(g, m, 26.541 * i, -1.214, 0, 0.083, 0.58, 1)
    for (let j = -3; j <= 3; j++) pane(g, 5.969, 4.037, i * pi * 0.5 + j * 0.054, 0.191, 0.101, light)
  }
  lamp(g, light, 0, 1.245, -26.865, 0.078, 0.95, 2)
  disk(g, alloy, 6.2, -3.89, 0.21)
  disk(g, hull, 5.91, -4.07, 0.32)
  disk(g, white, 4.74, -4.28, 0.222)
  for (let i = 0; i < 4; i++) {
    const q = group(g, 0, 0, 0, (i * pi) / 2)
    box(q, white, 1.96, 0.42, 2.29, 0, -4.39, 4.699, 0.17)
    for (const s of [-1, 1]) box(q, rim, 0.391, 0.079, 0.688, 0.371 * s, -4.61, 4.825, 0.035)
  }
  disk(g, rim, 3.02, -4.491, 0.205)
  ring(g, alloy, 2.316, -4.624, 0.145, true)
  bulb(g, glass, 0, -4.53, 0, 2.258, 0.588, 2.258)
  bulb(g, light, 0, -4.729, 0, 1.494, 0.481, 1.494)
  // Observation blister, pressure rings, service slots and underside lights.
  for (const [y, r, d, m] of [
    [5.159, 1.516, 0.054, chrome],
    [4.14, 4.425, 0.04, alloy],
    [-4.432, 4.41, 0.059, carbon],
    [-4.52, 3.81, 0.028, chrome],
    [-4.58, 2.61, 0.073, ion],
    [-4.985, 1.316, 0.055, light],
  ])
    ring(g, m, r, y, d, true, 112)
  for (let i = 0; i < 36; i++) {
    const slice = group(g, 0, 0, 0, (i * tau) / 36)
    if (i % 3 !== 1) {
      box(slice, carbon, 0.31, 0.16, 0.495, 0, -4.395, 4.017)
      box(slice, i % 3 === 0 ? light : rim, 0.169, 0.044, 0.272, 0, -4.49, 4.017)
    }
    if (live) {
      // Recess the service lights between paired rails on the outer ring.
      box(slice, alloy, 0.28, 0.061, 1.214, 0, 4.131, 5.102)
      box(slice, carbon, 0.196, 0.036, 1.122, 0, 4.157, 5.102)
      for (let j = 0; j < 8; j++) {
        const lit = i % 4 === 0 && j > 0 && j < 7
        box(slice, lit ? ion : rim, 0.144, 0.02, 0.091, 0, 4.18, 4.644 + j * 0.13)
      }
      // A few of the roof louvres above the opening have been torn loose.
      const crown = group(g, 0, 0, 0, (i * tau) / 36)
      box(crown, rim, 0.182, 0.042, 0.498, 0, 5.072, 1.911)
      box(crown, seal, 0.141, 0.023, 0.443, 0, 5.098, 1.911)
      if (!live.eva && (i === 17 || i === 20)) continue
      const slats = group(crown, 0, 5.115, 1.713)
      if (!live.eva && (i === 18 || i === 16)) slats.rotation.x = i === 18 ? -0.64 : -0.26
      for (let j = 0; j < 5; j++)
        box(slats, j === 4 ? alloy : rim, 0.122, 0.018, 0.049, 0, 0, j * 0.095).rotation.x = 0.31
    } else {
      box(slice, rim, 0.232, 0.095, 1.154, 0, 4.137, 5.102)
      box(slice, i % 4 ? alloy : ion, 0.089, 0.043, 0.798, 0, 4.187, 5.102)
      box(slice, carbon, 0.137, 0.093, 0.425, 0, 5.083, 1.911)
      if (i % 2 === 0) box(slice, chrome, 0.048, 0.12, 0.329, 0, 5.092, 1.911)
    }
  }
  yield
  // Swept spine, impulse deck and main neck.
  loft(g, hull, [
    [0.48, 2.944, 1.018, 3.641],
    [4.16, 2.681, 0.965, 3.514],
    [6, 2.31, 0.825, 3.322],
    [10, 1.953, 0.903, 2.824],
    [14, 1.936, 1.17, 2.433],
    [20, 2.227, 1.11, 1.969],
    [24.8, 2.661, 1.339, 1.654],
    [26.19, 2.346, 1.004, 1.41],
    [26.92, 1.59, 0.376, 1.29],
    [26.954, 0.001, 0.001, 1.289],
  ])
  for (let s of [-1, 1]) {
    pipe(
      g,
      alloy,
      [
        [s * 2.31, 4.09, 3.7],
        [s * 1.866, 3.626, 8],
        [s * 1.837, 2.691, 16],
        [s * 2.03, 2.279, 22],
        [s * 2.07, 2.109, 25.7],
      ],
      0.123,
    )
    pipe(
      g,
      ion,
      [
        [s * 1.993, 3.968, 6],
        [s * 1.694, 3.523, 10],
        [s * 1.619, 2.826, 17],
        [s * 1.7, 2.566, 22],
      ],
      0.037,
    )
    bulb(g, carbon, 2.124 * s, 0.197, 26.411, 2.61, 0.99, 1.295)
    bulb(g, red, 2.109 * s, 0.197, 26.815, 2.041, 0.734, 1.031)
    for (let j = -5; j <= 5; j++)
      box(g, rim, 0.053, 1.144, 0.083, 2.136 * s + j * 0.301, 0.197, 27.818 - 0.22 * (j / 5) ** 2)
  }
  loft(
    g,
    hull,
    [
      [-9.415, 3.45, 13.594, 27.45],
      [-7.712, 3.055, 10.759, 25.524],
      [-6.859, 2.755, 9.579, 24],
      [-5.685, 2.499, 8.572, 21.376],
      [-4.158, 2.214, 8.375, 19.523],
      [-3.205, 2.268, 8.67, 17.802],
      [-2.422, 2.465, 9.22, 16.762],
      [-1.82, 2.925, 10.12, 15.75],
      [-0.632, 3.159, 11.501, 14.877],
    ],
    true,
  )
  for (const s of [-1, 1]) {
    pipe(
      g,
      alloy,
      [
        [s * 2.21, -8, 15.407],
        [s * 1.688, -6.5, 14.659],
        [s * 1.412, -4.766, 12.56],
        [s * 1.439, -3.151, 10.197],
        [s * 1.595, -2.129, 8.927],
      ],
      0.178,
    )
    for (let i = 0; i < 4; i++) {
      for (let j = 0; j < 6; j++) {
        const z = 15.645 + i * 1.95 + j * 0.44
        box(g, carbon, 0.121, 0.177, 0.318, (2.081 + 0.16 * i) * s, -2.923 - i * 1.15, z)
        box(g, j % 4 === 1 ? rim : light, 0.133, 0.095, 0.235, (2.115 + 0.16 * i) * s, -2.923 - i * 1.15, z)
      }
    }
  }
  // Secondary hull, shuttlebay, sensor arrays, luminous concave deflector.
  const b = group(g, 0, -12.09, 7.437)
  loft(
    b,
    body,
    [
      [1.43, 2.915, 3.12],
      [1.672, 3.407, 3.481],
      [2.15, 3.86, 3.874],
      [3.439, 4.198, 4.161],
      [5.688, 4.501, 4.539],
      [9, 4.602, 4.64],
      [13, 4.427, 4.43, 0.074],
      [17, 4.099, 3.858, 0.286],
      [21, 3.863, 3.25, 0.555],
      [25, 3.61, 2.68, 0.91],
      [32.2, 3.391, 2.099, 1.452],
      [38.231, 3.251, 1.971, 1.808],
      [41.71, 3.114, 1.696, 1.771],
      [44.063, 2.729, 0.89, 0.868],
      [45, 1.564, 0.5, 0.488],
      [45.14, 0.009, 0.009, 0.489],
    ],
    false,
    144,
  )
  for (let i = 0; i < 13; i++) {
    const r = 4.325 + 0.194 * Math.sin((pi * i) / 13)
    for (let j of [-1, 1]) {
      for (let k of [-1, 1]) {
        if (i === 5 || i === 7) continue
        const q = group(b, j * r * 0.928, k * 1.527, 4.267 + i * 0.706)
        q.rotation.z = j * k * 0.36
        box(q, seal, 0.124, 0.202, 0.353, 0, 0, 0)
        box(q, (i + k) % 4 === 0 ? rim : light, 0.15, 0.107, 0.241, j * 0.012, 0, 0)
      }
    }
  }
  for (let s of [-1, 1]) {
    bulb(b, alloy, s * 3.656, 0.03, 6.9, 0.927, 1.413, 4.204)
    bulb(b, carbon, s * 3.836, 0.029, 6.82, 0.812, 1.036, 3.701)
    for (let k = 0; k < 14; k++)
      box(b, rim, 0.255, 1.401, 0.065, s * (4.531 - 0.022 * (k - 7) ** 2), 0, 4.261 + k * 0.396)
    lamp(b, s > 0 ? cyan : red, 4.737 * s, 0.23, 7.72, 0.148, 0.83)
    lamp(b, light, s * 3.792, 1.494, 4.158, 0.099, 0.79)
  }
  // Follow the secondary hull radius instead of burying ports in its skin.
  for (const side of [-1, 1]) {
    for (const [z, rx, ry, y0] of [
      [3.45, 4.207, 4.16, 0],
      [5.74, 4.51, 4.54, 0],
      [9.02, 4.615, 4.641, 0],
      [12.98, 4.427, 4.43, 0.074],
      [16.99, 4.105, 3.861, 0.286],
      [21, 3.864, 3.255, 0.555],
      [25, 3.627, 2.68, 0.91],
      [32.2, 3.393, 2.112, 1.452],
      [38.23, 3.26, 1.984, 1.81],
    ]) {
      const tube = group(b, 0, y0, z)
      const path = Array.from({ length: 39 }, (_, j) => {
        const theta = (j / 38) * 3.14159
        return [side * (rx + 0.017) * Math.sin(theta), (ry + 0.017) * Math.cos(theta), 0]
      })
      pipe(tube, alloy, path, 0.029, false, 6, 40)
      for (const a of [0.83, 1.063, 1.982, 2.25]) {
        const port = group(tube, side * rx * Math.sin(a), ry * Math.cos(a), 0)
        port.rotation.z = -side * a
        for (let j = -1; j <= 1; j++) {
          box(port, seal, 0.176, 0.152, 0.316, 0, 0, j * 0.473)
          box(
            port,
            (a > 2 ? j === 1 : j === 0) ? amber : z < 25 ? light : alloy,
            0.096,
            0.044,
            0.229,
            0,
            0.092,
            j * 0.473,
          )
        }
      }
    }
  }
  for (let i = 0; i < 32; i++) {
    const gear = group(b)
    gear.rotation.z = (i * tau) / 32
    box(gear, alloy, 0.47, 0.123, 1.32, 0, 3.206, 1.039)
    box(gear, seal, 0.299, 0.172, 0.781, 0, 3.246, 0.973)
    for (let k = -2; k <= 2; k++)
      box(gear, k === 0 && i % 4 === 0 ? ion : rim, 0.314, 0.051, 0.057, 0, 3.342, 1.003 + k * 0.146)
    box(gear, chrome, 0.256, 0.119, 0.144, 0, 3.53, -0.042)
    if (i % 4 === 2) box(gear, light, 0.15, 0.055, 0.083, 0, 3.499, -0.154)
  }
  for (const [r, z, d, m] of [
    [3.044, 1.521, 1.02, rim],
    [2.894, 0.837, 0.565, carbon],
    [3.17, 0.644, 0.175, chrome],
    [3.52, 0.472, 0.239, alloy],
    [3.609, 0.296, 0.231, seal],
    [3.622, 0.179, 0.103, chrome],
  ])
    axial(b, m, r, z, d)
  ring(b, ion, 3.437, 0.106, 0.057)
  ring(b, rim, 3.592, 0.079, 0.103)
  axial(b, dish, 3.391, 0.07, 0.085)
  for (let i = 0; i < 44; i++) {
    const slot = group(b, 0, 0, 0)
    slot.rotation.z = (i * tau) / 44
    box(slot, ion, 0.077, 1.191, 0.074, 0, 2.572, -0.041, 0.031, 1)
    box(slot, light, 0.023, 1.08, 0.041, 0, 2.58, -0.088)
  }
  for (const [r, m] of [
    [1.847, ion],
    [1.664, light],
    [0.874, alloy],
    [0.518, amber],
    [0.16, light],
  ])
    ring(b, m, r, -0.015, 0.051)
  for (let i = 0; i < 12; i++) {
    const pin = group(b)
    pin.rotation.z = (i * tau) / 12
    box(pin, carbon, 0.048, 0.83, 0.052, 0, 1.26, -0.086)
    box(pin, chrome, 0.027, 0.733, 0.038, 0, 1.26, -0.133)
    axial(pin, alloy, 0.095, -0.154, 0.069, 12).position.y = 1.411
  }
  bulb(b, amber, 0, 0, 0.069, 0.541, 0.541, 0.241)
  const bay = group(b, 0, 1.92, 42.79)
  bulb(bay, alloy, 0, 0, -0.67, 2.827, 1.641, 1.817)
  box(bay, carbon, 3.406, 1.441, 0.854, 0, -0.083, 0.515, 0.25)
  for (let i = 0; i < 9; i++) box(bay, alloy, 3.06, 0.123, 0.107, 0, -0.609 + 0.138 * i, 0.907)
  box(bay, light, 3.15, 0.062, 0.098, 0, 0.657, 0.932)
  // Curved support pylons. Each has an inset carbon spine and a paired
  // cooling stripe that follows the changing sweep and chord.
  const support = [
    [-10.811, 3.24, 41.7, 1.14, 7.19],
    [-9.846, 4.475, 41.487, 0.875, 6.087],
    [-8.62, 5.908, 40.907, 0.737, 4.676],
    [-7.201, 7.332, 40.271, 0.636, 3.962],
    [-5.348, 8.997, 39.827, 0.566, 3.45],
    [-3.023, 10.68, 39.441, 0.587, 3.095],
    [-0.881, 11.735, 39.2, 0.736, 2.94],
    [0.055, 12.12, 39.3, 1.009, 3.095],
    [1.39, 12.419, 39.544, 1.155, 3.687],
  ]
  for (let s of [-1, 1]) {
    loft(
      g,
      hull,
      support.map(([y, x, z, w, d]) => [y, w, d, z, s * x]),
      true,
      56,
    )
    pipe(
      g,
      rim,
      support.map(([y, x, z, , d]) => [s * x, y, z - d + 0.016]),
      0.113,
    )
    for (let k of [-1, 1]) {
      for (let j of [0, 1])
        pipe(
          g,
          j ? rim : alloy,
          support.map(([y, x, z, w, d]) => [s * (x + k * w * 0.914), y, z - d * (0.32 + j * 0.09)]),
          j ? 0.096 : 0.148,
        )
    }
    yield
    engine(s)
  }
  function engine(s) {
    const e = group(g, s * 12.773, 4.734, 29.64)
    // The turbine cowling leans aft at the top. A second bulge below
    // each inlet blends into its pylon, leaving the blue intake exposed.
    const profile = [
      [2.7, 3.529, 3.91, -0.56],
      [3.142, 3.748, 4.092, -0.583],
      [4.24, 3.995, 4.472, -0.668],
      [6.012, 4.237, 4.837, -0.722],
      [8.327, 4.312, 5.034, -0.728],
      [11.006, 4.076, 5.078, -0.78],
      [13.276, 3.964, 4.812, -0.766],
      [17.982, 3.679, 4.29, -0.721],
      [23.751, 3.388, 3.746, -0.407],
      [29.779, 3.188, 3.201, -0.16],
      [38, 3.021, 2.991, -0.061],
      [44.31, 2.914, 2.826, 0.081],
      [47.748, 2.59, 2.658, 0.023],
      [53.73, 2.142, 2.38, -0.04],
      [57.938, 1.994, 2.124, -0.045],
      [58.58, 1.928, 1.94, -0.068],
      [59.054, 1.552, 1.679, -0.1],
      [59.112, 0.018, 0.018, -0.1],
    ]
    const skew = (t, k, a) => t - 1.09 * Math.cos(a) * Math.max(0, 1 - k * 0.224)
    loft(e, drive, profile, false, 160, false, skew)
    loft(
      e,
      carbon,
      [
        [2.532, 3.492, 3.792, -0.543],
        [2.697, 3.591, 3.983, -0.566],
        [3.179, 3.801, 4.131, -0.587],
      ],
      false,
      160,
      false,
      (t, k, a) => t - 1.09 * Math.cos(a) * (1 - 0.1 * k),
    )
    for (const [z, r, m] of [
      [2.482, 3.459, chrome],
      [2.612, 3.518, rim],
      [2.919, 3.658, alloy],
    ]) {
      pipe(
        e,
        m,
        Array.from({ length: 88 }, (_, i) => {
          const a = (i * tau) / 88
          return [r * Math.sin(a), (r + 0.32) * Math.cos(a) - 0.554, z - 1.071 * Math.cos(a)]
        }),
        0.061,
        true,
      )
    }
    // Inspection bays conform to the tilted inlet ring. Small clips and
    // fasteners repeat at the same interval as the radial collector blades.
    for (let i = 0; (!live || live.eva) && i < 56; i++) {
      const a = (i * tau) / 56
      const f = group(e, 3.73 * Math.sin(a), 4.1 * Math.cos(a) - 0.586, 3.137 - 0.852 * Math.cos(a))
      f.rotation.z = -a
      const collar = group(f)
      collar.rotation.x = -0.29
      box(collar, carbon, 0.334, 0.11, 0.54, 0, 0.031, 0)
      box(collar, i % 7 ? alloy : gold, 0.284, 0.095, 0.401, 0, 0.094, 0.027)
      box(collar, seal, 0.176, 0.023, 0.244, 0, 0.149, 0.038)
      box(collar, i % 7 === 0 ? amber : rim, 0.088, 0.013, 0.168, 0, 0.163, 0.03)
      for (let j of [-1, 1]) {
        cyl(collar, chrome, 0.019, 0.021, 0.014, j * 0.115, 0.151, 0.148, 8)
        cyl(collar, chrome, 0.014, 0.014, 0.014, j * 0.115, 0.151, -0.119, 8)
      }
      const v = group(e, 3.507 * Math.sin(a), 3.819 * Math.cos(a) - 0.556, 2.426 - 1.068 * Math.cos(a))
      v.rotation.z = -a
      box(v, chrome, 0.044, 0.096, 0.251, 0, 0, 0)
      if (i % 4 === 0) box(v, ion, 0.18, 0.064, 0.028, 0, -0.126, -0.085)
    }
    if (!live || live.eva)
      for (const [i, radius] of [
        [2, 0.031],
        [4, 0.039],
        [7, 0.026],
        [9, 0.031],
        [11, 0.039],
        [14, 0.048],
      ]) {
        const [z, width, height, y] = profile[i]
        pipe(
          e,
          alloy,
          Array.from({ length: 88 }, (_, j) => {
            const a = (j * tau) / 88
            return [width * Math.sin(a), height * Math.cos(a) + y, skew(z, i, a)]
          }),
          radius,
          true,
          6,
          112,
        )
      }
    const lens = group(e, 0, -0.389, 2.899)
    lens.rotation.x = -0.266
    bulb(lens, seal, 0, 0, 0.191, 3.634, 3.657, 2.436)
    bulb(lens, plasma, 0, 0, -0.027, 3.254, 3.266, 2.89)
    ring(lens, carbon, 3.325, -0.421, 0.174)
    ring(lens, ion, 3.201, -0.509, 0.057)
    for (let j = 0; (!live || live.eva) && j < 28; j++) {
      const a = (j * tau) / 28
      const track = Array.from({ length: 13 }, (_, i) => {
        const b = 0.098 + i * 0.113
        return [
          3.26 * Math.sin(b) * Math.sin(a),
          3.28 * Math.sin(b) * Math.cos(a),
          -2.906 * Math.cos(b) - 0.031,
        ]
      })
      pipe(lens, j % 7 === 0 ? alloy : rim, track, j % 7 === 0 ? 0.064 : 0.024, false, 5, 18)
    }
    for (let j = 1; (!live || live.eva) && j < 8; j++) {
      const a = j * 0.164
      ring(lens, rim, 3.27 * Math.sin(a), -2.918 * Math.cos(a) - 0.03, 0.021, false, 56)
    }
    axial(lens, alloy, 0.534, -2.941, 0.213)
    ring(lens, chrome, 0.4, -3.068, 0.08)
    axial(lens, ion, 0.289, -3.065, 0.081)
    for (const [r, z, m, d] of [
      [0.507, -3.059, rim, 0.035],
      [0.399, -3.128, carbon, 0.017],
      [0.252, -3.111, light, 0.019],
      [0.167, -3.122, alloy, 0.027],
      [0.079, -3.138, chrome, 0.014],
      [3.193, -0.795, chrome, 0.032],
      [3.234, -0.703, seal, 0.047],
    ])
      ring(lens, m, r, z, d)
    for (let i = 0; i < 28; i++) {
      const q = group(lens)
      q.rotation.z = (i * tau) / 28
      box(q, alloy, 0.038, 0.082, 0.083, 0, 0.481, -3.117)
      box(q, i % 7 ? chrome : amber, 0.031, 0.047, 0.058, 0, 0.482, -3.172)
      if (i % 7 === 0) {
        const path = Array.from({ length: 19 }, (_, j) => [
          0,
          3.283 * Math.sin(0.16 + j * 0.069),
          -2.93 * Math.cos(0.16 + j * 0.069) - 0.069,
        ])
        pipe(q, chrome, path, 0.042, false, 8, 24)
      }
    }
    for (let f of [-1, 1]) {
      const rail = [
        [3.3, 2.112, 3.3],
        [4.227, 2.031, 6.4],
        [4.214, 1.709, 10.8],
        [3.991, 1.413, 14.83],
        [3.546, 1.127, 19.388],
        [3.234, 0.862, 24.58],
        [3.094, 0.687, 27.637],
      ]
      pipe(
        e,
        carbon,
        rail.map(([x, y, z]) => [x * f, y, z]),
        0.195,
      )
      pipe(
        e,
        chrome,
        rail.map(([x, y, z]) => [x * f, y + 0.122, z]),
        0.083,
      )
      for (let i = 0; i < 6; i++) {
        const [x, y, z] = rail[i],
          [u, v, w] = rail[i + 1]
        for (let j = 0; j < 3; j++) {
          const a = j / 3
          rod(
            e,
            ion,
            [f * (x + (u - x) * a + 0.204), y + (v - y) * a, z + (w - z) * a],
            [f * (x + (u - x) * (a + 0.19) + 0.204), y + (v - y) * (a + 0.19), z + (w - z) * (a + 0.19)],
            0.067,
          )
        }
      }
      // Service panels and deep louvres sit on the equator of the cowling.
      for (let i = 0; i < 11; i++) {
        const z = 6.18 + i * 0.392,
          x = 4.278 - (0.02 * (i - 5) * (i - 5)) / 5
        const side = group(e, f * x, -1.15, z)
        side.rotation.y = f * 0.019 * (i - 5)
        box(side, carbon, 0.176, 1.22, 0.308, 0, 0, 0)
        box(side, alloy, 0.131, 1.134, 0.216, 0.069 * f, 0, 0)
        for (let j = -2; j <= 2; j++)
          box(side, j === 1 && i % 5 === 0 ? ion : seal, 0.027, 0.098, 0.163, f * 0.146, j * 0.202, 0)
      }
      const duct = group(e, f * 2.766, 2.744, 11.774)
      duct.rotation.z = -f * 0.649
      duct.rotation.x = 0.058
      box(duct, carbon, 2.224, 0.272, 6.776, 0, 0, 0, 0.115)
      for (let j = 0; j < 31; j++)
        box(duct, alloy, 2.024, 0.197, 0.089, 0, 0.116, -3.111 + j * 0.207, 0.036, 1)
      pipe(
        e,
        carbon,
        [
          [2.48 * f, -3.7, 5.389],
          [3.012 * f, -3.787, 8.99],
          [2.92 * f, -3.545, 13.69],
          [2.56 * f, -3.134, 18.229],
          [2.33 * f, -2.814, 21.716],
        ],
        0.196,
      )
    }
    pipe(
      e,
      white,
      [
        [0, 3.472, 2.915],
        [0, 4.087, 6.501],
        [0, 4.197, 9.8],
        [0, 4.169, 12.356],
      ],
      0.257,
    )
    bulb(e, chrome, 0, 3.995, 6.7, 0.807, 0.641, 0.843)
    bulb(e, light, 0, 4.38, 6.7, 0.479, 0.287, 0.51)
    pipe(
      e,
      alloy,
      [
        [0, -3.189, 29.7],
        [0, -3.048, 38],
        [0, -2.688, 46],
        [0, -2.142, 55.63],
      ],
      0.227,
    )
    pipe(
      e,
      ion,
      [
        [0, -3.42, 29.7],
        [0, -3.27, 38],
        [0, -2.91, 46],
        [0, -2.376, 55.63],
      ],
      0.093,
    )
    for (let k of [-1, 1]) {
      pipe(
        e,
        alloy,
        [
          [k * 1.121, 2.533, 39.02],
          [k * 1.477, 2.732, 45.498],
          [k * 1.235, 2.077, 53.773],
          [k * 1.541, 1.514, 58.395],
          [k * 2.397, 2.154, 59.182],
        ],
        0.164,
      )
    }
    axial(e, carbon, 1.79, 59.025, 0.329)
    axial(e, plasma, 1.476, 59.214, 0.065)
    ring(e, chrome, 1.59, 59.246, 0.072)
    ring(e, ion, 1.173, 59.266, 0.087)
    bulb(e, light, 0, 0, 59.257, 0.413, 0.413, 0.151)
    lamp(e, ion, 0, 0, 59.439, 0.15, 1.1)
    // Batch each live engine separately. Leave its support on the ship.
    // The recording model still uses the original single static batch.
    if (live) {
      e.userData.side = s
      nacelles.push(batch(e).removeFromParent())
    }
  }
  yield
  batch(g)
  for (const e of nacelles) g.add(e)
  g.updateMatrixWorld(true)
  return { ship: g, lamps, nacelles }
}
