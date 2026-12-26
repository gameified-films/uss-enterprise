import * as T from 'three'
import { assembleShip } from '../../cinematic/enterprise.js'
import { walkMaps } from '../../cinematic/paint.js'
import { commandDeck } from '../combat/command-deck.js'
import { shellHeight, glassZ, span, windshield } from '../layout.js'
import { updatePanels } from '../panels.js'
import { ease } from '../course.js'
import { chamberYaw, walkingSurface, scale, hatch, intoShip } from './surface.js'
import { chamber } from './chamber.js'
import { buildFooting } from './footing.js'
import { plateShip, glassMaterial } from './hull.js'
import { surround } from './sky.js'
import { runningLights } from './lights.js'
import { welder } from './welder.js'
import { weldScale } from './repairs.js'

function liveBridge(bridge, pane, reduced) {
  const { renderer, scene, cull, simplify, damage, room } = bridge
  const screen = { value: new T.Vector2(1, 1) }
  const amount = { value: 0 }
  const buffer = new T.WebGLRenderTarget(1, 1, { samples: 2 })
  let last = -Infinity
  const previous = new T.Matrix4()
  const crop = new T.Box3()
  const view = new T.PerspectiveCamera()
  const fullHeight = new T.Matrix4().makeScale(1, 1 / shellHeight, 1)
  const jambZ = glassZ((windshield.width * span) / 2)
  const nearGlass = new T.Plane(new T.Vector3(0, 0, 1), -jambZ)
  const plane = new T.Plane(),
    corner = new T.Vector4(),
    clip = new T.Vector4()
  const glass = room.room.getObjectByName('Forward observation glass')
  const backing = room.room.getObjectByName('Window backing')
  const hidden = [glass, backing, room.effects.hud, room.effects.group]
  const frustum = new T.Frustum(),
    projection = new T.Matrix4()
  const glassBox = new T.Box3().setFromObject(pane)
  view.matrixAutoUpdate = false
  pane.material = glassMaterial({ value: buffer.texture }, amount, screen)
  function update(eye, t, ship, quick) {
    amount.value = 0
    const p = eye.position
    if (p.z >= jambZ || p.z < -39 || Math.abs(p.x) > 28) return
    frustum.setFromProjectionMatrix(projection.multiplyMatrices(eye.projectionMatrix, eye.matrixWorldInverse))
    if (!frustum.intersectsBox(glassBox)) return
    const factor = (1 - ease(12, 23, Math.hypot(p.x, p.z))) * ease(0, 1.5, jambZ - p.z)
    if (!factor) return
    amount.value = factor
    renderer.getDrawingBufferSize(screen.value)
    const k = Math.min(1, 1584 / Math.max(screen.value.x, screen.value.y))
    const width = Math.ceil(screen.value.x * k),
      height = Math.ceil(screen.value.y * k)
    // Reuse a still eye between instrument refreshes. The glass itself
    // always renders with the exterior.
    if (
      t >= last &&
      t - last < 1 / 15 &&
      previous.equals(projection) &&
      buffer.width === width &&
      buffer.height === height
    )
      return
    buffer.setSize(width, height)
    last = t
    previous.copy(projection)
    // Only shade the part of the room visible through the windshield.
    crop.copy(glassBox).applyMatrix4(projection)
    buffer.scissorTest = crop.min.z > -1 && crop.max.z < 1
    if (buffer.scissorTest) {
      const left = Math.max(0, Math.floor(((crop.min.x + 1) * buffer.width) / 2) - 2)
      const bottom = Math.max(0, Math.floor(((crop.min.y + 1) * buffer.height) / 2) - 2)
      buffer.scissor.set(
        left,
        bottom,
        Math.min(buffer.width, Math.ceil(((crop.max.x + 1) * buffer.width) / 2) + 2) - left,
        Math.min(buffer.height, Math.ceil(((crop.max.y + 1) * buffer.height) / 2) + 2) - bottom,
      )
    }
    // Undo only the exterior shell's vertical fit. The deck, consoles and
    // lighting stay in their original room coordinates.
    view.projectionMatrix.copy(eye.projectionMatrix)
    view.projectionMatrixInverse.copy(eye.projectionMatrixInverse)
    view.matrix.multiplyMatrices(fullHeight, eye.matrixWorld)
    view.matrixWorldNeedsUpdate = true
    view.updateMatrixWorld(true)
    // Clip the hidden sides of the room at the jambs. Otherwise the
    // backing wall in front of the pane occludes it at oblique angles.
    // Only replace the near-plane row of this separate camera.
    plane.copy(nearGlass).applyMatrix4(view.matrixWorldInverse)
    clip.set(...plane.normal, plane.constant)
    corner.set(Math.sign(clip.x), Math.sign(clip.y), 1, 1).applyMatrix4(view.projectionMatrixInverse)
    clip.multiplyScalar(2 / clip.dot(corner))
    const m = view.projectionMatrix.elements
    m[2] = clip.x
    m[6] = clip.y
    m[10] = clip.z + 1
    m[14] = clip.w
    view.projectionMatrixInverse.copy(view.projectionMatrix).invert()
    cull(view)
    simplify(quick)
    damage(ship)
    updatePanels(t, ship, reduced)
    const visibility = hidden.map((o) => o.visible)
    const old = renderer.getRenderTarget()
    const shown = room.room.visible
    try {
      room.room.visible = true
      for (const o of hidden) o.visible = false
      renderer.setRenderTarget(buffer)
      renderer.render(scene, view)
    } finally {
      renderer.setRenderTarget(old)
      hidden.forEach((o, i) => {
        o.visible = visibility[i]
      })
      room.room.visible = shown
    }
  }
  return {
    update,
    dispose() {
      buffer.dispose()
    },
  }
}

