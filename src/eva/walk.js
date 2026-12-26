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
      trip[which]()
      panel.draw(trip)
    }
    bridge.renderer.domElement.focus({ preventScroll: true })
  }
  for (const [id, action] of [
    ['portLift', 'board'],
    ['toGlass', 'guide'],
    ['recall', 'back'],
  ]) {
    const button = document.getElementById(id)
    touchButton(button, () => !button.hidden)
    button.onclick = () => {
      if (!document.pointerLockElement) press(action)
    }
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
    if (code === 'KeyX' || code === 'KeyB') {
      if (!repeat) press(code === 'KeyX' ? 'back' : 'guide')
      return true
    }
    return /^Digit[1-8]$/.test(code) || code === 'KeyR'
  }
  return {
    offer,
    refresh,
    reset,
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
              trip.attach(stage.height, warp.ship?.scars)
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
      const { x, z, yaw, pitch } = trip.pose
      trip.tick(Math.max(0, dt), move.x, move.y, boost)
      if (trip.phase === 'home') {
        reset()
        return true
      }
      panel.draw(trip)
      evaMix(trip)
      const p = trip.pose
      return (
        phase !== trip.phase ||
        Math.abs(x - p.x) + Math.abs(z - p.z) + Math.abs(yaw - p.yaw) + Math.abs(pitch - p.pitch) > 0.0001 ||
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
    },
  }
}
