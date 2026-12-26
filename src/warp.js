import './warp.css'
import { commandDeck } from './combat/command.js'
import { restoreShields, shipCondition, weldHit } from './combat/encounter.js'
import { approachFor } from './approach.js'
import { arrivalRoll, settleSeconds } from './inertia.js'
import { systems, duration, drop, exitHit, transitDelay, recovery, bearing, flightFrame } from './course.js'
import {
  prepareBattleSound,
  fadeEntryCue,
  playAction,
  flightTime,
  engageSound,
  releaseSound,
  endFlightSound,
} from './sound.js'

export function createWarp(ui, reduced, manual) {
  const el = (id) => document.getElementById(id)
  const panel = el('course'),
    status = el('courseStatus'),
    engage = el('engage'),
    abort = el('abort')
  const view = el('view'),
    tray = el('interface')
  let nav,
    current = 0,
    target = null,
    aboard = false,
    running = false,
    evacuation = null,
    ship = null,
    elapsed = 0,
    cancelled = null,
    automatic = false
  const plan = el('autoPlan')
  let previousPhase = '',
    dirty = false,
    pointerBack = false
  // A short bank can outlast the flight controls. Keep it on the paused
  // flight clock so standing up or plotting another course cannot reset it.
  const roll = { angle: 0, seconds: Infinity }
  let extra = 0,
    nextRoll = 0
  const visits = new Uint32Array(systems.length)
  let orbit = null,
    inbound = null,
    arrivalAge = Infinity
  let frame = { system: 0 },
    baseBearing = 84
  const battle = commandDeck(ui, manual, (action, state) => {
    if (action === 'eject') {
      nav.unlock()
      nav.reset()
      return
    }
    if (action === 'restart' && !aboard) nav.takeCommand()
    if (aboard) {
      nav.unlock()
      nav.combatView()
    }
    if (action === 'course' || action === 'retreat') {
      // Keep the ship when the tactical controls and target go away.
      retain(state)
    }
    if (action === 'retreat') {
      target = 0
      engageWarp(state)
    } else if (action === 'course') {
      ui.notice('Course control · Hull ' + ship.hull + '%')
      update()
    }
    view.focus({ preventScroll: true })
  })
  const options = systems.map((system, i) => {
    const b = document.createElement('button')
    b.type = 'button'
    b.className = system.hostile ? 'system hostile' : 'system'
    b.setAttribute('aria-pressed', 'false')
    b.dataset.system = i
    b.innerHTML =
      '<i class="planet" aria-hidden="true"></i><span>' +
      system.name +
      '<small>' +
      system.body +
      '</small></span>'
    b.onclick = () => select(i)
    b.style.setProperty('--planet', system.color)
    el('destinations').append(b)
    return b
  })
  function announce(message) {
    if (status.textContent !== message) status.textContent = message
  }
  const shipStatus = el('shipStatus')
  function retain(state) {
    ship = shipCondition(state)
    showHull()
    showShields()
  }
  function showHull() {
    el('hullStatus').textContent = ship.hull + '%'
    shipStatus.classList.toggle('critical', ship.hull <= 20)
  }
  function repair(hit) {
    if (battle.active || running || evacuation || !weldHit(ship, hit)) return false
    showHull()
    dirty = true
    return true
  }
  function showShields() {
    const value = Math.ceil(ship.shield) + '%'
    const meter = el('shieldStatus')
    if (meter.textContent !== value) meter.textContent = value
  }
  // The voyage belongs to the ship. Only the controls belong to the seat.
  const playing = () => !el('experience').inert && !document.hidden
  const isOpen = () => aboard && playing()
  function updateCancel() {
    abort.disabled = !aboard || !running || !!evacuation || cancelled !== null || elapsed >= drop + extra
    abort.hidden = abort.disabled
  }
  function update() {
    dirty = true
    panel.hidden = !aboard || battle.active
    shipStatus.hidden = !ship
    tray.classList.toggle('captain', aboard)
    tray.classList.toggle('travelling', running)
    el('replay').disabled = running || battle.active
    updateCancel()
    el('setCourse').hidden = running
    el('transit').hidden = !running
    el('location').textContent = systems[current].name
    panel.classList.toggle('danger', !!systems[target]?.hostile)
    if (!systems[target]?.hostile || cancelled !== null) automatic = false
    plan.hidden = !systems[target]?.hostile || cancelled !== null
    plan.setAttribute('aria-pressed', String(automatic))
    plan.querySelector('span').textContent = automatic ? 'Crew ready' : 'Auto battle'
    if (running && !plan.hidden) briefing()
    el('briefing').hidden = !running || cancelled !== null || !systems[target]?.hostile
    for (const [i, b] of options.entries()) {
      b.hidden = i === current
      b.disabled = !aboard || i === current || running
      b.setAttribute('aria-pressed', String(target === i))
    }
    engage.disabled = !aboard || running || target === null || target === current
    if (!running)
      announce(
        target === null
          ? 'Select destination'
          : systems[target].hostile
            ? 'Combat zone'
            : 'Course to ' + systems[target].name,
      )
  }
  function briefing() {
    el('briefing').textContent = automatic
      ? 'Crew has the conn. You can stand up and watch from any station.'
      : frame.arrival
        ? 'Boost against plasma or choose Auto battle.'
        : 'Phasers for shields, torpedoes for hull. Choose Auto battle to delegate.'
  }
  function togglePlan() {
    if (!isOpen() || plan.hidden || battle.active || !el('views').hidden || !el('help').hidden) return
    automatic = !automatic
    update()
    view.focus({ preventScroll: true })
  }
  plan.onclick = togglePlan
  function select(i) {
    if (!isOpen() || battle.active || running || !systems[i] || i === current) return
    if (i === target) return cancel()
    if (target === null) fadeEntryCue()
    target = i
    ui.enableEntryAudio()
    playAction('route')
    update()
  }
  function command(inChair) {
    if (aboard === inChair) return
    aboard = inChair
    battle.enable(aboard)
    if (!running) target = null
    if (aboard) {
      ui.escape()
      pointerBack = document.pointerLockElement === view
      nav?.unlock()
      ui.enableEntryAudio()
      playAction('sit')
    } else {
      if (!el('experience').inert) {
        playAction('rise')
        if (pointerBack) nav?.requestLook()
      }
      pointerBack = false
    }
    update()
  }
  function engageWarp(withdrawal = null) {
    if ((!isOpen() && !withdrawal) || battle.active || running || target === null || target === current)
      return
    ui.dismiss()
    ui.notice('')
    nav.reset()
    if (aboard) {
      nav.unlock()
      nav.aimForward()
    }
    inbound = approachFor(current, target, visits[target])
    arrivalAge = Infinity
    nextRoll = reduced ? 0 : arrivalRoll()
    running = true
    evacuation = withdrawal
    elapsed = 0
    cancelled = null
    previousPhase = ''
    extra = transitDelay(current, target)
    engageSound(extra)
    if (systems[target].hostile) prepareBattleSound()
    el('routeFrom').textContent = systems[current].name
    el('routeTo').textContent = systems[target].name
    view.focus({ preventScroll: true })
    update()
    sample()
  }
  function cancel() {
    if (!isOpen() || evacuation) return
    if (!running && target !== null) {
      target = null
      playAction('cancel')
      update()
      return
    }
    if (running && !manual) syncTime()
    if (!running || cancelled !== null || elapsed >= drop + extra) return
    cancelled = elapsed
    el('briefing').hidden = true
    plan.hidden = true
    automatic = false
    releaseSound()
    sample()
    view.focus({ preventScroll: true })
  }
  function finish() {
    const aborted = cancelled !== null
    running = false
    evacuation = null
    if (!aborted) {
      current = target
      orbit = inbound
      visits[current]++
      arrivalAge = Math.max(0, elapsed - exitHit - extra)
      baseBearing = bearing(baseBearing, current, 0, true)
    }
    target = null
    elapsed = 0
    cancelled = null
    frame = { system: current, bearing: baseBearing }
    endFlightSound()
    if (!aborted && systems[current].hostile) {
      arrivalAge = Infinity
      battle.start(automatic, ship)
      ship = null
      if (aboard) nav.combatView(true)
    }
    dirty = true
    update()
    if (!battle.active)
      ui.notice(
        aborted ? 'Course cancelled · ' + systems[current].name : 'Arrived · ' + systems[current].name,
      )
  }
  function sample() {
    if (!running) return
    if (elapsed >= (cancelled === null ? duration + extra : cancelled + recovery(cancelled))) return finish()
    frame = flightFrame(current, target, elapsed, reduced, cancelled, extra)
    if (evacuation) {
      // Fade out the encounter on departure. Damage belongs to the ship.
      evacuation.time = ship.time
      evacuation.shield = ship.shield
      if (frame.arrival) evacuation = null
    }
    frame.bearing = bearing(baseBearing, target, frame.heading, frame.arrival)
    frame.compass = frame.arrival ? frame.bearing : baseBearing + (frame.heading * 180) / Math.PI
    const readout = 'HDG ' + String(frame.bearing).padStart(3, '0') + '°'
    if (el('heading').textContent !== readout) el('heading').textContent = readout
    if (frame.phase !== previousPhase) {
      previousPhase = frame.phase
      announce(frame.phase)
      if (systems[target]?.hostile && cancelled === null) briefing()
      updateCancel()
    }
    const p =
      cancelled === null
        ? elapsed / (duration + extra)
        : (cancelled / (duration + extra)) * (1 - (elapsed - cancelled) / recovery(cancelled))
    el('progress').style.transform = 'scaleX(' + Math.max(0, p) + ')'
  }
  function advance(dt) {
    if (!playing()) return
    dt = Math.max(0, dt)
    if (arrivalAge < 7) {
      arrivalAge += dt
      dirty = true
    }
    if (roll.seconds < settleSeconds + 0.5) roll.seconds += dt
    if (battle.active) {
      const moving = battle.moving
      battle.advance(dt)
      dirty ||= moving
      return
    }
    if (ship) {
      ship.time += dt
      if (ship.shield < 100) {
        restoreShields(ship, dt)
        showShields()
      }
    }
    if (!running) return
    elapsed += dt
    if (cancelled === null && !reduced && elapsed >= drop + extra) {
      roll.seconds = elapsed - exitHit - extra
      roll.angle = nextRoll
    }
    sample()
  }
  function syncTime() {
    advance(flightTime() - elapsed)
  }
  function tick(dt) {
    if (!manual) {
      if (running) syncTime()
      else if (battle.active || ship || roll.seconds < settleSeconds + 0.5 || arrivalAge < 7)
        advance(battle.active ? Math.min(0.25, dt) : dt)
    }
    const refresh = running || dirty
    dirty = false
    return refresh
  }
  function reset() {
    if (running) endFlightSound()
    battle.stop()
    battle.enable(false)
    running = false
    evacuation = null
    ship = null
    target = null
    aboard = false
    pointerBack = false
    current = 0
    orbit = inbound = null
    arrivalAge = Infinity
    visits.fill(0)
    baseBearing = 84
    roll.seconds = Infinity
    frame = { system: 0 }
    dirty = true
    update()
  }
  function shortcut(e) {
    if (!isOpen()) return false
    if (battle.active) return battle.shortcut(e)
    const k = e.code
    if (k === 'KeyK' && !plan.hidden) {
      if (!e.repeat) togglePlan()
      return true
    }
    const focus = panel.contains(e.target)
    const next = k === 'BracketRight' || (focus && k === 'ArrowRight')
    const prev = k === 'BracketLeft' || (focus && k === 'ArrowLeft')
    if (
      !running &&
      (next || prev || k === 'KeyJ') &&
      !tray.classList.contains('off') &&
      el('views').hidden &&
      el('help').hidden
    ) {
      if (e.repeat) return true
      if (k === 'KeyJ') {
        if (target === null) ui.notice('Select a destination first')
        else engageWarp()
      } else {
        let i = target ?? current
        do i = (i + (next ? 1 : -1) + systems.length) % systems.length
        while (i === current)
        select(i)
        if (focus) options[i].focus({ preventScroll: true })
      }
      return true
    }
    if ((running || target !== null) && k === 'KeyX') {
      if (!e.repeat) cancel()
      return true
    }
    if (focus && e.repeat && ['Space', 'Enter', 'NumpadEnter'].includes(k)) return true
    return false
  }
  engage.onclick = () => engageWarp()
  abort.onclick = cancel
  update()
  return {
    bind(n) {
      nav = n
    },
    roll,
    battle,
    command,
    repair,
    reset,
    tick,
    shortcut,
    beforePause() {
      if (running && !manual) syncTime()
    },
    get running() {
      return running
    },
    get active() {
      return aboard
    },
    get encounter() {
      return battle.state ?? evacuation
    },
    get ship() {
      return battle.state ?? ship
    },
    get view() {
      return frame.arrival ? inbound : orbit
    },
    get destination() {
      return cancelled !== null ? null : (target ?? (arrivalAge < 7 ? current : null))
    },
    get arrivalAge() {
      return frame.arrival ? elapsed - exitHit - extra : arrivalAge
    },
    get frame() {
      return frame
    },
    ...(manual ? { advance } : {}),
  }
}
