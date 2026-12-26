// The livery is drawn from scratch at print resolution. The changes in white
// between adjacent curved plates control the highlights in the hull shader.
import { texture, tau } from '../src/parts.js'
let seed = 71
const rand = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296
// A walk can precede or follow a battle. Keep its paint independent of
// the order in which the other two views first generate their textures.
export function* walkMaps() {
  let cursor = 71
  function paint(make) {
    const saved = seed
    seed = cursor
    try {
      return make()
    } finally {
      cursor = seed
      seed = saved
    }
  }
  const top = paint(() => shellMap(true, 2048))
  yield
  const body = paint(() => skinMap('drive', 0.25))
  yield
  const drive = paint(() => skinMap('engine', 0.5))
  return { top, body, drive }
}
const silver = (u = 0) => {
  const l = Math.floor(194 + rand() * 46 + u)
  return 'rgb(' + l + ',' + (l + 1) + ',' + (l + 2) + ')'
}
function registration(c, s, x, y, size, tracking, arc = 0) {
  c.save()
  c.translate(x, y)
  c.font = '900 ' + size + 'px "Liberation Sans", Arial'
  c.textAlign = 'center'
  c.textBaseline = 'middle'
  for (let i = 0; i < s.length; i++) {
    c.save()
    const p = (i - (s.length - 1) * 0.5) * tracking
    if (arc) {
      c.translate(0, -arc)
      c.rotate(-p / arc)
      c.translate(0, arc)
    } else c.translate(p, 0)
    c.scale(1.22, 1)
    c.lineJoin = 'round'
    for (const [w, color] of [
      [0.148, '#f5f6f5'],
      [0.107, '#a72927'],
      [0.049, '#e3e4e8'],
    ]) {
      c.strokeStyle = color
      c.lineWidth = w * size
      c.strokeText(s[i], 0, 0)
    }
    c.fillStyle = '#12151c'
    c.fillText(s[i], 0, 0)
    c.restore()
  }
  c.restore()
}
function rect(c, color, x, y, w, h) {
  c.fillStyle = color
  c.fillRect(x, y, w, h)
}
export function shellMap(top, size = top ? 4096 : 3584) {
  return texture(size, size, (c, w) => {
    c.translate(w / 2, w / 2)
    c.scale(w / 55, w / 55)
    rect(c, '#d3d5d4', -28, -28, 56, 56)
    // Paired stepped shapes alternate across the radial panel joints.
    for (let r = 0.8, j = 0; r < 27.32; r += 0.427, j++) {
      let n = r < 5 ? 48 : r < 11 ? 96 : r < 18 ? 144 : 224,
        da = tau / n
      for (let i = 0; i < n; i++) {
        const k = i % 4 === j % 4 ? 7 : 0
        c.beginPath()
        c.arc(0, 0, r + 0.44, 0, da + 0.0006)
        c.arc(0, 0, r, da + 0.0006, 0, true)
        c.fillStyle = silver(k)
        c.fill()
        for (let t = 0; t < 3; t++) {
          const offset = t * 0.107
          const direction = (i + j) % 2
          c.fillStyle = silver()
          c.beginPath()
          c.arc(0, 0, r + 0.109 + offset, direction * da * 0.55, (direction * 0.55 + 0.42) * da)
          c.arc(0, 0, r + offset, (direction * 0.55 + 0.42) * da, direction * da * 0.55, true)
          c.fill()
        }
        if (i % 3 === 0) rect(c, '#9c9d9f85', r, 0, 0.429, 0.008)
        c.rotate(da)
      }
      c.strokeStyle = j % 5 === 0 ? '#70768199' : '#66677244'
      c.lineWidth = j % 5 === 0 ? 0.018 : 0.01
      c.beginPath()
      c.arc(0, 0, r, 0, tau)
      c.stroke()
    }
    for (const [r, b, col] of [
      [7, 0.05, '#737880'],
      [10.3, 0.083, '#8b8c92'],
      [12.75, 0.038, '#696975'],
      [17.6, 0.035, '#717882'],
      [20.99, 0.048, '#91969a'],
      [23.35, 2.5, '#dbc89b35'],
      [24.66, 0.048, '#9b9785'],
      [26.5, 0.24, '#808597'],
      [26.67, 0.065, '#e5e9e7'],
      [26.9, 0.13, '#525567'],
    ]) {
      c.beginPath()
      c.arc(0, 0, r, 0, tau)
      c.lineWidth = b
      c.strokeStyle = col
      c.stroke()
    }
    for (let j = 0; j < 176; j++) {
      c.rotate(tau / 176)
      if (j % 11 === 0) {
        rect(c, '#68697c96', -0.018, 4, 0.036, 23)
        rect(c, '#ffffff66', 0.022, 4, 0.039, 23)
      }
      if (j % 11 === 5) {
        rect(c, '#786f63', -0.394, 21.817, 0.788, 0.815)
        rect(c, '#e7e7e9', -0.343, 21.87, 0.686, 0.71)
        rect(c, '#e1c379', -0.267, 22.556, 0.534, 0.05)
      }
      if (j % 22 === 10) {
        rect(c, '#838895', -0.62, 26.1, 1.24, 0.7)
        rect(c, '#eaad43', -0.509, 26.18, 1.018, 0.5)
        rect(c, '#464245', -0.294, 26.18, 0.588, 0.5)
      }
      if (j % 4 == 0) {
        for (let i = 0; i < 8; i++) rect(c, '#626269', -0.131 + i * 0.044, 25.1, 0.022, 0.09)
        rect(c, '#9b9c9a', -0.13, 25.27, 0.323, 0.03)
      }
      if ((j + 1) % 44 === 0) {
        rect(c, '#b4b2a6', -0.92, 11.81, 1.84, 0.87)
        for (const q of [-0.43, 0.43]) {
          c.beginPath()
          c.arc(q, 12.19, 0.21, 0, tau)
          c.fillStyle = '#711c23'
          c.fill()
          c.beginPath()
          c.arc(q, 12.19, 0.13, 0, tau)
          c.fillStyle = '#8f8072'
          c.fill()
        }
      }
    }
    radialDetail(c, top)
    if (top) {
      registration(c, 'NCC-1701', 0, 16.765, 3.58, 3.04, 16.765)
      registration(c, 'U.S.S. ENTERPRISE', 0, 10.899, 0.808, 0.732)
    } else {
      for (const side of [-1, 1]) {
        c.save()
        c.rotate(side * 1.02)
        registration(c, 'NCC-1701', 0, 17.9, 1.58, 1.43, 17.9)
        c.restore()
      }
    }
    c.save()
    for (let a of [-1, 1]) {
      c.save()
      c.rotate(Math.PI + 0.78 * a)
      rect(c, '#838592', -0.27, 15.5, 0.54, 4.029)
      rect(c, '#636b7a', -1.2, 19.5, 2.4, 0.57)
      rect(c, '#b3b6bf', -0.2, 15.5, 0.4, 4.072)
      rect(c, '#9e9e9b', -1.13, 19.51, 2.26, 0.494)
      c.restore()
    }
    c.restore()
  })
}
export function skinMap(type = 'blank', scale = 1) {
  return texture(3072 * scale, 1536 * scale, (c) => {
    const w = 3072,
      h = 1536
    c.scale(scale, scale)
    rect(c, '#d7d8d8', 0, 0, w, h)
    for (let j = 0; j < 80; j++)
      for (let i = 0; i < 112; i++) {
        const x = (i * w) / 112,
          y = (j * h) / 80,
          b = w / 112,
          a = h / 80
        rect(c, silver(), x, y, b + 1, a + 1)
        rect(c, silver(), x, y, b * 0.38, a * 0.36)
        rect(c, silver(), x + b * 0.36, y + a * 0.33, b * 0.64, a * 0.34)
        rect(c, silver(), x + b * 0.5, y, b * 0.3, a * 0.72)
        if (i % 5 === 1) rect(c, '#a5a7ac', x, y, 1.36, a)
        if (j % 8 === 1) rect(c, '#868c965c', x, y, b, 0.9)
        if (rand() < 0.17) rect(c, '#9299a3', x, y, 5, 0.77)
      }
    for (let i = 0; i < 28; i++) {
      rect(c, '#9196a2', (w * i) / 28, 0, 1.9, h)
      rect(c, '#ffffff80', (w * i) / 28 + 2, 0, 2.4, h)
      for (let j = 0; j < 32; j++) {
        if (rand() < 0.62) continue
        rect(c, '#778295', (w * i) / 28 + 6, j * 48 + 2, 1, 5)
        rect(c, '#778295', (w * i) / 28 + 8, j * 48 + 2, 1, 5)
      }
    }
    for (const side of [-1, 1]) {
      c.save()
      c.translate(0, side === -1 ? h * 0.25 : h * 0.75)
      if (side < 0) {
        c.translate(w, 0)
        c.scale(-1, 1)
      } else c.scale(1, -1)
      if (type === 'engine') {
        c.save()
        if (side < 0) {
          c.translate(w, 0)
          c.scale(-1, 1)
        }
        engineDetail(c)
        c.restore()
        rect(c, '#575e69', 154, 82, 2712, 27)
        rect(c, '#aa2620', 155, 108, 2711, 6)
        rect(c, '#951c15', 155, 119, 2711, 3)
        registration(c, 'NCC-1701', side === 1 ? 1663 : 1409, -20, 65, 55)
        for (let i = 0; i < 3; i++) {
          rect(c, '#7c8086', side === 1 ? 612 : 2018, -63 + 23 * i, 442, 21)
          rect(c, '#a6b1b5', side === 1 ? 617 : 2023, -60 + 23 * i, 432, 15)
        }
      }
      if (type === 'drive') {
        const x = side === 1 ? 1018 : 2054
        rect(c, '#9f2220', x - 506, -55, 1010, 13)
        rect(c, '#992120', x - 506, -61, 1010, 2)
        rect(c, '#992120', x - 506, -38, 1010, 2)
        c.fillStyle = '#c3c8ce'
        c.beginPath()
        c.arc(x + 385, -46, 58, 0, tau)
        c.fill()
        c.strokeStyle = '#992120'
        c.lineWidth = 5
        c.stroke()
        registration(c, 'UNITED FEDERATION OF PLANETS', x - 113, -19, 14, 15)
        c.fillStyle = '#b22e1f'
        c.beginPath()
        c.moveTo(x + 347, -65)
        c.lineTo(x + 430, -46)
        c.lineTo(x + 347, -27)
        c.lineTo(x + 379, -46)
        c.fill()
      }
      c.restore()
    }
    if (type === 'drive') {
      c.save()
      c.translate(398, h * 0.5)
      c.rotate(-Math.PI * 0.5)
      registration(c, 'NCC-1701', 0, 0, 92, 72)
      c.restore()
    }
  })
}
// Airlocks, stepped plating, seams, spine access covers and illuminated
// windows are spaced by azimuth so that the courses follow the saucer.
function radialDetail(c, top) {
  c.save()
  for (let i = 0; i < 72; i++) {
    c.rotate(tau / 72)
    const a = ((i + 1) * tau) / 72
    const forward = Math.cos(a) > 0.55
    // Long panel breaks separate the doubler plates beneath the finish.
    for (const [r, span] of [
      [10.48, 2.04],
      [13.07, 4.36],
      [17.86, 2.89],
      [21.21, 3.34],
      [24.84, 1.44],
    ]) {
      if (i % 3 !== 1 && rand() > 0.31) continue
      if (r < 19 && forward && top) continue
      rect(c, '#626b7a8c', -0.033, r, 0.044, span)
      rect(c, '#ffffffbe', 0.011, r, 0.042, span)
      for (let j = 0; j < 6; j++) {
        const m = rand()
        const y = r + span * rand()
        rect(c, '#667687ac', 0.11 + m * 0.081, y, 0.041 + rand() * 0.093, 0.025)
        rect(c, '#4d50608c', -0.09, y, 0.031, 0.042)
      }
    }
    if (i % 2 === 1) {
      for (const r of [13.12, 20.45, 25.56]) {
        if (forward && top && r < 19) continue
        const width = r === 13.12 ? 0.64 : 1.17
        rect(c, '#9fa2a8', -width / 2 - 0.035, r - 0.029, width + 0.07, 0.28)
        rect(c, '#edf0f2', -width / 2, r, width, 0.21)
        for (let j = 0; j < 8; j++) {
          const x = width * (j / 8 - 0.48)
          rect(c, '#737a88', x, r + 0.038, 0.081, 0.125)
          rect(c, j % 3 ? '#222c38' : '#aba9a0', x, r + 0.042, 0.052, 0.096)
        }
      }
    }
    if (i % 6 === 2) {
      const y = 22.83
      rect(c, '#535967', -0.65, y - 0.26, 1.3, 0.52)
      rect(c, '#8b919a', -0.55, y - 0.215, 1.1, 0.43)
      rect(c, '#252838', -0.424, y - 0.128, 0.848, 0.256)
      rect(c, '#dfc37e', -0.375, y - 0.068, 0.75, 0.119)
      for (const s of [-1, 1]) {
        rect(c, '#6e492a', s * 0.792 - 0.023, y - 0.24, 0.055, 0.48)
        rect(c, '#bf4945', s * 0.943 - 0.036, y - 0.042, 0.081, 0.084)
      }
    }
    if ((i + 1) % 3 === 0 && !(forward && top)) {
      const r = top ? 8.12 : 9.62
      for (let j = -4; j <= 4; j++) {
        rect(c, '#6b717a', j * 0.18 - 0.059, r - 0.069, 0.118, 0.237)
        rect(c, '#242f3c', j * 0.18 - 0.04, r - 0.05, 0.08, 0.18)
      }
      rect(c, '#edf0ef', -0.478, r + 0.258, 0.956, 0.041)
    }
    for (let j = 0; j < 3; j++) {
      const y = 25.14 + 0.26 * j
      rect(c, '#929696', 0.37 + j * 0.08, y, 0.362, 0.035)
      rect(c, '#ceaf76', 0.361 + j * 0.08, y + 0.06, 0.193, 0.032)
    }
  }
  c.restore()
}

