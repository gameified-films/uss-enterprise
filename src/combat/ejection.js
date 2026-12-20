import * as T from 'three'
import { ease } from '../course.js'
import { tumbleTime, ventTime } from './encounter.js'

// The loose panels and the eye share the pressure jet's velocity in the
// ship frame. Once past the lip they coast, independent of the view.
export function ballistic(point, seconds, dx = 0, dy = 0, dz = 0) {
  return {
    x: point.x + (Math.sign(point.x) * 4.6 + dx) * seconds,
    y: point.y + (8.3 + dy) * seconds,
    z: point.z + (-24.2 + dz) * seconds,
  }
}

export function ejection(reduced) {
  const eye = new T.PerspectiveCamera()
  const start = new T.Vector3()
  const gaze = new T.Quaternion()
  let breach, fov, clockOffset
  return (camera, { time, failure: f }, clock) => {
    // Keep the walk/seat pose intact for restart. Only capture it once,
    // even if the user pauses, rotates the phone or resizes the canvas.
    if (breach !== f) {
      breach = f
      start.copy(camera.position)
      gaze.copy(camera.quaternion)
      fov = camera.getEffectiveFOV()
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
      const pull = u ** 2.35
      eye.position.lerpVectors(start, f.point, pull)
      eye.position.y += 0.47 * Math.sin(Math.PI * pull)
      const roll = reduced ? 0 : side * (0.22 * u + 0.038 * Math.sin(u * 14))
      eye.rotation.set(pitch * u, -0.09 * side * (1 - u), roll, 'YXZ')
      eye.quaternion.slerp(gaze, 1 - ease(0, 0.77, u))
    } else {
      eye.position.copy(ballistic(f.point, seconds))
      if (reduced) {
        // Stable reverse view with the same trajectory and time of impact.
        eye.rotation.set(-depression, Math.PI - side * 0.18, 0, 'YXZ')
      } else {
        // End-over-end rotation, precession and a separate axial roll.
        // Evaluate absolute angles so no frame delta is lost at the cut.
        const spin = Math.PI * t
        eye.rotation.set(
          pitch -
            (3 * Math.PI - depression + pitch) * t -
            0.46 * Math.sin(spin) ** 2 -
            0.095 * Math.sin(4 * spin),
          side * (-0.43 * Math.sin(2 * spin) - 0.18 * t),
          side * (0.258 + 3 * Math.PI * t + 0.25 * Math.sin(5 * spin)),
          'YXZ',
        )
      }
    }
    eye.updateProjectionMatrix()
    eye.updateMatrixWorld()
    return { eye, time: clockOffset + time }
  }
}
