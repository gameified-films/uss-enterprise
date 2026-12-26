import * as T from 'three'
import { batch, box, group, mesh, pipe, tau } from '../parts.js'
import { glassZ, helmZ, shellHeight, span, windshield } from '../layout.js'

// Keep the rim flush with the glass. Taper the back toward the dome.
const half = (windshield.width * span) / 2
const sill = windshield.y - windshield.height / 2
const lintel = windshield.y + windshield.height / 2
const turn = Math.atan2(half, -glassZ(half))
const radius = Math.hypot(half, glassZ(half))

// From the port jamb across the bow and back around the pressure shell.
// The outer profile flares into the lower collar and steps in at the crown.
function course(parent, mat, rows, face = true, back = true) {
  const positions = [],
    index = []
  const front = 56
  const aft = 100
  for (let i = face ? 0 : front; i <= (back ? front + aft : front); i++) {
    const x = half * ((2 * i) / front - 1)
    const angle = turn + ((tau - 2 * turn) * (i - front)) / aft
    const ux = i <= front ? x / radius : Math.sin(angle)
    const uz = i <= front ? glassZ(x) / radius : -Math.cos(angle)
    for (const [y, r] of rows) {
      const flare = 1.52 * Math.max(0, 1 - y / lintel) * Math.max(0, 1 - Math.abs(r - radius) / 1.3)
      const shell = r + flare * Math.min(1, Math.max(0, (uz + Math.cos(turn)) * 5))
      positions.push(shell * ux, y, shell * uz)
    }
    if (i === (face ? 0 : front)) continue
    const n = rows.length
    for (let k = positions.length / 3 - n; k < positions.length / 3 - 1; k++) {
      index.push(k - n, k + 1 - n, k, k, k + 1 - n, k + 1)
    }
  }
  const geo = new T.BufferGeometry()
  geo.setAttribute('position', new T.Float32BufferAttribute(positions, 3))
  geo.setIndex(index)
  geo.computeVertexNormals()
  return mesh(parent, geo, mat)
}

