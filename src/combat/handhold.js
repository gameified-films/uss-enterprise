import * as T from 'three'
import { ease } from '../course.js'
import { releaseTime } from './encounter.js'

const vec = (x, y, z) => new T.Vector3(x, y, z)
const up = vec(0, 1, 0)

// Sample actual furniture in deck coordinates. A nearby edge can be caught
// from either side. Seating fixes the player to that station's controls.
export function findHold(eye, seated, seats, side) {
  if (seated?.seated) {
    return { kind: 'armrest', point: vec(0.473 * side, 1.12, seated.z - 0.421), yaw: -side * 0.39, side }
  }
  let nearest,
    range = 0.87
  function offer(kind, x, y, z, yaw) {
    const dx = eye.x - x,
      dz = eye.z - z
    const distance = Math.hypot(dx, dz, eye.y - 0.32 - y)
    if (distance >= range) return
    range = distance
    const direction = dx * Math.sin(yaw) + dz * Math.cos(yaw) < 0 ? -1 : 1
    nearest = { kind, point: vec(x, y, z), yaw: yaw + (direction < 0 ? Math.PI : 0), side }
  }
  for (const seat of seats) {
    if (seat.type === 'captain') {
      offer('chair', 0, 1.65, seat.z + 0.41, 0)
      for (const s of [-1, 1]) offer('armrest', s * 0.472, 1.095, seat.z, (-s * Math.PI) / 2)
      continue
    }
    const wall = seat.type === 'wall'
    const helm = !wall && Math.abs(seat.x) < 1.5
    const base = wall ? 0.32 : helm ? 0.154 : 0
    const c = Math.cos(seat.yaw),
      s = Math.sin(seat.yaw)
    const local = (x, y, z) => vec(seat.x + x * c + z * s, base + y, seat.z - x * s + z * c)
    const desk = wall ? -0.48 : helm ? -0.56 : -0.328
    const top = wall ? 0.858 : helm ? 0.849 : 0.977
    if (seat === seated)
      return { kind: 'console', point: local(side * 0.176, top, desk), yaw: seat.yaw, side }
    const chair = local(0, wall ? 0.85 : 0.949, 0.29)
    offer('chair', chair.x, chair.y, chair.z, seat.yaw)
    if (!helm)
      for (let k = -3; k <= 3; k++) {
        const p = local(k * 0.21, top, desk)
        offer('console', p.x, p.y, p.z, seat.yaw)
      }
  }
  offer('console', 0, 1.091, -1.112, 0)
  for (let i = -13; i <= 13; i++) {
    const x = i * 0.147
    offer('rail', x, 1.414, 2.588 - 0.065 * x * x, Math.atan(0.13 * x))
    if (Math.abs(x) > 1.7) continue
    for (const s of [-1, 1]) offer('console', x, 1.002, -1.776 + s * 0.39 + 0.05 * x * x, 0)
  }
  for (const s of [-1, 1]) {
    const yaw = -s * 2.048
    for (let i = -4; i <= 4; i++)
      for (const edge of [-0.31, 0.31]) {
        offer(
          'console',
          s * 3.302 + Math.cos(yaw) * i * 0.183 + Math.sin(yaw) * edge,
          1.336,
          1.871 - Math.sin(yaw) * i * 0.183 + Math.cos(yaw) * edge,
          yaw,
        )
      }
  }
  return nearest
}

