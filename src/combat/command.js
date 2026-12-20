import {
  charging,
  clearance,
  dangerWidth,
  encounter,
  limits,
  brace,
  jump,
  recharge,
  reload,
  torpedoTime,
} from './encounter.js'
import { battleSound, quietBattle } from '../sound.js'
import './command.css'

const actions = {
  KeyA: 'left',
  KeyD: 'right',
  KeyW: 'ahead',
  KeyS: 'astern',
  Space: 'fire',
  KeyT: 'torpedo',
  KeyQ: 'boost',
  KeyX: 'escape',
  KeyB: 'scope',
  KeyJ: 'retry',
  KeyC: 'course',
}
const motion = ['left', 'right', 'ahead', 'astern']
const el = (id) => document.getElementById(id)
const seconds = (t) => Math.max(0, t).toFixed(1) + 's'
const text = (element, value) => {
  if (element.textContent !== value) element.textContent = value
}
export function commandDeck(ui, manual, navigate) {
  const tray = el('interface'),
    root = el('combat'),
    pad = el('orders'),
    outcome = el('outcome')
  const buttons = Object.fromEntries(
    [...root.querySelectorAll('[data-order]')].map((b) => [b.dataset.order, b]),
  )
  const gauges = ['shield', 'hull', 'enemyShield', 'enemyHull'].map((k) => [
    k,
    el(k),
    el(k).querySelector('i'),
    el(k).querySelector('b'),
  ])
  const readouts = ['fire', 'torpedo', 'boost', 'escape'].map((k) => [
    k,
    buttons[k].querySelector('i'),
    buttons[k].querySelector('small'),
  ])
  const marker = el('position'),
    lane = el('fireLane')
  const escapeLabel = buttons.escape.querySelector('span').firstChild
  const touch = matchMedia('(pointer: coarse)')
  let match = null,
    aboard = false,
    tactical = true,
    result = '',
    count = 0
  const held = new Map()
  // A tap can begin and end between frames. Give it a short impulse on
  // the game clock, with longer holds taking over seamlessly.
  const taps = new Map()
  const input = { x: 0, forward: 0, fire: false }
  let stickX = 0,
    stickY = 0
  function release() {
    held.clear()
    taps.clear()
    input.x = input.forward = 0
    input.fire = false
    stickX = stickY = 0
  }
  function enable(on) {
    release()
    aboard = on
    sync()
  }
  function start() {
    release()
    quietBattle()
    result = ''
    match = encounter(manual ? (0.3 + count * 0.313) % 1 : Math.random(), battleSound)
    count++
    tactical = true
    ui.escape()
    ui.interaction()
    ui.notice('')
    battleSound({ kind: 'alert' })
    sync()
  }
  function stop() {
    release()
    quietBattle()
    match = null
    result = ''
    sync()
  }
  function allowed() {
    return (
      match &&
      aboard &&
      !el('experience').inert &&
      !document.hidden &&
      el('views').hidden &&
      el('help').hidden
    )
  }
  function issue(action, token) {
    if (!allowed()) return
    const end = !!match.state.end
    if (action === 'scope') {
      tactical = !tactical
      navigate('focus')
    } else if (result && action === 'retry') {
      start()
      navigate('focus')
    } else if (result && action === 'course') {
      stop()
      navigate('course')
    } else if (!end) {
      if (motion.includes(action)) {
        const opposite = motion[motion.indexOf(action) ^ 1]
        taps.delete(opposite)
        taps.set(action, 0.15)
      }
      if (motion.includes(action) || action === 'fire') held.set(token, action)
      match.order(action)
    }
    sync()
  }
  function shortcut(e) {
    if (!allowed()) return false
    const action = actions[e.code]
    if (!action) return false
    // Screen readers and keyboard navigation can activate focused buttons.
    if (e.code === 'Space' && e.target.closest?.('button') && e.target.matches(':focus-visible')) return false
    if (!e.repeat) issue(action, e.code)
    return true
  }
  window.addEventListener('keyup', (e) => held.delete(e.code))
  // Return mouse focus from the sound / fullscreen dock. The next Space
  // should fire even if a pointer click on the dock preceded the key.
  el('dock').addEventListener('click', (e) => {
    if (e.detail && allowed()) el('view').focus({ preventScroll: true })
  })
  for (const [key, button] of Object.entries(buttons)) {
    // Browsers can suppress click for the second finger of a chord.
    // Dispatch flight orders once per pointer, including the second thumb.
    // Keep release-to-confirm for the two debrief actions.
    const press = key !== 'retry' && key !== 'course'
    button.addEventListener('pointerdown', (e) => {
      if (!press || e.button !== 0) return
      e.preventDefault()
      button.setPointerCapture(e.pointerId)
      issue(key, e.pointerId)
    })
    for (const type of ['pointerup', 'pointercancel', 'lostpointercapture'])
      button.addEventListener(type, (e) => held.delete(e.pointerId))
    button.addEventListener('click', (e) => {
      if (!press || e.detail === 0) {
        const token = 'click'
        issue(key, token)
        held.delete(token)
      }
      if (!el('experience').inert) el('view').focus({ preventScroll: true })
    })
    button.oncontextmenu = (e) => e.preventDefault()
  }
  function sync() {
    tray.classList.toggle('engaged', !!match)
    root.hidden = !match
    if (!match) return
    const s = match.state
    root.classList.toggle('clear', s.phase === 'victory')
    text(
      el('condition'),
      s.phase === 'victory'
        ? 'ALL CLEAR'
        : s.phase === 'defeat'
          ? 'DISTRESS'
          : s.escape
            ? 'WITHDRAWAL'
            : 'RED ALERT',
    )
    pad.hidden = !aboard || !!s.end
    buttons.scope.hidden = !aboard
    text(el('viewMode'), tactical ? 'Chair view' : 'Tactical view')
    outcome.hidden = !aboard || !result
    for (const b of Object.values(buttons)) if (b.disabled === aboard) b.disabled = !aboard
    for (const [k, m, bar, number] of gauges) {
      const v = Math.ceil(s[k])
      if (m.dataset.level !== String(v)) {
        bar.style.transform = 'scaleX(' + v * 0.01 + ')'
        m.dataset.level = v
        m.classList.toggle('critical', v <= 20)
        text(number, v + '%')
      }
    }
    // Keep evasive instructions independent of the local casualty readout.
    const damage = s.faults.at(-1)
    const damageSite = el('damageSite')
    const active = damage && s.time - damage.born < 3.1
    damageSite.classList.toggle('warning', !!active)
    const locations = {
      aft: 'Aft hit',
      canopy: 'Bridge hit',
      relay: 'Relay trip',
      helm: damage?.side < 0 ? 'Helm hit' : 'Nav hit',
    }
    text(damageSite, active ? locations[damage.site] : 'NCC-1701')
    const incoming = s.incoming[0]
    const prelock = s.nextVolley - s.time
    const distance = Math.round(-s.target.z)
    text(
      el('bearingRange'),
      s.phase === 'victory'
        ? 'Lost'
        : s.phase === 'cloak'
          ? 'Cloaked'
          : s.lock || s.end
            ? distance + ' km'
            : 'Scanning',
    )
    const canInterrupt = charging(s) && !s.torpedo && prelock > torpedoTime(s) + 0.03
    let msg = '',
      tone = ''
    if (s.end) {
      msg = { victory: 'Hostile destroyed', defeat: 'Hull integrity lost', retreat: 'Warp ready' }[s.phase]
      tone = s.phase === 'defeat' ? 'danger' : 'safe'
    } else if (incoming) {
      const eta = incoming.born + incoming.duration - s.time
      const clear = clearance(s, incoming) > 0
      const type = incoming.heavy ? 'Heavy plasma' : 'Incoming'
      const direction = incoming.lock > 14 ? 'left' : incoming.lock < -14 ? 'right' : ''
      const evade = direction ? 'Dodge ' + direction : 'Dodge or boost'
      msg = type + ' · ' + seconds(eta) + ' · ' + (clear ? 'Clear' : s.guard > eta ? 'Braced' : evade)
      tone = clear || s.guard > eta ? 'safe' : 'danger'
    } else if (s.escape) {
      msg = 'Emergency warp in ' + seconds(s.escape)
    } else if (s.phase === 'contact') msg = 'Red alert · Acquiring hostile'
    else if (s.disruption > 0) {
      msg = 'Heavy plasma interrupted'
      tone = 'safe'
    } else if (canInterrupt) {
      msg = 'Heavy charge · Torpedo to interrupt'
      tone = 'counter'
    } else if (s.expires > s.time) msg = s.message
    else if (prelock < 1.4) {
      msg = s.heavy ? 'Heavy plasma charging' : 'Warbird charging'
      tone = 'danger'
    } else if (!s.lock) msg = 'Cloaked · Lock lost'
    else if (!s.enemyShield && !s.torpedo) msg = 'Target exposed · Use torpedoes'
    else if (s.overheat) msg = 'Phasers cooling'
    else if (!s.enemyShield) msg = 'Target exposed · Hold phasers'
    else msg = 'Hold phasers to drain enemy shields'
    if (!aboard) {
      msg =
        s.escape || s.phase === 'retreat'
          ? 'Returning to Sol'
          : touch.matches
            ? 'Views › Captain’s chair › Sit down'
            : 'Take command · 2 then E'
    }
    text(el('tacticalStatus'), msg)
    // Announce a change in the threat, never every tick of the countdown.
    text(el('tacticalNotice'), msg.replace(/\s*·?\s*\d+\.\ds/g, ''))
    if (root.dataset.tone !== tone) root.dataset.tone = tone
    if (!aboard || s.end) return
    // Plot the ship inside its maneuver limits. The red band is the frozen
    // intercept, projected from the same lock used to resolve each impact.
    const width = limits.right - limits.left
    const across = (x) => (100 * (x - limits.left)) / width
    marker.style.left = across(s.x).toFixed(2) + '%'
    marker.style.top = ((100 * (limits.ahead - s.forward)) / (limits.ahead - limits.astern)).toFixed(2) + '%'
    lane.hidden = !incoming
    if (incoming) {
      const danger = dangerWidth(incoming)
      const start = Math.min(100, Math.max(0, across(incoming.lock - danger)))
      const end = Math.min(100, across(incoming.lock + danger))
      lane.style.left = start + '%'
      lane.style.width = Math.max(0, end - start) + '%'
    }
    const values = {
      fire: [s.heat / 100, s.overheat ? 'Cooling' : Math.round(s.heat) + '% heat', s.overheat || !s.lock],
      torpedo: [
        1 - s.torpedo / reload,
        s.torpedo ? seconds(s.torpedo) : canInterrupt ? 'Interrupt' : s.lock ? 'Ready' : 'No lock',
        s.torpedo || !s.lock,
      ],
      boost: [
        s.guard ? s.guard / brace : 1 - s.recharge / recharge,
        s.guard ? 'Active' : s.recharge ? seconds(s.recharge) : 'Ready',
        s.recharge,
      ],
      escape: [s.escape ? 1 - s.escape / jump : 0, s.escape ? seconds(s.escape) : '5s spool', false],
    }
    for (const [k, bar, label] of readouts) {
      const [v, status, dim] = values[k]
      text(label, status)
      bar.style.transform = 'scaleX(' + v.toFixed(3) + ')'
      buttons[k].classList.toggle('standby', !!dim)
    }
    buttons.boost.classList.toggle('firing', s.guard > 0)
    const retreat = s.escape ? 'Cancel ' : 'Retreat '
    if (escapeLabel.nodeValue !== retreat) escapeLabel.nodeValue = retreat
    buttons.torpedo.classList.toggle('counter', canInterrupt)
    buttons.escape.classList.toggle('firing', s.escape > 0)
    buttons.fire.classList.toggle('firing', s.nextPulse > s.time && !s.overheat)
    buttons.fire.classList.toggle('hot', s.heat > 75 || s.overheat)
    for (const [k, v] of [
      ['left', -input.x],
      ['right', input.x],
      ['ahead', input.forward],
      ['astern', -input.forward],
    ]) {
      const limited = (k === 'left' || k === 'right' ? s.x : s.forward) === limits[k]
      buttons[k].classList.toggle('firing', v > 0 && !limited)
      buttons[k].classList.toggle('limit', limited)
    }
  }
  function advance(dt) {
    if (!match) return
    const keys = new Set(held.values())
    const active = (key) => Number(keys.has(key) || taps.has(key))
    input.fire = keys.has('fire')
    do {
      input.x = Math.max(-1, Math.min(1, active('right') - active('left') + stickX))
      input.forward = Math.max(-1, Math.min(1, active('ahead') - active('astern') - stickY))
      const span = taps.size ? Math.min(dt, ...taps.values()) : dt
      match.advance(span, input)
      dt -= span
      for (const [key, remaining] of taps) {
        if (remaining <= span) taps.delete(key)
        else taps.set(key, remaining - span)
      }
    } while (dt > 0)
    const s = match.state
    if (s.end && !result && (s.phase === 'retreat' || s.time - s.end > 1.88)) {
      release()
      if (s.phase === 'retreat') {
        stop()
        navigate('retreat', s)
        return
      }
      result = s.phase
      const won = result === 'victory'
      text(el('resultTitle'), won ? 'Orbit secured' : 'Ship disabled')
      text(
        el('resultStats'),
        Math.round(s.end) +
          's in combat · ' +
          s.dodged +
          ' evaded · ' +
          s.blocked +
          ' blocked · ' +
          s.breaches +
          (s.breaches === 1 ? ' breach' : ' breaches'),
      )
      const tip =
        s.blocked === 0
          ? 'Boost shields just as a green salvo approaches.'
          : !s.dodged
            ? 'Strafe out of the red band on the impulse display.'
            : 'Interrupt a heavy charge with a torpedo.'
      const summary = s.interrupted
        ? s.interrupted + ' heavy ' + (s.interrupted === 1 ? 'attack' : 'attacks') + ' interrupted.'
        : 'Kharon is clear.'
      text(el('resultNote'), won ? summary + ' Repair the hull and set a course.' : tip)
    }
    sync()
  }
  return {
    start,
    stop,
    advance,
    enable,
    release,
    shortcut,
    stick(x, y) {
      stickX = x
      stickY = y
    },
    get state() {
      return match?.state
    },
    get active() {
      return !!match
    },
    get moving() {
      return !!match && (!match.state.end || match.state.time - match.state.end < 3.5)
    },
    get tactical() {
      return !!match && tactical && aboard
    },
  }
}
