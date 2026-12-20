// The three stations share one clock with the battle. They can only request
// the same controls the seated captain has. Walking away leaves orders in force.
export const stations = ['helm', 'tactical', 'shields']
const clamp = (x, limit = 1) => Math.max(-limit, Math.min(limit, x))

export function bridgeCrew(s, seed, assignments, order, charging, torpedoTime) {
  const assigned = { helm: false, tactical: false, shields: false }
  const until = { helm: 0, tactical: 0, shields: 0 }
  const reports = { helm: '', tactical: '', shields: '' }
  const controls = { x: 0, forward: 0, fire: false }
  s.crew = { assigned, until, reports, controls }
  function delegate(station, on) {
    if (s.end || !stations.includes(station)) return
    assigned[station] = !!on
    until[station] = 0
    reports[station] = ''
  }
  for (const station of stations) delegate(station, assignments[station])
  function override(station) {
    if (assigned[station] && !s.end) until[station] = s.time + 2.5
  }
  function captain(action) {
    if (action === 'boost') override('shields')
    if (action === 'fire' || action === 'torpedo') override('tactical')
    order(action)
  }

  // Keep the two random streams independent. A different handoff or frame
  // rate must not change the warbird's attack pattern.
  let sequence = (seed * 4294967296) ^ 0x93b742ed
  function random() {
    sequence = (Math.imul(1664525, sequence) + 1013904223) >>> 0
    return sequence / 4294967296
  }
  const phase = random() * Math.PI * 2
  const skill = random()
  let intercept = true
  let volley = -1,
    react = 0,
    dodge = 0,
    protect = false,
    course = 0
  let nextBurst = 0,
    firing = false,
    trigger = 0
  const free = (station) => assigned[station] && s.time >= until[station]
  function resolve(input) {
    const t = s.time
    const bolt = s.incoming[0]
    const eta = bolt ? bolt.born + bolt.duration - t : Infinity
    if (input.x || input.forward) override('helm')
    if (input.fire) override('tactical')
    controls.x = input.x || 0
    controls.forward = input.forward || 0
    controls.fire = !!input.fire
    if (s.volley !== volley) {
      volley = s.volley
      course = 14 + random() * 25
      intercept = random() < 0.19 + 0.59 * skill
      if (bolt) {
        const side = Math.abs(bolt.lock) > 8 ? -Math.sign(bolt.lock) : Math.sign(bolt.lock - s.x) || 1
        dodge = side * (0.78 + random() * 0.22)
        react = t + 0.61 + random() * (1.11 - skill * 0.61)
        protect = random() < 0.22 + 0.51 * skill
      }
    }
    const evade = bolt && t >= react
    if (free('helm')) {
      // Alternate a fighting approach with a wide turn. Pick one side of
      // the frozen intercept per volley, then brake after clearing the lane.
      const along = 9 + 34 * Math.sin(t * 0.157 + phase) + 13 * Math.sin(t * 0.32)
      const abeam = course * Math.cos(t * 0.194 + phase)
      controls.forward = clamp((along - s.forward - 0.64 * s.speed) / 16, 0.78)
      controls.x = clamp((abeam - s.x - s.vx * 0.52) / 21, 0.78)
      if (evade) controls.x = (s.x - bolt.lock) * Math.sign(dodge) < 22 ? dodge : 0
      reports.helm = evade
        ? dodge < 0
          ? 'Break to port'
          : 'Break to starboard'
        : controls.forward > 0.16
          ? 'Forward impulse'
          : controls.forward < -0.16
            ? 'Reverse impulse'
            : 'Hold course'
    }
    if (free('shields')) {
      // Cover a late turn or take the heavy shot on the field. The same
      // ten-second cooldown applies if the captain has already used it.
      if (
        bolt &&
        !s.recharge &&
        eta < 0.54 &&
        protect &&
        (bolt.heavy || Math.abs(s.x + s.vx * eta - bolt.lock) < 14 || !free('helm'))
      )
        order('boost')
      reports.shields = s.guard
        ? 'Boost active'
        : s.recharge
          ? 'Recharging'
          : s.shield < 1
            ? 'Shields down'
            : bolt
              ? 'Tracking plasma'
              : 'Standing by'
    }
    if (free('tactical')) {
      if (t >= nextBurst) {
        firing = !firing
        nextBurst = t + (firing ? 1.08 + random() * 1.5 : 1.13 + random() * 1.65)
      }
      if (s.heat > 84 || !s.lock) {
        firing = false
        nextBurst = t + (s.lock ? 1.97 : 0.55)
      }
      const interrupt = intercept && charging(s) && s.nextVolley - t > torpedoTime(s) + 0.22
      if (!s.lock || s.torpedo || (s.enemyShield && !interrupt)) trigger = 0
      else if (!trigger) trigger = t + 0.32 + 0.52 * random()
      else if (t >= trigger) {
        order('torpedo')
        trigger = 0
      }
      controls.fire = firing && s.lock && !s.overheat
      reports.tactical = !s.lock
        ? 'Scanning'
        : s.shots.length
          ? 'Torpedo away'
          : trigger
            ? 'Tube ready'
            : controls.fire
              ? 'Firing phasers'
              : 'Holding fire'
    }
    for (const station of stations) {
      if (!assigned[station]) reports[station] = 'Manual'
      else if (!free(station)) reports[station] = 'Captain override'
    }
    return controls
  }
  return { resolve, captain, delegate }
}
