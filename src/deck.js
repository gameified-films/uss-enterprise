import { span } from './layout.js'
import * as T from 'three'
import {
  pi,
  tau,
  deg,
  metal,
  lit,
  pearl,
  gray,
  rim,
  steel,
  chrome,
  graphite,
  rubber,
  milk,
  neon,
  blue,
  group,
  box,
  cyl,
  sector,
  horizontal,
  texture,
  glow,
  shade,
  batch,
} from './parts.js'

// Floor levels are also read by the walk controller.
export const level = { lower: 0, helm: 0.15, command: 0.32, ring: 0.32 }
export { helmZ } from './layout.js'
export const commandZ = 1.1
const steps = [
  { r: 3.55, y: 0.15, a: 52, b: 117 },
  { r: 3.89, y: 0.32, a: 39.6, b: 130 },
]
const trim = metal(0xb1aaa0, 0.27, 0.64)
const under = metal(0x4b2023, 0.36, 0.28)
const frost = lit(0xebfcff, 1.04)
function ground() {
  let seed = 219
  const rnd = () => ((seed = Math.imul(seed, 1664525) + 1013904223) | 0) / 4294967296 + 0.5
  const tex = texture(512, 512, (c, w, h) => {
    const p = c.createImageData(w, h)
    for (let i = 0; i < p.data.length; i += 4) {
      const k = (rnd() + rnd() + rnd() - 1.5) * 8
      p.data.set([120 + k, 44 + k * 0.8, 40 + k * 0.92, 255], i)
    }
    c.putImageData(p, 0, 0)
    for (let i = 0; i < 400; i++) {
      const x = rnd() * w,
        y = rnd() * h
      c.fillStyle = rnd() > 0.45 ? '#1e081009' : '#fcc59709'
      c.fillRect(x, y, rnd() * 1.5, rnd() * 9)
    }
  })
  tex.wrapS = tex.wrapT = T.RepeatWrapping
  tex.repeat.set(0.65, 0.65)
  return new T.MeshStandardMaterial({
    name: 'Deck surface',
    map: tex,
    roughness: 0.211,
    metalness: 0.23,
    bumpMap: tex,
    bumpScale: 0.004,
  })
}
// The raised gallery is continuous behind the command seat, with recessed steps on either beam.
export function deckY(x, z) {
  x /= span
  z /= span
  const a = Math.atan2(Math.abs(x), -z) / deg
  const r = Math.hypot(x, z)
  if (z > 1.02 || (Math.abs(x) < 2.61 && z >= 0.018 + 0.06 * x * x)) return level.command
  for (let i = steps.length - 1; i >= 0; i--) {
    const s = steps[i]
    if (r >= s.r && a >= s.a && a <= s.b) return s.y
  }
  if (Math.hypot(x, z - 0.35) < 2.26 && z < 0.35 - 0.09 * Math.abs(x)) return level.helm
  return 0
}

