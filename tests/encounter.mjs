import assert from 'node:assert/strict'
import * as T from 'three'
import { injury } from '../src/combat/injury.js'
import { ejection, turnLead, turnTime } from '../src/combat/ejection.js'
import { damageLights, response } from '../src/combat/response.js'
import { driftNacelle } from '../src/combat/nacelle.js'
import { commandDeck } from '../src/combat/command-deck.js'
import { glassZ, shellHeight, span, windshield } from '../src/layout.js'
import { findHold } from '../src/combat/handhold.js'
import {
  encounter,
  shipCondition,
  restoreShields,
  distance,
  limits,
  maxFaults,
  consoleDelay,
  ventTime,
  releaseTime,
  tumbleTime,
  incomingPoint,
  faultOrigin,
  socket,
  clearance,
  charging,
  deck,
  impactPoint,
  maxScars,
  reload,
  brace,
  recharge,
  torpedoTime,
} from '../src/combat/encounter.js'

function moveTo(sim, time, input) {
  assert(time >= sim.state.time)
  sim.advance(time - sim.state.time, input)
}
// Check audible releases against the physical projectiles. The second wing
// must wait for its own launch, even when both shots share an intercept.
const log = []
const run = encounter(0.3, (e) => log.push(e))
run.advance(1.84, { fire: true })
assert.equal(run.state.pulses.length, 2)
assert.equal(run.state.enemyShield, 100)
run.advance(3.5, { fire: true })
const banks = log.filter((e) => e.kind === 'phaser')
assert.equal(new Set(banks.map((e) => e.point.x)).size, 6)
const spacing = banks.slice(1).map((e, i) => e.born - banks[i].born)
assert(Math.min(...spacing) > 0.17 && Math.min(...spacing) < 0.21)
assert(Math.max(...spacing) > 0.4 && Math.max(...spacing) < 0.47)
const firstHit = log.find((e) => e.kind === 'strike')
assert(firstHit.born >= banks[0].born + banks[0].duration)
assert(firstHit.born - banks[0].born - banks[0].duration <= 1 / 60)
const [lead, trail] = run.state.incoming
assert(lead.origin && !trail.origin && lead.lock === trail.lock)
const launch = { ...lead.origin }
run.advance(0.25, { x: 1 })
assert.deepEqual(lead.origin, launch)
assert(trail.origin && Math.abs(trail.origin.x - lead.origin.x) > 20)
assert.equal(log.filter((e) => e.kind === 'plasma').length, 2)
run.advance(35, { fire: true })
assert(log.some((e) => e.kind === 'secondary' && e.local))
assert(log.some((e) => e.kind === 'secondary' && !e.local))

const fresh = encounter(0.3)
const s = fresh.state
assert.equal(s.phase, 'contact')
fresh.order('fire')
fresh.order('torpedo')
assert(!s.heat && !s.torpedo)
moveTo(fresh, 2.5)
assert(s.lock)
fresh.order('fire')
const heat = s.heat
assert(heat && s.enemyShield === 100 && s.pulses.length === 1)
fresh.advance(0.15)
assert.equal(s.enemyShield, 100)
fresh.order('fire')
assert.equal(s.heat, heat)
fresh.order('torpedo')
assert.equal(s.torpedo, reload)
fresh.order('torpedo')
assert.equal(s.shots.length, 1)
fresh.advance(s.shots[0].duration + 0.02, { fire: true })
assert.equal(s.shots.length, 0)
assert(s.enemyShield < 100 && s.hits >= 3)
assert.equal(s.enemyHull, 100)
moveTo(fresh, 6.05, { fire: true })
assert(s.overheat)
const first = s.hits
fresh.advance(0.8, { fire: true })
assert.equal(s.hits, first)
fresh.advance(3.6)
assert(!s.overheat && !s.torpedo && s.heat < 2)
assert(s.shield < 100 && s.hull === 100 && s.scars.length === 0)
moveTo(fresh, 18)
assert(!s.lock && s.visibility === 0)
fresh.order('torpedo')
assert.equal(s.torpedo, 0)
fresh.order('fire')
assert.equal(s.hits, first)
moveTo(fresh, 22.1)
assert(s.lock && s.incoming.length > 0)
const impact = s.incoming[1].born + s.incoming[1].duration
moveTo(fresh, impact - 0.04)
assert.equal(s.shield, 0)
assert.equal(s.hull, 100)
const hole = impactPoint(s, s.incoming[0])
moveTo(fresh, impact + 0.04)
assert.equal(s.hull, 86)
assert.equal(s.scars.length, 1)
assert.equal(s.scars[0].x, hole.x)
assert.equal(s.scars[0].z, hole.z)
assert.equal(hole.y, deck(hole.x, hole.z))
const scar = { ...s.scars[0] }
fresh.advance(0.8, { x: -1, forward: 1 })
assert(s.x < -8 && s.forward > 6)
assert.deepEqual(s.scars[0], scar)
fresh.advance(90)
assert.equal(s.phase, 'defeat')
assert.equal(s.hull, 0)
assert(s.scars.length > 1 && s.scars.length <= maxScars)
assert.deepEqual(s.scars[0], scar, 'The first hull hit must survive the entire bombardment')
assert(s.events.some((e) => e.kind === 'bombard'))
fresh.order('escape')
fresh.order('boost')
assert(!s.escape && !s.guard)

