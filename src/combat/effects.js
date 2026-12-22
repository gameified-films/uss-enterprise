import * as T from 'three'
import { glassZ, shellHeight } from '../layout.js'
import { ease } from '../course.js'
import { fireballs } from './fire.js'
import { socket, plasmaTube, impactPoint, incomingPoint, deck, charging, chargeTime, maxScars } from './encounter.js'

// All beams, pressure waves, hot sparks and light sources share one stream.
// Light adds RGB, never alpha, over the transparent offscreen sky.
const green = [0.087, 1, 0.316],
  blue = [0.14, 0.69, 1],
  amber = [1, 0.29, 0.056],
  red = [1, 0.024, 0.048]
const white = [1, 0.85, 0.69],
  teal = [0.11, 1, 0.72]
function rand(i) {
  const v = Math.sin(i * 549.47 + 1.1) * 12892.7
  return v - Math.floor(v)
}
function point(p, dx, dy, dz = 0) {
  return { x: p.x + dx, y: p.y + dy, z: p.z + dz }
}
function lerp(a, b, u) {
  return { x: a.x + (b.x - a.x) * u, y: a.y + (b.y - a.y) * u, z: a.z + (b.z - a.z) * u }
}
function stream(scene) {
  const capacity = 1600
  const array = () => new T.BufferAttribute(new Float32Array(12 * capacity), 3).setUsage(T.DynamicDrawUsage)
  const positions = array(),
    colors = array(),
    data = array()
  const index = []
  for (let i = 0; i < capacity; i++) {
    const j = i * 4
    index.push(j, j + 1, j + 2, j, j + 2, j + 3)
  }
  const geo = new T.BufferGeometry()
  geo.setIndex(index)
  geo.setAttribute('position', positions)
  geo.setAttribute('glow', colors)
  geo.setAttribute('shape', data)
  const mat = new T.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    depthTest: true,
    side: T.DoubleSide,
    blending: T.CustomBlending,
    blendSrc: T.OneFactor,
    blendDst: T.OneFactor,
    vertexShader: `
      attribute vec3 glow,shape;
      varying vec3 power,tc;
      void main(){
        tc=shape;power=glow;
        gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
      }`,
    fragmentShader: `
      varying vec3 tc,power;
      void main(){
        float a=abs(tc.x), b=abs(tc.y);
        float f=0.;
        vec3 color=power;
        if(tc.z<.5){
          float r=length(tc.xy);
          f=exp(-r*5.4)*.56+1.2*exp(-r*r*68.);
          f+=exp(-abs(r-.166)*37.)*.081;
          color+=max(max(power.r,power.g),power.b)*vec3(.74,.76,.88)*exp(-r*r*425.);
        }else if(tc.z<1.5){
          // Light core inside an ionized sheath.
          float along=.5+.5*tc.x;
          float v=b/(.28+.72*along);
          f=(.51*exp(-v*4.)+1.26*exp(-v*v*65.))*smoothstep(0.,.49,along)*(1.-smoothstep(.966,1.,along));
          color+=vec3(.94,.92,1.)*max(power.r,power.g)*exp(-v*v*167.)*smoothstep(.06,.91,along);
        }else if(tc.z<2.5){
          float r=length(tc.xy);
          f=exp(-abs(r-.854)*32.)+.16*exp(-abs(r-.74)*7.);
        }else if(tc.z<3.5){
          f=(.21*exp(-b*2.6)+.91*exp(-b*19.))*exp(-a*3.4);
        }else{
          f=exp(-b*b*4.)*(1.-a*a);
        }
        gl_FragColor=vec4(color*f,0.);
      }`,
  })
  mat.forceSinglePass = true
  const mesh = new T.Mesh(geo, mat)
  mesh.frustumCulled = false
  mesh.renderOrder = 2
  scene.add(mesh)
  let count = 0
  function quad(a, b, dx, dy, dz, color, strength, kind) {
    if (count >= capacity || strength < 0.001) return
    const i = count++ * 4
    positions.setXYZ(i, a.x - dx, a.y - dy, a.z - dz)
    positions.setXYZ(i + 1, b.x - dx, b.y - dy, b.z - dz)
    positions.setXYZ(i + 2, b.x + dx, b.y + dy, b.z + dz)
    positions.setXYZ(i + 3, a.x + dx, a.y + dy, a.z + dz)
    for (let j = 0; j < 4; j++) {
      data.setXYZ(i + j, j === 0 || j === 3 ? -1 : 1, j < 2 ? -1 : 1, kind)
      colors.setXYZ(i + j, color[0] * strength, color[1] * strength, color[2] * strength)
    }
  }
  const eye = new T.Vector3(),
    right = new T.Vector3(),
    up = new T.Vector3()
  const start = new T.Vector3(),
    end = new T.Vector3(),
    normal = new T.Vector3()
  function glow(p, w, color, strength, kind = 0, h = w) {
    if (strength < 0.001) return
    start.copy(p).addScaledVector(right, -w)
    end.copy(p).addScaledVector(right, w)
    quad(start, end, up.x * h, up.y * h, up.z * h, color, strength, kind)
  }
  function line(a, b, width, color, strength, kind = 1) {
    start.subVectors(a, eye)
    end.subVectors(b, a)
    normal.crossVectors(start, end).setLength(width)
    quad(a, b, normal.x, normal.y, normal.z, color, strength, kind)
  }
  return {
    glow,
    line,
    begin(camera) {
      count = 0
      eye.copy(camera.position)
      right.setFromMatrixColumn(camera.matrixWorld, 0)
      up.setFromMatrixColumn(camera.matrixWorld, 1)
    },
    flush() {
      for (const attr of [positions, data, colors]) {
        attr.clearUpdateRanges()
        attr.addUpdateRange(0, Math.max(1, count * 12))
        attr.needsUpdate = true
      }
      geo.setDrawRange(0, count * 6)
    },
  }
}

