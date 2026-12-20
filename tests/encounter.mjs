import assert from 'node:assert/strict'
import {
  encounter,
  limits,
  maxFaults,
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
fresh.advance(0.9, { fire: true })
assert.equal(s.shots.length, 0)
assert(s.enemyShield < 100 && s.hits >= 3)
assert.equal(s.enemyHull, 100)
fresh.advance(2.5, { fire: true })
assert(s.overheat)
const first = s.hits
fresh.advance(0.8, { fire: true })
assert.equal(s.hits, first)
fresh.advance(3.6)
assert(!s.overheat && !s.torpedo && s.heat < 2)
assert(s.shield < 100 && s.hull === 100 && s.scars.length === 0)
moveTo(fresh, 15)
assert(!s.lock && s.visibility === 0)
fresh.order('torpedo')
assert.equal(s.torpedo, 0)
fresh.order('fire')
assert.equal(s.hits, first)
moveTo(fresh, 18.3)
assert(s.lock && s.incoming.length > 0)
moveTo(fresh, 19.2)
assert.equal(s.shield, 0)
assert.equal(s.hull, 100)
const hole = impactPoint(s, s.incoming[0])
moveTo(fresh, 19.4)
assert.equal(s.hull, 85)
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
assert.equal(s.events.length, 0)
fresh.order('escape')
fresh.order('boost')
assert(!s.escape && !s.guard)

// Counterplay depends on time of impact. A late launch must not erase
// a salvo already on its way to the Enterprise.
for (const early of [false, true]) {
  const counter = encounter(0.3)
  const a = counter.state
  moveTo(counter, 11)
  assert(charging(a))
  const release = a.nextVolley
  if (!early) moveTo(counter, release - 0.25)
  assert.equal(release - a.time > torpedoTime(a), early)
  counter.order('torpedo')
  moveTo(counter, release + 0.04)
  assert.equal(a.interrupted, early ? 1 : 0)
  assert.equal(a.incoming.length, early ? 0 : 1)
  assert.equal(a.disruption > 0, early)
  if (early) assert(a.enemyShield < 75 && a.enemyHull === 100)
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

// Neither a braced heavy torpedo nor a clean miss should trip the bridge.
for (const defend of ['boost', 'dodge', 'idle']) {
  const sim = encounter(0.3)
  const { state } = sim
  sim.advance(12.34)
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
exposed.advance(27)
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

// Exercise many paths and both phases, checking outcomes via actual orders.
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
    assert(s.pulses.length <= 2 && s.burns.length <= 6)
    assert(Object.values(s.target).every(Number.isFinite))
  }
  assert(sawCloak && sawRush)
  assert.equal(s.phase, 'victory')
  assert.equal(s.enemyHull, 0)
  assert(s.dodged > 0)
  assert(!s.incoming.length && !s.shots.length)
  assert(s.end > 15 && s.end < 70)
  const idle = encounter(i / 30)
  idle.advance(70)
  assert.equal(idle.state.phase, 'defeat')
  assert(idle.state.scars.length && idle.state.scars.length <= maxScars)
  assert(idle.state.faults.length > 0 && idle.state.faults.length <= maxFaults)
  assert.equal(new Set(idle.state.faults.map((f) => f.site + f.side)).size, idle.state.faults.length)
}
console.log(
  'Kharon simulation passed across 30 approaches, including impacts, shields, heat, evasion, cloak, retreat, victory, loss and frame pacing.',
)