export function* createStage(bridge, warp, reduced) {
  const { camera, renderer, glass, lens } = bridge
  const scene = new T.Scene()
  const eye = new T.PerspectiveCamera(68, 1, 0.035, 380)
  // Fit the chamber against the actual top triangles first. The paint,
  // fittings and long-range collision map aren't needed until the outer
  // hatch opens. Yield a usable chamber while those are still in progress.
  const assembly = assembleShip({ deferMaps: true, eva: true })
  const upper = assembly.next().value
  const ship = upper.parent
  ship.scale.setScalar(scale)
  ship.position.y = -11.35
  ship.name = 'Enterprise'
  let height = walkingSurface(ship)
  const at = (x, z) => height(x, z)
  const ground = at(hatch.x, hatch.z)
  const forward = intoShip(0, 1)
  const aft = intoShip(0, -1)
  const slope = (height(forward.x, forward.z) - height(aft.x, aft.z)) / 2
  const equipment = yield* chamber(scene, glass.uGrain, ground, slope, at)
  const boots = { value: new T.Vector3(0, -100, 0) }
  const glow = { value: new T.Vector4(0, 0, 0, 0) }
  let window, deck, sky, tool
  const textures = new Set()
  const stage = { height: at, render, dispose, eye }
  yield stage
  const maps = yield* walkMaps()
  for (const value of Object.values(maps)) textures.add(value)
  yield
  // The builder records running lights in unscaled model coordinates.
  ship.scale.setScalar(1)
  ship.position.y = 0
  assembly.next(maps)
  const { lamps } = yield* assembly
  yield
  ship.scale.setScalar(scale)
  ship.position.y = -11.35
  height = yield* buildFooting(walkingSurface(ship), ship)
  scene.add(ship)
  const intact = commandDeck(true)
  deck = intact.deck
  const pane = intact.pane
  scene.add(deck)
  sky = surround(glass)
  scene.add(sky)
  plateShip(ship, deck, pane, { ...glass, weld: glow }, equipment.inverse, boots)
  if (warp.ship?.hull < 100) tool = welder(scene, equipment.finishes, at, reduced)
  runningLights(ship, lamps, glass, reduced)
  window = liveBridge(bridge, pane, reduced)
  // Rigid assemblies were modelled as nested groups. Update the static
  // world transforms once and discard the empty scaffolding left by batching.
  function rigid(o) {
    for (const child of [...o.children]) {
      rigid(child)
      if (child.isGroup && !child.children.length) o.remove(child)
    }
    o.matrixAutoUpdate = o.matrixWorldAutoUpdate = false
  }
  for (const root of [ship, deck]) {
    root.updateMatrixWorld(true)
    rigid(root)
  }
  function render(s, t, quick) {
    const p = s.pose
    eye.position.set(p.x, p.y, p.z)
    if (!s.outside) eye.position.applyMatrix4(equipment.bay.matrixWorld)
    const yaw = p.yaw + (s.outside ? 0 : chamberYaw)
    eye.rotation.set(p.pitch + p.tilt, yaw, p.roll, 'YXZ')
    eye.aspect = camera.aspect
    eye.fov = camera.fov
    eye.updateProjectionMatrix()
    eye.updateMatrixWorld(true)
    if (deck) ship.visible = deck.visible = sky.visible = s.outside || s.outer > 0
    if (s.outside) boots.value.copy(eye.position)
    else boots.value.set(0, -100, 0)
    equipment.update(s)
    const condition = warp.ship
    const hits = condition?.scars ?? []
    const u = glass
    u.wounds.value = hits.length
    for (const [i, h] of hits.entries()) {
      // Close this breach in the EVA pass only. Interrupted work never
      // changes the voyage or consumes the damage record.
      const weld = s.kit?.work?.hit === h ? weldScale(s.kit.progress) : 1
      u.scars.value[i].set(h.x, h.z, h.scale * weld, condition.time - h.born)
    }
    if (tool && s.kit) tool(s, eye, glow.value)
    if (s.outside) window.update(eye, t, condition, quick)
    if (quick) renderer.render(scene, eye)
    else lens.render(scene, null, eye)
  }
  function dispose() {
    window?.dispose()
    const geometries = new Set(),
      materials = new Set(),
      shared = new Set()
    bridge.scene.traverse((o) => {
      if (o.isMesh) shared.add(o.geometry)
    })
    scene.traverse((o) => {
      if (!o.isMesh) return
      if (!shared.has(o.geometry)) geometries.add(o.geometry)
      materials.add(o.material)
      if (o.material.map) textures.add(o.material.map)
    })
    for (const o of [...textures, ...geometries, ...materials]) o.dispose()
  }
  return stage
}