// Propulsion loss ends command authority. Wing shots already in flight
// still arrive, and all subsequent damage follows the simulation clock.
for (const seed of [0.3, 0.5, 0.85, 0, 0.1]) {
  const events = []
  const loss = encounter(seed, (e) => events.push(e))
  const ship = loss.state
  while (!ship.end && ship.time < 75) loss.advance(1 / 60)
  assert.equal(ship.phase, 'defeat')
  const f = ship.failure
  const frozen = ship.end
  const inbound = ship.incoming.slice()
  if (seed === 0.1) assert(inbound.length > 0)
  const start = distance(ship)
  const hits = ship.breaches
  assert.equal(f.stage, 'disabled')
  for (const action of ['escape', 'boost', 'fire', 'torpedo']) loss.order(action)
  loss.advance(4, { fire: true, x: 1 })
  assert.equal(f.stage, 'fractured')
  assert.equal(f.pressure, 1)
  assert(f.strikes >= 4 && ship.breaches === hits + f.strikes)
  assert(!ship.guard && !ship.escape && !ship.shots.length && !ship.pulses.length)
  for (const shot of inbound) assert(events.some((e) => e.kind === 'breach' && e.shot === shot))
  loss.advance(3)
  const last = ship.incoming.at(-1)
  assert(last.heavy && last.origin && !f.opened)
  assert.deepEqual(impactPoint(ship, last), f.point)
  assert(distance(ship) < start)
  loss.advance(0.5)
  assert.equal(f.stage, 'venting')
  assert(f.opened >= last.born + last.duration && f.opened < last.born + last.duration + 0.018)
  const vent = events.find((e) => e.kind === 'vent')
  assert.deepEqual(vent.point, f.point)
  assert.deepEqual(vent.console, f.console)
  assert(
    Math.sign(f.console.x) === Math.sign(f.point.x) && f.console.z > f.point.z + 4 && f.console.y < f.point.y,
  )
  const scorch = damageLights.consoleHit.value
  response({ ...ship, time: f.opened + consoleDelay - 1 / 60 }, false)
  assert(scorch.w < 0 && !damageLights.consoleGlow.value)
  response({ ...ship, time: f.opened + consoleDelay }, false)
  assert.equal(scorch.w, 0)
  assert(new T.Vector3().copy(scorch).distanceTo(f.console) < 1e-6 && damageLights.consoleGlow.value > 0)
  response(null, false)
  assert(scorch.w < 0 && !damageLights.consoleGlow.value)
  assert.equal(events.filter((e) => ['heavy', 'plasma'].includes(e.kind) && e.born > frozen).length, 7)
  let pressure = 1
  while (ship.time < f.opened + ventTime + 0.1) {
    loss.advance(1 / 60)
    assert(f.pressure <= pressure && f.pressure >= 0)
    pressure = f.pressure
  }
  assert.equal(f.stage, 'tumbling')
  assert(Math.abs(f.outside - f.opened - ventTime) < 1e-6)
  assert.equal(ventTime, 2.7)
  assert.equal(tumbleTime, 8.5)
  const atGlass = ship.breaches
  const atExit = structuredClone(ship.scars)
  loss.advance(f.outside + 3 - ship.time)
  assert(f.nacelle.hit > f.outside)
  assert.equal(f.nacelle.severed, 0)
  loss.advance(f.outside + tumbleTime - ship.time - 1 / 60)
  assert(!f.settled)
  assert.equal(pressure, 0)
  const count = events.length
  loss.advance(1 / 60)
  assert.equal(f.stage, 'lost')
  assert(Math.abs(f.settled - f.outside - tumbleTime) < 1e-6)
  assert.equal(f.rounds, 17)
  assert.equal(ship.breaches - atGlass, 15)
  assert.equal(ship.incoming.length, 2)
  assert(ship.incoming.every((shot) => shot.bombard && shot.born + shot.duration > f.settled))
  assert(f.nacelle.severed > f.nacelle.hit)
  assert(f.settled - f.nacelle.severed > 3)
  assert(!events.some((e) => e.born >= f.outside))
  assert.deepEqual(ship.scars.slice(0, atExit.length), atExit)
  assert.equal(ship.scars.length, atExit.length + 13) // two of the fifteen hit the nacelle
  assert(ship.scars.length <= maxScars)
  assert(ship.scars.slice(atExit.length).every((scar) => scar.born > f.outside))
  const still = structuredClone(ship)
  loss.advance(10, { fire: true, x: 1 })
  assert.deepEqual(ship, still)
  assert.equal(ship.end, frozen)
  assert.equal(events.length, count)
  assert.equal(events.filter((e) => e.kind === 'defeat').length, 1)
  assert.equal(events.filter((e) => e.kind === 'vent').length, 1)
  const batched = encounter(seed)
  batched.advance(ship.time)
  assert.deepEqual(batched.state.failure, f)
  assert.deepEqual(batched.state.scars, ship.scars)
}

