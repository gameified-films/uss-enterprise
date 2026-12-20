import { consoleDelay, crossDelay, impactPoint, incomingPoint, releaseTime, ventTime } from './encounter.js'
import { phaserTakes, sample } from './foley.js'

const clamp = (v) => Math.max(-0.96, Math.min(0.96, v))
// A common pressure bus, a high-frequency path through the glass, and a
// separate path for rattles conducted through the ship. Move the listener
// without restarting any voices. The compressor has headroom for ambience.
export function combatMix(ctx, destination) {
  const bus = ctx.createGain()
  const pressure = ctx.createGain(),
    outside = ctx.createGain(),
    room = ctx.createGain()
  const filter = ctx.createBiquadFilter()
  filter.type = 'lowpass'
  filter.Q.value = -2
  filter.frequency.value = 5700
  outside.connect(filter).connect(pressure)
  outside.gain.value = 0.94
  room.connect(bus)
  pressure.connect(bus)
  const limiter = ctx.createDynamicsCompressor()
  limiter.threshold.value = -10
  limiter.knee.value = 9
  limiter.ratio.value = 10
  limiter.attack.value = 0.0015
  limiter.release.value = 0.18
  // A bounded, smooth transfer above the compressor knee catches coincident
  // peaks, including when many physics ticks run in a single audio quantum.
  const guard = ctx.createWaveShaper()
  guard.curve = Float32Array.from({ length: 2049 }, (_, i) => {
    const x = i / 1024 - 1
    return Math.abs(x) < 0.68 ? x : Math.sign(x) * (0.68 + 0.21 * Math.tanh((Math.abs(x) - 0.68) / 0.21))
  })
  bus.connect(limiter).connect(guard).connect(destination)

  // Asymmetric early returns and dark diffuse slap. No feedback loop to
  // survive a rematch or build up with a long held burst.
  for (const [d, gain, pan, hz] of [
    [0.019, 0.17, -0.89, 3400],
    [0.034, 0.165, 0.87, 2640],
    [0.077, 0.118, -0.61, 1720],
    [0.123, 0.14, 0.74, 1170],
    [0.181, 0.09, -0.82, 866],
    [0.268, 0.063, 0.5, 689],
  ]) {
    const tap = ctx.createDelay(0.3),
      returnGain = ctx.createGain(),
      p = ctx.createStereoPanner(),
      lp = ctx.createBiquadFilter()
    tap.delayTime.value = d
    returnGain.gain.value = gain
    p.pan.value = pan
    lp.frequency.value = hz
    outside.connect(tap).connect(lp).connect(p).connect(returnGain).connect(room)
  }
  // While aboard, pressure travels through the deck. Direct sound depends
  // on where the listener faces. Both fall away as the air escapes.
  let rightX = 1,
    rightZ = 0,
    earX = 0,
    earZ = 0,
    facing = 1
  function listener(camera, when = ctx.currentTime) {
    const m = camera.matrixWorld.elements
    rightX = m[0]
    rightZ = m[2]
    earX = camera.position.x
    earZ = camera.position.z ?? 0
    const forward = Math.max(0, m[10])
    if (Math.abs(forward - facing) < 0.02) return
    facing = forward
    filter.frequency.setTargetAtTime(2350 + 3350 * forward, when, 0.083)
    room.gain.setTargetAtTime(1.17 - 0.17 * forward, when, 0.12)
  }
  function azimuth(x, z) {
    return clamp(((x - earX) * rightX) / Math.max(29, -z * 0.46) + rightZ * Math.sign(z) * 0.75)
  }
  let barrel = 0
  const voices = []
  const inbound = new Map()
  let stopped = false
  function play(event, when = ctx.currentTime) {
    if (stopped) return
    const { kind, point, id = 0, side = 0, heavy = false, shot } = event
    const pan = point ? azimuth(point.x, point.z) : 0
    let seed = (id + 3) * 257
    const random = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296
    // Vary successive volleys without changing the simulation's RNG.
    // Offset the next round after every set of unique takes.
    const variant =
      kind === 'phaser' ? barrel + 3 * Math.floor(barrel / phaserTakes) : (id + Math.floor(random() * 3)) % 3
    if (kind === 'phaser') barrel++
    const tune = 0.954 + random() * 0.096
    // Only retain the current overlaps. Scheduled events can be rendered
    // at absolute times in OfflineAudioContext using the same voice budget.
    for (let i = voices.length - 1; i >= 0; i--) {
      if (voices[i].until <= when) voices.splice(i, 1)
    }
    function voice(name, gain, pitch = 1, pos = pan, delay = 0, path = outside, take = variant) {
      if (voices.length >= 52) return
      const at = when + delay
      const source = ctx.createBufferSource(),
        volume = ctx.createGain(),
        stereo = ctx.createStereoPanner()
      source.buffer = sample(ctx, name, take)
      const speed = tune * pitch
      source.playbackRate.value = speed
      stereo.pan.value = clamp(pos)
      volume.gain.value = gain * (0.92 + 0.15 * random())
      source.connect(volume).connect(stereo).connect(path)
      source.start(at)
      const v = { until: at + source.buffer.duration / speed, source, volume, stereo }
      voices.push(v)
      return v
    }
    function passBy() {
      const d = shot?.duration || (heavy ? 1.6 : 1.25)
      const fly = voice('plasma', 1, 1, pan)
      if (!fly) return
      const rate = fly.source.playbackRate
      const level = heavy ? 0.55 : 0.39
      const end = shot ? azimuth(shot.point.x, shot.point.z) : pan
      // Speed up on final approach. A miss crosses to the trailing side,
      // dropping in pitch as the closest point passes the observer.
      const r = (fly.source.buffer.duration / d) * (heavy ? 0.64 : 0.81) * tune
      rate.setValueAtTime(0.83 * r, when)
      rate.linearRampToValueAtTime(1.18 * r, when + d * 0.76)
      rate.linearRampToValueAtTime(1.69 * r, when + d)
      fly.volume.gain.setValueAtTime(0.025, when)
      fly.volume.gain.linearRampToValueAtTime(level * 0.4, when + d * 0.67)
      fly.volume.gain.linearRampToValueAtTime(level, when + d)
      fly.volume.gain.linearRampToValueAtTime(0, when + d + 0.105)
      fly.stereo.pan.setValueAtTime(pan, when)
      fly.stereo.pan.linearRampToValueAtTime(end, when + d)
      fly.until = when + d + 0.13
      fly.source.stop(fly.until)
      if (shot) inbound.set(shot.id, fly)
    }
    if (shot && ['breach', 'shield', 'miss'].includes(kind)) inbound.delete(shot.id)
    if (['victory', 'retreat'].includes(kind)) {
      for (const v of inbound.values()) {
        v.volume.gain.cancelScheduledValues(when)
        v.volume.gain.setTargetAtTime(0, when, 0.039)
      }
      inbound.clear()
    }
    switch (kind) {
      case 'phaser': {
        const image = side * rightX
        voice(
          'battery',
          0.647,
          [1.026, 0.97, 1.066][event.bank ?? 0],
          image * 0.48,
        )?.stereo.pan.setTargetAtTime(-image * 0.2, when + 0.039, 0.055)
        voice('breech', 0.062, 1.2, image * 0.8, 0.002, room)
        voice('charge', 0.519, 1.04, image * 0.21, 0.002, pressure)
        break
      }
      case 'torpedo':
        voice('breech', 0.56, 0.82, -0.36, 0, room)
        voice('tube', 0.66, 0.77, 0.07, 0.013)
        voice('flux', 0.32, 0.85, 0.13, 0.012)?.source.playbackRate.setTargetAtTime(0.56, when + 0.132, 0.25)
        voice('piston', 0.64, 0.91, 0, 0.023, pressure)
        voice('charge', 0.53, 0.88, 0, 0, pressure)
        voice('crush', 0.46, 0.91, 0.09, 0.085, pressure)
        voice('tail', 0.34, 1.13, 0.1, 0.19, pressure)
        voice('conduit', 0.18, 1.16, 0.55, 0.142, room)
        break
      case 'plasma':
      case 'heavy':
        voice('compressor', heavy ? 0.31 : 0.17, heavy ? 0.65 : 1.12)
        if (heavy) voice('tube', 0.25, 0.78, pan)
        passBy()
        break
      case 'miss': {
        const p = (side || Math.sign(pan) || 1) * rightX
        const fly = voice('pass', heavy ? 0.69 : 0.49, 1.21, p * 0.36)
        fly?.source.playbackRate.setTargetAtTime(0.44, when + 0.045, 0.086)
        fly?.stereo.pan.setTargetAtTime(p * 0.96, when, 0.056)
        voice('conduit', 0.116, 1.3, p * 0.78, 0.073, room)
        break
      }
      case 'strike':
        voice(
          event.shielded ? 'cell' : 'shear',
          event.torp ? 0.28 : 0.047,
          event.torp ? 0.78 : 1.42,
          pan,
          0.027,
        )
        if (event.torp) voice('crush', 0.28, 1.17, pan, 0.116)
        break
      case 'shield':
        voice(
          'flux',
          event.guarded ? 0.175 : heavy ? 0.41 : 0.29,
          heavy ? 0.65 : 0.93,
        )?.stereo.pan.setTargetAtTime(-pan * 0.57, when + 0.055, 0.157)
        voice('cell', event.guarded ? 0.29 : heavy ? 0.52 : 0.39, heavy ? 0.72 : 1)
        voice('conduit', event.guarded ? 0.15 : heavy ? 0.36 : 0.24, 1.24, pan, 0.062, room)
        voice('piston', heavy ? 0.52 : 0.31, 1.1, pan * 0.46, 0.04, pressure)
        if (heavy) voice('crush', 0.33, 1.08, pan * 0.42, 0.076, pressure)
        break
      case 'overload': {
        // Local bus short, then the loose cover hitting the deck. Use the
        // same reference-shaped voices as the existing shield and hull hits.
        const dx = point.x - earX,
          dz = point.z - earZ
        const at = clamp((rightX * dx + rightZ * dz) / Math.max(1.6, Math.hypot(dx, dz) * 0.78))
        voice('arc', 0.38, 1.18, at, 0.06, room)
        voice('splinter', 0.25, 0.97, at, 0.19, room)
        voice('arc', 0.18, 0.76, at, 0.42, room)
        voice('splinter', 0.19, 1.33, at * 0.72, 0.82, room)
        break
      }
      case 'secondary': {
        const v = event.local ? 0.23 : 0.36
        voice('shear', v, 1.34)
        voice('crush', v * 0.79, 1.38, pan, 0.09)
        if (!event.local) voice('arc', 0.26, 1.06, -pan, 0.076, room)
        break
      }
      case 'breach':
      case 'defeat':
      case 'victory': {
        const inside = kind !== 'victory'
        const big = kind !== 'breach' || heavy
        const p = kind === 'defeat' ? 0 : pan
        voice('shear', 0.73, big ? 0.81 : 1, p)
        voice('charge', big ? 0.56 : 0.44, 0.98, p * 0.32, 0, pressure)
        voice('tail', big ? 0.54 : 0.39, big ? 0.67 : 0.89, p * 0.13, 0.27, pressure)
        if (big) voice('growl', 0.36, 0.69, -p * 0.15, 0.14, pressure)
        voice('piston', big ? 0.67 : 0.5, big ? 0.79 : 1, p * 0.15, 0.018, pressure)
        voice('crush', big ? 0.81 : 0.62, big ? 0.84 : 1, p * 0.35, 0.052, pressure)
        voice('splinter', 0.31, 1.04, p - 0.26, 0.044)
        voice('splinter', 0.24, 0.82, p + 0.38, 0.16)
        if (inside) {
          voice('conduit', 0.39, 0.81, p, 0.048, room)
          voice('arc', 0.33, 0.96, -p, 0.188 + random() * 0.137, room)
          voice('collapse', 0.21, big ? 0.78 : 0.92, -p, 0.38, room)
        }
        // Momentary loss of upper frequencies after a severe blow. Leave
        // the low pressure and torn cabling audible through the dropout.
        if (big) {
          outside.gain.setTargetAtTime(0.11, when + 0.124, 0.026)
          outside.gain.setTargetAtTime(0.94, when + 0.396, 0.193)
        }
        break
      }
      case 'vent': {
        // One sharp fracture followed by distinct fragments of laminate.
        // Keep the low structural layer separate from the air at the ears.
        const direction = clamp((point.x - earX) * rightX * 0.52 + (point.z - earZ) * rightZ * 0.23)
        voice('shear', 0.55, 1.16, direction, 0.014, room, 1)
        voice('splinter', 0.69, 1.77, direction, 0.023, room, 0)
        voice('piston', 0.49, 0.66, 0, 0.033, pressure)
        voice('tail', 0.38, 0.67, -direction * 0.21, 0.093, pressure)
        voice('collapse', 0.36, 0.69, -direction, 0.37, room, 2)
        voice('vent', 0.46, 0.69, direction, 0.12, room, 2)
        // The second thump comes from the console, closer to the listener
        // than the window. Keep it on the same pressure envelope.
        if (event.console) {
          const { x, z } = event.console
          const at = clamp((x - earX) * rightX * 0.59 + (z - earZ) * rightZ * 0.35)
          voice('crush', 0.67, 0.71, at, consoleDelay, room, 1)
          voice('piston', 0.58, 0.59, at * 0.27, consoleDelay + 0.035, pressure, 2)
          voice('tail', 0.52, 0.65, at * 0.17, consoleDelay + 0.117, pressure, 1)
          voice('shear', 0.43, 1.1, -at, consoleDelay + crossDelay, room, 2)
          voice('arc', 0.33, 0.96, at, consoleDelay + 0.038, room, 0)
          voice('conduit', 0.31, 0.84, at, consoleDelay + 0.21, room, 1)
        }
        for (const [delay, gain, speed] of [
          [0.087, 0.34, 2.1],
          [0.19, 0.21, 1.41],
          [0.57, 0.13, 1.78],
          [0.86, 0.17, 1.22],
          [1.25, 0.18, 1.73],
          [1.77, 0.29, 1.37],
          [2.1, 0.22, 1.95],
        ]) {
          const from = random() * 1.84 - 0.92
          const chip = voice('splinter', gain, speed, from, delay, room, delay > 0.4 ? 2 : 1)
          chip?.stereo.pan.setTargetAtTime(direction, when + delay, 0.058)
        }
        // Slipping metal, then one last rush as the deck falls away.
        voice('collapse', 0.28, 0.59, -direction, releaseTime - 0.45, room, 1)
        voice('splinter', 0.36, 1.34, direction * 0.6, releaseTime - 0.04, room, 0)
        voice('collapse', 0.41, 1.19, -direction * 0.72, releaseTime + 0.073, room, 0)
        voice('pass', 0.32, 0.79, direction, releaseTime + 0.27, room, 1)?.stereo.pan.setTargetAtTime(
          -direction,
          when + releaseTime + 0.28,
          0.125,
        )
        for (const sign of [-1, 1]) {
          const air = ctx.createBiquadFilter()
          air.type = sign === 1 ? 'bandpass' : 'lowpass'
          const high = sign === 1
          air.Q.value = high ? 0.82 : -2
          const hz = air.frequency
          hz.setValueAtTime(high ? 4300 : 1050, when)
          hz.exponentialRampToValueAtTime(high ? 1100 : 370, when + 0.52)
          hz.exponentialRampToValueAtTime(high ? 2300 : 710, when + 1.19)
          hz.exponentialRampToValueAtTime(high ? 840 : 448, when + releaseTime)
          hz.exponentialRampToValueAtTime(high ? 3700 : 1630, when + 2.09)
          hz.exponentialRampToValueAtTime(high ? 550 : 215, when + ventTime)
          air.connect(room)
          for (let i = 0; i < 4; i++) {
            const delay = [0.032, 0.52, 1.09, 1.71][i] + random() * 0.072
            const speed = (high ? 0.91 : 0.62) + random() * 0.21
            const place = direction * 0.32 + sign * (i % 2 ? -0.71 : 0.64)
            const v = voice('vent', 1, speed, place, delay, air, high ? 0 : 1)
            if (!v) continue
            const level = v.volume.gain
            const at = when + delay
            level.setValueAtTime(0, at)
            level.linearRampToValueAtTime(
              (high ? 0.78 : 0.84) * (i === 3 ? 1.61 : 1),
              at + (i === 0 ? 0.1 : 0.21),
            )
            level.setTargetAtTime(0, at + 0.64, 0.23)
            v.stereo.pan.setTargetAtTime(-place * 0.78, at + 0.09, 0.26)
          }
        }
        break
      }
      case 'impulse':
        voice('turbine', 0.3, 1, side * 0.44)
        break
      case 'charging':
        voice('growl', 0.29, 0.72, 0, 0, pressure)
        voice('ion', 0.27, 0.61)?.source.playbackRate.setTargetAtTime(0.98, when + 0.48, 0.68)
        break
      case 'disrupt':
        voice('arc', 0.37, 0.86)
        voice('field', 0.26, 0.76, pan, 0.08)
        break
      case 'cloak':
        voice('shroud', 0.216, 1, 0.67)?.stereo.pan.setTargetAtTime(-0.69, when, 0.55)
        break
      case 'boost':
        voice('energize', 0.204, 1.01, -0.5, 0, room)?.stereo.pan.setTargetAtTime(0.64, when, 0.25)
        voice('piston', 0.24, 0.84, 0, 0.04, pressure)
        break
      case 'alert':
        voice('klaxon', 0.31, 0.87, 0, 0, room)
        voice('switch', 0.053, 0.81, -0.27, 0, room)
        break
      case 'hot':
        voice('compressor', 0.119, 0.74, -0.23, 0, room)
        break
      case 'ready':
      case 'lock':
      case 'route':
        voice('switch', 0.026, kind === 'lock' ? 1.69 : 1.24, 0.18, 0, room)
    }
  }
  function track(state, when = ctx.currentTime) {
    if (state.failure?.opened) {
      bus.gain.setTargetAtTime(Math.sqrt(state.failure.pressure), when, 0.022)
    }
    if (!inbound.size) return
    for (const shot of state.incoming) {
      const voice = inbound.get(shot.id)
      if (!voice) continue
      const u = (state.time - shot.born) / shot.duration
      const contact = impactPoint(state, shot)
      const { x, z } = incomingPoint(shot.origin, contact, u)
      const pan = azimuth(x, z)
      voice.stereo.pan.cancelScheduledValues(when)
      voice.stereo.pan.setTargetAtTime(pan, when, 0.029)
    }
  }
  function fade() {
    stopped = true
    inbound.clear()
    if (ctx.state === 'suspended') bus.disconnect()
    else {
      bus.gain.setTargetAtTime(0, ctx.currentTime, 0.012)
      setTimeout(() => bus.disconnect(), 140)
    }
    for (const v of voices) v.source.stop(ctx.currentTime + 0.112)
    voices.length = 0
  }
  return { play, fade, listener, track }
}
