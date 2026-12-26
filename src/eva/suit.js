import * as T from 'three'
import { makeGlove } from '../combat/handhold.js'
import { cuff, digit, guard, strap } from '../combat/glove.js'
import { batch, box, cyl, group, lathe } from '../parts.js'
import { bolt, ring } from './finishes.js'
import { chamberYaw } from './surface.js'
import { ease } from '../course.js'

// Draw the sleeve relative to the rail. Hand contact follows the table's
// rotation as the platform meets the local tangent of the hull.
export const rail = { x: 0.356, y: 1.228, z: -0.49 }
export function railGrip(table) {
  const make = makeGlove()
  const grip = { point: new T.Vector3(-rail.x, rail.y, rail.z), yaw: 0, side: -1, kind: 'rail' }
  const eye = { position: new T.Vector3(0, 1.62, 0) }
  const hand = make(grip, eye, 0.37)
  hand.name = 'Port handrail grip'
  hand.scale.setScalar(1.17)
  dyeSuit(hand)
  table.add(hand)
  let last = 1
  return (s) => {
    hand.visible = s.grip > 0.001
    if (!hand.visible || last === s.grip) return
    last = s.grip
    make(grip, eye, 0.075 + 0.295 * s.grip)
    const reach = 1 - s.grip
    hand.position.z += reach * reach * 0.42
    hand.position.y -= reach * reach * 0.39
    hand.rotation.x = reach * 0.31
  }
}

export function dyeSuit(hand) {
  const { geometry, material } = hand.children[0]
  const { color, tailor } = geometry.attributes
  // Dye this suit only. Leave the emergency grip and its lighting alone.
  const dye = new T.Color()
  for (let i = 0; i < color.count; i++) {
    const piece = tailor.getW(i),
      t = tailor.getZ(i)
    const value = color.getX(i)
    let tint = value < 0.006 ? 0x545660 : value < 0.03 ? 0xe4e0d7 : 0xb9b9b7
    if (piece === guard) tint = 0x79818c
    if (piece === strap) tint = 0x494f59
    if (piece === digit && t < 0.23) tint = 0x777779
    if (piece === cuff) {
      if (t > 0.69) tint = value > 0.38 ? 0xf2efe8 : 0xc6c7ca
      else if (t > 0.393 && t < 0.64) tint = value < 0.04 ? 0x85241e : 0xb43c2e
      else if (t > 0.22 && t < 0.36) tint = 0x4c5262
    }
    dye.setHex(tint)
    color.setXYZ(i, dye.r, dye.g, dye.b)
  }
  material.uniforms.consoleGlow = { value: 0 }
  material.uniforms.consoleHit = { value: new T.Vector4(-24, -3, 63, 0) }
}

// Keep contact on the side fasteners while the shell rotates. The
// wrists can tilt independently, keeping the forearms below the viewer.
export function helmetGrip(rack, shell, side) {
  const make = makeGlove()
  const grip = { point: new T.Vector3(), yaw: 0, side, kind: 'rail' }
  const eye = { position: new T.Vector3(0, 0, 0.77) }
  const hand = make(grip, eye, 0.37)
  const socket = new T.Vector3(side * 0.262, 0, 0.049)
  hand.name = side < 0 ? 'Left helmet grip' : 'Right helmet grip'
  hand.scale.setScalar(1.09)
  dyeSuit(hand)
  rack.add(hand)
  let prior
  return (t) => {
    hand.visible = t > 0.61 && t < 2.06
    if (!hand.visible || prior === t) return
    prior = t
    const reach = ease(0.61, 1.188, t)
    const lift = ease(1.23, 1.92, t)
    grip.point.copy(socket).applyQuaternion(shell.quaternion).add(shell.position)
    grip.point.y -= 0.79 * (1 - reach)
    grip.point.z += 0.624 * (1 - reach)
    grip.point.x += side * 0.095 * Math.sin(Math.PI * reach)
    eye.position.set(grip.point.x + side * 0.06, grip.point.y, 1.38)
    make(grip, eye, 0.102 + 0.26 * ease(0.91, 1.208, t))
    hand.rotation.set(0.42 + 0.37 * lift, 0.19, -side * 1.455, 'YXZ')
  }
}

