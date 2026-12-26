import * as T from 'three'
import { batch, box, cyl, group, mesh, pi } from '../parts.js'
import { makeGlove } from '../combat/handhold.js'
import { bolt, stencil } from './finishes.js'
import { dyeSuit } from './suit.js'
import { ease } from '../course.js'
import { glassZ } from '../layout.js'
import { weldScale } from './repairs.js'

function handpiece(model, m) {
  const gun = group(model)
  const sleeve = makeGlove()(
    { point: new T.Vector3(), yaw: 0, side: 1, kind: 'rail' },
    { position: new T.Vector3(-0.18, 0.12, 0.46) },
    0.37,
  )
  dyeSuit(sleeve)
  sleeve.rotation.z = -1.44
  sleeve.scale.setScalar(1.12)
  gun.add(sleeve)
  const barrel = group(gun, 0, 0.096, 0.013)
  function band(mat, r, w, z, end = r) {
    cyl(barrel, mat, end, r, w, 0, 0, z, 40).rotation.x = -pi / 2
  }
  cyl(gun, m.rubber, 0.027, 0.026, 0.197, 0, -0.011, 0.019, 24)
  cyl(gun, m.trim, 0.028, 0.034, 0.02, 0, -0.115, 0.019, 24)
  box(barrel, m.graphite, 0.082, 0.076, 0.169, 0, 0, 0.013, 0.024)
  box(barrel, m.ceramic, 0.086, 0.062, 0.131, 0, 0.011, 0.017, 0.021)
  box(barrel, m.red, 0.087, 0.061, 0.016, 0, 0.012, -0.023, 0.006)
  box(barrel, m.trim, 0.072, 0.052, 0.017, 0, 0.007, 0.084, 0.009)
  box(barrel, m.rubber, 0.059, 0.032, 0.007, 0, 0.008, 0.094, 0.003)
  for (let j = 0; j < 5; j++)
    box(barrel, j < 4 ? m.blue : m.graphite, 0.006, 0.015, 0.003, (j - 2) * 0.01, 0.008, 0.099, 0.001)
  for (const side of [-1, 1]) {
    bolt(barrel, m, side * 0.031, 0.016, 0.09, 0.29)
    box(barrel, m.graphite, 0.014, 0.021, 0.103, side * 0.04, -0.012, 0.013, 0.005)
    for (let j = 0; j < 6; j++)
      box(barrel, m.silver, 0.009, 0.016, 0.004, side * 0.045, -0.012, 0.046 - 0.012 * j, 0.001).rotation.x =
        0.38
    box(barrel, m.trim, 0.007, 0.007, 0.109, side * 0.023, 0.042, 0.019, 0.002)
    box(barrel, m.blue, 0.002, 0.003, 0.079, side * 0.023, 0.046, 0.021, 0.001)
  }
  stencil(barrel, 'EVA  07', 0.034, 0.009, 0, 0.043, 0.019).rotation.x = -pi / 2
  band(m.graphite, 0.041, 0.072, -0.087)
  for (const [z, r, w, mat] of [
    [-0.066, 0.043, 0.009, m.silver],
    [-0.078, 0.043, 0.008, m.brass],
    [-0.089, 0.042, 0.008, m.gold],
    [-0.106, 0.041, 0.017, m.trim],
    [-0.119, 0.039, 0.006, m.chrome],
    [-0.151, 0.026, 0.061, m.blue],
    [-0.184, 0.033, 0.015, m.graphite],
    [-0.196, 0.031, 0.009, m.gold],
    [-0.205, 0.029, 0.006, m.rubber],
  ])
    band(mat, r, w, z)
  for (let j = 0; j < 8; j++) {
    const clamp = group(barrel)
    clamp.rotation.z = (j * pi) / 4
    box(clamp, m.silver, 0.011, 0.009, 0.062, 0, 0.028, -0.151, 0.003)
    box(clamp, m.trim, 0.005, 0.004, 0.044, 0, 0.033, -0.151, 0.001)
  }
  band(m.chrome, 0.03, 0.043, -0.228, 0.012)
  band(m.brass, 0.015, 0.015, -0.254)
  band(m.blue, 0.012, 0.015, -0.265, 0.005)
  batch(gun)
  gun.traverse((o) => {
    if (o.material?.userData.finish) o.material = o.material.userData.finish
  })
  return gun
}