// The pane must remain separate from the opaque shell so discarding
// shattered glass reveals the room, with no bright windows in its place.
const { deck: cabin, pane } = commandDeck()
assert.equal(pane.parent, cabin)
const surface = pane.geometry.attributes.position
for (let i = 0; i < surface.count; i++) {
  assert(Math.abs(surface.getZ(i) - glassZ(surface.getX(i))) < 1e-5)
  assert(Math.abs(Math.abs(surface.getY(i) - windshield.y) - windshield.height / 2) < 1e-5)
}
assert(Math.abs(surface.getX(0) + (windshield.width * span) / 2) < 1e-5)
cabin.updateMatrixWorld(true)
const top = new T.Box3().setFromObject(cabin).max.y
assert(Math.abs(top - (5.049 * 70 / 27.1 - 11.35)) < 0.001, 'Shell must meet the original crown')
// Both breach directions sweep past the bow, then frame the ship while the damaged
// engine separates as one rigid body. Check every tick and reuse the
// matrix across restarts to catch stale transforms.
const drift = new T.Matrix4()
for (const seed of [0.3, 0.85]) {
  const game = encounter(seed)
  game.advance(120)
  const f = game.state.failure
  const engine = f.nacelle
  const { side } = engine
  assert.equal(side, -Math.sign(f.point.x))
  const ray = new T.Raycaster(new T.Vector3(f.point.x, f.point.y * shellHeight, -10), new T.Vector3(0, 0, 1))
  const [front, inside] = ray.intersectObject(cabin)
  assert(front?.object === pane, 'Obstruction in front of the breach')
  assert(Math.abs(front.point.z - f.point.z) < 0.001)
  assert(inside.point.z > f.point.z + 1)
  const center = new T.Vector3(side * 33, 0, 132)
  const intake = new T.Vector3(side * 33, 1, 88)
  const tail = new T.Vector3(side * 33, 0, 220)
  const docked = new T.Matrix4()
  assert(driftNacelle(null, f.outside, drift).equals(docked))
  assert(driftNacelle(engine, engine.severed, drift).equals(docked))
  // A short run from the glass must never back up to gain momentum.
  for (const z of [-5.25, -3.2, 2.95]) {
    const path = ejection(false)
    const camera = new T.PerspectiveCamera()
    camera.position.set(0, z > 0 ? 2.03 : 1.71, z)
    const cabin = { ...f, outside: 0 }
    let previous = z
    for (let i = -Math.round(turnLead * 60); i <= 0; i++) {
      const time = f.outside + i / 60
      const { eye } = path(camera, { time, failure: cabin }, time)
      // The arm can recoil slightly while the fingertips release the rail.
      if (z < 0 || time - f.opened > releaseTime + 0.05) assert(eye.position.z <= previous + 1e-6)
      previous = eye.position.z
      if (!i) assert(eye.getWorldDirection(new T.Vector3()).z > 0.3)
    }
  }
  for (const aspect of [390 / 844, 1, 16 / 9, 3])
    for (const reduced of [false, true]) {
      const path = ejection(reduced)
      const camera = new T.PerspectiveCamera(55, aspect)
      let previous,
        angle = 0,
        sweep = 0,
        distance = 0
      let lastSpeed
      const cabin = { ...f, outside: 0 }
      const seam = path(camera, { time: f.outside, failure: cabin }, f.outside).eye
      const exit = seam.quaternion.clone()
      const exitFov = seam.fov
      const lead = Math.round(turnLead * 60)
      const end = Math.round(turnTime * 60)
      for (let i = reduced ? 0 : -lead; i <= 510; i++) {
        const time = f.outside + i / 60
        const { eye } = path(camera, { time, failure: i < 0 ? cabin : f }, time)
        const target = new T.Vector3().project(eye)
        if (!i && !reduced) {
          assert(eye.quaternion.angleTo(exit) < 1e-6)
          assert(Math.abs(eye.fov - exitFov) < 1e-6)
          const dir = eye.getWorldDirection(new T.Vector3())
          const bearing = Math.atan2(side * dir.x, -dir.z)
          assert(bearing > 0.6 * Math.PI && bearing < 0.86 * Math.PI, 'Face mostly aft by the sill')
        }
        if (reduced || i >= end)
          assert(Math.abs(target.x) < 0.24 && Math.abs(target.y) < 0.42 && Math.abs(target.z) < 1)
        // Keep the bridge in view by the first exterior impact, even in portrait.
        if (i === 54) assert(Math.abs(target.x) < 0.28 && Math.abs(target.y) < 0.42 && Math.abs(target.z) < 1)
        if (!reduced && i === Math.round((end - lead) / 2)) assert(eye.getWorldDirection(new T.Vector3()).x * side > 0.9)
        if (previous) {
          const delta = previous.angleTo(eye.quaternion)
          if (!reduced && i <= end) {
            assert(delta < 0.04)
            if (lastSpeed !== undefined) assert(Math.abs(delta - lastSpeed) < 0.0045)
            if (i === 0 || i === 1) assert(delta > 0.032, 'No stop or restart at the glass')
            if (i === end) assert(delta < 0.0015)
            lastSpeed = delta
            sweep += delta
          } else {
            assert(delta < 0.0025)
            angle += delta
          }
        }
        previous = eye.quaternion.clone()
        if (time < engine.severed) continue
        driftNacelle(engine, time, drift)
        const moved = center.clone().applyMatrix4(drift)
        const a = intake.clone().applyMatrix4(drift),
          b = tail.clone().applyMatrix4(drift)
        assert(Math.abs(a.distanceTo(b) - intake.distanceTo(tail)) < 1e-6)
        assert(moved.distanceTo(center) >= distance)
        distance = moved.distanceTo(center)
        for (const tip of [a, b]) {
          tip.project(eye)
          assert(Math.abs(tip.x) < 0.91 && Math.abs(tip.y) < 0.93 && Math.abs(tip.z) < 1)
        }
      }
      assert(distance > 45)
      assert(reduced ? sweep === 0 : sweep > 2.8 && sweep < 3.1)
      assert(reduced ? angle < 0.0001 : angle > 0.3 && angle < 0.75)
    }
}