function inlay(g, a, b, r1, r2, y, mat = frost) {
  sector(g, rim, r1, r2, a, b, y + 0.008, 0.012)
  sector(g, graphite, r1 + 0.042, r2 - 0.042, a + 0.012, b - 0.012, y + 0.011, 0.004)
  sector(g, mat, r1 + 0.055, r2 - 0.055, a + 0.015, b - 0.015, y + 0.014, 0.005)
  const center = (a + b) / 2,
    r = (r1 + r2) / 2
  const h = group(g, r * Math.sin(center), y + 0.015, -r * Math.cos(center), -center)
  for (let i = 0; i < 8; i++) {
    box(
      h,
      i === 1 ? lit(0xa82c2c) : rim,
      0.009,
      0.002,
      0.012 + (i % 3) * 0.008,
      (i - 3.5) * 0.016,
      0,
      -(r2 - r1) * 0.5 + 0.1,
    )
  }
  glow(h, 0, 0.002, 0, (b - a) * r * 1.64, (r2 - r1) * 1.8, 0x9ad9ff, 0.2).rotation.x = -pi / 2
}
function radialStep(g, ri, ro, a, b, y, h, mat) {
  sector(g, under, ri + 0.08, ro, a, b, y - 0.045, h - 0.046)
  sector(g, rubber, ri + 0.032, ri + 0.085, a, b, y - 0.032, 0.075)
  sector(g, blue, ri + 0.029, ri + 0.041, a, b, y - 0.081, 0.023)
  sector(g, neon, ri + 0.026, ri + 0.032, a, b, y - 0.084, 0.008)
  sector(g, trim, ri, ro, a, b, y, 0.054)
  if (ro - ri > 0.18) sector(g, mat, ri + 0.145, ro - 0.01, a + 0.023, b - 0.023, y + 0.002, 0.004)
  for (let t = a + 0.008; t < b; t += 0.03) {
    const strip = group(g, ri * Math.sin(t), y - 0.028, -ri * Math.cos(t), -t)
    box(strip, rim, 0.006, 0.037, 0.003)
    box(strip, neon, 0.013, 0.017, 0.005, 0, -0.061, -0.028)
  }
}
function commandFloor(g, red) {
  const y = level.command
  // Elliptical sweep extending under the rear row of stations
  const outline = (inset) => {
    const s = new T.Shape()
    s.moveTo(0, -0.015 - inset)
    for (const sign of [1, -1]) {
      const x = 2.61 - inset
      if (sign === 1) {
        s.quadraticCurveTo(1.84, -0.03 - inset, x - 0.14, -0.43 - inset)
        s.quadraticCurveTo(x, -0.5 - inset, x, -0.8 - inset)
        s.quadraticCurveTo(x, -1.02 - inset, x + 0.36, -1.02 - inset)
        s.lineTo(5.6, -1.02 - inset)
        s.lineTo(5.6, -6.9)
        s.lineTo(-5.6, -6.9)
      } else {
        s.lineTo(-5.6, -1.02 - inset)
        s.lineTo(-x - 0.36, -1.02 - inset)
        s.quadraticCurveTo(-x, -1.02 - inset, -x, -0.8 - inset)
        s.quadraticCurveTo(-x, -0.5 - inset, -x + 0.14, -0.43 - inset)
        s.quadraticCurveTo(-1.84, -0.03 - inset, 0, -0.015 - inset)
      }
    }
    s.closePath()
    return s
  }
  horizontal(g, under, outline(0.06), y - 0.042, y - 0.045)
  horizontal(g, blue, outline(0.035), y - 0.079, 0.022)
  horizontal(g, neon, outline(0.03), y - 0.083, 0.01)
  horizontal(g, trim, outline(0), y, 0.065, 0.006)
  horizontal(g, red, outline(0.095), y + 0.009, 0.004)
  const pan = group(g, 0, y + 0.012, 0.095)
  // Translucent light tiles installed under the captain's chair.
  for (const side of [-1, 1]) {
    for (const [i, x0, x1] of [
      [0, 0.012, 0.74],
      [1, 0.765, 1.46],
      [2, 1.485, 2.28],
    ]) {
      const panel = (m, inset, top) => {
        const w0 = x0 + inset,
          w1 = x1 - inset
        const s = new T.Shape()
        const row = (x) => 0.045 + x * x * 0.054 + inset
        const rear = (x) => 1.97 - x * x * 0.083 - inset
        s.moveTo(side * w0, -row(w0))
        s.lineTo(side * w1, -row(w1))
        s.lineTo(side * w1, -rear(w1))
        s.lineTo(side * w0, -rear(w0))
        s.closePath()
        horizontal(pan, m, s, top, 0.004)
      }
      panel(trim, 0, 0.003)
      panel(rim, 0.035, 0.006)
      panel(milk, 0.042, 0.009)
      if (i === 0) box(pan, rim, 0.667, 0.003, 0.008, side * 0.37, 0.01, 1.13)
    }
    box(pan, rim, 0.11, 0.017, 2.3, side * 1.88, 0.008, 2.13, 0.005)
    box(pan, graphite, 0.09, 0.016, 2.2, side * 1.88, 0.011, 2.13, 0.005)
    box(pan, trim, 0.08, 0.018, 2.195, side * 1.88, 0.012, 2.13, 0.005)
  }
  glow(pan, 0, 0.02, 0.88, 6.6, 4.2, 0xc7ecff, 0.24).rotation.x = -pi / 2
  // Curved lacquered handrail. Twin stanchions meet a brushed steel shoe.
  const rail = group(g, 0, y + 0.018, 0.04)
  const path = [
    [-1.65, 1, 1.91],
    [-1.38, 1, 1.98],
    [-0.86, 1, 2.06],
    [0, 1, 2.117],
    [0.86, 1, 2.06],
    [1.38, 1, 1.98],
    [1.65, 1, 1.91],
  ]
  const railSkin = (m, w, h, yy) => {
    const s = new T.Shape()
    const p = path.map(([x, , z]) => new T.Vector2(x, -z + w / 2))
    s.moveTo(p[0].x, p[0].y)
    s.splineThru(p.slice(1))
    const back = path.map(([x, , z]) => new T.Vector2(x, -z - w / 2)).reverse()
    s.lineTo(back[0].x, back[0].y)
    s.splineThru(back.slice(1))
    s.closePath()
    horizontal(rail, m, s, yy, h, 0.007)
  }
  railSkin(pearl, 0.138, 0.075, 1.006)
  railSkin(steel, 0.149, 0.016, 1.015)
  railSkin(metal(0x51251e, 0.19, 0.19), 0.15, 0.035, 1.05)
  for (const s of [-1, 1]) {
    const stem = group(rail, s * 1.594, 0, 1.93, s * 0.174)
    box(stem, pearl, 0.054, 0.92, 0.104, 0, 0.47, 0, 0.021)
    box(stem, steel, 0.027, 0.93, 0.109, 0, 0.47, 0, 0.01)
    box(stem, steel, 0.088, 0.17, 0.16, 0, 0.075, 0, 0.022)
    box(stem, chrome, 0.126, 0.022, 0.21, 0, 0.018, 0, 0.01)
    shade(stem, 0, 0.007, 0, 0.34, 0.53)
  }
}

