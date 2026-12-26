import * as T from 'three'
import { orbitView } from './orbit.js'
import { flashes } from './response.js'
import { raider } from './raider.js'
import { effects } from './effects.js'
import { chargeTime, charging, maxScars } from './encounter.js'

// Make an offscreen sky covering a fixed forward cone. The eye translates
// with the player, while the axes stay with the hull. The glass samples the
// same projective rays, before mirror reflections and cabinet occlusion.
const aspect = 2.4,
  halfHeight = 0.34
// Kept separate from the sunlight through the window. The overhead
// alert lamps reflect in the consoles and fade as the ship recovers.
export const alertLamps = { value: 0 }
export const combatUniforms = {
  skirmish: { value: null },
  combatDepth: { value: null },
  combatClip: { value: new T.Vector2() },
  battleTime: { value: -1 },
  indicators: { value: 0 },
  combatFov: { value: new T.Vector2(0.5 / (aspect * halfHeight), 0.5 / halfHeight) },
  rupture: { value: new T.Vector4() },
  raider: { value: new T.Vector4() },
  shock: { value: new T.Vector4() },
  previousShock: { value: new T.Vector4() },
  ...flashes,
  impulseOffset: { value: new T.Vector2() },
  attack: { value: new T.Vector3() },
  defense: { value: 0 },
  wounds: { value: 0 },
  scars: { value: Array.from({ length: maxScars }, () => new T.Vector4()) },
}
function makeScene(renderer) {
  const scene = new T.Scene()
  const camera = new T.PerspectiveCamera((360 * Math.atan(halfHeight)) / Math.PI, aspect, 0.5, 600)
  const model = raider()
  scene.add(model)
  const draw = effects(scene, model)
  const buffer = new T.WebGLRenderTarget(1, 1, { depthTexture: new T.DepthTexture(1, 1, T.UnsignedIntType) })
  combatUniforms.combatClip.value.set(camera.near, camera.far)
  combatUniforms.combatDepth.value = buffer.depthTexture
  const bg = new T.Color()
  // Queue compilation during the turn without clearing or drawing the
  // player’s canvas. Unsupported drivers still compile on the first draw.
  if (renderer.extensions.has('KHR_parallel_shader_compile')) renderer.compileAsync(scene, camera)
  let orbit, generator, cooledHull
  renderer.domElement.addEventListener('webglcontextrestored', () => {
    cooledHull = null
  })
  function preload(uniforms, finish) {
    if (orbit) return
    generator ??= orbitView(renderer, scene, uniforms)
    do {
      const next = generator.next()
      if (next.done) orbit = next.value
    } while (finish && !orbit)
  }
  function render(eye, s, quick, flare, reduced, wreckage) {
    // The torn ribs stop changing as they cool. The forward cone stays
    // aligned with the ship, so looking around from the same spot is free.
    const height = quick ? 320 : Math.min(1050, Math.max(540, Math.round(renderer.domElement.height * 0.98)))
    const cooled = !s.phase && s.time - s.scars.at(-1).born > 18
    // A spacewalk can remove an old scar while the observer is away.
    if (
      cooled &&
      cooledHull?.ship === s &&
      cooledHull.count === s.scars.length &&
      camera.position.equals(eye.position) &&
      buffer.height === height
    )
      return buffer.texture
    cooledHull = null
    if (s.failure?.opened) {
      const { ship, sky, deck, moveDrive } = orbit
      const drift = moveDrive(s.failure.nacelle, s.time)
      const inside = wreckage?.parent
      if (wreckage) scene.add(wreckage)
      deck.visible = !!wreckage
      ship.visible = sky.visible = true
      try {
        draw(s, eye, flare, quick, reduced, drift)
        renderer.render(scene, eye)
      } finally {
        ship.visible = sky.visible = false
        if (inside) inside.add(wreckage)
      }
      return
    }
    buffer.setSize(Math.ceil(height * aspect), height)
    camera.position.copy(eye.position)
    camera.updateMatrixWorld()
    draw(s, camera, flare, quick, reduced)
    const previous = renderer.getRenderTarget()
    const alpha = renderer.getClearAlpha()
    renderer.getClearColor(bg)
    try {
      renderer.setRenderTarget(buffer)
      renderer.setClearColor(0, 0)
      renderer.render(scene, camera)
    } finally {
      renderer.setRenderTarget(previous)
      renderer.setClearColor(bg, alpha)
    }
    if (cooled) cooledHull = { ship: s, count: s.scars.length }
    return buffer.texture
  }
  return { preload, render }
}

