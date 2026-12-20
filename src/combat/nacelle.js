import * as T from 'three'

// Ship-space transform for the whole assembly and its attached emitters.
// The intake is near Z=76 but the mass of the coils is much farther aft.
// The support gives under a brief impulse, then the engine coasts and
// turns about its centre of mass at a constant angular velocity.
const center = new T.Vector3(),
  axis = new T.Vector3(),
  origin = new T.Vector3()
export function driftNacelle(engine, time, matrix) {
  if (!engine?.severed || time <= engine.severed) return matrix.identity()
  const { side, severed } = engine
  const elapsed = time - severed
  const impulse = 0.24
  const t = elapsed < impulse ? (0.5 * elapsed * elapsed) / impulse : elapsed - 0.5 * impulse
  center.set(side * 33, 0, 132)
  axis.set(0.22, -0.87 * side, side * 0.72).normalize()
  matrix.makeRotationAxis(axis, 0.215 * t)
  origin.copy(center).applyMatrix4(matrix).negate().add(center)
  origin.x += side * 13.6 * t
  origin.y += 3.62 * t
  origin.z -= 6.24 * t
  return matrix.setPosition(origin)
}