export function commandDeck(intact = false) {
  const deck = new T.Group()
  deck.name = 'Deck one'
  function paint(hex, metal = 0.43, emit = 0) {
    const m = new T.MeshBasicMaterial({ color: hex })
    m.userData = { metal, emit }
    return m
  }
  const skin = paint(0xdce1ec),
    edge = paint(0x8694a7, 0.8),
    dark = paint(0x202940)
  const black = paint(0x090e1b),
    hot = paint(0xff6823, 0.05, 1.04),
    strip = paint(0x94caff, 0.2, 0.72)
  course(deck, skin, [
    [-0.12, 8.63],
    [0.08, 8.82],
    [sill, radius],
  ])
  course(
    deck,
    skin,
    [
      [sill, radius],
      [lintel, radius],
    ],
    false,
  )
  course(deck, skin, [
    [lintel, radius],
    [3.14, 7.45],
    [3.28, 6.64],
    [3.28, 5.86],
  ])
  for (const [y, r, h, m] of [
    [0.14, 8.16, 0.06, dark],
    [sill - 0.025, 7.45, 0.12, edge],
    [lintel, 7.44, 0.11, edge],
    [3.105, 7.47, 0.039, dark],
  ]) {
    course(deck, m, [
      [y - h / 2, r - 0.13],
      [y - h / 2, r],
      [y + h / 2, r],
      [y + h / 2, r - 0.13],
    ])
  }
  // An armoured reveal surrounds the glass. Recesses are real, so the
  // near sill occludes the flight desks as the eye climbs above the bow.
  for (const y of [sill, lintel]) {
    const sign = y === sill ? 1 : -1
    course(
      deck,
      black,
      [
        [y - 0.042, 7.415],
        [y + 0.042, 7.415],
      ],
      true,
      false,
    )
    const lip = [
      [y, 7.42],
      [y, 6.91],
    ]
    course(deck, edge, sign > 0 ? lip : lip.reverse(), true, false)
    if (intact) continue
    // Folded clamps catch direct sun on their broken faces. Leave the
    // middle of the opening clear for the camera and the trailing debris.
    for (let i = -13; i <= 13; i++) {
      const x = i * 0.283
      const twist = Math.sin(23 * i + 7 * sign)
      const force = (1 - Math.abs(x) * 0.19) * (0.57 + 0.43 * Math.sin(17 * i + sign))
      const hinge = group(deck, x, y, glassZ(x) - 0.046, -0.052 * x)
      hinge.rotation.order = 'YXZ'
      hinge.rotation.x = sign * force * 1.52
      hinge.rotation.z = twist * 0.45 * force
      const length = 0.18 + 0.35 * force
      box(hinge, i % 4 ? dark : edge, 0.23, 0.087, length, 0, 0, -length / 2)
      box(hinge, force > 0.6 ? hot : edge, 0.175, 0.034, 0.05, 0, sign * 0.038, -length)
    }
  }
  for (const s of [-1, 1]) {
    const post = group(deck, s * half, windshield.y, glassZ(half), -s * turn)
    box(post, dark, 0.27, 2.75, 0.51, 0, 0, 0.12)
    box(post, edge, 0.092, 2.62, 0.06, 0, 0, -0.146)
    for (let k = 0; k < 3; k++) box(post, black, 0.275, 0.072, 0.55, 0, k - 1, 0.12)
    for (let i = 0; i < 11; i++) {
      const angle = s * (turn + 0.23 + i * 0.176)
      const frame = group(
        deck,
        Math.sin(angle) * (radius + 0.78),
        1.59,
        -Math.cos(angle) * (radius + 0.78),
        -angle,
      )
      frame.rotation.order = 'YXZ'
      frame.rotation.x = 0.46
      box(frame, dark, 1.08, 0.45, 0.07)
      for (let j = -1; j <= 1; j++)
        box(frame, (i + j) % 4 ? strip : black, 0.26, 0.28, 0.035, j * 0.32, 0, -0.04)
      box(frame, edge, 0.82, 0.035, 0.045, 0, -0.265, 0)
    }
  }
  const pane = course(
    deck,
    black,
    [
      [sill, radius],
      [lintel, radius],
    ],
    true,
    false,
  )
  pane.name = intact ? 'Observation glass' : 'Blown windshield'
  pane.userData.dynamic = true
  if (intact) {
    batch(deck)
    deck.scale.y = shellHeight
    return { deck, pane }
  }
  // Keep the far wall in shadow. Detailed wreckage at the sill and two
  // ruptured desks catch the last orange light as the ship recedes.
  box(deck, black, 10, 3.35, 0.25, 0, 1.6, 0.19)
  box(deck, black, 10, 0.16, 6.5, 0, 0.03, -3.05)
  for (const s of [-1, 1]) {
    box(deck, dark, 0.27, 3.38, 5.8, s * 4.78, 1.58, -2.72)
    box(deck, dark, 1.96, 0.25, 1.14, s, 1.03, helmZ * span).rotation.x = -0.2
    box(deck, black, 0.36, 1.05, 0.32, s, 0.57, helmZ * span)
    box(deck, black, 1.17, 1.26, 0.29, s, 1.18, -0.6)
    for (let i = 0; i < 15; i++) {
      const x = s * (0.33 + i * 0.119)
      const rise = 0.53 + 0.36 * Math.sin(17 * i)
      const z = -2.04 + 0.22 * Math.cos(38 * i)
      box(deck, i % 3 ? dark : edge, 0.085, rise, 0.11, x, 1.21, z).rotation.z = 0.83 * Math.sin(i * 7)
      if (i % 4 !== 0)
        box(
          deck,
          hot,
          0.037 + 0.038 * Math.cos(i * 7) ** 2,
          0.03,
          0.21,
          x,
          1.14 + 0.15 * Math.sin(i * 3.51 + s),
          z - 0.22,
        ).rotation.z = rise
    }
    for (let i = 0; i < 5; i++) {
      const x = s * (0.63 + Math.sin(i * 5) * 0.16 + i * 0.68),
        z = glassZ(x)
      // Trim the central pair clear of the ejection path on either side.
      const fall = i === 0 ? 0.36 : 0.27 + 0.72 * (0.5 + 0.5 * Math.sin(i * 4.9 + s))
      pipe(
        deck,
        i % 2 ? dark : edge,
        [
          [x, 3.1, z + 0.16],
          [x - 0.05, 2.9, z - 0.19],
          [x + s * 0.17, 3 - fall, z - 0.34],
        ],
        0.035,
        false,
        5,
        7,
      )
      box(deck, i % 2 ? edge : hot, 0.074, 0.091, 0.055, x + s * 0.17, 3 - fall, z - 0.34)
    }
  }
  batch(deck)
  // Keep fracture coordinates in cabin metres and fit the exterior elevation.
  deck.scale.y = shellHeight
  return { deck, pane }
}
