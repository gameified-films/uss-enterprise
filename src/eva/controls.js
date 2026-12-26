import './eva.css'
import { Vector3 } from 'three'
import { systems } from '../course.js'
import { durations } from './sequence.js'
import { distance, hatch, windowStop } from './surface.js'

const el = (id) => document.getElementById(id)
const actions = {
  locker: ['Suit up', 'Locker 01', 'M4 14v-4a8 8 0 1 1 16 0v4l-3 5H7Zm4 5v3h8v-3M6 9h12v5H6Z'],
  suited: [
    'Clip tether',
    'Port reel',
    'M9 14a4 4 0 0 0 6 0l5-5a4 4 0 0 0-6-6l-3 3m4 4a4 4 0 0 0-6 0l-5 5a4 4 0 0 0 6 6l3-3',
  ],
  secured: ['Cycle airlock', 'Step on lift', 'M3 18h18v3H3ZM12 14V3m-5 5 5-5 5 5'],
  vacuum: ['Open hatch', 'Ascend', 'M3 12V4h7v8M14 12V4h7v8M12 21V11m-4 5 4-5 4 5'],
  deck: ['Descend', 'Port hatch', 'M3 18h18v3H3ZM12 3v11m-5-5 5 5 5-5'],
  cancel: ['Stop welding', 'Repair in progress', 'M6 6l12 12M18 6 6 18'],
  landed: ['Stow suit', 'Locker 01', 'M4 4h16v16H4ZM8 8h8m-8 5h2'],
  lift: ['Return to bridge', 'Turbolift', 'M4 21V3h16v18M12 3v18M9 10v3m6-3v3'],
}
for (const [key, [verb, name, icon]] of Object.entries(actions)) actions[key] = { verb, name, icon }
const status = {
  ride: 'Transit to port airlock',
  locker: 'Chamber pressurized',
  suit: 'Sealing pressure suit',
  suited: 'Suit sealed',
  clip: 'Connecting lifeline',
  secured: 'Tether locked',
  vacuum: 'Vacuum · Tether locked',
  open: 'Opening outer hatch',
  board: 'Boarding platform',
  rise: 'Ascending to the hull',
  descend: 'Descending to airlock',
  landed: 'Safe to remove helmet',
  stow: 'Releasing seals',
  lift: 'Ready to return',
  return: 'Transit to bridge',
}
const text = (node, value) => {
  if (node.textContent !== value) node.textContent = value
}
function deckStatus({ feet, kit, recalled }) {
  const { goal, flight } = feet
  if (kit.work) return kit.progress ? 'Welding · ' + Math.floor(100 * kit.progress) + '%' : 'Aligning welder'
  if (goal) {
    if (recalled) return 'Returning · Move to take over'
    if (goal.aim) return goal.label + ' · ' + Math.round(distance(feet.p, goal)) + ' m to weld'
    return flight.active ? 'Guided flight · Move to take over' : 'Guided walk · Move to take over'
  }
  if (flight.active) {
    if (flight.target) return 'Landing · Seeking solid plating'
    if (flight.limited) return 'Tether limit'
    if (flight.braking) return 'Braking'
    if (flight.thrust) return 'Thrusters firing'
    return flight.speed < 0.05 ? 'Holding · Boots released' : 'Coasting · Boots released'
  }
  if (kit.report) return 'Sealed · +' + kit.restored + '% hull'
  if (kit.nearby) return kit.nearby.label + ' · Ready to weld'
  if (feet.breach) return 'Holding at hull breach'
  if (feet.rim) return 'Holding at saucer rim'
  return feet.nearGlass ? 'Deck 01 · Bridge' : 'Mag boots · Tether locked'
}

