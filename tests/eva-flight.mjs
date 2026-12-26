import assert from 'node:assert/strict'
import { encounter, shipCondition, weldHit } from '../src/combat/encounter.js'
import { sequence } from '../src/eva/sequence.js'
import { collar, distance, limit, hatch } from '../src/eva/surface.js'
import { safeRim } from '../src/eva/clearance.js'
import { envelope, flightFloor } from '../src/eva/flight.js'
import { repairSites } from '../src/eva/repairs.js'

const height = (x, z) => -0.12 * Math.hypot(x, z)
const sounds = []
function leave(ship, reduced = false) {
  const s = sequence(null, reduced, (name) => sounds.push(name))
  s.attach(height, ship, (hit) => weldHit(ship, hit))
  for (let i = 0; i < 4; i++) {
    s.tick(5)
    s.boots()
    s.locate()
    assert(!s.feet.flight.active && !s.kit.work && !s.feet.goal)
    s.next()
  }
  s.tick(5)
  assert.equal(s.phase, 'deck')
  return s
}

for (const reduced of [true, false]) {
  const s = leave(null, reduced)
  const { p, flight: f } = s.feet
  assert(s.feet.nearHatch && s.tether === 1)
  s.locate()
  assert(!s.feet.goal)
  s.boots()
  s.next()
  assert(f.active && !s.feet.nearHatch && s.phase === 'deck')
  s.tick(1, 0, 0, false, 1)
  const up = p.y
  s.tick(0.75)
  assert(p.y > up + 4 && !s.outer && s.pressure === 0)
  s.tick(1, 0, 0, false, 0, true)
  assert.equal(f.speed, 0)
  s.look(-s.pose.yaw, 0.5 - s.pose.pitch)
  const y = p.y
  s.tick(1, 0, -1)
  assert(p.y > y + 1 && p.z < hatch.z - 2)
  s.tick(1, 1, 0, true)
  assert.equal(s.pose.roll === 0, reduced)
  const v = { ...f.velocity }
  const start = { ...p }
  s.tick(1)
  for (const axis of ['x', 'y', 'z']) assert(Math.abs(p[axis] - start[axis] - v[axis]) < 0.001)
  s.tick(10, 0, 0, true, 1)
  assert(f.limited && p.y === envelope.ceiling)
  s.guide()
  assert(f.target && s.feet.goal)
  s.tick(0.6)
  s.tick(0.2, 1, 0)
  assert(!f.target && !s.feet.goal && f.active)
  s.boots()
  assert(f.target)
  s.boots()
  assert(!f.target && f.active)
  s.tick(8, 0, 1, true, -1)
  s.recover()
  s.tick(65)
  assert.equal(s.phase, 'home')
  assert(!f.active && s.pressure === 1)
}

const makeShip = () => ({
  hull: 21,
  shield: 48,
  time: 120,
  faults: [{ site: 'relay', side: 1, born: 8 }],
  scars: [
    { x: 0, z: -64, scale: 1, loss: 14, born: 22 },
    { x: 1, z: -62, scale: 1, loss: 14, born: 23 },
    { x: -8, z: -31, scale: 1.42, loss: 38, born: 41 },
  ],
  frameHits: [{ x: 1.62, y: 3.19, z: -6.36, loss: 13, born: 44 }],
})

// Lock on solid plating from over a torn rim, open space, the crown and
// an interior penetration. Free flight never enters the command deck.
for (const [x, z] of [
  [0, 0],
  [7, -2],
  [1, -64],
  [-8, -31],
  [94, 0],
  [0, -99],
  [50, 67],
]) {
  const ship = makeShip()
  const s = leave(ship)
  const { p, flight: f } = s.feet
  s.boots()
  Object.assign(p, { x, z, y: 17 })
  s.boots()
  const target = f.target
  for (let j = 0; j < 780 && f.active; j++) {
    s.tick(0.021)
    assert(p.y >= flightFloor(height, p.x, p.z) - 1e-6)
    assert(s.tether === 1 && s.pressure === 0)
    assert(Object.values(s.pose).every(Number.isFinite))
  }
  const r = Math.hypot(p.x, p.z)
  assert(!f.active && !s.feet.moving && distance(p, target) < 0.005)
  assert(r > collar && r < limit && r < safeRim(ship.scars)(p))
  for (const hole of ship.scars) assert(distance(p, hole) > 3.8 * hole.scale)
  assert.deepEqual(ship, makeShip())
}

const ship = makeShip()
const original = structuredClone(ship)
const trip = leave(ship)
const { kit, feet } = trip
assert(!weldHit(ship, structuredClone(ship.scars[0])))
assert(!weldHit({ ...ship, hull: 0 }, ship.scars[0]))
assert(!weldHit(encounter(0.5, undefined, {}, ship).state, ship.scars[0]))
assert.equal(kit.remaining(), 4)
trip.locate()
trip.tick(1.4)
trip.locate()
assert(!feet.goal)
trip.locate()
trip.tick(40)
assert(kit.nearby.frame)
trip.next()
trip.tick(1.7)
assert(kit.progress > 0 && kit.progress < 1)
trip.tick(0.25, 1, 0)
trip.tick(6)
assert.equal(kit.progress, 0)
assert.deepEqual(ship, original)
for (let i = 0; i < 4; i++) {
  if (i % 2) trip.boots()
  trip.locate()
  trip.tick(50)
  assert(!feet.flight.active && !feet.goal && kit.nearby)
  const { hit } = kit.nearby
  const before = structuredClone(ship)
  trip.next()
  trip.tick(1.55)
  assert.deepEqual(ship, before)
  assert(kit.work && kit.progress > 0)
  trip.tick(6)
  assert.equal(ship.hull, before.hull + hit.loss)
  assert(!weldHit(ship, hit))
  assert.equal(ship.shield, before.shield)
  assert.deepEqual(ship.faults, original.faults)
  assert.equal(kit.remaining(), 3 - i)
  const expected = before.scars.filter((h) => h.born !== hit.born)
  assert.deepEqual(ship.scars, expected)
  const rematch = shipCondition(encounter(0.51, undefined, {}, ship).state)
  assert.equal(rematch.hull, ship.hull)
  assert.deepEqual(
    rematch.scars,
    expected.map((h) => ({ ...h, born: h.born - ship.time })),
  )
}
assert.equal(ship.hull, 100)
assert.equal(repairSites(height, ship).length, 0)
assert(!safeRim(ship.scars))
trip.guide()
trip.tick(35)
trip.tick(21, 0, 1, true)
assert(feet.rim && !feet.breach)
assert.equal(sounds.filter((name) => name === 'sealed').length, 4)
console.log(
  'EVA coasting, brake, protected landings, recall, overlapping hits, frame damage, interrupted repairs and rematches passed',
)
