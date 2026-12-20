import contours from './contours.json' with { type: 'json' }

// Analysis / resynthesis. Each row holds 27 log band energies, sampled every
// 6–15 ms. Only the strongest moving resonances have a pitch track. The
// excitation, phase and reflections are new. There is no original waveform.
const rate = 32000
const tau = Math.PI * 2
const cache = new WeakMap()
const codes = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_'
const amplitude = Float32Array.from(codes, (_, i) => (i === 0 ? 0 : 10 ** (((i - 59) * 1.07) / 20)))

// One native layer per constituent. Layers are shared between instruments
// in memory, but combined at different speeds and with different delays.
const paths = {
  battery: ['bow', 'wing', 'port', 'coil', 'glide', 'return', 'release', 'overtone'],
  breech: ['metal', 'locks', 'breath'],
  tube: ['shock', 'bolt', 'needles'],
  ion: ['wind', 'resonance'],
  vent: ['wind', 'plume', 'breath'],
  tail: ['keel'],
  collapse: ['clatter', 'metal', 'buckle'],
  growl: ['motor'],
  flux: ['wave', 'wind', 'shriek'],
  energize: ['brace'],
  plasma: ['plume', 'sweep', 'flank'],
  pass: ['pass', 'whip', 'graze'],
  cell: ['dart', 'cut', 'bolt'],
  shear: ['crack', 'breach', 'shock'],
  crush: ['boom', 'blast', 'buckle'],
  splinter: ['tearing', 'metal', 'locks'],
  conduit: ['surge', 'buckle', 'boom'],
  arc: ['arc', 'needles', 'breath'],
  field: ['plume', 'fall', 'resonance'],
  turbine: ['drive', 'surge', 'swell'],
  shroud: ['fall', 'graze'],
  compressor: ['needles', 'dart', 'cut'],
  klaxon: ['swell'],
  switch: ['relay', 'locks'],
  piston: ['thump'],
  charge: ['kick', 'kick2', 'kick3'],
}
function bankFor(ctx) {
  let bank = cache.get(ctx)
  if (!bank) cache.set(ctx, (bank = new Map()))
  return bank
}
export const phaserTakes = paths.battery.length
export function sample(ctx, name, version = 0) {
  const bank = bankFor(ctx)
  const keys = paths[name]
  const key = keys[version % keys.length]
  if (!bank.has(key)) bank.set(key, render(ctx, key))
  return bank.get(key)
}
function render(ctx, name) {
  const { step, levels, partials } = contours.layers[name]
  const hop = (rate * step) / 1000
  const frames = levels.length
  const length = frames * hop
  const buffer = ctx.createBuffer(1, length, rate)
  const out = buffer.getChannelData(0)
  const bands = contours.edges
  const center = new Float32Array(frames)
  const pulse = paths.battery.includes(name)
  let seed = 79231
  for (const letter of name) seed = (Math.imul(seed, 31) + letter.charCodeAt(0)) >>> 0
  // Complex, damped resonators with a noise drive. Normalize the power at
  // each bandwidth so high partials don't overpower pressure or motor tones.
  for (let b = 0; b < bands.length - 1; b++) {
    const lo = bands[b],
      hi = bands[b + 1],
      mid = (lo + hi) / 2
    const pole = Math.exp((-Math.PI * (hi - lo) * (pulse ? 0.36 : 0.67)) / rate)
    const a = 2 * pole * Math.cos((tau * mid) / rate)
    const square = pole * pole
    const drive = Math.sqrt(6 * (1 - square)) * Math.sin((tau * mid) / rate)
    let previous = 0,
      current = 0,
      level = 0
    // Interpolate power changes to avoid a tick on frame boundaries.
    for (let i = 0; i < frames; i++) center[i] = amplitude[codes.indexOf(levels[i][b])]
    if (!center.some((x) => x > 0)) continue
    level = center[0]
    for (let i = 0, j = 0; i < frames; i++) {
      const slope = (center[Math.min(frames - 1, i + 1)] - level) / hop
      for (let end = j + hop; j < end; j++) {
        seed = (Math.imul(1664525, seed) + 1013904223) >>> 0
        const value = a * current - square * previous + (seed / 2147483648 - 1) * drive
        previous = current
        current = value
        out[j] += current * level
        level += slope
      }
    }
  }
  // Preserve a burst's pitch reversals. Match neighbouring peaks before
  // interpolating, and fade out instead of gliding across unrelated peaks.
  const tone = pulse ? 3.41 : paths.flux.includes(name) ? 2.11 : 1.35
  const voices = Array.from({ length: 4 }, () => ({ freq: 0, gain: 0, angle: 0 }))
  for (let i = 0; i < frames; i++) {
    const peaks = partials[i]
    for (const v of voices) v.next = 0
    for (let j = 0; j < peaks.length; j += 2) {
      const f = peaks[j],
        g = 10 ** (peaks[j + 1] / 20)
      let match = voices.find((v) => !v.gain && !v.next)
      let distance = 0.24
      for (const v of voices) {
        const d = Math.abs(f / v.freq - 1)
        if (!v.next && v.gain && d < distance) {
          match = v
          distance = d
        }
      }
      if (!match) continue
      if (!match.gain) match.freq = f
      match.goal = f
      match.next = g
    }
    for (const v of voices) {
      if (!(v.next || v.gain)) continue
      const df = (v.goal - v.freq) / hop,
        dg = (v.next - v.gain) / hop
      for (let j = i * hop, end = j + hop; j < end; j++) {
        v.angle += (tau * v.freq) / rate
        out[j] += tone * Math.sin(v.angle) * v.gain
        v.gain += dg
        v.freq += df
      }
      v.gain = v.next
    }
  }
  let peak = 0,
    smoothed = 0
  const tail = Math.min(length * 0.23, rate * 0.126)
  for (let i = 0; i < length; i++) {
    out[i] *= Math.min(1, i / 75, (length - i - 1) / tail)
    smoothed += 0.0019 * (out[i] ** 2 - smoothed)
    peak = Math.max(peak, smoothed)
  }
  const gain = 0.32 / Math.sqrt(peak + 1e-7)
  for (let i = 0; i < out.length; i++) out[i] = Math.tanh(out[i] * gain)
  return buffer
}

export function warmFoley(ctx) {
  if (!ctx) return
  const bank = bankFor(ctx)
  if (bank.warming) return
  bank.warming = true
  const queue = [...new Set(Object.values(paths).flat())]
  function next() {
    if (!queue.length || ctx.state === 'closed') return
    const name = queue.shift()
    if (!bank.has(name)) bank.set(name, render(ctx, name))
    setTimeout(next, 60)
  }
  next()
}