// Edge marks begin after the console hit, stay still on pause and
// disappear before the first nacelle strike, even across skipped frames.
for (const reduced of [false, true]) {
  const debris = new T.Group()
  const apply = injury(debris, reduced)
  const mask = debris.getObjectByName('Peripheral injury')
  const { strength, side } = mask.material.uniforms
  for (const sign of [-1, 1]) {
    apply(consoleDelay, sign)
    assert.equal(mask.visible, false)
    apply(0.53, sign)
    assert.equal(side.value, sign)
    assert(mask.visible && strength.value > 0 && strength.value <= (reduced ? 0.55 : 1.15))
    const peak = strength.value
    apply(0.53, sign)
    assert.equal(strength.value, peak)
    apply(ventTime, sign)
    assert(mask.visible && strength.value < peak)
    apply(ventTime + 2.8, sign)
    assert(!mask.visible && !strength.value)
    apply(-1, sign)
    assert.equal(mask.visible, false)
  }
  assert.equal(debris.children.length, 1)
}

// Handholds are found in ship space once and survive a change of view.
const captain = { x: 0, y: 1.626, z: 1.241, yaw: 0, pitch: -0.132, fov: 66, seated: true }
const helm = { x: -0.994, z: -0.837, yaw: 0.079, type: 'crew' }
const seats = [helm, { x: 0, z: 1.32, yaw: 0, type: 'captain' }]
for (const side of [-1, 1]) {
  const here = (x, y, z) => findHold({ x, y, z }, null, seats, side)?.kind
  assert.equal(here(0, 2.03, 2.95), 'rail')
  assert.equal(here(-0.994, 1.86, -0.29), 'chair')
  assert.equal(here(0, 1.86, -0.7), 'console')
  assert.equal(here(0, 1.71, -3.2), undefined)
  assert.equal(findHold(helm, helm, seats, side).kind, 'console')
  const path = ejection(false, seats)
  const camera = new T.PerspectiveCamera(43, 16 / 9, 0.03, 30)
  camera.position.set(0, 1.82, -2.47)
  const f = { opened: 1, point: { x: 0.79 * side, y: 2.1, z: -6.16 } }
  const render = (age) => path(camera, { failure: f, time: 1 + age }, 3, captain)
  assert(render(0).eye.position.distanceTo(captain) < 1e-6)
  const { hand } = render(0.65)
  const anchor = hand.position.clone()
  assert.equal(Math.sign(anchor.x), side)
  camera.position.set(-2, 1.8, 0)
  assert(render(1.31).hand.position.distanceTo(anchor) < 0.026)
  const [suit] = hand.children
  const { position, normal } = suit.geometry.attributes
  const indices = suit.geometry.index
  assert(indices.count > 0 && indices.array.every(i => i < position.count))
  const held = position.array.slice()
  for (const age of [1.4, releaseTime, releaseTime + 0.14, releaseTime + 0.32]) {
    assert.equal(render(age).hand, hand)
    assert.equal(suit.geometry.index, indices)
    assert(position.array.every(Number.isFinite) && normal.array.every(Number.isFinite))
  }
  assert(!held.every((v, i) => v === position.array[i]), 'Fingers must unfold on release')
  render(1.31)
  assert.deepEqual(position.array, held, 'The pose should depend only on simulation time')
  const front = findHold({ x: 0, y: 2.03, z: 2.95 }, null, seats, side)
  const back = findHold({ x: 0, y: 2.03, z: 2.29 }, null, seats, side)
  assert(front.point.z < 2.52 && back.point.z > 2.65)
  assert(!render(releaseTime + 0.5).hand)
  // The armrest initially faces away from the turn. Sample the entire
  // release, including the switch from the cabin to the exterior.
  const sill = new T.Vector3(f.point.x, f.point.y * shellHeight, f.point.z)
  let last, speed, approach
  for (let i = -Math.round(turnLead * 60) - 1; i <= 54; i++) {
    if (!i) f.outside = f.opened + ventTime
    const { eye } = render(ventTime + i / 60)
    if (last) {
      const delta = last.angleTo(eye.quaternion)
      assert(delta < 0.05, 'Limit the peak speed from the chair')
      if (speed !== undefined) assert(Math.abs(delta - speed) < 0.0045, 'No twitch at release or the sill')
      speed = delta
    }
    if (i === -1) approach = sill.clone().sub(eye.position)
    if (!i) {
      assert(eye.position.distanceTo(sill) < 1e-6)
      const dir = eye.getWorldDirection(new T.Vector3())
      const bearing = Math.atan2(-side * dir.x, -dir.z)
      assert(bearing >= Math.PI * 0.6 && bearing < Math.PI * 0.86)
    }
    if (i === 1) assert(eye.position.clone().sub(sill).distanceTo(approach) < 0.02)
    last = eye.quaternion.clone()
  }
}

