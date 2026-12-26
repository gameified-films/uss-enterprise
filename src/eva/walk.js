import { display } from './controls.js'
import { sequence, readyToWalk } from './sequence.js'
import { createStage } from './stage.js'
import { audioPosition, evaSound, evaMix, fadeEntryCue, doorSound } from '../sound.js'
import { threshold } from '../layout.js'

// Chromium can suppress the compatibility click for a tap immediately
// after a joystick drag. Finish an intentional tap on the same button
// once, leaving mouse and keyboard activation to the native click event.
function touchButton(button, enabled) {
  let start
  button.addEventListener(
    'touchstart',
    (e) => {
      start = enabled() ? e.changedTouches[0] : null
    },
    { passive: true },
  )
  button.addEventListener('touchcancel', () => {
    start = null
  })
  button.addEventListener(
    'touchend',
    (e) => {
      if (!start || !e.cancelable || !enabled()) return
      const touch = Array.from(e.changedTouches).find((t) => t.identifier === start.identifier)
      if (!touch) return
      const { clientX: x, clientY: y } = touch
      const travel = Math.hypot(x - start.clientX, y - start.clientY)
      start = null
      e.preventDefault()
      if (travel < 12 && button.contains(document.elementFromPoint(x, y))) button.click()
    },
    { passive: false },
  )
}

