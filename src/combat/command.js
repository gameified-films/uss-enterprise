import {
  charging,
  distance,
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
import { stations } from './crew.js'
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
  KeyK: 'crew',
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
  const assignments = el('stations')
  const logs = stations.map((key) => [key, buttons[key], buttons[key].querySelector('small')])
  const labels = { helm: 'Helm', tactical: 'Tactical', shields: 'Shields' }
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
  function start(automatic = false, ship = null) {
    release()
    quietBattle()
    result = ''
    const initial = automatic === true ? { helm: true, tactical: true, shields: true } : automatic || {}
    match = encounter(manual ? (0.3 + count * 0.313) % 1 : Math.random(), battleSound, initial, ship)
    count++
    tactical = true
    ui.escape()
    ui.interaction()
    ui.notice('')
    battleSound({ kind: 'alert' })
    sync()
  }
  function restart() {
    if (!match?.state.failure?.settled) return
    el('killed').close()
    start(match.state.crew.assigned)
    navigate('restart')
  }
  el('restartBattle').onclick = restart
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
      !match.state.failure?.opened &&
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
      start(match.state.crew.assigned, match.state)
      navigate('focus')
    } else if (result && action === 'course') {
      const ship = match.state
      stop()
      navigate('course', ship)
    } else if (!end && (action === 'crew' || stations.includes(action))) {
      const { assigned } = match.state.crew
      ui.showControls()
      if (action === 'crew') {
        const enable = !stations.some((key) => assigned[key])
        for (const key of stations) match.delegate(key, enable)
        if (enable) release()
      } else match.delegate(action, !assigned[action])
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
    const ejecting = !!match?.state.failure?.opened
    tray.classList.toggle('ejecting', ejecting)
    if (el('view').inert !== ejecting) el('view').inert = ejecting
    root.hidden = !match
    if (!match) {
      el('watchBattle').hidden = true
      return
    }
    const s = match.state
    const f = s.failure
    const failure = f?.stage || ''
    if (root.dataset.failure !== failure) root.dataset.failure = failure
    if (f?.opened && !result) root.style.setProperty('--pressure', f.pressure)
    else if (root.style.getPropertyValue('--pressure')) root.style.removeProperty('--pressure')
    root.classList.toggle('clear', s.phase === 'victory')
    text(
      el('condition'),
      s.phase === 'victory'
        ? 'ALL CLEAR'
        : s.phase === 'defeat'
          ? f.opened
            ? 'HULL BREACH'
            : 'DISABLED'
          : s.escape
            ? 'WITHDRAWAL'
            : 'RED ALERT',
    )
    pad.hidden = !aboard || !!s.end
    buttons.scope.hidden = !aboard
    buttons.crew.hidden = pad.hidden
    const { assigned, reports, controls } = s.crew
    const delegated = stations.filter((k) => assigned[k])
    const auto = delegated.length > 0
    const watching = delegated.length === stations.length
    root.classList.toggle('assisted', auto)
    root.classList.toggle('watching', watching)
    el('watchBattle').hidden = !watching || !!s.end
    assignments.hidden = !auto || !!s.end
    text(el('commandMode'), auto ? 'Take control' : 'Auto battle')
    if (buttons.crew.getAttribute('aria-pressed') !== String(auto))
      buttons.crew.setAttribute('aria-pressed', String(auto))
    if (auto) {
      for (const [k, button, report] of logs) {
        const label = assigned[k] ? reports[k] || 'Standing by' : 'Manual'
        if (button.getAttribute('aria-pressed') !== String(assigned[k])) {
          button.setAttribute('aria-pressed', String(assigned[k]))
          button.setAttribute('aria-label', labels[k] + (assigned[k] ? ' · Take control' : ' · Assign crew'))
        }
        button.classList.toggle('override', label === 'Captain override')
        text(report, label)
      }
    }
    text(el('viewMode'), tactical ? 'Chair view' : 'Tactical view')
    outcome.hidden = !!f || !aboard || !result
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
    const range = Math.round(distance(s))
    text(
      el('bearingRange'),
      s.phase === 'victory'
        ? 'Lost'
        : s.phase === 'cloak'
          ? 'Cloaked'
          : s.lock || s.end
            ? range + ' km'
            : 'Scanning',
    )
    const canInterrupt = charging(s) && !s.torpedo && prelock > torpedoTime(s) + 0.03
    let msg = '',
      tone = ''
    if (f) {
      tone = 'danger'
      msg = f.outside
        ? 'Bridge pressure lost'
        : f.opened
          ? 'Venting · ' + Math.ceil(101 * f.pressure) + ' kPa'
          : f.fractured
            ? 'Bridge glass failing'
            : f.strikes
              ? 'Taking fire · ' + f.strikes + (f.strikes === 1 ? ' hit' : ' hits')
              : 'Power failure'
    } else if (s.end) {
      msg = s.phase === 'victory' ? 'Hostile destroyed' : 'Warp ready'
      tone = 'safe'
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
    else if (!s.enemyShield) msg = 'Target exposed · Fire in bursts'
    else msg = 'Fire in bursts to avoid overheating'
    if (auto && !s.end && !s.escape) {
      // Keep the central line quiet until the tactical situation changes.
      const officer = delegated.find((k) => s.crew.until[k] > s.time)
      if (officer && !incoming && (!canInterrupt || assigned.tactical))
        msg = labels[officer] + ' · Captain override'
      else if (s.phase === 'contact') msg = 'Sensors · Contact ahead'
      else if (s.phase === 'cloak' && !s.lock) msg = 'Sensors · Lost contact'
      else if (s.disruption > 0) msg = 'Tactical · Charge disrupted'
      else if (
        incoming &&
        assigned.helm &&
        assigned.shields &&
        s.crew.until.helm <= s.time &&
        s.crew.until.shields <= s.time
      ) {
        const eta = incoming.born + incoming.duration - s.time
        msg =
          clearance(s, incoming) > 0
            ? 'Helm · Clear of salvo'
            : s.guard > eta
              ? 'Shields · Braced for impact'
              : incoming.heavy
                ? 'Heavy plasma inbound'
                : 'Plasma salvo inbound'
      } else if (!incoming && assigned.tactical) {
        if (s.shots.length) msg = 'Tactical · Torpedo away'
        else if (canInterrupt || (s.heavy && prelock < 1.4)) msg = 'Heavy plasma charging'
        else if (s.expires > s.time && s.message.startsWith('Shields breached'))
          msg = 'Tactical · Enemy shields down'
        else if (s.expires <= s.time)
          msg = s.pass + ' · ' + (s.closure > 3 ? 'Closing' : s.closure < -3 ? 'Opening' : 'Steady range')
      }
    }
    if (!aboard && !f && (!auto || s.end || s.escape)) {
      msg =
        s.escape || s.phase === 'retreat'
          ? 'Returning to Sol'
          : touch.matches
            ? 'Views › Captain’s chair › Sit down'
            : 'Take command · 2 then E'
    }
    text(el('tacticalStatus'), msg)
    // Announce a change in the threat, never every tick of the countdown.
    text(el('tacticalNotice'), msg.replace(/\s*·?\s*\d+(?:\.\ds| kPa| hits?)/g, ''))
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
      ['left', -controls.x],
      ['right', controls.x],
      ['ahead', controls.forward],
      ['astern', -controls.forward],
    ]) {
      const limited = (k === 'left' || k === 'right' ? s.x : s.forward) === limits[k]
      buttons[k].classList.toggle('firing', v > 0 && !limited)
      buttons[k].classList.toggle('limit', limited)
    }
  }
  function advance(dt) {
    if (!match || match.state.failure?.settled) return
    const wasOpen = match.state.failure?.opened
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
    if (s.failure?.opened && !wasOpen) {
      release()
      ui.escape()
      navigate('eject')
    }
    if (s.failure?.settled) {
      result = 'defeat'
      sync()
      el('killed').showModal()
      return
    }
    const ready = !s.failure && (s.phase === 'retreat' || s.time - s.end > 3.28)
    if (s.end && !result && ready) {
      release()
      ui.showControls()
      if (s.phase === 'retreat') {
        stop()
        navigate('retreat', s)
        return
      }
      result = s.phase
      text(el('resultTitle'), 'Orbit secured')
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
      const summary = s.interrupted
        ? s.interrupted + ' heavy ' + (s.interrupted === 1 ? 'attack' : 'attacks') + ' interrupted.'
        : 'Kharon is clear.'
      text(el('resultNote'), summary + ' Hull at ' + s.hull + '%. Only shields recharge.')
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
      return !!match && (!result || match.state.time - match.state.end < 4.65)
    },
    get tactical() {
      return !!match && tactical && aboard
    },
  }
}
