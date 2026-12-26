import './style.css'
import { drift } from './inertia.js'
import { createStrain } from './strain.js'
import { flightPass } from './flight-pass.js'
import { drawEncounter, prepareEncounter } from './combat/exterior.js'
import { gripShadow } from './optics.js'
import { ejection } from './combat/ejection.js'
import { cabinTime } from './combat/encounter.js'
import { bridgeDamage } from './combat/bridge-damage.js'
import { createWarp } from './warp.js'
import { ease, systems } from './course.js'
import { threshold } from './layout.js'
import { setupOpening } from './opening.js'
import * as T from 'three'
import { buildRoom } from './room.js'
import { driveAxis, updateSpace, spill } from './space.js'
import { updatePanels } from './panels.js'
import { recoil, response } from './combat/response.js'
import { listenToBattle, audioPosition } from './sound.js'
import { navigation } from './navigation.js'
import { controls } from './ui.js'
import { movementDetail } from './motion.js'
import { bridgeVisibility } from './visibility.js'
import { createLens } from './lens.js'
import { spacewalk } from './eva/walk.js'
const canvas = document.getElementById('view')
const loading = document.getElementById('loading')
const inspection = import.meta.env.DEV && new URLSearchParams(location.search).has('test')
const opening = setupOpening(inspection)
function start() {
  const renderer = new T.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' })
  const scene = new T.Scene(),
    camera = new T.PerspectiveCamera(60, innerWidth / innerHeight, 0.029, 30)
  const gl = renderer.getContext()
  const info = gl.getExtension('WEBGL_debug_renderer_info')
  const software = /swiftshader|llvmpipe|software/i.test(
    info ? gl.getParameter(info.UNMASKED_RENDERER_WEBGL) : '',
  )
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches
  const coarse = matchMedia('(pointer: coarse)').matches
  const lens = createLens(renderer, camera)
  const strainPass = createStrain(renderer)
  const seed = inspection ? 0.35 : Math.random()
  const sky = new T.Vector3(),
    observer = new T.Vector3()
  const gaze = new T.Quaternion(),
    offset = new T.Euler(0, 0, 0, 'YXZ')
  let pending = true,
    low = false,
    last = 0,
    gameTime = 0,
    lastFrame = -1000,
    motion = -1000
  function size(fast = false) {
    frame.frozen = false
    low = fast
    const limit = fast ? 238000 : software ? 1820000 : coarse ? 1780000 : 3400000
    const ratio = Math.min(devicePixelRatio || 1, 1.8, Math.sqrt(limit / (innerWidth * innerHeight)))
    renderer.setSize(
      Math.max(2, Math.floor(innerWidth * ratio)),
      Math.max(2, Math.floor(innerHeight * ratio)),
      false,
    )
  }
  size()
  T.DefaultLoadingManager.onLoad = () => {
    pending = false
    if (inspection) {
      document.body.dataset.ready = '1'
      loading.hidden = true
    } else requestAnimationFrame(frame)
  }
  const room = buildRoom(scene, !(inspection && new URLSearchParams(location.search).has('cinematic')))
  const projectedAxis = new T.Vector3()
  const focus = new T.Vector2()
  const cached = software ? flightPass(renderer, scene, camera, driveAxis) : null
  const wreckage = new T.Group()
  scene.add(wreckage)
  const damage = bridgeDamage(wreckage, reduced)
  const eject = ejection(reduced, room.seats)
  const glass = room.room.getObjectByName('Forward observation glass').material.uniforms
  const cabinSize = new T.Vector2()
  const cabinLight = { value: 0 }
  const cabinView = { value: null }
  const exterior = { ...glass, cabinView, cabinSize: { value: cabinSize }, cabinLight }
  const backing = room.room.getObjectByName('Window backing')
  const cull = bridgeVisibility(room.room, room.effects.hud)
  const simplify = movementDetail(room.room, software)
  const ui = controls(room.effects)
  const warp = createWarp(ui, reduced, inspection)
  const eva = spacewalk(ui, warp, reduced, {
    renderer,
    camera,
    scene,
    room,
    glass,
    cull,
    simplify,
    damage,
    lens,
    cached,
  })
  const nav = navigation(camera, canvas, room, ui, warp, eva)
  warp.bind(nav)
  ui.bind(nav)
  opening.bind(nav, ui, warp)
  // Warm the bridge programs and textures during the loading frame. Once
  // warm, the closed lift is a complete occluder until a leaf starts moving.
  let warm = false
  const restEye = new T.Vector3(),
    restLook = new T.Quaternion()
  // Stretch along the ship's fore-aft axis, even with the player looking
  // sideways. Retain the projected axis stretch and attenuate its shear
  // so an oblique look doesn't pull the player's aim off the console.
  // Both the normal renderer and the depth cache consume the same frustum.
  const fore = new T.Vector3(),
    axial = new T.Matrix4(),
    projection = new T.Matrix4()
  // Use the same projected point over the saucer as the drive field.
  // Blend to longitudinal strain when facing away, without projecting
  // points behind the eye or letting a distant offscreen focus cause a jump.
  function driveFocus() {
    projectedAxis.copy(driveAxis).applyMatrix4(camera.matrixWorldInverse)
    if (projectedAxis.z >= -0.01) return focus.set(0, 0)
    projectedAxis.applyMatrix4(camera.projectionMatrix)
    const edge = Math.max(Math.abs(projectedAxis.x), Math.abs(projectedAxis.y))
    const weight = 1 - T.MathUtils.smoothstep(edge, 1, 1.65)
    return focus.set(projectedAxis.x * 0.5 * weight, projectedAxis.y * 0.5 * weight)
  }
  function elongate(strain) {
    projection.copy(camera.projectionMatrix)
    const { x, y, z } = fore.set(0, 0, -1).transformDirection(camera.matrixWorldInverse)
    const a = x * strain,
      b = y * strain,
      c = z * strain
    axial.set(
      1 + a * x,
      a * y,
      0.18 * a * z,
      0,
      b * x,
      1 + b * y,
      0.18 * b * z,
      0,
      0,
      0,
      1 + c * z,
      0,
      0,
      0,
      0,
      1,
    )
    camera.projectionMatrix.multiply(axial)
    // Stretch the bridge around the drive axis, preserving the original location
    // of its center. The depth cache uses the same off-axis projection.
    if (focus.lengthSq() > 0) {
      const moved = projectedAxis.copy(driveAxis).project(camera)
      const edge = Math.max(Math.abs(moved.x), Math.abs(moved.y))
      const k = 1 - T.MathUtils.smoothstep(edge, 1, 1.38)
      camera.projectionMatrix.elements[8] += (moved.x - 2 * focus.x) * k
      camera.projectionMatrix.elements[9] += (moved.y - 2 * focus.y) * k
      driveFocus()
    }
    camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert()
  }
  let lastAperture = -1
  function render(t, quick = false, stationary = false) {
    // Once the transit doors have faded out there is no need to draw
    // another bridge frame while the airlock is being assembled.
    if (eva.state?.phase === 'ride' && eva.state.blind === 1 && !eva.state.cabinReady) return
    // Apply inertia in deck coordinates before culling. Every rendered object
    // sees the same physical camera. Never feed this offset into navigation.
    const { bank = 0, lateral = 0, load = 0, stretch = 0, rumble = 0 } = warp.frame
    if (warp.running && systems[warp.destination]?.hostile) prepareEncounter(renderer)
    const battle = warp.encounter
    const ship = battle ?? warp.ship
    response(ship, reduced)
    if (eva.active && !eva.inLift) {
      if (reduced) sky.setScalar(0)
      else drift(t, sky, observer, seed, warp.roll)
      updateSpace(t, room.effects.group.visible, warp.frame, sky, warp.view)
      eva.render(t, quick)
      return
    }
    if (battle?.failure) {
      // Build the hull incrementally during the finishing salvos. Only the
      // final flight needs the exterior. Leave normal battles lightweight.
      const outside = battle.failure.outside
      prepareEncounter(renderer, exterior, !!battle.failure.opened)
      if (battle.failure.opened) {
        const { eye, time, hand } = eject(camera, battle, t, nav.seated)
        updateSpace(time, room.effects.group.visible, warp.frame, sky, warp.view)
        damage(battle)
        const beyond = outside && (reduced || battle.time > outside)
        cabinLight.value = !beyond || reduced ? 0 : 1 - ease(0, cabinTime, battle.time - outside)
        if (!beyond || cabinLight.value > 0) {
          room.room.visible = true
          cull(eye)
          simplify(quick)
          updatePanels(time, battle, reduced)
        }
        // Reuse the room's display shaders. Copy the view before drawing
        // the hull, then show it only through the actual tear in the pane.
        if (cabinLight.value > 0) {
          renderer.getDrawingBufferSize(cabinSize)
          const image = cabinView.value?.image
          if (image?.width !== cabinSize.x || image.height !== cabinSize.y) {
            cabinView.value?.dispose()
            cabinView.value = new T.FramebufferTexture(cabinSize.x, cabinSize.y)
          }
          const lights = room.effects.group.visible
          const hud = room.effects.hud.visible
          const showBacking = backing.visible
          const showWreckage = wreckage.visible
          wreckage.visible = backing.visible = room.effects.hud.visible = room.effects.group.visible = false
          try {
            renderer.render(scene, eye)
            renderer.copyFramebufferToTexture(cabinView.value)
          } finally {
            room.effects.group.visible = lights
            room.effects.hud.visible = hud
            backing.visible = showBacking
            wreckage.visible = showWreckage
          }
        } else if (cabinView.value) {
          cabinView.value.dispose()
          cabinView.value = null
        }
        drawEncounter(
          renderer,
          eye,
          battle,
          quick,
          reduced,
          room.effects.group.visible,
          false,
          spill.value,
          beyond ? wreckage : null,
        )
        if (!beyond) {
          room.effects.update(eye, reduced ? 0 : time, nav.aperture)
          const hud = room.effects.hud
          const showHUD = hud.visible
          hud.visible = false
          if (hand) {
            scene.add(hand)
            gripShadow(hand)
          }
          // Keep the ship and its depth under the shattered pane. The same
          // camera renders the cabin until it crosses into open space.
          const background = scene.background
          const clear = renderer.autoClear
          const showBacking = backing.visible
          scene.background = null
          backing.visible = false
          renderer.autoClear = false
          try {
            renderer.render(scene, eye)
          } finally {
            renderer.autoClear = clear
            scene.background = background
            backing.visible = showBacking
            hud.visible = showHUD
            if (hand) {
              gripShadow(null)
              scene.remove(hand)
            }
          }
        }
        audioPosition(eye, nav.aperture, battle.failure.pressure)
        listenToBattle(battle, eye)
        return
      }
    }
    const driftWeight = battle?.phase === 'retreat' ? Math.exp(1.4 * (battle.end - battle.time)) : 1
    const reuse = cached && (stationary || (quick && warp.active))
    if (nav.aperture !== lastAperture) {
      cached?.invalidate()
      lastAperture = nav.aperture
    }
    const base = reuse
      ? cached.prepare(!quick, quick && warp.battle.tactical && camera.aspect < 1.12)
      : camera
    const restZoom = camera.zoom
    const moving = !reduced
    // Apply the shot optically, leaving the chair, portrait tracking,
    // free look, zoom setting and the player's position untouched.
    const shot = battle?.framing
    const frame =
      moving && warp.battle.tactical && camera.aspect >= 1.12
        ? shot.weight * T.MathUtils.smoothstep(camera.fov, 28, 43)
        : 0
    if (moving) {
      drift(t, sky, observer, seed, warp.roll)
      restEye.copy(camera.position)
      restLook.copy(camera.quaternion)
      if (!reuse) {
        camera.position.x -= 0.063 * bank + 0.061 * lateral + 0.009 * rumble
        camera.position.y -= 0.058 * load + 0.006 * rumble
        // Keep the nearer helm from receding as far as the bow.
        camera.position.z += 0.154 * load - (warp.active ? 0.25 : 0.07) * stretch
        camera.position.y += 1.85 * observer.y
      }
      // Deck-relative motion stays in phase when looking aft or abeam.
      offset.set(observer.y, observer.x, observer.z)
      camera.quaternion.premultiply(gaze.setFromEuler(offset))
      camera.rotateZ(-0.058 * bank - 0.012 * lateral + 0.009 * load + 0.003 * rumble)
      camera.rotateX(0.061 * load + 0.006 * rumble)
      if (battle) {
        const { roll, shake, time, speed } = battle
        camera.rotateZ(roll * driftWeight * 0.36 + recoil.z + shake * 0.004 * Math.sin(time * 29))
        camera.rotateX((-0.018 * speed * driftWeight) / 20 + recoil.x + shake * 0.005 * Math.cos(time * 43))
        camera.rotateY(recoil.y + shake * 0.003 * Math.sin(time * 52))
        if (frame) {
          camera.rotateY(frame * shot.yaw)
          camera.rotateX(frame * shot.pitch)
        }
        if (!reuse) {
          camera.position.x += recoil.y * 1.63
          camera.position.z += recoil.x * 1.77
        }
        sky.z += roll * driftWeight * 1.2
      }
      camera.updateMatrixWorld()
    } else sky.set(0, 0, 0)
    const zoom =
      1 + (frame ? frame * shot.push : 0) + 0.093 * (warp.frame.zoom || 0) - (reuse ? 0.035 * load : 0)
    if (camera.zoom !== zoom) {
      camera.zoom = zoom
      camera.updateProjectionMatrix()
    }
    if (stretch) {
      driveFocus()
      elongate(0.435 * stretch)
    }
    nav.observe(camera, stretch, fore, focus)
    room.effects.hud.material.setSystem(warp.frame)
    room.effects.hud.projectCourse(warp, t, reduced)
    room.room.visible = !warm || nav.aperture > 0 || camera.position.z <= threshold
    if (room.room.visible) cull(base)
    warm = true
    simplify(quick)
    updateSpace(t, room.effects.group.visible, warp.frame, sky, warp.view)
    drawEncounter(
      renderer,
      camera,
      ship,
      quick,
      reduced,
      room.effects.group.visible,
      room.effects.hud.visible,
      spill.value,
    )
    damage(ship)
    updatePanels(t, ship, reduced)
    room.effects.update(camera, reduced ? 0 : t, nav.aperture)
    audioPosition(camera, nav.aperture, battle?.failure?.pressure)
    listenToBattle(battle, camera)
    strainPass(stretch, fore, focus, () => {
      if (!quick) lens.render(scene, reuse ? cached.render : null)
      else if (reuse) cached.render()
      else renderer.render(scene, camera)
    })
    if (camera.zoom !== restZoom) {
      camera.zoom = restZoom
      camera.updateProjectionMatrix()
    } else if (stretch) {
      camera.projectionMatrix.copy(projection)
      camera.projectionMatrixInverse.copy(projection).invert()
    }
    if (moving) {
      camera.position.copy(restEye)
      camera.quaternion.copy(restLook)
      camera.updateMatrixWorld()
    }
  }
  function frame(ms) {
    requestAnimationFrame(frame)
    const dt = (ms - last) * 0.001
    last = ms
    if (document.hidden || pending || (opening.active && document.body.dataset.ready)) return
    gameTime += Math.min(0.25, dt)
    const flight = warp.tick(Math.max(0, dt))
    const frozen = !!warp.battle.state?.failure?.settled
    if (frozen && frame.frozen) return
    const moved =
      nav.tick(dt) || frame.wasLit !== room.effects.group.visible || frame.wasHUD !== room.effects.hud.visible
    frame.wasHUD = room.effects.hud.visible
    frame.wasLit = room.effects.group.visible
    if (moved && document.body.dataset.ready) motion = ms
    const fast =
      !frozen &&
      software &&
      (warp.running || warp.battle.moving || ms - motion < 315) &&
      document.body.dataset.ready === '1'
    const resting = software && !reduced && !moved && ms - motion >= 315 && warm
    const interval = software ? (reduced ? 3800 : 80) : reduced ? 250 : 0
    if (!frozen && !flight && !moved && fast === low && ms - lastFrame < interval) return
    if (low !== fast) size(fast)
    render(gameTime, fast, resting)
    frame.frozen = frozen
    lastFrame = ms
    if (!document.body.dataset.ready) {
      document.body.dataset.ready = '1'
      loading.classList.add('done')
      setTimeout(() => {
        loading.hidden = true
      }, 500)
      opening.ready()
    }
  }
  window.addEventListener('resize', () => {
    size()
    nav.projection()
  })
  canvas.addEventListener('webglcontextlost', (event) => {
    event.preventDefault()
    pending = true
  })
  canvas.addEventListener('webglcontextrestored', () => {
    pending = false
    frame.frozen = false
    warm = false
    cached?.invalidate()
    nav.projection()
  })
  if (inspection) window.tour = { scene, camera, renderer, room, nav, render, lens, warp, eva }
}
function failed(reason) {
  document.getElementById('boot').classList.add('error')
  document.getElementById('boot').textContent =
    'The bridge needs WebGL 2. Enable hardware acceleration or try a current browser.'
  console.error(reason)
}
requestAnimationFrame(() =>
  requestAnimationFrame(() => {
    try {
      start()
    } catch (error) {
      failed(error)
    }
  }),
)