export function buildDeck(parent) {
  const g = group(parent),
    red = ground()
  // A continuous base slab closes the envelope below every step.
  sector(g, red, 0, 7.5, 0, tau, 0, 0.11)
  for (let i = 0; i < 6; i++) {
    const a = (i - 3) * 13.6 * deg
    inlay(g, a + 0.013, a + 13.6 * deg - 0.013, 2.61, 3.72, 0)
  }
  for (const side of [-1, 1]) {
    const foot = group(g, side * 1.6, 0, -4.4)
    cyl(foot, rim, 0.48, 0.49, 0.016, 0, 0.003, 0, 72)
    for (let i = 0; i < 4; i++)
      sector(foot, milk, 0.012, 0.422, (i * pi) / 2 + 0.03, ((i + 1) * pi) / 2 - 0.03, 0.014)
    box(foot, gray, 0.025, 0.008, 0.86, 0, 0.014, 0)
    box(foot, gray, 0.86, 0.008, 0.025, 0, 0.014, 0)
    glow(foot, 0, 0.025, 0, 1.5, 1.65, 0xc5ecff, 0.14).rotation.x = -pi / 2
    for (const { r, y, a, b } of steps) {
      const [ai, bi] = side > 0 ? [a, b] : [-b, -a]
      radialStep(g, r, y > 0.2 ? 6.98 : 3.99, ai * deg, bi * deg, y, 0.15, red)
    }
    for (const angle of [43, 48, 52, 59, 65, 74, 83, 94, 104]) {
      const s = angle * deg * side,
        rad = angle < 52 ? 3.84 : 3.5
      const light = group(g, rad * Math.sin(s), 0.004, -rad * Math.cos(s), -s)
      glow(light, 0, 0, 0, 1.38, 0.46, 0x236fff, 0.45).rotation.x = -pi / 2
    }
  }
  const h = level.helm
  const deck = group(g, 0, 0, 0.35)
  const a = -1.48,
    b = 1.48
  sector(deck, under, 0, 2.201, a, b, h - 0.044, h - 0.044)
  sector(deck, blue, 2.198, 2.208, a, b, 0.056, 0.029)
  sector(deck, neon, 2.207, 2.21, a, b, 0.047, 0.007)
  sector(deck, trim, 0, 2.26, a, b, h, 0.066)
  sector(deck, red, 0, 2.116, a, b, h + 0.003, 0.004)
  for (let i = a + 0.003; i < b; i += 0.012) {
    const rib = group(deck, 2.26 * Math.sin(i), h - 0.032, -2.26 * Math.cos(i), -i)
    box(rib, rim, 0.007, 0.047, 0.004)
    if (Math.sin(171 * i) > 0.3) box(rib, neon, 0.011, 0.013, 0.004, 0, -0.069, 0.05)
  }
  for (let t = a; t < b; t += 0.17) {
    const l = group(deck, 2.32 * Math.sin(t), 0.003, -2.32 * Math.cos(t), -t)
    glow(l, 0, 0, 0, 1, 0.42, 0x317bf5, 0.44).rotation.x = -pi / 2
  }
  box(deck, gray, 0.101, 0.005, 1.84, 0, h + 0.005, -0.97)
  commandFloor(g, red)
  batch(g)
  return g
}