let encounterScene
export function prepareEncounter(renderer, uniforms, finish = false) {
  encounterScene ??= makeScene(renderer)
  if (uniforms) encounterScene.preload(uniforms, finish)
}

export function drawEncounter(renderer, camera, s, quick, reduced, flare, hud, spill, wreckage) {
  const u = combatUniforms
  u.battleTime.value = s?.phase ? s.time : -1
  u.wounds.value = s ? s.scars.length : 0
  alertLamps.value = 0
  u.impulseOffset.value.set(0, 0)
  u.rupture.value.set(0, 0, 0, 0)
  u.defense.value = u.indicators.value = u.raider.value.w = 0
  u.previousShock.value.w = u.shock.value.w = 2
  if (!s) return
  const t = s.time
  for (const [i, p] of s.scars.entries()) u.scars.value[i].set(p.x, p.z, p.scale, t - p.born)
  if (!s.phase) {
    // Only the exposed ribs need an exterior pass in peaceful systems.
    if (s.scars.length) {
      prepareEncounter(renderer)
      u.skirmish.value = encounterScene.render(camera, s, quick, 0, reduced)
    }
    return
  }
  const f = s.failure
  if (f?.fractured) u.rupture.value.set(f.point.x, f.point.y, t - f.fractured, f.opened ? t - f.opened : 0)
  const coast = s.phase === 'retreat' ? Math.exp(1.4 * (s.end - t)) : 1
  u.impulseOffset.value.set(s.parallax.x * coast, s.parallax.y * coast)
  const alert =
    s.phase === 'victory'
      ? Math.max(0, 1 - (t - s.end) * 0.8)
      : s.phase === 'retreat'
        ? Math.max(0, 1 - (t - s.end) * 0.15)
        : 1
  const strength = reduced ? 0.61 : 0.63 + 0.27 * Math.cos(t * 3.44)
  alertLamps.value = (s.failure?.pressure ?? 1) * alert * Math.min(1, strength + 0.17 * (1 - s.hull * 0.01))
  const target = s.target
  u.raider.value.set(target.x, target.y, target.z, s.end ? 0 : s.visibility)
  u.indicators.value = hud ? 0.92 : 0
  u.attack.value.set(
    s.enemyShield * 0.01,
    s.enemyHull * 0.01,
    charging(s) ? (s.nextVolley - t) / chargeTime : -1,
  )
  u.defense.value = Math.min(1, s.guard * 3)
  const energy = reduced ? 0.22 : 1
  for (const e of s.events) {
    const age = t - e.born
    if (age > 1.6) continue
    if (e.kind === 'shield') {
      u.previousShock.value.copy(u.shock.value)
      u.shock.value.set(e.point.x, e.point.y, e.point.z, age)
    }
    if (e.kind === 'secondary' || (e.kind === 'strike' && !e.shielded)) {
      const near = e.kind === 'secondary' && !e.local
      const fire = energy * Math.exp(-age * 8) * (near ? 0.68 : e.torp ? 0.49 : 0.16)
      spill.x += fire
      spill.y += fire * 0.35
    }
    const flash = energy * Math.exp(-age * 8.4)
    if (e.kind === 'breach' || e.kind === 'victory' || e.kind === 'defeat') {
      spill.x += flash * 1.13
      spill.y += flash * 0.25
    }
    if (e.kind === 'phaser') {
      spill.x += flash * 0.45
      spill.y += flash * 0.034
    }
    if (e.kind === 'shield' || e.kind === 'torpedo') {
      spill.z += flash * 0.95
      spill.y += flash * 0.46
    }
  }
  spill.y += 0.21 * flashes.plasmaLight.value.w
  spill.z += 0.19 * u.defense.value
  // Multiple blasts can overlap within one frame. Keep specular highlights
  // and plating legible even during a chain reaction at point blank range.
  spill.clampScalar(0, 1.26)
  prepareEncounter(renderer)
  const texture = encounterScene.render(camera, s, quick, flare && !reduced ? 1 : 0, reduced, wreckage)
  if (texture) u.skirmish.value = texture
}
