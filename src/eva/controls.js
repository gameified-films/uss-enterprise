import './eva.css'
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
    }
    ui.seatPrompt(null, false)
    state = ''
  }
  function draw(s) {
    const { phase, feet, pressure, time } = s
    const outside = phase === 'deck'
    const near = outside && feet.nearHatch
    const toWindow = feet?.goal === windowStop
    const toHatch = feet?.goal === hatch
    const loadingHull = phase === 'vacuum' && !feet
    const action = (outside && (!near || feet.goal)) || loadingHull ? null : actions[phase]
    ui.seatPrompt(action, false)
    guide.hidden = !outside || (feet.nearGlass && !toWindow)
    recall.hidden =
      (near && !toHatch) ||
      ['board', 'descend', 'fill', 'stow', 'return', 'lift'].includes(phase) ||
      s.recalled
    text(guide.lastElementChild, toWindow ? 'Stop walk' : 'Walk to glass')
    text(recall.lastElementChild, outside ? (toHatch ? 'Stop walk' : 'Walk to hatch') : 'Return')
    const next = phase + (near ? '-hatch' : '')
    if (state !== next) {
      state = next
      root.dataset.eva = phase
      text(el('lockName'), outside ? systems[warp.frame.system].name + '  /  EVA' : 'Port airlock')
      meter.classList.toggle('onHull', outside)
      el('equalize').hidden = !durations[phase]
    }
    let detail = status[phase]
    if (!s.cabinReady && time >= 1.06) detail = 'Preparing airlock'
    if (loadingHull) detail = 'Preparing hull'
    if (phase === 'cycle')
      detail = time < 1.39 ? 'Boarding platform' : pressure > 0 ? 'Venting chamber' : 'Vacuum · Tether locked'
    if (phase === 'fill') detail = time < 1.19 ? 'Securing hatch' : 'Restoring pressure'
    if (outside) {
      detail = feet.goal
        ? s.recalled
          ? 'Returning · Move to take over'
          : 'Guided walk · Move to take over'
        : feet.breach
          ? 'Holding at hull breach'
          : feet.rim
            ? 'Holding at saucer rim'
            : feet.nearGlass
              ? 'Deck 01 · Bridge'
              : 'Mag boots · Tether locked'
    }
    if (!outside && s.recalled) detail = 'Safe return · ' + detail
    text(el('lockPhase'), detail)
    text(
      el('lockReading'),
      outside
        ? Math.round(distance(feet.p, toWindow ? windowStop : hatch)) +
            ' m ' +
            (toWindow ? 'to glass' : 'to hatch')
        : Math.round(pressure * 101) + ' kPa',
    )
    if (durations[phase])
      el('equalize').firstElementChild.style.transform =
        'scaleX(' + Math.min(1, time / durations[phase]) + ')'
    face.style.opacity = s.helmet
    el('view').style.opacity = 1 - s.blind
  }
  return { offer, show, draw }
}