// The hook and glove share one animated socket. The shoulder stays to
// port while the fingers close on the latch, then draw it to the belt.
export function tetherGrip(bay, hook) {
  const make = makeGlove()
  const grip = { point: new T.Vector3(), yaw: 0, side: -1, kind: 'rail' }
  const eye = { position: new T.Vector3() }
  const hand = make(grip, eye, 0.37)
  hand.name = 'Tether clasp grip'
  hand.scale.setScalar(1.085)
  dyeSuit(hand)
  bay.add(hand, hook)
  return (s, tip) => {
    hook.visible = s.tether < 0.99
    if (hook.visible) {
      hook.position.copy(tip)
      hook.rotation.set(-0.3 * s.tether, Math.PI / 2 - 0.8 * s.tether, 0.56 * s.tether, 'YXZ')
    }
    const t = s.time
    hand.visible = s.phase === 'clip' && !s.reduced && t > 0.14 && t < 1.49
    if (!hand.visible) return
    const reach = ease(0.14, 0.747, t)
    grip.point.copy(tip)
    grip.point.y += 0.039 - 0.38 * (1 - reach)
    grip.point.x += 0.021 + 0.23 * (1 - reach)
    grip.point.z += 0.003 + 0.49 * (1 - reach)
    eye.position.copy(grip.point)
    eye.position.x += 0.33
    eye.position.z += 0.82
    make(grip, eye, 0.116 + 0.25 * ease(0.41, 0.761, t))
    hand.rotation.set(0.46 - 0.14 * s.tether, 0.447, 0.392, 'YXZ')
  }
}

function boot(g, m, side) {
  const shoe = group(g)
  const sole = group(shoe, 0, 0, -0.068)
  const plate = (mat, width, y, h, d, z = 0, r = 0.022) => box(sole, mat, width, h, d, 0, y, z, r, 3)
  plate(m.rubber, 0.156, 0.029, 0.051, 0.348)
  plate(m.trim, 0.16, 0.054, 0.036, 0.346)
  plate(m.graphite, 0.159, 0.083, 0.073, 0.34, 0, 0.031)
  plate(m.cloth, 0.146, 0.097, 0.086, 0.329, 0, 0.04)
  plate(m.silver, 0.154, 0.106, 0.076, 0.135, -0.098, 0.033)
  plate(m.rubber, 0.121, 0.087, 0.015, 0.009, -0.171, 0.004)
  for (const s of [-1, 1]) {
    for (let j = 0; j < 7; j++)
      box(sole, m.rubber, 0.018, 0.037, 0.024, s * 0.074, 0.034, 0.109 - j * 0.039, 0.004)
    box(sole, m.blue, 0.031, 0.01, 0.009, s * 0.033, 0.087, -0.174, 0.004)
  }
  lathe(
    shoe,
    m.cloth,
    [
      [0.058, 0.065],
      [0.084, 0.13],
      [0.083, 0.205],
      [0.073, 0.251],
      [0.078, 0.293],
      [0.097, 0.37],
      [0.104, 0.448],
      [0.085, 0.525],
      [0.04, 0.543],
    ],
    32,
  )
  for (let i = 0; i < 5; i++) {
    const y = 0.146 + 0.021 * i
    ring(shoe, m.pad, 0.077, 0.009, 0, y, 0, true, 32)
  }
  for (const [y, h, r, mat] of [
    [0.248, 0.019, 0.091, m.chrome],
    [0.268, 0.028, 0.09, m.graphite],
    [0.289, 0.011, 0.089, m.chrome],
    [0.367, 0.035, 0.102, m.red],
    [0.393, 0.009, 0.106, m.red],
    [0.483, 0.051, 0.105, m.silver],
  ]) {
    cyl(shoe, mat, r, r, h, 0, y, 0, 32)
  }
  box(shoe, m.trim, 0.08, 0.083, 0.035, 0, 0.264, -0.085, 0.011)
  box(shoe, m.silver, 0.062, 0.054, 0.027, 0, 0.263, -0.101, 0.009)
  box(shoe, m.graphite, 0.044, 0.018, 0.007, 0, 0.273, -0.114, 0.003)
  box(shoe, m.blue, 0.028, 0.007, 0.005, 0, 0.273, -0.117, 0.002)
  for (const k of [-1, 1]) bolt(shoe, m, k * 0.024, 0.249, -0.119, 0.27)
  box(shoe, m.snow, 0.081, 0.113, 0.038, 0, 0.381, -0.085, 0.018)
  const cuff = group(shoe, 0, 0.5, 0)
  lathe(
    cuff,
    m.pad,
    [
      [0.081, -0.027],
      [0.108, 0.015],
      [0.111, 0.074],
      [0.106, 0.126],
      [0.126, 0.199],
      [0.121, 0.273],
      [0.124, 0.4],
      [0.112, 0.556],
      [0.08, 0.62],
    ],
    36,
  )
  for (let i = 0; i < 3; i++) ring(cuff, m.cloth, 0.12, 0.01, 0, 0.158 + 0.065 * i, 0, true, 32)
  box(cuff, m.trim, 0.16, 0.184, 0.082, 0, 0.279, -0.094, 0.037)
  box(cuff, m.ceramic, 0.143, 0.155, 0.062, 0, 0.282, -0.115, 0.029)
  box(cuff, m.red, 0.131, 0.023, 0.007, 0, 0.237, -0.146, 0.003)
  for (let i = 0; i < 4; i++) ring(cuff, m.cloth, 0.107, 0.008, 0, 0.036 + 0.023 * i, 0, true, 32)
  box(cuff, m.trim, 0.178, 0.142, 0.108, 0, 0.017, -0.067, 0.044)
  box(cuff, m.ceramic, 0.165, 0.114, 0.082, 0, 0.016, -0.094, 0.038)
  for (const k of [-1, 1])
    box(cuff, m.graphite, 0.025, 0.023, 0.177, side * 0.104, 0.017 + 0.04 * k, 0.002, 0.009)
  batch(shoe)
  // The visor is forward of the hips. Hinge above the shin guard so
  // the tops of the boots stay visible when the player looks down.
  shoe.traverse((o) => {
    if (!o.isMesh) return
    const g = o.geometry.clone()
    o.updateMatrix()
    g.applyMatrix4(o.matrix)
    o.position.set(0, 0, 0)
    o.rotation.set(0, 0, 0)
    o.scale.setScalar(1)
    const a = g.attributes.position
    for (let i = 0; i < a.count; i++) {
      const h = a.getY(i)
      a.setZ(i, a.getZ(i) + ease(0.22, 1, h) * 0.328)
    }
    g.computeVertexNormals()
    o.geometry = g
  })
  return shoe
}