// Identical runs, except that one captain overheats just before launch.
// Keep the first pass unchanged and the new attack avoidable after cloak.
for (const [time, afterCloak] of [[5.3, false], [25.7, true]]) {
  const cool = encounter(0.3)
  const hot = encounter(0.3)
  cool.advance(time)
  hot.advance(time - 3.2)
  hot.advance(3.2, { fire: true })
  assert(hot.state.overheat && !cool.state.overheat)
  const volley = hot.state.incoming
  assert.equal(volley.length, cool.state.incoming.length)
  assert(volley.length > 0)
  for (const [i, shot] of volley.entries()) {
    const other = cool.state.incoming[i]
    assert.equal(shot.lock, other.lock)
    assert.equal(shot.duration, other.duration)
    assert(Math.abs(shot.power - other.power - (afterCloak ? 0.07 : 0)) < 1e-6)
  }
  assert(Math.abs(cool.state.nextVolley - hot.state.nextVolley - (afterCloak ? 0.2 : 0)) < 1e-6)
  const count = volley.length
  hot.advance(2, { x: 1 })
  assert.equal(hot.state.dodged, count)
}

// Counterplay depends on time of impact. A late launch must not erase
// a salvo already on its way to the Enterprise.
for (const early of [false, true]) {
  const counter = encounter(0.3)
  const a = counter.state
  moveTo(counter, 12.65)
  assert(charging(a))
  const release = a.nextVolley
  if (!early) moveTo(counter, release - 0.25)
  assert.equal(release - a.time > torpedoTime(a), early)
  counter.order('torpedo')
  moveTo(counter, release + 0.04)
  assert.equal(a.interrupted, early ? 1 : 0)
  assert.equal(a.incoming.length, early ? 0 : 1)
  assert.equal(a.disruption > 0, early)
  if (early) assert(a.enemyShield === 76 && a.enemyHull === 100)
  else assert(a.incoming[0].heavy)
}

