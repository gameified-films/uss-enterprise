import { instrument } from '../drive-audio.js'

const impact = [
  [0, 0],
  [0.05, 1],
  [0.34, 0.26],
  [1, 0],
]
const swell = [
  [0, 0],
  [0.18, 0.84],
  [0.62, 1],
  [0.9, 0.43],
  [1, 0],
]
const voice = [
  [0, 0],
  [0.22, 0.68],
  [0.43, 1],
  [0.62, 0.87],
  [0.84, 0.35],
  [1, 0],
]

// Only suit-borne sound survives evacuation. Reuse the ship's original
// filtered-noise instrument with a separate output for the pressure suit.
export function suitAudio(ctx, out, air) {
  const bus = ctx.createGain()
  bus.connect(out)
  const helmet = ctx.createGain()
  helmet.gain.value = 0
  helmet.connect(bus)
  let sealed = false
  let jet = 0,
    arc = 0
  let breath = 0,
    radio = 0,
    offset = 0,
    step = 0
  const sounds = new Set()
  function play(kind, side = 0) {
    const now = ctx.currentTime
    let synth
    function layer(at, duration, level, a, b, amp = impact, q = 0, pan = 0, room = 0) {
      if (!synth) {
        synth = instrument(ctx, kind === 'breath' || kind === 'radio' ? helmet : bus, air, now)
        sounds.add(synth)
      }
      synth.end = Math.max(synth.end || 0, now + at + duration)
      synth.excite({
        at,
        duration,
        level,
        amp,
        pitch: [
          [0, a],
          [1, b],
        ],
        pan,
        room,
        wave: q ? 'air' : 'sine',
        q: q || 1,
        noiseOffset: (offset += 0.311) % air.duration,
      })
    }
    function catchBolt(t, k, side) {
      layer(t, 0.059, 0.095 * k, 2700, 973, impact, 0.95, side)
      layer(t + 0.004, 0.086, 0.021 * k, 520, 290, impact, 0, side)
      layer(t + 0.015, 0.21, 0.054 * k, 112, 62, impact, 0, side)
      layer(t + 0.052, 0.082, 0.039 * k, 870, 381, impact, 0.73, side)
    }
    switch (kind) {
      case 'release':
        catchBolt(0, 0.71, -0.38)
        catchBolt(0.071, 0.64, 0.38)
        layer(0.032, 0.31, 0.061, 350, 927, swell, 0.9)
        layer(0.067, 0.27, 0.016, 126, 211, swell)
        break
      case 'jets': {
        // Suit manifold vibration, heard through the pack in vacuum.
        const k = 0.42 + 0.58 * side
        layer(0, 0.23, 0.071 * k, 278, 178, swell, 1.35, -0.21)
        layer(0.009, 0.25, 0.042 * k, 861, 542, swell, 0.95, 0.19)
        layer(0.016, 0.25, 0.017 * k, 69, 57, swell)
        break
      }
      case 'toolOn':
        catchBolt(0, 0.6, 0.45)
        layer(0.026, 0.36, 0.032, 201, 704, swell, 1.9, 0.23)
        layer(0.065, 0.33, 0.009, 188, 468, swell, 0, 0.11)
        break
      case 'arc':
        layer(0, 0.173, 0.061, 1209, 348, swell, 1.46, 0.11)
        layer(0.005, 0.18, 0.033, 242, 167, swell, 1.12, 0.31)
        layer(0.012, 0.134, 0.011, 112, 93, swell, 0, 0.12)
        layer(0.016, 0.019, 0.052, 3300, 860, impact, 1.12, 0.18)
        layer(0.091, 0.026, 0.035, 2170, 1540, impact, 0.95, -0.08)
        break
      case 'toolOff':
        layer(0, 0.28, 0.05, 432, 158, swell, 1.12, 0.32)
        catchBolt(0.143, 0.37, 0.39)
        break
      case 'sealed':
        catchBolt(0.012, 0.64, 0.3)
        layer(0, 0.45, 0.089, 171, 64, impact, 0.89)
        layer(0.065, 0.31, 0.016, 71, 53, swell)
        layer(0.22, 0.075, 0.01, 908, 914, swell)
        layer(0.335, 0.132, 0.009, 1303, 1304, swell)
        break
      case 'ride':
        layer(0.09, 1.59, 0.051, 49, 74, swell)
        layer(0, 1.8, 0.12, 163, 380, swell, 0.84)
        layer(0.45, 1.06, 0.014, 180, 96, swell)
        catchBolt(1.41, 0.6, 0)
        break
      case 'seal':
      case 'door':
        catchBolt(0, 0.77, -0.32)
        for (const pan of [-0.43, 0.43]) layer(0.048, 0.8, 0.104, 1690, 264, swell, 1.32, pan, 0.49)
        layer(0, 0.91, 0.045, 146, 56, swell)
        catchBolt(0.79, 0.73, 0.26)
        break
      case 'suit':
      case 'stow':
        layer(0.18, 1.03, 0.17, 458, 1220, voice, 0.41)
        layer(0.83, 0.7, 0.14, 1339, 206, voice, 0.46)
        catchBolt(kind === 'suit' ? 1.92 : 0.79, 0.61, -0.55)
        catchBolt(kind === 'suit' ? 2.1 : 1.02, 0.81, 0.41)
        break
      case 'latch':
        catchBolt(0, 1.13, -0.57)
        catchBolt(0.143, 0.64, -0.29)
        layer(0.16, 0.154, 0.013, 1445, 1140, impact, 0, -0.38)
        break
      case 'pressurize':
      case 'evacuate': {
        const vent = kind === 'evacuate'
        layer(0, 2.42, 0.22, vent ? 784 : 144, vent ? 112 : 1783, voice, 0.39, -0.28)
        layer(0.16, 2.07, 0.15, vent ? 1600 : 317, vent ? 336 : 1380, swell, 1.39, 0.39)
        layer(0, 2.31, 0.042, vent ? 91 : 37, vent ? 39 : 82, swell)
        catchBolt(2.38, 0.37, 0.6)
        break
      }
      case 'open':
      case 'fill':
      case 'board':
        catchBolt(0, 0.45, -0.44)
        layer(0.03, 0.92, 0.038, 66, 41, swell)
        layer(0.17, 0.79, 0.083, 170, 79, swell, 0.61, 0.16)
        catchBolt(0.92, 0.54, 0.29)
        break
      case 'descend':
      case 'piston':
        layer(0, 2.92, 0.033, 62, 87, swell)
        layer(0.13, 2.62, 0.088, 217, 126, swell, 1.9)
        layer(0.12, 2.85, 0.013, 124, 171, swell)
        break
      case 'boots':
      case 'deckStep':
      case 'step': {
        const strength = kind === 'boots' ? 1.1 : kind === 'step' ? 0.72 : 0.41
        if (now < step) return
        step = now + 0.14
        layer(0, 0.075, 0.076 * strength, 1580, 420, impact, 0.71, side * 0.3)
        layer(0.004, 0.234, 0.093 * strength, 96 + side * 6, 37, impact, 0, side * 0.24)
        layer(0.018, 0.25, 0.128 * strength, 331 + side * 21, 90, impact, 1.12, side * 0.28)
        layer(0.041, 0.23, 0.017 * strength, 176 + side * 8, 96, impact, 0, side * 0.22)
        break
      }
      case 'radio':
        layer(0, 0.235, 0.028, 1428, 2467, impact, 0.58, 0.42)
        layer(0.054, 0.036, 0.0052, 1570, 1528, swell, 0, 0.42)
        layer(0.11, 0.078, 0.004, 950, 745, swell, 0, 0.42)
        layer(0.274, 0.13, 0.023, 2140, 981, impact, 1, 0.42)
        break
      case 'breath':
        layer(0, 1.62, 0.083, 615, 1081, voice, 0.9, -0.06)
        layer(0.06, 1.53, 0.064, 174, 421, voice, 1.12)
        layer(1.87, 2.07, 0.097, 713, 222, voice, 0.83, 0.06)
        layer(1.91, 1.84, 0.031, 1645, 689, voice, 0.68, 0.13)
        break
    }
  }
  function update(s) {
    const now = ctx.currentTime
    for (const source of sounds) if (source.end < now) sounds.delete(source)
    if (sealed !== s.helmet >= 0.95) {
      sealed = !sealed
      helmet.gain.setTargetAtTime(sealed ? 1 : 0, now, 0.029)
    }
    if (!sealed) return
    const pack = s.feet?.flight
    if (pack?.active && pack.thrust > 0.05 && now >= jet) {
      play('jets', pack.thrust)
      jet = now + 0.143
    }
    if (s.kit?.progress > 0 && now >= arc) {
      play('arc')
      arc = now + 0.107 + 0.013 * Math.sin(14.3 * s.clock)
    }
    if (now >= breath) {
      breath = now + 4.57 + 0.31 * Math.sin(s.clock)
      play('breath')
    }
    if (now >= radio) {
      radio = now + 16 + 3 * Math.sin(1.6 * s.clock)
      play('radio')
    }
  }
  return {
    play,
    update,
    stop() {
      for (const source of sounds) source.fade(0.054)
      sounds.clear()
      bus.gain.setTargetAtTime(0, ctx.currentTime, 0.013)
    },
  }
}
