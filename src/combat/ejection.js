import * as T from 'three'
import { ease } from '../course.js'
import { findHold, makeGlove } from './handhold.js'
import { releaseTime, tumbleTime, ventTime } from './encounter.js'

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
    const seconds = f.outside ? Math.min(tumbleTime, time - f.outside) : 0
    const t = seconds / tumbleTime
    const pitch = reduced ? 0 : -0.16
    const depression = camera.aspect < 0.8 ? 0.55 : 0.605
    eye.aspect = camera.aspect
    eye.near = 0.018
    eye.far = 720
    const wide = T.MathUtils.clamp(68 + (1.24 - eye.aspect) * 24, 68, 91)
    eye.fov = T.MathUtils.lerp(fov, wide, ease(0.05, 1, u))
    if (!f.outside) {
      const freed = hold ? Math.max(0, (age - releaseTime) / (ventTime - releaseTime)) : u
      const pull = freed ** (hold ? 2.03 : 2.35)
      eye.position.lerpVectors(start, f.point, pull)
      eye.position.y += 0.58 * Math.sin(Math.PI * pull)
      const roll = reduced ? 0 : side * (0.22 * u + 0.038 * Math.sin(u * 14))
      eye.rotation.set(pitch * u, -0.09 * side * (1 - u), roll, 'YXZ')
      eye.quaternion.slerp(gaze, 1 - ease(0, 0.77, u))
      if (hold) {
        const tension =
          ease(0.045, reduced ? 0.76 : 0.55, age) * (1 - ease(releaseTime - 0.095, releaseTime + 0.54, age))
        const reach = hold.point.clone().sub(start)
        const strain = ease(0.49, releaseTime, age)
        eye.position.addScaledVector(reach, 0.22 * tension)
        eye.position.y += tension * (0.047 * strain + (reduced ? 0 : 0.006 * Math.sin(age * 49)))
        eye.position.z -= 0.079 * strain * tension
        const look = eye.quaternion.clone()
        const aim = hold.point.clone()
        aim.y += hold.kind === 'armrest' ? 0.169 + 0.047 * strain : 0.105 + 0.025 * strain
        if (hold.kind === 'armrest') aim.z -= 0.082 * strain
        eye.lookAt(aim)
        if (!reduced) eye.rotateZ(side * tension * (0.048 + 0.008 * Math.sin(32 * age)))
        eye.quaternion.slerp(look, 1 - tension)
      }
    } else {
      eye.position.copy(ballistic(f.point, seconds))
      if (reduced) {
        // Stable reverse view with the same trajectory and time of impact.
        eye.rotation.set(-depression, Math.PI - side * 0.18, 0, 'YXZ')
      } else {
        // End-over-end rotation, precession and a separate axial roll.
        // Evaluate absolute angles so no frame delta is lost at the cut.
        const spin = Math.PI * t
        const flip = ease(0, 2.46, seconds)
        const turn = ease(3.22, 6.69, seconds)
        const sweep = ease(2.96, 4.98, seconds) - ease(4.98, 6.58, seconds)
        const arc = 0.16 * (1 - turn) + depression * turn
        const roll = 3 * Math.PI * t + 0.23 * Math.sin(4 * spin)
        eye.rotation.set(
          pitch * (1 - flip) +
            (-Math.PI + arc) * flip +
            0.26 * Math.sin(spin * 3) * (1 - turn) -
            0.09 * sweep,
          side * (-0.18 * flip - 2 * Math.PI * turn + 0.96 * sweep + 0.17 * Math.sin(5 * spin)),
          side * (0.258 + roll),
          'YXZ',
        )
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