export function footwear(bay, m) {
  const pair = group(bay)
  pair.name = 'Magnetic boots'
  const shoes = [-1, 1].map((side) => boot(pair, m, side))
  const position = new T.Vector3()
  return (s, inverse, height) => {
    pair.visible = s.helmet > 0.5 && s.pose.pitch < -0.48
    if (!pair.visible) return
    const { pose, feet } = s
    const yaw = pose.yaw - (s.outside ? chamberYaw : 0)
    pair.rotation.y = yaw
    if (s.outside) pair.position.set(pose.x, pose.y - 1.634, pose.z).applyMatrix4(inverse)
    else pair.position.set(pose.x, pose.y - 1.62, pose.z)
    const gait = feet?.gait
    const power = s.phase === 'deck' ? gait.weight : 0
    const cover = s.mounted > 0 ? 1 : 0
    const phase = gait?.stride || 0
    bay.updateWorldMatrix(true, false)
    pair.updateMatrixWorld(true)
    for (let i = 0; i < 2; i++) {
      const side = i * 2 - 1,
        shoe = shoes[i]
      const dx = power ? side * power * 0.1 * Math.cos(phase) * gait.x : 0
      const dz = power ? side * power * 0.232 * Math.cos(phase) * gait.z : 0
      const up = power * Math.max(0, -side * Math.sin(phase))
      shoe.position.set(side * 0.145 + dx, 0.015, 0.115 + dz)
      if (feet?.flight.active) {
        const float = ease(0, 1.5, feet.flight.altitude)
        const sway = s.reduced ? 0 : Math.sin(1.31 * s.clock + side)
        shoe.position.z -= float * (0.24 + side * 0.06 + 0.032 * sway)
        shoe.position.y += float * (0.13 + 0.022 * sway)
        shoe.rotation.set(float * (-0.29 + 0.044 * sway), -side * 0.124, side * 0.069 * float, 'YXZ')
        continue
      }
      if (s.outside) {
        position.copy(shoe.position).applyMatrix4(pair.matrixWorld)
        const floor = height(position.x, position.z)
        shoe.position.y = Math.max(-0.24, floor - pose.y + 1.647)
      } else if (!cover) shoe.position.y = 1.625 - pose.y
      shoe.position.y += up * 0.084
      shoe.rotation.set(up * 0.17, -side * 0.124, 0, 'YXZ')
    }
  }
}
