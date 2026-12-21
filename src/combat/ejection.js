import * as T from 'three'
import { ease } from '../course.js'
import { shellHeight } from '../layout.js'
import { findHold, makeGlove } from './handhold.js'
import { consoleDelay, releaseTime, tumbleTime, ventTime } from './encounter.js'

// Release the grip into the turn. Most of the sweep now takes place
// inside the bridge, with a short coast into the reverse view.
export const turnLead = 78 / 60
export const turnTime = 31 / 60
const releaseLook = ventTime - turnLead

// Integrate a smooth acceleration and braking ramp. Both angular speed
// and acceleration match the steady sections at either end of the turn.
function turnProgress(seconds) {
  const t = T.MathUtils.clamp((seconds + turnLead) / (turnTime + turnLead), 0, 1)
  const ramp = 0.24
  const x = Math.min(t, 1 - t)
  const u = x / ramp
  const area = x < ramp ? x * u * u * (1 - 0.5 * u) : x - 0.5 * ramp
  const progress = area / (1 - ramp)
  return t < 0.5 ? progress : 1 - progress
}

// The loose panels and the eye share the pressure jet's velocity in the
// ship frame. Once past the lip they coast, independent of the view.
export function ballistic(point, seconds, dx = 0, dy = 0, dz = 0) {
  return {
    x: point.x + (Math.sign(point.x) * 3.1 + dx) * seconds,
    y: point.y + (5.6 + dy) * seconds,
    z: point.z + (-15.6 + dz) * seconds,
  }
}