export function spacewalk(ui, warp, reduced, bridge) {
  const panel = display(ui, warp)
  const held = new Set()
  const pads = new Map()
  // A tap can start and finish between two renders on slower touch devices.
  // Give it one simulation frame, unless the pilot pauses or changes modes.
  const taps = new Set()
  let changed = false
  const commands = { KeyX: 'back', KeyB: 'guide', KeyZ: 'boots', KeyR: 'locate' }
  function release(code) {
    if (code) held.delete(code)
    else {
      held.clear()
      pads.clear()
      taps.clear()
    }
    for (const [key, button] of jets) {
      if (!code || key === code) button.classList.toggle('firing', held.has(key) || pads.has(key))
    }
  }
  let begin,
    stage,
    trip,
    loading,
    offered = false,
    closed = false,
    available = false
  function offer(inside, door) {
    offered = inside
    closed = door
    available = offered && readyToWalk(warp)
    panel.offer(available, closed)
  }
  function refresh() {
    if (offered && available !== readyToWalk(warp)) offer(offered, closed)
  }
  function board() {
    if (trip || !available || !readyToWalk(warp) || bridge.camera.position.z < threshold + 0.55) return
    begin()
    ui.enableEntryAudio()
    fadeEntryCue()
    if (!closed) doorSound()
    panel.show(true)
    offered = available = false
    ui.notice('')
    loading = createStage(bridge, warp, reduced)
    trip = sequence(null, reduced, evaSound)
    evaSound('ride')
    panel.draw(trip)
  }
  function reset() {
    if (!trip) return
    release()
    evaMix(null)
    loading?.return()
    loading = null
    stage?.dispose()
    bridge.cached?.invalidate()
    stage = trip = null
    panel.show(false)
  }
  function press(which) {
    ui.interaction()
    ui.dismiss()
    if (which === 'board') board()
    else if (trip) {
      taps.clear()
      trip[which]()
      changed = true
      panel.draw(trip)
    }
    bridge.renderer.domElement.focus({ preventScroll: true })
  }
  for (const [id, action] of [
    ['portLift', 'board'],
    ['magBoots', 'boots'],
    ['toDamage', 'locate'],
    ['toGlass', 'guide'],
    ['recall', 'back'],
  ]) {
    const button = document.getElementById(id)
    touchButton(button, () => !button.hidden)
    button.onclick = () => {
      if (!document.pointerLockElement) press(action)
    }
  }
  const jets = new Map([
    ['Space', document.getElementById('ascend')],
    ['KeyC', document.getElementById('descend')],
    ['KeyQ', document.getElementById('brake')],
  ])
  for (const [code, button] of jets) {
    button.addEventListener('pointerdown', (e) => {
      if (document.pointerLockElement || !trip?.feet?.flight.active || e.button !== 0) return
      e.preventDefault()
      ui.interaction()
      button.setPointerCapture(e.pointerId)
      pads.set(code, e.pointerId)
      taps.add(code)
      button.classList.add('firing')
    })
    function end(e) {
      if (pads.get(code) !== e.pointerId) return
      pads.delete(code)
      if (e.type !== 'pointerup') taps.delete(code)
      button.classList.toggle('firing', held.has(code))
    }
    for (const event of ['pointerup', 'pointercancel', 'lostpointercapture'])
      button.addEventListener(event, end)
  }
  touchButton(document.getElementById('seat'), () => !!trip)
  function shortcut(code, repeat) {
    if (code === 'KeyT' && !trip && offered) {
      if (!repeat) {
        if (available) press('board')
        else ui.notice('Spacewalk requires stable orbit')
      }
      return true
    }
    if (!trip) return false
    if (commands[code]) {
      if (!repeat) press(commands[code])
      return true
    }
    if (jets.has(code) && trip.feet?.flight.active) {
      if (!repeat) {
        ui.interaction()
        ui.dismiss()
        held.add(code)
        taps.add(code)
        jets.get(code).classList.add('firing')
      }
      return true
    }
    return /^Digit[1-8]$/.test(code)
  }
  return {
    offer,
    refresh,
    reset,
    release,
    shortcut,
    bind(fn) {
      begin = fn
    },
    action() {
      press('next')
    },
    look(x, y) {
      trip.look(x, y)
    },
    get active() {
      return !!trip
    },
    get state() {
      return trip
    },
    get closing() {
      return trip?.phase === 'ride'
    },
    get inLift() {
      return (trip.phase === 'ride' && trip.time < 1.15) || (trip.phase === 'return' && trip.time > 2.04)
    },
    tick(dt, move, boost) {
      if (loading && trip.time > 0) {
        if (trip.recalled && !stage) {
          reset()
          return true
        }
        // Show the chamber as soon as it's ready. The sequence keeps
        // the hatch locked until the entire walkable surface is ready.
        try {
          const until = performance.now() + 5
          do {
            const part = loading.next()
            if (part.value) {
              stage = part.value
              trip.cabinReady = true
            }
            if (part.done) {
              trip.attach(stage.height, warp.ship, warp.repair)
              loading = null
              break
            }
          } while (performance.now() < until)
        } catch (error) {
          console.error('Airlock unavailable', error)
          reset()
          ui.notice('Airlock unavailable · Returned to bridge')
          return true
        }
      }
      const phase = trip.phase
      const { x, y, z, yaw, pitch } = trip.pose
      const working = !!trip.kit?.work
      const down = (code) => held.has(code) || pads.has(code) || taps.has(code)
      trip.tick(
        Math.max(0, dt),
        move.x,
        move.y,
        boost,
        Number(down('Space')) - Number(down('KeyC')),
        down('KeyQ'),
      )
      if (dt > 0) taps.clear()
      if (!trip.feet?.flight.active && (held.size || pads.size)) release()
      if (trip.phase === 'home') {
        reset()
        return true
      }
      panel.draw(trip)
      evaMix(trip)
      const p = trip.pose
      const inputChanged = changed
      changed = false
      return (
        inputChanged ||
        phase !== trip.phase ||
        working ||
        Math.abs(x - p.x) +
          Math.abs(y - p.y) +
          Math.abs(z - p.z) +
          Math.abs(yaw - p.yaw) +
          Math.abs(pitch - p.pitch) >
          0.0001 ||
        trip.feet?.moving ||
        [
          'ride',
          'suit',
          'clip',
          'cycle',
          'open',
          'rise',
          'board',
          'descend',
          'fill',
          'stow',
          'return',
        ].includes(trip.phase) ||
        (trip.outside && trip.outer > 0 && trip.lift < 1)
      )
    },
    render(t, quick) {
      audioPosition(bridge.camera, 1, trip.pressure * (0.47 - 0.412 * trip.helmet))
      stage.render(trip, t, quick)
      panel.marker(trip, stage.eye)
    },
  }
}