function engineDetail(c) {
  // Artwork is in a longitudinal / azimuthal unwrap of the inlet.
  for (let j = -15; j <= 15; j++) {
    const y = j * 22.5
    const id = Math.abs(j)
    const x = 8 + (id % 3) * 6
    rect(c, '#6d7781', x, y, 129, 1.1)
    rect(c, '#fafafa', x, y + 1.2, 128, 1.6)
    rect(c, '#969593', x + 10, y + 5, 8, 1.2)
    for (let i = 0; i < 4; i++) rect(c, '#646472', x + 6 + i * 3, y + 10, 1.3, 3)
    if (id % 3 === 1) {
      rect(c, '#4e5c6b', 48, y + 3, 36, 16)
      rect(c, '#bbc1c7', 50, y + 4, 32, 14)
      rect(c, '#525661', 57, y + 6, 18, 9)
      for (let i = 0; i < 6; i++) rect(c, '#b5bdc3', 58 + 3 * i, y + 6, 1.4, 8)
      rect(c, '#87302c', 89, y + 8, 12, 2)
      rect(c, '#262938', 89, y + 12, 7, 1)
    }
    if (id % 4 === 0) {
      rect(c, '#aaa69a', 149, y, 105, 19)
      rect(c, '#d3d6d9', 151, y + 1, 101, 16)
      for (let i = 0; i < 4; i++) rect(c, '#545961', 159 + 14 * i, y + 5, 10, 5)
    }
    if (id % 4 === 1) {
      rect(c, '#7b818b', 302, y, 141, 1)
      rect(c, '#74232a', 300, y + 4, 14, 3)
      for (let i = 0; i < 9; i++) rect(c, '#57555e', 418 + i * 2.5, y + 6, 1.3, 4)
    }
  }
  for (const y of [-51, 48]) {
    rect(c, '#838793', 219, y, 343, 1.8)
    rect(c, '#ffffff', 219, y + 2, 340, 2.2)
  }
  rect(c, '#ae2526', 266, -15, 166, 3)
  rect(c, '#9b2424', 266, -8, 166, 1.5)
  rect(c, '#828894', 453, -5, 128, 24)
  rect(c, '#cdcfcc', 454, -4, 126, 21)
  for (let k = 0; k < 7; k++) rect(c, '#49515e', 465 + 15 * k, 0, 7, 9)
  rect(c, '#616a71', 0, -385, 5, 770)
  for (let i = 0; i < 22; i++) {
    const x = 726 + i * 85
    rect(c, '#8b9198', x, 134, 46, 19)
    rect(c, '#c3c3bc', x + 1.5, 136, 42, 15)
    rect(c, '#393c46', x + 6, 142, 34, 4)
  }
}