export function ejection(reduced, seats = []) {
  const eye = new T.PerspectiveCamera()
  const start = new T.Vector3()
  const gaze = new T.Quaternion()
  let breach, fov, clockOffset, hold, glove
  return (camera, { time, failure: f }, clock, seated) => {
    // Keep the walk/seat pose intact for restart. Only capture it once,
    // even if the user pauses, rotates the phone or resizes the canvas.
    if (breach !== f) {
      breach = f
      start.copy(camera.position)
      gaze.copy(camera.quaternion)
      fov = camera.getEffectiveFOV()
      // The tactical feed is forward of the chair. Drop back to the
      // captain's actual seat when power to the feed is lost.
      if (seated?.seated) {
        start.copy(seated)
        gaze.setFromEuler(new T.Euler(seated.pitch, seated.yaw, 0, 'YXZ'))
        fov = seated.fov
      }
      hold = findHold(start, seated, seats, Math.sign(f.point.x))
      clockOffset = clock - time
    }
    const age = time - f.opened
    const u = Math.min(1, age / ventTime)
    const side = Math.sign(f.point.x)
    const seconds = f.outside ? Math.min(tumbleTime, time - f.outside) : age - ventTime
    const pitch = reduced ? 0 : -0.16
    eye.aspect = camera.aspect
    eye.near = 0.018
    eye.far = 720
    const wide = T.MathUtils.clamp(68 + (1.24 - eye.aspect) * 24, 68, 91)
    eye.fov = T.MathUtils.lerp(fov, wide, ease(0.05, 1, u))
    const portrait = 1 - ease(0.55, 1.35, eye.aspect)
    // Flight has a single signed clock. Position changes from a cabin
    // trajectory to ballistic motion at zero, but orientation carries on.
    const turn = reduced ? 0 : turnProgress(seconds)
    const approach = T.MathUtils.lerp(u, 1, ease(-turnLead, 0, seconds))
    const roll = side * (0.22 * approach + 0.038 * Math.sin(approach * 14))
    const settle = ease(1.1, tumbleTime, seconds)
    const depression = 0.568 - 0.087 * portrait
    const bank = 0.192 - 0.34 * ease(0, 4.66, seconds) + 0.18 * ease(4.66, tumbleTime, seconds)
    const yaw = side * (Math.PI - 0.209 - 0.035 * Math.sin(seconds * 0.57))
    const tilt = -0.303 - (depression - 0.303) * settle
    eye.rotation.set(
      T.MathUtils.lerp(pitch * approach, tilt, turn) - 0.062 * Math.sin(turn * Math.PI),
      T.MathUtils.lerp(-0.09 * side * (1 - approach), yaw, turn),
      reduced ? 0 : T.MathUtils.lerp(roll, side * bank, turn),
      'YXZ',
    )
    let tension = 0
    if (!f.outside) {
      const freed = hold ? Math.max(0, (age - releaseTime) / (ventTime - releaseTime)) : u
      const power = hold ? 2.03 : 2.35
      const pull = freed ** power
      eye.position.lerpVectors(start, f.point, pull)
      if (!reduced) {
        // Match the jet's forward speed at the sill. A player already
        // close to the glass needs a later surge, never a backward step.
        const distance = Math.max(0.01, start.z - f.point.z)
        const duration = hold ? ventTime - releaseTime : ventTime
        const rate = 15.6 * duration / distance
        const travel = rate > power ? (pull + freed ** (2 * rate - power)) / 2 : freed ** rate
        eye.position.z = T.MathUtils.lerp(start.z, f.point.z, travel)
        const jet = ballistic(f.point, seconds)
        eye.position.x = T.MathUtils.lerp(eye.position.x, jet.x, ease(-0.24, 0, seconds))
      }
      eye.position.y += 0.58 * Math.sin(Math.PI * pull)
      eye.quaternion.slerp(gaze, 1 - ease(0, reduced ? 0.77 : releaseLook / ventTime, u))
      if (seated?.seated && portrait) {
        const follow = ease(0, 0.26, age) * (1 - ease(0.43, 0.88, age))
        eye.rotateY(-side * 0.196 * portrait * follow)
      }
      const impact = age - consoleDelay
      if (!reduced && impact > 0 && impact < 0.34) {
        const kick = Math.sin(impact * 28) * Math.exp(-impact * 12) * (1 - ease(0.24, 0.34, impact))
        eye.rotateX(0.095 * kick)
        eye.rotateZ(side * 0.062 * kick)
      }
      tension = ease(0.045, reduced ? 0.76 : 0.55, age) * (1 - ease(releaseTime - 0.095, releaseTime + 0.54, age))
    } else {
      eye.position.copy(ballistic(f.point, seconds))
      if (reduced) eye.rotation.set(-depression, side * (Math.PI - 0.209), 0, 'YXZ')
      // Give the loose engine room to coast on narrow screens. Hold a
      // constant field of view when motion reduction is requested.
      const framing = T.MathUtils.clamp(64 + (1.7 - eye.aspect) * 25 + 6 * portrait, 64, 106)
      eye.fov = reduced ? Math.max(wide, framing) : T.MathUtils.lerp(wide, framing, settle)
    }
    if (hold && (reduced ? !f.outside : turn < 1)) {
      // Settle the shaking before the fingers slip. At full extension the
      // sightline stops tracking the grip so it cannot pull us back mid-turn.
      const strain = ease(0.49, reduced ? releaseTime : releaseLook, age)
      const shake = reduced ? 0 : 1 - ease(releaseLook - 0.18, releaseLook, age)
      const reach = hold.point.clone().sub(start).multiplyScalar(0.22)
      reach.y += 0.047 * strain + 0.006 * shake * Math.sin(age * 49)
      reach.z -= 0.079 * strain
      eye.position.addScaledVector(reach, tension)
      const aim = hold.point.clone()
      aim.y += hold.kind === 'armrest' ? 0.137 + 0.03 * strain : 0.105 + 0.025 * strain
      if (hold.kind === 'armrest') aim.z -= 0.082 * strain
      if (reduced || age < releaseLook) {
        const look = eye.quaternion.clone()
        eye.lookAt(aim)
        if (!reduced) eye.rotateZ(side * tension * (0.048 + 0.008 * shake * Math.sin(32 * age)))
        eye.quaternion.slerp(look, 1 - tension * ease(0.52, 1.02, age))
      } else {
        const delta = aim.sub(start).sub(reach)
        const from = Math.atan2(-delta.x, -delta.z)
        // On the far side of a rail we may already be looking aft.
        const target = side * from < -1 ? yaw - side * 2 * Math.PI : yaw
        const lift = ease(-turnLead, -0.36, seconds)
        const down = Math.atan2(delta.y, Math.hypot(delta.x, delta.z))
        eye.rotation.set(
          T.MathUtils.lerp(down, eye.rotation.x, lift),
          T.MathUtils.lerp(from, target, turn),
          T.MathUtils.lerp(0.048 * side, eye.rotation.z, lift),
          'YXZ',
        )
      }
    }
    if (!reduced) {
      // Clear the low external lintel, then pick up the vertical drift
      // smoothly. Both paths meet at the same height with zero climb rate.
      if (!f.outside) {
        eye.position.y = T.MathUtils.lerp(eye.position.y, f.point.y * shellHeight, ease(-0.58, 0, seconds))
      } else {
        eye.position.y -= f.point.y * (1 - shellHeight) * (1 - ease(0, 0.9, seconds))
        eye.position.y -= 5.6 * seconds * (1 - ease(0, 0.28, seconds))
      }
    }
    eye.updateProjectionMatrix()
    eye.updateMatrixWorld()
    let hand
    if (hold && age > 0.07 && age < releaseTime + 0.34) {
      glove ??= makeGlove()
      hand = glove(hold, eye, age)
    }
    return { eye, time: clockOffset + time, hand }
  }
}
