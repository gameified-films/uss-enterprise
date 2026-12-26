import {
  airBuffer,
  bridgeBed,
  interaction,
  scheduleDrive,
  abortDrive,
  duckAmbience,
  restoreAmbience,
} from './drive-audio.js'
import { warmFoley } from './combat/foley.js'
import { combatMix } from './combat/audio.js'
import { threshold } from './layout.js'
import { suitAudio } from './eva/audio.js'
// Preload the musical cue. The audio graph starts on a user gesture.
let ctx,
  master,
  requested = false
let suspendTimer,
  gamePaused = false,
  resumeCue = false
export function pauseSound() {
  if (flight) flight.hold = flightTime()
  gamePaused = true
  if (flight) stopArrival()
  resumeCue = !!arrival && !arrival.paused && !arrival.ended
  arrival?.pause()
  if (ctx && (requested || flight)) ctx.suspend().catch(() => {})
}
export function resumeSound() {
  gamePaused = false
  if (flight) {
    flight.wallOrigin = performance.now() / 1000 - flight.hold
    flight.hold = null
  }
  if (requested) mix().catch(() => {})
  else if (flight && ctx) ctx.resume().catch(() => {})
  if (resumeCue && requested) arrival.play().catch(() => {})
  resumeCue = false
}
function gain(level, destination) {
  const out = ctx.createGain()
  out.gain.value = level
  out.connect(destination)
  return out
}

function filter(source, type, frequency, q) {
  const node = ctx.createBiquadFilter()
  node.type = type
  node.frequency.value = frequency
  node.Q.value = q
  source.connect(node)
  return node
}

let room,
  nightWatch = false,
  stopAction,
  airflow,
  arrival,
  background,
  stopDrive,
  flight = null,
  fadeFrame
export function prepareArrival() {
  arrival = new Audio()
  arrival.id = 'arrivalCue'
  document.body.appendChild(arrival)
  arrival.preload = 'auto'
  arrival.src = './arrival.m4a'
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && !arrival.paused) stopArrival()
  })
}
export function playArrival() {
  if (!arrival) return
  cancelAnimationFrame(fadeFrame)
  arrival.volume = 1
  arrival.currentTime = 0
  arrival.play().catch(() => {})
}
export function stopArrival() {
  cancelAnimationFrame(fadeFrame)
  arrival?.pause()
}

export function doorSound() {
  if (!ctx || !requested) return
  const now = ctx.currentTime
  const seal = ctx.createBufferSource()
  seal.buffer = airflow
  const filterNode = filter(seal, 'bandpass', 1750, 1.4)
  filterNode.frequency.exponentialRampToValueAtTime(290, now + 1.23)
  const env = gain(0, master)
  env.gain.setValueAtTime(0, now)
  env.gain.linearRampToValueAtTime(0.15, now + 0.22)
  env.gain.exponentialRampToValueAtTime(0.044, now + 0.96)
  env.gain.linearRampToValueAtTime(0, now + 1.25)
  filterNode.connect(env)
  seal.start(now, 0, 1.26)
  for (const [offset, start, end, amp, duration] of [
    [0, 358, 172, 0.048, 0.083],
    [0.051, 585, 420, 0.012, 0.11],
    [0.18, 118, 62, 0.046, 1.07],
    [1.12, 291, 171, 0.022, 0.12],
    [1.18, 96, 42, 0.064, 0.17],
  ]) {
    const at = now + offset,
      tone = ctx.createOscillator()
    const g = gain(0, master)
    tone.frequency.setValueAtTime(start, at)
    tone.frequency.exponentialRampToValueAtTime(end, at + duration)
    g.gain.setValueAtTime(0, at)
    g.gain.linearRampToValueAtTime(amp, at + 0.014)
    g.gain.exponentialRampToValueAtTime(0.0001, at + duration)
    tone.connect(g)
    tone.start(at)
    tone.stop(at + duration)
  }
}

export function setNightWatch(enabled) {
  nightWatch = Boolean(enabled)
  room?.setNight(nightWatch)
}

let cabinTarget
export function audioPosition(camera, aperture = 1, pressure = 1) {
  if (!requested || document.hidden || !room) return
  const target = (camera.position.z > threshold ? 0.44 + 0.56 * aperture : 1) * pressure
  if (target !== cabinTarget) {
    room.cabin.gain.setTargetAtTime(target, ctx.currentTime, pressure < 1 ? 0.039 : 0.28)
    cabinTarget = target
  }
}

async function mix() {
  clearTimeout(suspendTimer)
  if (!ctx) return false
  if (gamePaused) return requested
  if (!requested || document.hidden) {
    // Mute quickly even in the milliseconds preceding a pressure front.
    master.gain.setTargetAtTime(0, ctx.currentTime, 0.006)
    suspendTimer = setTimeout(() => {
      if ((!requested && !flight) || document.hidden) ctx.suspend().catch(() => {})
    }, 460)
    return false
  }
  await ctx.resume()
  if (gamePaused) return requested
  if (ctx.state !== 'running' || !requested || document.hidden) return false
  if (flight && !stopDrive && !flight.cancelled) startDrive()
  master.gain.setTargetAtTime(0.8, ctx.currentTime, flight ? 0.035 : 0.19)
  return true
}