// Fine incandescent fragments follow individual straight trajectories
// in vacuum. A single draw call carries all of the short tapered streaks.
function spatter(parent, time) {
  const geometry = new T.BufferGeometry()
  const vertices = []
  for (let i = 0; i < 92; i++) vertices.push(-1, 0, i, 1, 0, i, 0, 1, i)
  geometry.setAttribute('position', new T.Float32BufferAttribute(vertices, 3))
  const sparks = mesh(
    parent,
    geometry,
    new T.ShaderMaterial({
      uniforms: { time },
      transparent: true,
      blending: T.AdditiveBlending,
      depthWrite: false,
      side: T.DoubleSide,
      vertexShader: `
      uniform float time;
      varying float hot;
      float hash(float n){return fract(sin(n*13.319+6.732)*1431.239);}
      void main(){
        float i=position.z;
        float clock=time*(1.7+hash(i)*2.37)+hash(i+1.);
        float seed=i+101.*floor(clock),t=fract(clock);
        vec3 dir=vec3(hash(seed+.7)-.5,.06+hash(seed+2.),hash(seed+3.4)-.5);
        dir.xz*=1.97;
        float w=.002+.012*hash(seed+51.);
        vec3 delta=normalize(dir)*(.14+1.18*hash(seed+.11));
        vec3 uvw=delta*(t+position.y*(.04+.087*hash(seed+3.)));
        vec4 v=modelViewMatrix*vec4(uvw,1.);
        vec2 axis=(modelViewMatrix*vec4(delta,0.)).xy;
        v.xy+=normalize(vec2(-axis.y,axis.x)+vec2(.00001))*w*position.x*(1.-t);
        hot=(1.-t)*(1.-.64*position.y);
        gl_Position=projectionMatrix*v;
      }`,
      fragmentShader: `
      varying float hot;
      void main(){
        gl_FragColor=vec4(1.,.16+.64*hot,.045+.39*hot*hot,hot);
        #include <colorspace_fragment>
      }`,
    }),
  )
  sparks.frustumCulled = false
  return sparks
}

function plasma(parent) {
  const mat = new T.ShaderMaterial({
    transparent: true,
    blending: T.AdditiveBlending,
    depthWrite: false,
    vertexShader: `
      varying vec2 local;
      void main(){
        vec4 pos=modelViewMatrix*vec4(0.,0.,0.,1.);
        pos.xy+=position.xy*length(modelMatrix[0].xyz);
        local=position.xy*2.;
        gl_Position=projectionMatrix*pos;
      }`,
    fragmentShader: `
      varying vec2 local;
      void main(){
        vec2 q=abs(local);
        float r=length(q);
        float glow=exp(-r*6.);
        float core=exp(-r*28.);
        float streak=exp(-q.x*3.8-q.y*143.);
        vec3 rgb=vec3(.09,.44,1.)*(glow+streak*.4)+vec3(.8,.95,1.)*core;
        gl_FragColor=vec4(rgb,1.-smoothstep(.75,1.,r));
        #include <colorspace_fragment>
      }`,
  })
  return mesh(parent, new T.PlaneGeometry(), mat)
}