// A second draw carries the solid pieces of the saucer. Small plates, long
// beams and edge panels tumble on different axes, with a glowing cut face.
function wreckage(scene) {
  // A bent strip of skin with a serrated cut, wrapped sides and a fold
  // down its length. Reuse it at different angles for ribs and fragments.
  const outline = new T.Shape()
  outline.moveTo(-0.5, -0.47)
  for (const [x, z] of [
    [-0.08, -0.43],
    [0.21, -0.5],
    [0.41, -0.32],
    [0.32, -0.23],
    [0.48, -0.11],
    [0.29, 0.05],
    [0.51, 0.19],
    [0.39, 0.24],
    [0.46, 0.4],
    [-0.14, 0.5],
    [-0.39, 0.36],
    [-0.5, 0.31],
  ])
    outline.lineTo(x, z)
  outline.closePath()
  const geo = new T.ExtrudeGeometry(outline, { depth: 1, bevelEnabled: false })
  geo.rotateX(-Math.PI / 2)
  geo.translate(0, -0.5, 0)
  const verts = geo.attributes.position
  for (let i = 0; i < verts.count; i++) {
    const x = verts.getX(i)
    verts.setY(i, verts.getY(i) * 0.42 + Math.max(0, x + 0.11) * 1.2 - 0.34)
  }
  geo.computeVertexNormals()
  const mat = new T.ShaderMaterial({
    vertexShader: `
      varying vec3 tint,n,p;
      void main(){
        tint=instanceColor;
        p=position;
        mat3 m=mat3(instanceMatrix);
        vec3 len=vec3(dot(m[0],m[0]),dot(m[1],m[1]),dot(m[2],m[2]));
        n=normalize(m*(normal/len));
        gl_Position=projectionMatrix*modelViewMatrix*instanceMatrix*vec4(position,1.);
      }`,
    fragmentShader: `
      varying vec3 tint,n,p;
      void main(){
        float light=.31+.69*max(0.,dot(normalize(n),vec3(-.3,.75,.61)));
        vec3 c=tint*light;
        c*=.78+.22*step(.05,fract(p.x*3.));
        c+=vec3(.59,.096,.018)*smoothstep(.25,.52,p.x)*(.5+.5*cos(p.z*47.));
        c+=vec3(.22,.24,.32)*step(.72,n.y)*smoothstep(.21,.46,p.z);
        c+=vec3(.12,.16,.26)*pow(max(0.,n.z),7.);
        gl_FragColor=vec4(c,1.);
      }`,
  })
  // Keep a full set of torn ribs separate from the flying debris budget.
  const ribs = 12
  const mesh = new T.InstancedMesh(geo, mat, 640 + ribs * maxScars)
  mesh.frustumCulled = false
  // Allocate the per-instance attribute even before the first breach.
  mesh.setColorAt(0, new T.Color())
  mesh.instanceMatrix.setUsage(T.DynamicDrawUsage)
  scene.add(mesh)
  const obj = new T.Object3D(),
    color = new T.Color()
  function register(r, g, b) {
    obj.updateMatrix()
    mesh.setMatrixAt(mesh.count, obj.matrix)
    mesh.setColorAt(mesh.count++, color.setRGB(r, g, b))
  }
  return {
    begin() {
      mesh.count = 0
    },
    fracture(scar, age) {
      // On the forward slope the vertical faces of torn ribs remain
      // visible even when the gap between them is foreshortened.
      const seed = scar.x * 3.5 + scar.z
      const angle = Math.atan2(scar.x, -scar.z)
      const radius = Math.hypot(scar.x, scar.z)
      const span = scar.scale
      for (let i = 0; i < ribs; i++) {
        const h = seed + i * 3.72
        const side = i % 2 ? 1 : -1
        const a = angle + side * (0.045 + 0.03 * rand(h)) * span
        const r = radius + span * (rand(h + 1) - 0.5) * 14
        if (r > 69.5) continue
        const x = Math.sin(a) * r,
          z = -Math.cos(a) * r
        const w = (0.51 + 1.36 * rand(h + 2)) * span
        const rise = 0.1 + rand(h + 3) ** 2 * 0.52
        obj.position.set(x, deck(x, z) + rise * 0.26, z)
        obj.rotation.set(
          0.12 + 0.28 * rand(h + 4),
          -a + (side > 0 ? Math.PI : 0) + 0.81 * (rand(h + 7) - 0.5),
          rise,
          'YXZ',
        )
        obj.scale.set(w, 0.15 + 0.32 * rand(h) * span, 0.21 + 1.72 * rand(h + 5))
        const shade = 0.07 + 0.21 * rand(h + 6)
        register(shade * (1 + 0.94 * Math.exp(-age * 0.41)), shade * 1.08, shade * 1.21)
      }
    },
    piece(p, a, seed, size, heat) {
      if (mesh.count >= mesh.instanceMatrix.count || size <= 0.001) return
      obj.position.copy(p)
      obj.rotation.set(a * (2.1 + rand(seed) * 6), a * 3.66 + seed, seed + a * (rand(seed + 41) - 0.5) * 11)
      obj.scale.set(size, size * (0.15 + 0.44 * rand(seed + 1)), size * (0.32 + 0.54 * rand(seed + 2)))
      const shade = 0.15 + 0.56 * rand(seed + 3)
      register(shade + 0.56 * heat, shade * 1.11 + 0.12 * heat, shade * 1.34)
    },
    flush() {
      mesh.instanceMatrix.needsUpdate = true
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true
    },
  }
}