export function display(ui, warp) {
  const root = el('interface')
  const face = document.createElement('div')
  face.id = 'visor'
  face.hidden = true
  face.setAttribute('aria-hidden', 'true')
  root.before(face)
  const guide = el('toGlass'),
    recall = el('recall'),
    lift = el('portLift')
  const meter = el('suitMeter')
  const mag = el('magBoots'),
    damage = el('toDamage'),
    jets = el('jets')
  const mark = el('repairMark'),
    dot = new Vector3()
  const prompts = new WeakMap()
  function repairPrompt(site) {
    if (!prompts.has(site))
      prompts.set(site, {
        name: site.label + ' · +' + site.hit.loss + '%',
        verb: 'Weld',
        icon: 'M4 20l7-7m-3-3 6 6 4-4-6-6Zm7-6 1-2m3 5 3-1m-3 5 3 1',
      })
    return prompts.get(site)
  }
  // The visor brackets a real point on the ship. Hide it behind the eye
  // and during a weld so that the arc is visible without a reticle over it.
  function marker(s, eye) {
    const site = s.kit?.target ?? s.kit?.nearby
    if (!site || s.phase !== 'deck' || s.kit.work) {
      mark.hidden = true
      return
    }
    dot.copy(site.aim).project(eye)
    mark.hidden = Math.abs(dot.x) > 0.84 || Math.abs(dot.y) > 0.76 || dot.z > 1 || dot.z < -1
    if (mark.hidden) return
    mark.style.left = 50 + dot.x * 50 + '%'
    mark.style.top = 50 - dot.y * 50 + '%'
    text(mark.lastElementChild, Math.round(eye.position.distanceTo(site.aim)) + ' m')
  }
  let state = ''
  function offer(available, closed) {
    lift.hidden = !available
    lift.classList.toggle('besideDoor', !!closed)
  }
  function show(active) {
    root.classList.toggle('away', active)
    el('eva').hidden = !active
    lift.hidden = true
    face.hidden = !active
    if (!active) {
      delete root.dataset.eva
      face.style.cssText = ''
      el('view').style.opacity = ''
      mark.hidden = true
    }
    ui.seatPrompt(null, false)
    state = ''
  }
  function draw(s) {
    const { phase, feet, pressure, time, kit } = s
    const outside = phase === 'deck'
    const near = outside && feet.nearHatch
    const toWindow = feet?.goal === windowStop
    const toHatch = feet?.goal === hatch
    const loadingHull = phase === 'vacuum' && !feet
    const flight = feet?.flight
    const flying = outside && flight.active
    const service = outside && feet.goal?.aim
    const welding = outside && kit.work
    const remaining = kit?.remaining() ?? 0
    let action = actions[phase]
    if (loadingHull || (outside && (!near || feet.goal))) action = null
    if (outside && kit.nearby && !feet.goal && !flying) action = repairPrompt(kit.nearby)
    if (welding) action = actions.cancel
    ui.seatPrompt(action, false)
    mag.hidden = !outside || !!welding
    jets.hidden = !flying
    damage.hidden = !outside || !remaining || !!welding
    guide.hidden = !outside || !!welding || (feet.nearGlass && !toWindow)
    recall.hidden =
      (near && !toHatch) ||
      ['board', 'descend', 'fill', 'stow', 'return', 'lift'].includes(phase) ||
      s.recalled
    const go = flying ? 'Fly to ' : 'Walk to '
    const stop = flying ? 'Stop guide' : 'Stop walk'
    text(guide.lastElementChild, toWindow ? stop : go + 'glass')
    text(recall.lastElementChild, outside ? (toHatch ? stop : go + 'hatch') : 'Return')
    if (outside) {
      text(mag.lastElementChild, !flying ? 'Release boots' : flight.target ? 'Cancel landing' : 'Lock boots')
      text(damage.lastElementChild, service ? stop : 'Find damage · ' + remaining)
    }
    if (state !== phase) {
      state = phase
      root.dataset.eva = phase
      text(el('lockName'), outside ? systems[warp.frame.system].name + '  /  EVA' : 'Port airlock')
      meter.classList.toggle('onHull', outside)
    }
    el('equalize').hidden = !durations[phase] && !welding
    let detail = status[phase]
    if (!s.cabinReady && time >= 1.06) detail = 'Preparing airlock'
    if (loadingHull) detail = 'Preparing hull'
    if (phase === 'cycle')
      detail = time < 1.39 ? 'Boarding platform' : pressure > 0 ? 'Venting chamber' : 'Vacuum · Tether locked'
    if (phase === 'fill') detail = time < 1.19 ? 'Securing hatch' : 'Restoring pressure'
    if (outside) {
      detail = deckStatus(s)
      const hull = warp.ship?.hull ?? 100
      text(
        el('motionReading'),
        flying ? flight.speed.toFixed(1) + ' m/s' : remaining ? remaining + ' to repair' : 'Hull sealed',
      )
      text(el('healthReading'), hull + '% hull')
      meter.classList.toggle('damaged', hull < 100)
    }
    el('suitData').hidden = !outside || (!flying && !remaining && !kit.report)
    if (!outside && s.recalled) detail = 'Safe return · ' + detail
    text(el('lockPhase'), detail)
    text(
      el('lockReading'),
      flying
        ? Math.round(flight.altitude) + ' m up'
        : outside
          ? Math.round(distance(feet.p, toWindow ? windowStop : hatch)) +
            ' m ' +
            (toWindow ? 'to glass' : 'to hatch')
          : Math.round(pressure * 101) + ' kPa',
    )
    if (welding) el('equalize').firstElementChild.style.transform = 'scaleX(' + kit.progress + ')'
    else if (durations[phase])
      el('equalize').firstElementChild.style.transform =
        'scaleX(' + Math.min(1, time / durations[phase]) + ')'
    face.style.opacity = s.helmet
    el('view').style.opacity = 1 - s.blind
  }
  return { offer, show, draw, marker }
}
