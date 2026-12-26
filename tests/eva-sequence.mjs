import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { flagship } from '../cinematic/enterprise.js'
import { commandDeck } from '../src/combat/command-deck.js'
import { sequence, readyToWalk } from '../src/eva/sequence.js'
import {
  collar,
  distance,
  hatch,
  limit,
  route,
  scale,
  walkingSurface,
  windowStop,
} from '../src/eva/surface.js'
import { Raycaster, Vector3 } from 'three'
import { buildFooting } from '../src/eva/footing.js'
import { safeRim } from '../src/eva/clearance.js'
import { fittings } from '../src/eva/fixtures.js'

// v19 measurements cover all positions, normals, indices, UVs and the
// world transform. A new port fitting must not reshape the loft or glass.
function fingerprint(mesh) {
  const hash = createHash('sha256')
  mesh.updateWorldMatrix(true, false)
  hash.update(JSON.stringify(mesh.matrixWorld.elements))
  const { index, attributes } = mesh.geometry
  for (const a of [index, attributes.position, attributes.normal, attributes.uv]) {
    if (a) hash.update(a.array)
  }
  return hash.digest('hex')
}
let height
for (const eva of [false, true]) {
  const { ship } = flagship({ top: {}, body: {}, drive: {}, eva, fittings: eva ? fittings : null })
  const { pane } = commandDeck(eva)
  ship.scale.setScalar(scale)
  ship.position.y = -11.35
  ship.updateMatrixWorld(true)
  const top = ship.children.find((o) => o.material?.userData.drydock)
  assert.equal(fingerprint(top), 'eb4e779231ee809abf311f754d2bfe7cba730528568568bab64c2eca62042c43')
  assert.equal(fingerprint(pane), 'a310e3b8cba4847144bad192dc2cc9ef7511827e0e00f4a5dbf55cf2ae53696d')
  if (!eva) continue
  height = walkingSurface(ship)
  const surfaces = ship.children.filter((o) => o === top || o.material?.userData.walkable)
  const ray = new Raycaster(new Vector3(), new Vector3(0, -1, 0))
  for (let i = 0; i < 256; i++) {
    const r = collar + ((limit - collar) * ((i * 37) % 256)) / 256
    const x = r * Math.cos(i),
      z = r * Math.sin(i)
    ray.ray.origin.set(x, 10, z)
    const hit = ray.intersectObjects(surfaces, false)[0]
    assert(Math.abs(height(x, z) - hit.point.y) < 0.0001)
  }
  const field = buildFooting(height, ship)
  let next
  do next = field.next()
  while (!next.done)
  height = next.value
  // In particular the shoulder of the impulse spine has a vertical
  // lip on both sides. One stride must never teleport over that lip.
  for (let z = 23; z < 68; z += 0.133) {
    for (let x = -9; x <= 9; x += 0.101) {
      const y = height(x, z)
      assert(Math.abs(y - height(x + 0.066, z)) < 0.18)
      assert(Math.abs(y - height(x, z + 0.066)) < 0.18)
    }
  }
}
assert(Math.abs(height(hatch.x, hatch.z) + 7.55042) < 0.0001)
assert(readyToWalk({ battle: {} }))
assert(!readyToWalk({ battle: { active: true } }))
assert(!readyToWalk({ battle: {}, running: true }))
assert(!readyToWalk({ battle: {}, encounter: { failure: true } }))
assert(!readyToWalk({ battle: {}, roll: { angle: 0.1, seconds: 4 } }))
function check(s) {
  assert(s.pressure >= 0 && s.pressure <= 1)
  assert(!s.inner || (s.pressure === 1 && !s.outer))
  assert(!s.outer || (!s.inner && s.pressure === 0))
  assert(s.pressure === 1 || (s.helmet === 1 && s.tether === 1))
  assert(!s.outside || s.pressure === 0)
  assert(Object.values(s.pose).every(Number.isFinite))
  if (s.phase === 'deck') {
    const r = Math.hypot(s.pose.x, s.pose.z)
    assert(r >= collar - 1e-5 && r <= limit + 1e-5)
    assert(s.pose.y - height(s.pose.x, s.pose.z) > 1.3)
  }
}
for (const dt of [1 / 120, 1 / 30, 0.19]) {
  for (const cancel of [
    'ride',
    'locker',
    'suit',
    'suited',
    'clip',
    'secured',
    'cycle',
    'vacuum',
    'open',
    'rise',
    null,
  ]) {
    const s = sequence(height, dt > 0.1, () => {})
    let sent = false,
      walked = false,
      returning = false,
      time = 0
    while (s.phase !== 'home' && time < 130) {
      if (cancel === s.phase && s.time > 0.4) {
        if (!sent) s.back()
        sent = true
      } else if (cancel !== s.phase && !sent) {
        if (s.phase === 'deck') {
          if (!walked) {
            s.guide()
            walked = true
          } else if (!s.feet.goal && !returning) {
            assert(distance(s.feet.p, windowStop) < 0.05)
            assert(Math.cos(s.pose.yaw) < -0.999)
            s.back()
            returning = true
          } else if (returning && !s.feet.goal) {
            assert(s.feet.nearHatch && distance(s.feet.p, hatch) > 1.35)
            s.next()
          }
        } else s.next()
      }
      if (sent && !s.recalled && s.phase === 'lift') s.next()
      s.tick(dt)
      check(s)
      time += dt
    }
    assert.equal(s.phase, 'home', JSON.stringify({ dt, cancel, phase: s.phase, pose: s.pose }))
    assert.equal(s.helmet, 0)
    assert.equal(s.tether, 0)
    assert.equal(s.pressure, 1)
    if (cancel === null) assert(walked && returning)
    else assert(sent)
  }
}
const s = sequence(height, false, () => {})
for (const phase of ['locker', 'suited', 'secured', 'vacuum']) {
  s.tick(7)
  assert.equal(s.phase, phase)
  s.next()
}
s.tick(5)
assert.equal(s.phase, 'deck')
s.guide()
s.tick(1)
s.look(0.1, 0)
assert(s.feet.goal)
s.tick(0.2, 1)
assert(!s.feet.goal)
for (let i = 0; i < 50; i++) {
  const a = i * 78.31
  const r = collar + ((i * 29) % 59)
  Object.assign(s.feet.p, { x: r * Math.sin(a), z: r * Math.cos(a) })
  const path = route(s.feet.p, hatch)
  assert(path.length > 1)
  s.back()
  for (let t = 0; t < 72 && s.feet.goal; t += 0.15) {
    s.tick(0.15)
    check(s)
  }
  assert(s.feet.nearHatch && !s.feet.moving)
}
// Pausing and selecting Return to bridge must work throughout every
// transition, including the edges of each seal and the trip back.
for (const reduced of [true, false]) {
  for (const phase of [
    'ride',
    'locker',
    'suit',
    'suited',
    'clip',
    'secured',
    'cycle',
    'vacuum',
    'open',
    'rise',
    'deck',
    'board',
    'descend',
    'fill',
    'landed',
    'stow',
    'lift',
    'return',
  ]) {
    const s = sequence(height, reduced, () => {})
    let recalled = false
    for (let i = 0; i < 2100 && s.phase !== 'home'; i++) {
      if (s.phase === phase) {
        if (!recalled && s.time > 0.374) {
          s.recover()
          recalled = true
        }
      } else if (!recalled) s.next()
      s.tick(0.048)
      check(s)
    }
    assert(recalled, phase)
    assert.equal(s.phase, 'home', phase)
    assert.equal(s.helmet + s.outer + s.inner + s.tether + s.blind, 0)
  }
}
const scars = [
  { x: 13, z: -40, scale: 1.42 },
  { x: 0, z: -64, scale: 1 },
  { x: 56.4, z: 27.3, scale: 1 },
  { x: -61.4, z: 15.4, scale: 1 },
]
const copy = structuredClone(scars)
const safe = safeRim(scars)
assert(!safeRim([scars[0]]))
assert(safe({ x: 0, z: -66 }) < 53)
const damaged = sequence(null, false, () => {})
damaged.attach(height, scars)
for (let i = 0; i < 4; i++) {
  damaged.tick(5)
  damaged.next()
}
damaged.tick(5)
damaged.guide()
damaged.next()
assert.equal(damaged.phase, 'deck')
damaged.tick(30)
assert(damaged.feet.nearGlass)
damaged.tick(24, 0, 1, true)
assert(damaged.feet.breach)
assert(Math.hypot(damaged.pose.x, damaged.pose.z) <= safe(damaged.pose) + 1e-5)
damaged.recover()
damaged.tick(65)
assert.equal(damaged.phase, 'home')
assert.deepEqual(scars, copy)
// A slow device can reach vacuum before exterior assembly finishes.
// The vacuum is safe in either direction, including if loading is aborted.
for (const abort of [false, true]) {
  const waiting = sequence(null, false, () => {})
  waiting.tick(5)
  assert.equal(waiting.phase, 'ride')
  assert.equal(waiting.blind, 1)
  waiting.cabinReady = true
  for (const phase of ['locker', 'suited', 'secured', 'vacuum']) {
    waiting.tick(5)
    assert.equal(waiting.phase, phase)
    waiting.next()
  }
  waiting.tick(7)
  assert.equal(waiting.phase, 'vacuum')
  check(waiting)
  if (abort) {
    waiting.recover()
    waiting.tick(18)
    assert.equal(waiting.phase, 'home')
  } else {
    waiting.attach(height)
    waiting.next()
    waiting.tick(6)
    assert.equal(waiting.phase, 'deck')
    check(waiting)
  }
}
console.log(
  'EVA geometry, 256 mesh intersections, boot clearance, pressure interlocks, 36 recoveries, 50 return paths and rim breaches passed',
)