const shield = encounter(0.21)
shield.advance(5.55)
shield.order('boost')
assert.equal(shield.state.guard, brace)
assert.equal(shield.state.recharge, recharge)
shield.advance(1.5)
assert.equal(shield.state.blocked, 2)
assert.equal(shield.state.shield, 100)
shield.advance(1.3)
shield.order('boost')
assert.equal(shield.state.guard, 0)
shield.advance(8)
assert.equal(shield.state.recharge, 0)
const avoid = encounter(0.16)
avoid.advance(5.4)
const bolt = avoid.state.incoming[0]
assert(clearance(avoid.state, bolt) < 0)
avoid.advance(0.98, { x: 1 })
assert(clearance(avoid.state, bolt) > 0)
const v = avoid.state.vx
avoid.advance(0.25)
assert(avoid.state.vx > 0 && avoid.state.vx < v)
avoid.advance(0.55)
assert.equal(avoid.state.dodged, 2)
assert.equal(avoid.state.shield, 100)
avoid.order('escape')
avoid.advance(0.9)
avoid.order('escape')
assert.equal(avoid.state.escape, 0)
avoid.order('escape')
avoid.advance(5)
assert.equal(avoid.state.phase, 'retreat')
assert.equal(avoid.state.failure, null)

// Check both new hard stops, including the instrument's wider orbital range.
const forward = encounter(0.3)
const reverse = encounter(0.3)
forward.advance(4, { x: 1, forward: 1 })
reverse.advance(4, { x: -1, forward: -1 })
assert.deepEqual([forward.state.x, forward.state.forward], [56, 62])
assert.deepEqual([reverse.state.x, reverse.state.forward], [-56, -45])
assert(-forward.state.target.z < -reverse.state.target.z)
assert.equal(forward.state.vx, 0)
assert.equal(reverse.state.speed, 0)
forward.advance(6, { forward: 1 })
reverse.advance(6, { forward: -1 })
assert(forward.state.parallax.y > 0.04 && forward.state.parallax.y < 0.045)
assert(reverse.state.parallax.y < -0.031 && reverse.state.parallax.y > -0.033)
assert(distance(reverse.state) - distance(forward.state) > 55)
assert(torpedoTime(reverse.state) > torpedoTime(forward.state))

// Neither a braced heavy torpedo nor a clean miss should trip the bridge.
for (const defend of ['boost', 'dodge', 'idle']) {
  const sim = encounter(0.3)
  const { state } = sim
  sim.advance(14.82)
  assert.equal(state.incoming.length, 1)
  assert(state.incoming[0].heavy)
  if (defend === 'boost') sim.order('boost')
  sim.advance(2.1, defend === 'dodge' ? { x: -1 } : {})
  if (defend === 'idle') {
    assert.equal(state.hull, 100)
    assert.deepEqual(
      state.faults.map((f) => f.site),
      ['relay'],
    )
  } else {
    assert.equal(state.faults.length, 0)
    assert.equal(defend === 'boost' ? state.blocked : state.dodged, 1)
  }
}

const hits = []
const exposed = encounter(0.3, (e) => {
  if (e.kind === 'breach' || e.kind === 'overload') hits.push(e)
})
exposed.advance(33.3)
const damage = exposed.state
assert.deepEqual(
  damage.faults.map((f) => f.site),
  ['relay', 'canopy', 'aft', 'helm'],
)
assert.equal(damage.breaches, damage.scars.length + 1)
assert(damage.scars.some((p) => p.x > 32))
assert(damage.scars.some((p) => p.x < -20))
assert(damage.scars.some((p) => p.z > 0))
assert(damage.scars.every((p) => p.y === deck(p.x, p.z)))
for (const hit of hits) {
  if (hit.kind === 'overload') assert.deepEqual(hit.point, faultOrigin(hit))
  else {
    const start = hit.shot.origin
    const final = incomingPoint(start, hit.point, 1)
    for (const axis of ['x', 'y', 'z']) assert(Math.abs(final[axis] - hit.point[axis]) < 0.00001)
    if (hit.shot.bridge) assert(hit.point.y > 3 && hit.point.z > -7)
    if (hit.point.z > 0) assert(Math.abs(incomingPoint(start, hit.point, 0.7).x) > 50)
  }
}
// Lock one mount and compare its position to the transformed model, even
// in a bank and after accumulated damage. No camera transforms are involved.
const { raider } = await import('../src/combat/raider.js')
const { Vector3 } = await import('three')
const ship = raider(),
  target = damage.target