export function welder(scene, m, height, reduced) {
  const root = group(scene)
  root.name = 'Suit welder'
  root.visible = false
  const gun = handpiece(root, m)
  const jet = group(root)
  const time = { value: 0 }
  const sparks = spatter(jet, time)
  const glow = plasma(jet),
    tip = plasma(jet)
  function tube(color, radius, opacity) {
    return mesh(
      jet,
      new T.CylinderGeometry(radius * 2, radius, 1, 10),
      new T.MeshBasicMaterial({
        color,
        opacity,
        transparent: true,
        blending: T.AdditiveBlending,
        depthWrite: false,
      }),
    )
  }
  const core = tube(0xaffaff, 0.0029, 0.88)
  const edge = tube(0x33a5ff, 0.009, 0.28)
  const from = new T.Vector3(),
    to = new T.Vector3(),
    dir = new T.Vector3()
  const up = new T.Vector3(0, 1, 0)
  const muzzle = new T.Vector3(0, 0.096, -0.261)
  return (s, eye, light) => {
    const { work, time: age, progress } = s.kit
    light.w = 0
    root.visible = !!work
    if (!work) return
    const { aim, frame, hit } = work
    const k = 1 - ease(0, 0.32, age) + ease(0.91, 1, progress)
    const q = reduced ? 0 : Math.sin(age * 4.62) * 0.003
    const f = Math.tan((eye.fov * pi) / 360)
    const scale = (Math.min(1, eye.aspect * 1.38) * f) / 0.67
    gun.scale.setScalar(scale)
    gun.position
      .set(Math.min(0.217, 0.28 * eye.aspect) * f, -(0.37 + 0.41 * k + q) * f, -0.49)
      .applyMatrix4(eye.matrixWorld)
    const swing = 1 - ease(0.66, 0.99, progress)
    if (frame) {
      const x = aim.x + Math.sin(progress * pi * 3.7) * 0.53 * swing
      to.set(x, aim.y + 0.06, glassZ(x) - 0.23)
    } else {
      const r = Math.hypot(hit.x, hit.z)
      // Start on the near lip. Follow the shrinking cut inward so the
      // arc meets solid metal even where the hole looks straight into space.
      const rim = ease(56, 62, r)
      const sweep = Math.sin(progress * pi * 4.2) * (reduced ? 0.15 : 0.39) * Math.min(1, eye.aspect)
      const k = weldScale(progress) * hit.scale
      const range = Math.hypot(hit.x - eye.position.x, hit.z - eye.position.z)
      const tangent = sweep * 4.7 * k * ease(2, 8, range)
      const inset = Math.min((5.75 + 5.9 * rim) * k * (1 - 0.23 * sweep * sweep), Math.max(0, range - 3.65))
      const x = hit.x * (1 - inset / r) - (hit.z * tangent) / r
      const z = hit.z * (1 - inset / r) + (hit.x * tangent) / r
      to.set(x, height(x, z) + 0.095, z)
    }
    // Aim from the nozzle in world space. The tool stays in the same
    // part of the visor across portrait, wide views and zoom settings.
    from
      .set(0, 0.096 * scale, 0)
      .applyQuaternion(eye.quaternion)
      .add(gun.position)
    dir.subVectors(to, from).normalize()
    gun.quaternion.copy(eye.quaternion)
    dir.transformDirection(eye.matrixWorldInverse)
    gun.rotateY(Math.atan2(-dir.x, -dir.z))
    gun.rotateX(Math.asin(T.MathUtils.clamp(dir.y, -1, 1)) - 0.49 * k)
    gun.rotateZ(-0.106 + q)
    jet.visible = progress > 0 && progress < 0.94
    if (!jet.visible) return
    from.copy(muzzle).multiplyScalar(scale).applyQuaternion(gun.quaternion).add(gun.position)
    dir.subVectors(to, from)
    const d = dir.length()
    dir.normalize()
    core.position.lerpVectors(from, to, 0.5)
    core.quaternion.setFromUnitVectors(up, dir)
    core.scale.y = d
    edge.position.copy(core.position)
    edge.quaternion.copy(core.quaternion)
    edge.scale.y = d
    sparks.position.copy(to)
    sparks.rotation.x = frame ? -pi / 2 : 0
    sparks.scale.setScalar((reduced ? 0.35 : 1) * Math.min(1, 0.23 * d))
    time.value = age
    const pulse = reduced ? 0.86 : 0.93 + 0.062 * Math.sin(age * 33) + 0.042 * Math.sin(age * 58)
    tip.position.copy(from)
    tip.scale.setScalar(0.104 * pulse * scale)
    glow.position.copy(to)
    glow.scale.setScalar(Math.min(3.9, 0.39 * d) * pulse)
    light.set(to.x, to.y, to.z, pulse)
  }
}