// The field lives in warbird coordinates. New impacts displace the two
// previous ripples, so overlapping volleys still cost just one draw.
function deflector(model) {
  const hits = Array.from({ length: 3 }, () => new T.Vector4(0, 0, 1, 2))
  const strength = { value: 0 }
  const material = new T.ShaderMaterial({
    uniforms: { hits: { value: hits }, strength },
    transparent: true,
    depthWrite: false,
    blending: T.CustomBlending,
    blendSrc: T.OneFactor,
    blendDst: T.OneFactor,
    vertexShader: `
      varying vec3 field, eye, axis;
      void main(){
        field=position;
        vec4 p=modelViewMatrix*vec4(position,1.);
        eye=-p.xyz;
        axis=normalMatrix*normal;
        gl_Position=projectionMatrix*p;
      }`,
    fragmentShader: `
      uniform vec4 hits[3];
      uniform float strength;
      varying vec3 field, eye, axis;
      void main(){
        float rim=pow(1.-clamp(dot(normalize(axis),normalize(eye)),0.,1.),2.);
        vec3 f=normalize(field);
        float band=0., halo=0.;
        for(int i=0;i<3;i++){
          float t=hits[i].w;
          float r=distance(f,hits[i].xyz);
          float wave=r-2.1*t;
          float power=1.-smoothstep(.0,.88,t);
          band+=power*(exp(-28.*abs(wave))+.24*exp(-34.*abs(wave+.21)));
          halo+=power*exp(-3.7*abs(wave));
        }
        float grain=.75+.25*cos(21.*f.x+10.*f.z)*sin(36.*f.y);
        vec3 cyan=vec3(.08,.66,1.);
        vec3 edge=vec3(.22,1.,.74);
        vec3 c=cyan*halo*(.16+.66*rim)*grain+edge*band*(.27+.53*rim);
        gl_FragColor=vec4(c*strength,0.);
      }`,
  })
  const shell = new T.Mesh(new T.SphereGeometry(1, 56, 28), material)
  shell.scale.set(30.8, 10, 19)
  shell.renderOrder = 1
  model.add(shell)
  return (s, dim) => {
    let n = 0
    for (let i = s.events.length - 1; i >= 0 && n < hits.length; i--) {
      const hit = s.events[i]
      const age = s.time - hit.born
      if (age > 0.88) break
      if (hit.kind !== 'strike' || !hit.shielded) continue
      const { x, y, z } = hit.local
      const { scale } = shell
      const wave = hits[n++].set(x / scale.x, y / scale.y, z / scale.z, 0).normalize()
      wave.w = age
    }
    shell.visible = n > 0 && !s.end
    strength.value = s.visibility * dim
    while (n < hits.length) hits[n++].w = 2
  }
}