ship.position.copy(target)
ship.rotation.set(target.pitch, target.yaw, target.bank, 'YXZ')
ship.updateMatrix()
const mount = new Vector3(21.8, -1.7, 9.6)
const position = socket(target, mount)
assert(mount.applyMatrix4(ship.matrix).distanceTo(position) < 0.00001)
ship.geometry.computeBoundingBox()
const width = ship.geometry.boundingBox.getSize(new Vector3()).x * ship.scale.x
assert(width > 90)
ship.geometry.dispose()
ship.material.dispose()

// Check fixed-step invariance across desktop, mobile, and intermittent
// callbacks. All impulses, plasma locks and scars must land on the same tick.
function replay(parts) {
  const sim = encounter(0.7)
  for (const input of [{ forward: 1, fire: true }, { x: 1 }, { x: -1, fire: true }, { fire: true }, {}]) {
    for (let j = 0; j < parts; j++) sim.advance(5 / parts, input)
    sim.order('torpedo')
  }
  return sim.state
}
for (const parts of [1, 17, 60, 144, 300, 720]) assert.deepEqual(replay(parts), replay(40))

// Delegation is per station. Held inputs take priority and leave the
// other stations active. All three step on simulated time, including the
// grace period after the last input and the timing of the next boost.
const all = { helm: true, tactical: true, shields: true }
const team = encounter(0.3, undefined, all)
const officers = team.state.crew
assert.deepEqual(officers.assigned, all)
team.delegate('tactical', false)
team.advance(4.1)
assert.equal(team.state.hits, 0)
assert.equal(team.state.enemyShield, 100)
assert(Math.abs(team.state.forward) > 3)
team.delegate('tactical', true)
team.advance(3.7, { forward: -1 })
assert.equal(officers.controls.forward, -1)
assert(team.state.hits > 0)
assert.equal(officers.reports.helm, 'Captain override')
team.advance(2.4)
assert.equal(officers.controls.forward, 0)
team.advance(0.2)
assert.notEqual(officers.reports.helm, 'Captain override')
assert(team.state.recharge > 0, 'Shields have already boosted')
team.order('torpedo')
team.order('boost')
team.advance(0.1)
assert.equal(officers.reports.tactical, 'Captain override')
assert.equal(officers.reports.shields, 'Captain override')
assert(!team.state.guard && team.state.torpedo > 0, 'Override cannot bypass cooldown')
team.advance(3)
assert(Object.values(officers.reports).every((v) => v && v !== 'Captain override'))
team.order('escape')
team.advance(5.2)
assert.equal(team.state.phase, 'retreat')
assert.equal(team.state.escape, 0)

const grouped = encounter(0.3, undefined, all)
const sliced = encounter(0.3, undefined, all)
grouped.advance(68)
for (let i = 0; i < 68 * 24; i++) sliced.advance(1 / 24)
assert.deepEqual(grouped.state, sliced.state)
assert.equal(grouped.state.phase, 'victory')
assert.equal(grouped.state.failure, null)

// A rematch keeps the shield charge available now. A long trip restores
// shields, with the same wounds and without replaying the original blasts.
const condition = shipCondition(grouped.state)
assert(condition.hull > 0 && condition.hull < 100)
assert(condition.scars.length && condition.faults.length)
assert(condition.shield > 0 && condition.shield < 100)
const rematch = encounter(0.613, undefined, all, condition)
assert.equal(rematch.state.shield, condition.shield)
assert.equal(rematch.state.hull, condition.hull)
grouped.advance(2)
assert(Math.abs(grouped.state.shield - condition.shield - 10) < 1e-6)
assert.equal(grouped.state.hull, condition.hull)
condition.time += 180
restoreShields(condition, 180)
const returnTrip = encounter(0.926, undefined, {}, condition)
const returning = returnTrip.state
assert.equal(returning.hull, condition.hull)
assert.equal(returning.shield, 100)
assert.equal(returning.enemyHull, 100)
assert.equal(returning.breaches, 0)
assert(!returning.events.length && !returning.incoming.length && !returning.shots.length)
for (const key of ['scars', 'frameHits', 'faults']) {
  const expected = condition[key].map((hit) => ({ ...hit, born: hit.born - condition.time }))
  assert.deepEqual(returning[key], expected)
  assert.notEqual(returning[key], condition[key])
}
response(condition, false)
assert.equal(damageLights.faults.value, condition.faults.length)
const oldScars = structuredClone(returning.scars)
returnTrip.advance(90)
assert(returning.failure.settled)
assert(returning.scars.length > oldScars.length && returning.scars.length <= maxScars)
assert.deepEqual(returning.scars.slice(0, oldScars.length), oldScars)