// The glove is attached to the ship until release. Two instanced draws
// carry the moving finger joints, ribbed gauntlet and braided sleeve.
export function makeGlove() {
  const group = new T.Group()
  group.name = 'Emergency handhold'
  const fabric = new T.ShaderMaterial({
    vertexShader: `
      varying vec3 n,view,tint;
      void main(){
        mat4 m=modelMatrix*instanceMatrix;
        vec4 p=m*vec4(position,1.);
        n=normalize(transpose(inverse(mat3(m)))*normal);
        tint=instanceColor;
        view=cameraPosition-p.xyz;
        gl_Position=projectionMatrix*viewMatrix*p;
      }`,
    fragmentShader: `
      varying vec3 n,view,tint;
      void main(){
        vec3 N=normalize(n), V=normalize(view), L=normalize(vec3(-.36,.79,-.55));
        float edge=pow(1.-max(0.,dot(N,V)),3.);
        float light=max(0.,dot(N,L));
        float sheen=pow(max(0.,dot(N,normalize(L+V))),22.);
        float weave=fract(sin(dot(gl_FragCoord.xy,vec2(33.5,12.1)))*5782.);
        vec3 col=tint*(.39+.69*light+.1*weave)+vec3(.48,.66,.95)*(.25*edge+.09*sheen);
        col+=vec3(.21,.038,.009)*max(0.,-N.x)*(.25+edge);
        gl_FragColor=vec4(col,1.);
        #include <colorspace_fragment>
      }`,
  })
  function batch(geometry, count) {
    const m = new T.InstancedMesh(geometry, fabric, count)
    m.frustumCulled = false
    m.instanceMatrix.setUsage(T.DynamicDrawUsage)
    group.add(m)
    return m
  }
  const shapes = batch(new T.SphereGeometry(1, 18, 12), 56)
  const bands = batch(new T.CylinderGeometry(1, 1, 1, 32), 24)
  const obj = new T.Object3D(),
    tint = new T.Color()
  const leather = 0x182130,
    pad = 0x334154,
    seam = 0x0c121b,
    gold = 0xd69c43
  function add(mesh, color) {
    obj.updateMatrix()
    mesh.setMatrixAt(mesh.count, obj.matrix)
    mesh.setColorAt(mesh.count++, tint.setHex(color))
  }
  function segment(a, b, w, color, h = w, mesh = shapes) {
    obj.position.lerpVectors(a, b, 0.5)
    const axis = b.clone().sub(a)
    obj.scale.set(w, mesh === shapes ? axis.length() * 0.5 + w * 0.7 : axis.length(), h)
    obj.quaternion.setFromUnitVectors(up, axis.normalize())
    add(mesh, color)
  }
  function oval(x, y, z, w, h, d, color) {
    obj.position.set(x, y, z)
    obj.quaternion.identity()
    obj.scale.set(w, h, d)
    add(shapes, color)
  }
  return ({ point, yaw, side }, eye, age) => {
    shapes.count = bands.count = 0
    const reach = ease(0.075, 0.36, age)
    const loose = ease(releaseTime - 0.055, releaseTime + 0.34, age)
    const strain = ease(0.39, 1.32, age)
    const slip = 1 - reach + loose
    group.rotation.y = yaw
    group.position.copy(point)
    const approach = eye.position.clone().sub(point).applyAxisAngle(up, -yaw)
    const drop = ease(releaseTime + 0.135, releaseTime + 0.34, age)
    const offset = vec(
      side * (0.002 * strain * Math.sin(58 * age) + 0.08 * drop),
      0.01 + 0.106 * slip - 0.23 * drop,
      0.17 * (1 - reach) - 0.019 * strain - 0.18 * loose,
    )
    group.position.add(offset.applyAxisAngle(up, yaw))
    const wrist = vec(0, 0.038 + 0.012 * strain, 0.107)
    const elbow = vec(
      approach.x * 0.72 + side * 0.146,
      (0.033 + 0.049 * strain) * Math.min(1, approach.z * 2),
      Math.max(0.43, approach.z + 0.14),
    )
    const toward = elbow.clone().sub(wrist).normalize()
    const along = (d) => wrist.clone().addScaledVector(toward, d)
    function band(a, b, w, c) {
      segment(along(a), along(b), w, c, w, bands)
    }
    band(0.11, 0.77, 0.066, 0xb67c1a)
    band(0.117, 0.25, 0.067, 0x172034)
    for (let i = 0; i < 8; i++) band(0.276 + i * 0.047, 0.288 + i * 0.047, 0.067 + 0.00051 * i, 0xb87b19)
    band(-0.012, 0.112, 0.045, leather)
    band(0.064, 0.125, 0.056, seam)
    for (let i = 0; i < 4; i++) band(0.064 + i * 0.014, 0.071 + i * 0.014, 0.057, pad)
    for (const a of [0.122, 0.154, 0.204]) {
      band(a, a + 0.018, 0.068, seam)
      band(a + 0.003, a + 0.015, 0.071, gold)
    }
    oval(0, 0.026, 0.059, 0.055, 0.031, 0.076, leather)
    oval(0, 0.05, 0.062, 0.042, 0.011, 0.035, pad)
    oval(0, 0.058, 0.062, 0.036, 0.005, 0.029, leather)
    for (const x of [-0.016, 0, 0.016]) oval(x, 0.063, 0.061, 0.003, 0.002, 0.019, pad)
    for (let i = 0; i < 4; i++) {
      const x = side * (i - 1.5) * 0.024
      const lift = 1 - reach + ease(releaseTime - 0.21 + i * 0.045, releaseTime + 0.086, age)
      const z = 0.003 + 0.012 * Math.abs(i - 1)
      const a = vec(x, 0.037, z + 0.029)
      const b = vec(x * (1.09 + lift * 0.33), 0.025 + lift * 0.029, z - 0.022)
      const c = vec(x * (1.08 + lift * 0.6), -0.006 + 0.075 * lift, z - 0.038 - 0.023 * lift)
      const d = vec(x * (1.01 + lift * 0.78), -0.041 + 0.109 * lift, z - 0.027 - 0.066 * lift)
      segment(a, b, 0.0136, leather)
      segment(b, c, 0.0127, seam)
      segment(c, d, 0.0118, leather)
      oval(a.x, 0.045, a.z, 0.0135, 0.014, 0.017, pad)
      segment(a.clone().addScaledVector(up, 0.012), b.clone().addScaledVector(up, 0.012), 0.009, pad)
      oval(c.x, c.y, c.z, 0.0126, 0.013, 0.0135, pad)
    }
    const thumb = vec(-side * (0.068 + 0.017 * slip), 0.019 + 0.018 * slip, 0.046)
    segment(vec(-side * 0.033, 0.028, 0.09), thumb, 0.021, leather)
    segment(thumb, vec(-side * (0.072 + 0.037 * slip), 0.002 + 0.04 * slip, 0.009), 0.016, pad)
    for (const mesh of [shapes, bands]) {
      mesh.instanceMatrix.needsUpdate = true
      mesh.instanceColor.needsUpdate = true
    }
    return group
  }
}