export async function setAmbience(enabled) {
  requested = Boolean(enabled)
  if (!requested) {
    evaMix(null)
    stopAction?.(gamePaused ? 0 : 0.016)
    stopAction = null
    quietBattle()
    gamePaused = resumeCue = false
    stopArrival()
  }
  try {
    if (requested && !ctx) {
      const Context = window.AudioContext || window.webkitAudioContext
      ctx = new Context()
      ctx.addEventListener('statechange', handleDeviceChange)
      master = gain(0, ctx.destination)
      background = gain(1, master)
      airflow = airBuffer(ctx)
      room = bridgeBed(ctx, background, nightWatch)
      document.addEventListener('visibilitychange', () => mix().catch(() => {}))
    }
    return await mix()
  } catch {
    requested = false
    return false
  }
}

// A device interruption (e.g. a phone call) can suspend Web Audio without
// hiding the page. Leave a paused game alone. Otherwise continue silently
// and seek on recovery so an old pressure wave cannot play over arrival.
function handleDeviceChange() {
  if (!flight || gamePaused || document.hidden) return
  if (ctx.state === 'running') {
    if (requested && !stopDrive && !flight.cancelled) startDrive()
  } else if (flight.audioOrigin !== null) {
    flight.wallOrigin = performance.now() / 1000 - flightTime()
    flight.audioOrigin = null
    stopDrive?.(0)
    stopDrive = null
    restoreAmbience(background.gain, ctx.currentTime)
  }
}

// Absolute transport, independent of frame count. A muted crossing can
// start on wall time and hand off to Web Audio at exactly the current offset.
export function flightTime() {
  if (!flight) return 0
  if (flight.hold !== null) return flight.hold
  if (flight.audioOrigin !== null) return ctx.currentTime - flight.audioOrigin
  return performance.now() / 1000 - flight.wallOrigin
}
let lastAction = -1,
  lastKind
export function playAction(kind) {
  if (!ctx || !requested || gamePaused || (flight && kind !== 'rise' && kind !== 'sit') || document.hidden)
    return
  if (kind === lastKind && ctx.currentTime - lastAction < 0.09) return
  lastAction = ctx.currentTime
  lastKind = kind
  stopAction?.(0.018)
  stopAction = interaction(ctx, background, airflow, kind)
}
// The lift cue belongs to exploration only. Fade it when plotting a course,
// and stop it on engage even on devices with read-only media volume.
export function fadeEntryCue() {
  if (arrival && !arrival.paused) {
    const start = arrival.currentTime
    const fade = () => {
      if (arrival.paused) return
      const x = Math.max(0, 1 - (arrival.currentTime - start) / 0.52)
      arrival.volume = Math.min(1, x * x)
      if (!x) stopArrival()
      else fadeFrame = requestAnimationFrame(fade)
    }
    fade()
  }
}
export function engageSound(extra = 0) {
  stopArrival()
  stopAction?.(0.018)
  stopAction = null
  flight = { extra, wallOrigin: performance.now() / 1000, audioOrigin: null, hold: null, cancelled: false }
  if (ctx && requested && ctx.state === 'running') startDrive(true)
}
function startDrive(initial = false) {
  const offset = initial ? 0 : flightTime()
  const now = ctx.currentTime
  flight.audioOrigin = now - offset
  duckAmbience(background.gain, now, offset, flight.extra)
  stopDrive = scheduleDrive(ctx, master, now, offset, flight.extra)
}
export function releaseSound() {
  flight.cancelled = true
  if (!ctx) return
  if (requested) stopDrive = abortDrive(ctx, master, stopDrive, flightTime())
  else {
    stopDrive?.(0)
    stopDrive = null
  }
  restoreAmbience(background.gain, ctx.currentTime)
}
export function endFlightSound() {
  stopArrival()
  stopDrive?.(ctx?.state === 'suspended' ? 0 : 0.045)
  stopDrive = null
  flight = null
  if (!ctx) return
  restoreAmbience(background.gain, ctx.currentTime)
  if (!requested) mix().catch(() => {})
}

let combat
export function prepareBattleSound() {
  if (requested) warmFoley(ctx)
}
export function listenToBattle(s, camera) {
  if (!s || !combat) return
  combat.listener(camera)
  combat.track(s)
}
export function battleSound(event) {
  if (!ctx || !requested || gamePaused || flight || document.hidden || ctx.state !== 'running') return
  if (!combat) combat = combatMix(ctx, master)
  combat.play(event)
}
export function quietBattle() {
  combat?.fade()
  combat = null
}

let suit
export function evaMix(state) {
  if (!state) {
    suit?.stop()
    suit = null
  } else if (ctx && requested && !gamePaused && !document.hidden) {
    suit ??= suitAudio(ctx, master, airflow)
    suit.update(state)
  }
}
export function evaSound(kind, side) {
  if (!ctx || !requested || gamePaused || document.hidden) return
  suit ??= suitAudio(ctx, master, airflow)
  suit.play(kind, side)
}