export function effects(scene, model) {
  const ripple = deflector(model)
  const light = stream(scene),
    debris = wreckage(scene),
    fire = fireballs(scene)
  const { glow, line } = light
  const p = new T.Vector3()
  function spray(at, age, id, n, radius, color, solid = 0) {
    for (let i = 0; i < n; i++) {
      const h = i + id * 118
      const life = (0.24 + 0.96 * rand(h + 21)) * (i < solid ? 3.8 : 1)
      if (age >= life) continue
      const dir = rand(h) * Math.PI * 2
      const v = radius * (0.26 + 0.92 * rand(h + 1))
      const x = Math.cos(dir) * v,
        y = (solid ? 0.21 + rand(h + 3) * 0.83 : Math.sin(dir)) * v
      const z = (rand(h + 4) - 0.45) * v * 1.3
      const phase = age / life
      const fade = 1 - ease(0.55, 1, phase)
      const dt = age * (1 - 0.23 * phase)
      const pos = point(at, x * dt, y * dt, z * dt)
      if (i < solid) {
        const size = (i === 0 ? 3.07 : 0.25 + rand(h + 1) ** 2 * 1.4) * fade
        debris.piece(pos, age, h, size, Math.exp(-age * 1.8))
        if (i % 4 === 1) glow(pos, size * 3, color, fade * 0.47)
      } else {
        line(
          point(pos, -x * 0.064, -y * 0.064, -z * 0.064),
          pos,
          0.036 + 0.11 * rand(h + 6),
          color,
          fade * 1.67,
          4,
        )
      }
    }
  }
  const camDistance = new T.Vector3()
  let fast, streak, dim
  function burst(at, t, id, scale, panels = false) {
    const major = panels || scale > 1.4
    const life = major ? 2.26 : 1.1
    if (t < life) {
      const peak = Math.exp(-t * 14) * dim
      const flash = peak + Math.exp(-t * 4.55) * 0.36
      glow(at, scale * (8 + 6 * t), amber, flash * 1.33)
      glow(at, scale * 6.8, white, 3.2 * peak)
      glow(at, scale * 21, amber, 0.63 * flash)
      glow(at, scale * 26, white, 1.06 * flash * streak, 3, scale * 1.48)
      glow(at, scale * 52, amber, 0.32 * flash * streak, 3, scale * 4)
      // Off-axis blowout, then turbulent lobes and a dark pressure cap.
      const n = major ? (fast ? 8 : 13) : 5
      for (let k = 0; k < n; k++) {
        const i = id * 29 + k * 4.33
        const age = t - (k === 0 ? 0 : rand(i) * 0.184)
        const u = age / (life * (0.57 + 0.36 * rand(i + 3)))
        if (u < 0 || u >= 1) continue
        const radius =
          scale * (1.68 + 1.91 * rand(i + 7)) * (0.28 + 0.93 * (1 - Math.exp(-age * 9.1)) + 0.39 * u)
        const dist = k === 0 ? 0 : scale * (0.51 + 1.5 * (1 - Math.exp(-age * 6)) + 0.98 * u)
        const q = point(
          at,
          dist * (rand(i + 2) - 0.5) * 4.91,
          dist * (rand(i + 6) - (panels ? 0.08 : 0.46)) * 2.33 + 0.56 * scale * u,
          dist * (rand(i + 4) - 0.36) * 1.6,
        )
        fire.add(q, radius, u, i + 0.1)
        if (k % 3 === 0) glow(q, radius * 3.5, amber, 0.4 * Math.exp(-age * 3.81) * dim)
      }
    }
    spray(at, t, id, panels ? (fast ? 64 : 107) : 27, Math.min(scale * 15, 45), amber, panels ? 21 : 0)
  }
  // A hot core, then a separate pressure front tears sheets of plating
  // outwards. The larger pieces cool in flight and survive the fireball.
  function blowout(e, age) {
    const { point: at, heavy, id, shot } = e
    const size = shot.engine ? 2.38 : heavy ? 1.92 : 1.23
    burst(at, age, id, size, true)
    if (age > 0.18) {
      const other = point(
        at,
        shot.engine ? Math.sign(at.x) * 3 : -Math.sign(at.x) * 6,
        2.8,
        shot.engine ? 5 : 2.1,
      )
      burst(other, age - 0.18, id + 173, size * 0.64)
    }
    const wave = 1 - ease(0.03, 0.74, age)
    if (wave > 0) {
      glow(at, size * (2 + age * 28), shot.engine ? blue : amber, 0.31 * wave * dim, 2)
      glow(at, size * 17, amber, 0.66 * wave * dim)
    }
    if (age > 4.6) return
    for (let i = 0; i < (fast ? 19 : 32); i++) {
      const h = id * 113 + i * 8.73
      const t = age - 0.115 * rand(h)
      if (t <= 0) continue
      const theta = rand(h + 1) * Math.PI * 2
      const life = 2.14 + rand(h + 2) * 2.45
      const fade = 1 - ease(life * 0.75, life, t)
      if (!fade) continue
      const speed = 6 + rand(h + 3) * 16
      const vx = Math.cos(theta) * speed
      const vy = 3 + rand(h + 4) * speed
      const vz = Math.sin(theta) * speed
      const p = point(at, vx * t, vy * t, vz * t)
      const heat = Math.exp(-t * (0.91 + rand(h + 5)))
      const scale = (0.31 + 2.5 * rand(h + 6) ** 3) * size * fade
      debris.piece(p, t, h, scale, heat)
      glow(p, scale * 2.1, amber, 0.61 * heat * fade)
      if (i % 3 === 0) {
        const tail = Math.min(0.29, t)
        line(point(p, -vx * tail, -vy * tail, -vz * tail), p, 0.064 * size, amber, heat * 1.97, 4)
      }
    }
  }

  // A short-lived arc between the torn contacts gives way to cooling
  // fragments. The stump stays fixed while the socket moves with the pod.
  function splitPylon(side, age, drift) {
    const root = { x: side * 31, y: -10.8, z: 102 }
    const socket = new T.Vector3(side * 33, -8, 102).applyMatrix4(drift)
    const charge = (1 - ease(0.41, 1.18, age)) * dim
    glow(root, 16, amber, 0.4 + charge)
    glow(socket, 11, blue, 0.26 + 1.5 * charge)
    if (charge > 0 && dim > 0.5) {
      const seed = Math.floor(age * 18) * 27
      let a = root
      for (let i = 1; i <= 11; i++) {
        const b = lerp(root, socket, i / 11)
        if (i < 11) {
          b.x += rand(seed + i) * 3 - 1.5
          b.y += rand(seed + i + 12) * 4 - 2
        }
        line(a, b, 0.32, blue, 1.96 * charge)
        a = b
      }
    }
    for (let i = 0; i < (fast ? 17 : 34); i++) {
      const h = 153 + i * 5
      const t = age - 0.4 * rand(h)
      if (t < 0) continue
      const vx = side * (1 + rand(h + 1) * 15),
        vy = 2 + rand(h + 2) * 7,
        vz = rand(h + 3) * 22 - 13
      const p = point(root, vx * t, vy * t, vz * t)
      const heat = Math.exp(-t * (0.43 + rand(h + 4) * 0.8))
      const color = i % 4 ? amber : blue
      if (i % 3 === 0) debris.piece(p, t, h, 0.59 + rand(h) * 1.65, heat)
      glow(p, 3.3, color, heat)
      const dt = Math.min(0.21, t)
      line(point(p, -vx * dt, -vy * dt, -vz * dt), p, 0.12, color, heat * 1.8, 4)
    }
  }

  function failingDrive(engine, t, drift) {
    const { side, hit, severed } = engine
    if (severed) splitPylon(side, t - severed, drift)
    const at = new T.Vector3(side * 33, 1.4, severed ? 91 : 76).applyMatrix4(drift)
    const age = t - hit
    const damage = severed ? 1.41 : 1
    const surge = 0.73 + 0.16 * Math.sin(age * 10) + 0.11 * Math.sin(age * 21)
    glow(at, 21, amber, 0.85 * surge * damage)
    glow(at, 31, amber, streak * 0.58 * surge, 3, 1.7)
    // Luminous coolant jets alternate with arcs on the ripped cowling.
    for (let i = 0; i < 23; i++) {
      const h = rand(i + 10)
      const a = (age * (0.57 + 0.39 * h) + rand(i + 1)) % 1
      if (a > age) continue
      const q = point(at, side * ((i % 2 ? 1 : -1) * h * 8 + 7 * a), 4 + a * (12 + 7 * h), 9 * a - 3)
      const color = i % 3 === 0 ? blue : amber
      glow(q, damage * 4.5 * (1 - a), color, 1.06 * (1 - a))
      line(point(q, -side * 1.7, -3, -2), q, 0.16, color, 0.81 * (1 - a))
      if (i % 3 === 1) fire.add(q, damage * (3 + h * 3.4), a * 0.81, 12 + i * 6.21)
    }
    if (dim > 0.5)
      for (let i = 0; i < 3; i++) {
        let a = point(at, side * (i * 4 - 6), 4, -4)
        for (let j = 1; j <= 8; j++) {
          const seed = Math.floor(age * 16) * 37 + i * 22 + j
          const b = point(
            at,
            side * (i * 4 - 6 + j * 0.7 + 2 * rand(seed)),
            3 + rand(seed + 53) * 4,
            -5 + j * 1.7,
          )
          line(a, b, 0.27, blue, 0.86 * surge)
          a = b
        }
      }
  }
  function projectile(a, b, u, color, size, mode) {
    // A pulse has a finite physical length. The head alone reaches the
    // target at impact. The much fainter exhaust traces the previous path.
    const plasma = mode === 'warhead'
    const heavy = mode === 'torpedo' || plasma
    const beam = mode === 'pulse'
    const pathPoint = plasma || mode === 'plasma' ? incomingPoint : lerp
    const q = pathPoint(a, b, u)
    const path = Math.max(1, Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z))
    const tail = pathPoint(a, b, Math.max(0, u - (beam ? 55 : heavy ? 24 : 35) / path))
    const wake = pathPoint(a, b, Math.max(0, u - (beam ? 111 : 64) / path))
    const resolve = 1 + 0.76 * ease(162, 418, camDistance.distanceTo(q))
    size *= resolve
    const width = size * (beam ? 1.19 : 0.81)
    line(wake, q, width * 2.65, color, 0.33)
    line(tail, q, width, color, 1.79)
    glow(q, (beam ? 4.9 : 5.41) * size, color, 1.45)
    glow(q, size * 10.8, color, 0.35 * dim)
    glow(q, (heavy ? 2.52 : 1.72) * size, white, 1.17)
    glow(q, (beam ? 7.3 : 11.4) * size, color, streak * 1.21, 3, size * 0.83)
    if (heavy) {
      // Hot, ragged ejecta in the wake. Use the existing light stream.
      for (let i = 0; i < 9; i++) {
        const phase = (u * 4.3 + i * 0.618) % 1
        const fleck = pathPoint(a, b, Math.max(0, u - (phase * 21) / path))
        const theta = i * 4.1 + u * 1.8
        const r = (0.3 + phase * 1.16) * size
        const dx = Math.cos(theta) * r,
          dy = Math.sin(theta) * r
        line(
          point(fleck, dx, dy),
          point(fleck, dx * 0.63, dy * 0.63, -4.4),
          plasma ? 0.41 : 0.31,
          plasma ? teal : blue,
          1.19 * (1 - phase),
        )
      }
    }
    if (u < 0.42) {
      const power = (1 - u / 0.42) ** 2
      glow(a, size * 7.2, color, power * 1.47)
      glow(a, size * 18, color, power * streak * 1.7, 3, size)
    }
  }
  return function draw(s, cam, flare, quick = false, reduced = false, drift) {
    fast = quick
    streak = flare
    dim = reduced ? 0.29 : 1
    camDistance.copy(cam.position)
    light.begin(cam)
    debris.begin()
    fire.begin()
    const t = s.time
    for (const scar of s.scars) debris.fracture(scar, t - scar.born)
    if (!s.phase) {
      model.visible = false
      fire.flush()
      light.flush()
      debris.flush()
      return
    }
    ripple(s, dim)
    const energy = !s.nextVolley || (s.end && !s.failure) ? 0 : 1 - ease(0, 1.2, s.nextVolley - t)
    const { uniforms: u } = model.material
    u.clock.value = t
    u.count.value = s.burns.length
    for (let i = 0; i < s.burns.length; i++) {
      const b = s.burns[i]
      u.burns.value[i].set(b.x, b.y, b.z, b.size)
    }
    u.hit.value.w = u.launch.value.w = 0
    u.damage.value = 1 - s.enemyHull / 100
    u.reveal.value = s.visibility * (s.phase === 'retreat' ? 1 - ease(0.1, 1.38, t - s.end) : 1)
    u.pulse.value = energy
    u.fracture.value = s.phase === 'victory' ? Math.max(0, (t - s.end - 0.54) * 0.81) : 0
    model.visible = u.reveal.value > 0.01 && u.fracture.value < 2.5
    const target = s.target
    model.position.copy(target)
    if (s.phase === 'retreat') model.position.z -= 65 * (t - s.end) ** 2
    model.rotation.set(target.pitch, target.yaw, target.bank, 'YXZ')
    model.updateMatrix()
    if (model.visible && u.fracture.value === 0 && s.phase !== 'retreat') {
      for (const side of [-1, 1]) {
        p.set(side * 22.32, -2, 10.2).applyMatrix4(model.matrix)
        glow(p, 5.4, teal, 0.72 * s.visibility)
        glow(p, 9, teal, 0.22 * s.visibility * flare, 3, 0.74)
      }
      p.copy(plasmaTube).applyMatrix4(model.matrix)
      glow(p, 4.6 + energy * 10, green, (0.41 + energy * 0.8) * s.visibility)
      glow(p, 13 + energy * 9, green, (0.51 + energy) * s.visibility * flare, 3, 1.4)
      if (charging(s)) {
        // The inward-moving rings converge at release. A broken charge
        // reverses the animation and runs sparks along the wings.
        const eta = s.nextVolley - t
        const power = 1 - eta / chargeTime
        glow(p, 4 + 17 * power, green, 0.28 + 0.44 * power)
        for (let i = 0; i < 2; i++) {
          const r = eta / chargeTime + i * 0.22
          glow(p, 1 + 14 * r, teal, 0.28 * (1 - ease(0.86, 1.18, r)), 2, 0.75 + 9 * r)
        }
      }
      for (let k = 0; k < s.burns.length; k++) {
        const b = s.burns[k]
        p.copy(b).applyMatrix4(model.matrix)
        const phase = (t - b.born) * 0.83
        const flicker = 0.44 + 0.18 * Math.sin(phase * 18 + 12 * k)
        glow(p, b.size * 1.7, amber, flicker * s.visibility)
        if (b.size > 4 && s.visibility > 0.97) {
          spray(p, phase % 1, 41 + k, 11, 9, amber)
          for (let j = 0; j < 4; j++) {
            const age = (phase * 0.49 + j * 0.25) % 1
            fire.add(point(p, -0.8 * age, 1.8 * age, -age * 8), 1.6 + 1.8 * age, age, 14 * k + j * 8.13)
          }
        }
      }
    }
    for (const bolt of s.incoming) {
      if (!bolt.origin) continue
      const age = t - bolt.born
      const impact = impactPoint(s, bolt)
      projectile(
        bolt.origin,
        impact,
        age / bolt.duration,
        green,
        bolt.heavy ? 2.16 : 1.07,
        bolt.heavy ? 'warhead' : 'plasma',
      )
      const local = bolt.local
      u.launch.value.set(local.x, local.y, local.z, Math.exp(-age * 9) * dim)
    }
    for (const shot of s.shots) {
      projectile(
        shot.origin,
        socket(target, shot.local),
        (t - shot.born) / shot.duration,
        blue,
        1.77,
        'torpedo',
      )
    }
    for (const shot of s.pulses) {
      const end = socket(target, shot.local)
      const u0 = (t - shot.born) / shot.duration
      projectile(shot.origin, end, u0, red, 1.12, 'pulse')
      if (u0 > 0.68) u.hit.value.set(shot.local.x, shot.local.y, shot.local.z, (u0 - 0.68) * 1.6)
    }
    for (const e of s.events) {
      const age = t - e.born
      const at = e.point
      if (e.kind === 'bombard') blowout(e, age)
      if (e.kind === 'phaser' && age < 0.29) {
        const strength = Math.exp(-age * 13.3) * dim
        glow(at, 10, red, 1.34 * strength)
        glow(at, 26, red, 1.01 * strength * streak, 3, 1.33)
      }
      if (e.kind === 'strike' && age < 1.43) {
        const local = e.local
        const b = socket(target, local)
        b.z += 1.1
        const intensity = Math.exp(-age * 6.8)
        u.hit.value.set(local.x, local.y, local.z, intensity * (e.torp ? 1.65 : 1) * dim)
        if (e.shielded) {
          const radius = e.torp ? 16 : 9
          glow(b, radius, teal, 1.53 * intensity)
          glow(b, radius * 0.56, white, 2.23 * intensity * dim)
          glow(b, radius * (0.19 + age * 2.38), teal, 0.28 * Math.exp(-age * 6), 2)
          spray(b, age, e.id, 14, radius * 1.75, teal)
        } else burst(b, age, e.id, e.torp ? 1.98 : 0.88)
      }
      if (e.kind === 'secondary') {
        const b = e.local && (!s.end || s.failure) ? socket(target, e.local) : at
        burst(b, age, e.id, e.scale)
      }
      if (e.kind === 'disrupt' && age < 1.45) {
        const core = socket(target, plasmaTube)
        glow(core, 10 + age * 44, teal, 1.55 * Math.exp(-age * 3.77), 2)
        glow(core, 22, blue, 1.17 * Math.exp(-age * 3.9))
        spray(core, age, e.id, 46, 24, teal)
        for (const sign of [-1, 1]) {
          let start = core
          for (let j = 1; j < 11; j++) {
            const r = j * 0.1,
              amp = 1.08 * Math.sin(Math.PI * r)
            const y = Math.sin(r * 3.87) * 4 + amp * Math.sin(j * 9.4 + t * 15)
            p.set(sign * 22.35 * r, y, 13).applyMatrix4(model.matrix)
            const end = { x: p.x, y: p.y, z: p.z }
            line(start, end, 0.66, blue, 1.74 * Math.exp(-2.8 * age))
            start = end
          }
        }
      }
      if (e.kind === 'miss' && age < 0.44) {
        const sign = e.side
        const end = point(at, sign * 44, 5, 32)
        projectile(at, end, age / 0.44, green, e.heavy ? 2.16 : 1.07, e.heavy ? 'warhead' : 'plasma')
      }
      if (e.kind === 'shield' && age < 0.89) {
        const flash = Math.exp(-age * 8) * dim
        glow(at, 10, green, 1.4 * flash)
        glow(at, 17 + age * 35, blue, 0.37 * flash, 0, 8 + age * 22)
        glow(at, 23, teal, streak * 1.32 * flash, 3, 1.7)
        spray(at, age, e.id, 36, 10, blue)
      }
      if (e.kind === 'breach' && !e.shot?.bridge) burst(at, age, e.id, e.heavy ? 1.33 : 1, true)
      if (e.kind === 'victory') {
        burst(at, age, e.id, 3.9, true)
        const collapse = age - 0.86
        if (collapse < 0) {
          const draw = Math.max(0, 1 + collapse * 1.72)
          glow(at, 62 - 48 * draw, teal, 0.36 * draw * dim, 2)
          glow(at, 149, white, 1.87 * streak * Math.exp(-age * 4.1), 3, 4)
        } else if (collapse < 2.1) {
          // The hot front is viewed almost edge on from the bridge.
          const r = 18 + 167 * Math.log1p(collapse * 1.8)
          const light = Math.exp(-1.98 * collapse)
          const flash = Math.exp(-4.6 * collapse)
          glow(at, 218, white, 2.91 * streak * flash, 3, 9.5)
          glow(at, 106, amber, 1.17 * dim * flash)
          glow(at, r, white, 0.66 * light * dim, 2, r * 0.24)
          glow(at, r * 1.04, amber, 0.54 * light * dim, 2, r * 0.25)
          spray(at, collapse, 911, fast ? 66 : 122, 98, amber, 17)
        }
      }
      if (e.kind === 'defeat') {
        burst({ x: 3, y: -4.3, z: -43 }, age, e.id, 1.93, true)
      }
    }
    if (s.failure?.outside) {
      const age = t - s.failure.outside
      for (const side of [-1, 1]) {
        if (s.failure.nacelle?.side === side) {
          failingDrive(s.failure.nacelle, t, drift)
          continue
        }
        const inlet = { x: side * 33, y: -1.6, z: 74 }
        glow(inlet, 19, blue, 0.32)
        glow(inlet, 29, blue, 0.36 * flare, 3, 1.4)
      }
      // Light the two actual console hits. Let the sill and glass mask
      // the cores, leaving a faint reflection on the buckled outer lip.
      const near = s.failure.console
      const side = Math.sign(near.x)
      const visible = ease(0.16, 0.52, age)
      for (const sign of [1, -1]) {
        const x = sign * near.x
        const power = visible * (sign === 1 ? 1 : 0.68) * (0.24 + Math.exp(-age * 0.57))
        glow({ x, y: near.y * shellHeight + 0.21, z: near.z }, 2.31, amber, 0.95 * power)
        glow({ x, y: 0.57, z: glassZ(x) - 0.24 }, 2.1, amber, 0.22 * power)
      }
      // Hot contact fragments vent through the same curve as the
      // solid wreckage. The last sparks coast and cool independently.
      for (let i = 1; i <= (reduced ? 26 : 156) && age < 4.6; i++) {
        const h = 27.53 * i
        const dt = age + 0.13 - 1.74 * rand(h)
        if (dt < 0) continue
        const x = side * (0.36 + 4.65 * (rand(h + 1) - 0.5))
        const origin = { x, y: (1.74 + 1.48 * (rand(h + 6) - 0.5)) * shellHeight, z: glassZ(x) }
        const vx = side * (rand(h + 2) * 11 - 4.2),
          vy = 0.32 + rand(h + 3) * 6,
          vz = -4.9 - 6.9 * rand(h + 4)
        const at = point(origin, vx * dt, vy * dt, vz * dt)
        const heat = visible * (0.29 + rand(h + 5)) * Math.exp(-dt * 1.96) * dim * (1 - ease(3.6, 4.6, age))
        const color = i % 7 ? amber : blue
        glow(at, 0.081 + 0.32 * rand(h + 7), color, heat * 0.97)
        const d = Math.min(dt, 0.024 + 0.064 * rand(h + 8))
        line(point(at, -d * vx, -d * vy, -d * vz), at, 0.008 + 0.011 * rand(h + 9), color, heat * 1.35, 4)
      }
    }
    for (const scar of s.scars) {
      const a = t - scar.born
      const warm = 0.26 + 0.12 * Math.sin(6.55 * a) + 0.07 * Math.sin(18.1 * a)
      glow(point(scar, 0, 0.45, 0), scar.scale * 5, amber, warm * (0.52 + Math.exp(-a * 0.48)))
      for (let i = 0; i < 7; i++) {
        const age = (a * (0.36 + 0.18 * rand(scar.x + i)) + rand(i + 12 + scar.z)) % 1
        const at = point(scar, (rand(i + 4) - 0.5) * (6 + age * 3), 0.29 + age * 3.1, age * 3)
        glow(at, 0.13 + rand(i + 34) * 0.63, amber, 0.94 * (1 - age))
      }
    }
    fire.flush()
    light.flush()
    debris.flush()
  }
}