const passes = new Set()
const times = []
let won = 0,
  interrupted = 0,
  defended = 0,
  dodged = 0
for (let n = 0; n < 100; n++) {
  const sim = encounter(n / 100, undefined, all)
  const s = sim.state
  let last = null
  for (let tick = 0; tick < 900 && !s.end; tick++) {
    sim.advance(0.1)
    assert(!s.escape)
    if (s.time < 0.5) assert(distance(s) > 400)
    assert(distance(s) >= 182 && distance(s) < 520)
    if (last !== null) assert(Math.abs(last - distance(s)) < 10)
    last = distance(s)
    if (s.lock) passes.add(s.pass)
    assert(Math.abs(s.parallax.x) < 0.019 && Math.abs(s.parallax.y) < 0.045)
    assert(Object.values(s.framing).every(Number.isFinite))
  }
  assert(s.end > 34 && s.end < 90)
  assert(s.phase === 'victory' || s.phase === 'defeat')
  if (s.phase === 'victory') {
    won++
    const repairable = [...s.scars, ...s.frameHits].reduce((total, hit) => total + hit.loss, 0)
    assert.equal(s.hull + repairable, 100)
  }
  interrupted += s.interrupted
  defended += s.blocked
  dodged += s.dodged
  times.push(s.end)
}
times.sort((a, b) => a - b)
assert(won >= 60 && won <= 72, 'Keep crew battles challenging and winnable')
assert(times[50] > 49 && times[50] < 70 && times.at(-1) - times[0] > 10)
assert.deepEqual(passes, new Set(['Approach', 'Attack run', 'High pass', 'Flanking pass']))
assert(interrupted && defended && dodged)
console.log('Crew in 100 battles', { won, medianSeconds: times[50], interrupted, defended, dodged })

// The warbird should punish repeating the same dodge, but an attentive
// captain can still win with the available tools.
let scratched = 0
for (let i = 0; i < 30; i++) {
  let sawCloak = false,
    sawRush = false
  const sim = encounter(i / 30)
  const s = sim.state
  for (let frame = 0; frame < 800 && !s.end; frame++) {
    if (s.enemyShield === 0) sim.order('torpedo')
    const bolt = s.incoming[0]
    if (bolt?.heavy) sim.order('boost')
    const x = bolt && !s.guard ? (bolt.lock < 0 ? 1 : -1) : 0
    sim.advance(0.1, { x, forward: 1, fire: true })
    sawCloak ||= s.phase === 'cloak'
    sawRush ||= s.phase === 'frenzy'
    assert([s.hull, s.shield, s.heat, s.enemyShield, s.enemyHull].every((n) => n >= 0 && n <= 100))
    assert(
      s.x >= limits.left && s.x <= limits.right && s.forward <= limits.ahead && s.forward >= limits.astern,
    )
    assert(s.incoming.length <= 3 && s.shots.length <= 1 && s.events.length < 95)
    assert(s.pulses.length <= 3 && s.burns.length <= 6)
    assert(Object.values(s.target).every(Number.isFinite))
  }
  assert(sawCloak && sawRush)
  assert.equal(s.phase, 'victory')
  assert.equal(s.enemyHull, 0)
  assert(s.dodged > 0)
  if (s.hull < 100) scratched++
  assert(!s.incoming.length && !s.shots.length)
  assert(s.end > 35 && s.end < 75)
  const idle = encounter(i / 30)
  idle.advance(70)
  assert.equal(idle.state.phase, 'defeat')
  assert(idle.state.scars.length && idle.state.scars.length <= maxScars)
  assert(idle.state.faults.length > 0 && idle.state.faults.length <= maxFaults)
  assert.equal(new Set(idle.state.faults.map((f) => f.site + f.side)).size, idle.state.faults.length)
}
assert(scratched >= 5 && scratched < 30)
console.log(
  'Kharon simulation passed across 30 approaches, including impacts, shields, heat, evasion, cloak, retreat, victory, loss and frame pacing.',
)
