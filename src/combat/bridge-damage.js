import * as T from 'three'
import { ballistic } from './ejection.js'
import { ease } from '../course.js'
import { consoleDelay, crossDelay, faultOrigin, ventTime } from './encounter.js'
import { fireballs } from './fire.js'
import { injury } from './injury.js'
import { deckY, helmZ, level } from '../deck.js'
import { span, glassZ, shellHeight } from '../layout.js'

const hot = [1, 0.31, 0.041],
  white = [1, 0.81, 0.46],
  arc = [0.32, 0.71, 1]
const add = (p, x, y, z) => ({ x: p.x + x, y: p.y + y, z: p.z + z })
const helm = helmZ * span

// The room is a frozen batch. These effects share its depth, including
// in the cached flight pass, but never become part of the cached image.
function live(scene, mesh, name) {
  mesh.name = name
  mesh.layers.enable(1)
  mesh.frustumCulled = false
  scene.add(mesh)
  return mesh
}

function discharge(scene) {
  const geometry = new T.InstancedBufferGeometry().copy(new T.PlaneGeometry(2, 2))
  const capacity = 4256
  const attribute = (name) => {
    const a = new T.InstancedBufferAttribute(new Float32Array(4 * capacity), 4)
    geometry.setAttribute(name, a.setUsage(T.DynamicDrawUsage))
    return a
  }
  const from = attribute('startSize'),
    to = attribute('endStyle'),
    tint = attribute('radiance')
  const material = new T.ShaderMaterial({
    premultipliedAlpha: true,
    transparent: true,
    depthWrite: false,
    vertexShader: `
      attribute vec4 startSize, endStyle, radiance;
      varying vec4 vTint;
      varying vec2 xy;
      varying float mode;
      void main(){
        vec3 a=(modelViewMatrix*vec4(startSize.xyz,1.)).xyz;
        vec3 b=(modelViewMatrix*vec4(endStyle.xyz,1.)).xyz;
        vec2 axis=b.xy-a.xy;
        float l=length(axis);
        vec2 dir=l<.00001?vec2(1.,0.):axis/l;
        vec3 p=mix(a,b,uv.x);
        p.xy+=startSize.w*(dir*position.x+vec2(-dir.y,dir.x)*position.y);
        xy=position.xy;
        mode=endStyle.w;
        vTint=radiance;
        gl_Position=projectionMatrix*vec4(p,1.);
      }`,
    fragmentShader: `
      varying vec2 xy;
      varying vec4 vTint;
      varying float mode;
      float hash(vec2 p){return fract(sin(dot(p, vec2(37.61,7.19)))*19431.25);}
      float noise(vec2 p){
        vec2 u=fract(p);u*=u*(3.-2.*u);
        p=floor(p);
        return mix(mix(hash(p),hash(p+vec2(1.,0.)),u.x),
          mix(hash(p+vec2(0.,1.)),hash(p+vec2(1.)),u.x),u.y);
      }
      void main(){
        float r=dot(xy,xy);
        vec3 c=vTint.rgb;
        float a=0.;
        if(mode<.5){
          float w=abs(xy.y);
          float heat=exp(-w*4.6)*smoothstep(-1.,.6,xy.x);
          c=(c*heat+vec3(1.,.55,.21)*pow(heat,3.))*(1.-smoothstep(.78,1.,xy.x));
        }else if(mode<1.5){
          c*=max(0.,1.-r)*(.19*exp(-r*3.)+exp(-r*52.)+1.8*exp(-r*450.));
        }else if(mode<2.5){
          vec2 p=xy*3.+vTint.rg*24.;
          float v=noise(p)*.52+.31*noise(p*2.25)+.17*noise(p*5.);
          a=(1.-smoothstep(.02,.9,r))*smoothstep(.2,.78,v);
          c*=.44+.64*v;
        }else if(mode>5.5){
          float w=abs(xy.y);
          float core=exp(-w*w*64.);
          float halo=exp(-w*w*4.);
          c=(c*(halo*.24+.93*core)+vec3(1.)*core*core)*smoothstep(0.,.21,1.-abs(xy.x));
        }else if(mode>4.5){
          // White condensation in a crosswind. A soft sheet and two
          // narrow filaments travel together, tapering into the jet.
          float h=abs(xy.y);
          float core=exp(-h*h*98.)+.38*exp(-pow(abs(xy.y-.37)*8.,2.));
          a=(1.-smoothstep(.66,1.,abs(xy.x)))*(.35*exp(-h*h*2.8)+.69*core);
        }else if(mode>3.5){
          vec2 p=xy*vec2(2.,6.)+vTint.rg*51.;
          float mist=.54*noise(p)+.3*noise(p*2.)+.16*noise(p*4.);
          a=(1.-smoothstep(.08,1.,r))*smoothstep(.21,.8,mist);
          c*=.58+mist;
        }else{
          a=1.-smoothstep(.3,1.,abs(xy.y));
          c=mix(c,vec3(.58,.79,.92),smoothstep(.13,.61,xy.y)*.81);
        }
        gl_FragColor=vec4(c,1.);
        #include <colorspace_fragment>
        gl_FragColor.rgb*=vTint.w*(mode>1.5?a:1.);
        gl_FragColor.a=a*vTint.w;
      }`,
  })
  const mesh = live(scene, new T.Mesh(geometry, material), 'Bridge discharge')
  mesh.renderOrder = 24
  let n = 0
  function put(a, b, width, c, strength, style = 0) {
    if (n === capacity || strength <= 0.001) return
    from.setXYZW(n, a.x, a.y, a.z, width)
    to.setXYZW(n, b.x, b.y, b.z, style)
    tint.setXYZW(n++, c[0], c[1], c[2], strength)
  }
  function finish() {
    mesh.visible = n > 0
    geometry.instanceCount = n
    for (const a of [from, to, tint]) {
      a.clearUpdateRanges()
      a.addUpdateRange(0, n * 4)
      a.needsUpdate = true
    }
    n = 0
  }
  return { put, finish }
}

// Sheared strips of casing, snapped cable and short, irregular metal
// fragments. Instance colors also carry radiant heat from fresh breaks.
function cladding(scene, glass = false) {
  const geometry = glass ? new T.OctahedronGeometry(0.56) : new T.BoxGeometry(1, 1, 1)
  const v = geometry.attributes.position
  for (let i = 0; i < v.count; i++) {
    v.setX(i, v.getX(i) + v.getZ(i) * (glass ? 0.55 : 0.16))
    if (glass && v.getX(i) < 0) v.setX(i, v.getX(i) * 0.63)
    v.setY(i, v.getY(i) * (v.getX(i) < 0 ? 0.92 : 1))
  }
  geometry.computeVertexNormals()
  const material = new T.ShaderMaterial({
    transparent: glass,
    depthWrite: !glass,
    defines: glass ? { SHARD: 1 } : {},
    vertexShader: `
      varying vec3 col;
      varying float opacity;
      #ifndef SHARD
        varying vec2 surface;
        varying float fragmentID;
      #endif
      void main(){
        vec3 n=normalize(mat3(instanceMatrix)*normal);
        float sun=max(0.,dot(n,normalize(vec3(-.3,.63,-.81))));
        col=instanceColor*(.21+.17*n.y+sun*.97)+vec3(.2,.25,.3)*pow(sun,9.);
        opacity=1.;
        #ifdef SHARD
          vec3 dir=normalize(cameraPosition-instanceMatrix[3].xyz);
          float edge=1.-abs(dot(n,dir));
          float key=pow(max(0.,dot(n,normalize(dir+vec3(-.57,.67,-.44)))),19.);
          float glint=.32*sun+edge*edge+.28*instanceColor.r;
          col=vec3(.015,.042,.068)*(.5+sun)+vec3(.22,.42,.59)*glint+vec3(1.3,1.,.73)*key;
          opacity=min(.96,.18+glint*.58+key);
        #else
          surface=position.xz;
          fragmentID=floor(1.e4*length(instanceMatrix[0].xyz)+.5)*.01;
        #endif
        gl_Position=projectionMatrix*modelViewMatrix*instanceMatrix*vec4(position,1.);
      }`,
    fragmentShader: `
      varying vec3 col;
      varying float opacity;
      #ifndef SHARD
        varying vec2 surface;
        varying float fragmentID;
      #endif
      void main(){
        gl_FragColor=vec4(col,opacity);
        #ifndef SHARD
          // Ragged laminate, bright exposed edges and fine circuit traces
          // travel in fragment coordinates as each strip turns.
          vec2 p=surface;
          float id=fragmentID*5.37;
          float channel=fract(id);
          float join=abs(p.x-.16*p.y);
          float cut=.423-join+.107*sin(7.*p.y+id)+.046*cos(23.*p.y+id)+.033*sin(61.*p.y);
          if(cut<0.)discard;
          float edge=1.-smoothstep(.0,.036,cut);
          float bar=step(.81,fract(p.y*14.+id))*step(.5,channel);
          float groove=smoothstep(.39,.42,abs(p.y));
          gl_FragColor.rgb*=.49+.46*channel+.35*groove-.43*bar;
          gl_FragColor.rgb+=vec3(.17,.148,.123)*(edge*(.42+channel)+.28*groove);
        #endif
        #include <colorspace_fragment>
      }`,
  })
  const mesh = live(
    scene,
    new T.InstancedMesh(geometry, material, 1100),
    glass ? 'Window splinters' : 'Bridge wreckage',
  )
  mesh.instanceMatrix.setUsage(T.DynamicDrawUsage)
  const transform = new T.Object3D(),
    tint = new T.Color()
  let n = 0
  function piece(p, w, h, d, rx, ry, rz, c, heat = 0) {
    if (n >= mesh.instanceMatrix.count) return
    transform.position.copy(p)
    transform.rotation.set(rx, ry, rz, 'YXZ')
    transform.scale.set(w, h, d)
    transform.updateMatrix()
    mesh.setMatrixAt(n, transform.matrix)
    mesh.setColorAt(n++, tint.setRGB(c + heat, c * 0.99 + heat * 0.19, c * 1.06 + heat * 0.03))
  }
  function finish() {
    mesh.visible = n > 0
    mesh.count = n
    mesh.instanceMatrix.needsUpdate = true
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true
    n = 0
  }
  return { piece, finish }
}

// Reconstruct a fault from its seed just once. Sampling absolute ages
// preserves the arcs, bounces and settled locations across pauses, dropped
// frames and camera changes. Only the encounter holds these keys alive.
function buildFault(fault, reduced) {
  let state = 83 + fault.seed
  const random = () => (state = (Math.imul(state, 1664525) + 1013904223) >>> 0) / 4294967296
  const { side, site } = fault
  const glass = site === 'canopy'
  const consoleHit = site === 'helm'
  const aft = site === 'aft'
  const source = faultOrigin(fault)
  const x = source.x
  const panel = { x: side * 1.26, y: level.helm + 0.98, z: helm - 0.14 }
  const fragments = [],
    sparks = [],
    cracks = [],
    armor = []
  const g = 9.81
  function eject(origin, metal, count, delay) {
    const low = origin === panel
    for (let i = 0; i < count; i++) {
      const hero = metal && i === 0 && !low
      const width = hero ? 0.34 : metal ? 0.024 + 0.12 * random() ** 2 : 0.003 + 0.009 * random()
      const depth = width * (0.17 + 0.56 * random())
      const thickness = metal ? Math.min(0.024, width * 0.17) : 0
      const size = metal ? thickness : 0.008
      const p = add(origin, (random() - 0.5) * (low ? 0.16 : 0.37), 0.02, random() * 0.053)
      const spread = low ? 1.21 : metal ? 1.44 : 2.54
      const vx = (random() - 0.5) * spread * 2 - side * (low ? 0.02 : consoleHit ? 1.35 : 0.43)
      const vy = low ? 1.12 + random() * 2.45 : -random() * (metal ? 2.1 : 4.3)
      const vz = low
        ? (0.5 - random()) * 2.26
        : aft
          ? -0.45 - random() * 1.88
          : consoleHit
            ? random() * 1.7 - 0.83
            : 0.38 + random() * (metal ? 2.4 : 2.88)
      const start = delay + random() ** 2 * (low ? 0.54 : metal ? 0.42 : 0.28)
      const extent = low ? 0.37 : 0.64
      const drag = metal ? 0.31 : 0.52
      const travel = (t) => t / (1 + drag * t)
      const floor = (height) => (vy + Math.sqrt(vy * vy + 2 * g * (p.y - height))) / g
      // Find the local height again after the estimated first contact.
      const first = travel(floor(0))
      const toPanel = low ? travel(floor(level.helm + 0.963)) : 0
      const onDesk =
        low &&
        Math.abs(p.z + vz * toPanel - helm) < 0.295 &&
        Math.abs(p.x + vx * toPanel) < 1.6 &&
        Math.abs(p.x + vx * toPanel) > 0.6
      const height = onDesk
        ? level.helm + 0.963 - 0.187 * (p.z + vz * toPanel - helm)
        : deckY(p.x + vx * first, p.z + vz * first)
      const ground = height + size * 0.55 + 0.012
      const hit = floor(ground)
      const bounce =
        (g * hit - vy) * (metal ? 0.13 + 0.19 * random() : 0.12 + 0.27 * random()) * (onDesk ? 0.28 : 1)
      const settle = hit + (2 * bounce) / g
      const end = travel(hit)
      const impact = add(p, vx * end, ground - p.y, vz * end)
      const lifetime = metal ? Infinity : extent + 0.51 * random()
      const speed = (random() - 0.5) * 23,
        phase = random() * 6.28
      const shade = hero ? 0.67 : random() < 0.68 ? 0.014 + random() * 0.044 : 0.12 + random() * 0.37
      function at(t) {
        const b = Math.max(0, Math.min(settle, t) - hit)
        const advance = t < hit ? travel(t) : end + b * (onDesk ? 0.08 : 0.35)
        return {
          x: p.x + advance * vx,
          z: p.z + advance * vz,
          y: t < hit ? p.y + t * (vy - 0.5 * g * t) : ground + b * (bounce - 0.5 * g * b),
        }
      }
      if (metal)
        fragments.push({ at, start, width, depth, thickness, phase, speed, shade, settle, hit, impact })
      else sparks.push({ at, start, width, phase, lifetime })
    }
  }
  // The near edge of the rail tears free before the secondary arc.
  eject(source, true, reduced ? 7 : 22, 0.045)
  eject(source, false, reduced ? 21 : 126, 0.036)
  eject(source, false, reduced ? 8 : 69, 0.6)
  if (consoleHit || glass) {
    eject(panel, true, reduced ? 4 : 11, 0.147)
    eject(panel, false, reduced ? 16 : 98, 0.135)
  }
  // A hit on the helm trips a second fuse ahead of the tactical eye.
  if (consoleHit) {
    eject({ x: side * 0.99, y: 3.06, z: -5.83 }, false, reduced ? 12 : 94, 0.22)
  }
  // Split metallic lip and short lengths of broken conduit. Hinged strips
  // rotate down on the retaining screws, with the rear strip still fixed.
  for (let i = 0; i < 10; i++) {
    const a = (i - 4.5) * 0.054
    armor.push({
      p: add(source, a, 0.006, random() * 0.11 - 0.04),
      length: 0.08 + random() * 0.21,
      bend: (random() - 0.5) * 0.65,
      shade: i % 4 ? 0.032 : 0.45,
    })
  }
  if (glass) {
    // Fine laminated fractures hug the inside of the curved pane.
    const touch = (x, y) => ({ x, y, z: glassZ(x) + 0.029 })
    function fork(p, angle, n, width) {
      for (let i = 0; i < n; i++) {
        const d = 0.026 + random() * 0.077
        angle += (random() - 0.5) * 0.57
        const q = touch(p.x + Math.cos(angle) * d, p.y + Math.sin(angle) * d)
        if (q.y > 2.955 || Math.abs(q.x) > 4.13) break
        cracks.push({ p, q, width: width * (1 - (0.67 * i) / n) })
        if (n > 6 && i > 1 && random() < 0.34)
          fork(q, angle + 0.93 * (random() < 0.5 ? -1 : 1), 4, width * 0.48)
        p = q
      }
    }
    const center = touch(x, 2.781)
    for (let i = 0; i < 14; i++)
      fork(center, i * 2.4, 5 + Math.floor(random() * 12), 0.0039 + random() * 0.0034)
  }
  return { source, panel, consoleHit, glass, armor, fragments, sparks, cracks }
}

// The breach is fixed to the pane, not the eye. Advect fragments and
// condensation along the same curved streamlines, accelerating at the lip.
function suction(p, center, u, curve) {
  const arc = Math.sin(Math.PI * u)
  const k = u * (0.22 + 0.78 * u)
  return {
    x: p.x + (center.x - p.x) * k + arc * curve,
    y: p.y + (center.y - p.y) * k + arc * (0.19 + 0.31 * curve),
    z: p.z + (center.z - p.z) * k,
  }
}
// Successive gusts start behind the command chair, at the console banks
// and at floor level. Sample each ribbon along one path in ship space.
function gusts(f, age, put, metal, reduced) {
  const density = (1 - Math.pow(1 - f.pressure, 3)) * (reduced ? 0.49 : 1)
  for (let i = 0; i < (reduced ? 123 : 374); i++) {
    const sign = i % 2 ? 1 : -1
    const seed = (i * 0.618034) % 1
    const k = (i * 0.37671) % 1
    const depth = (i * 0.517758) % 1
    const low = i % 3 === 0
    const source = low
      ? { x: sign * (0.27 + 1.98 * k), y: 0.29 + 0.66 * seed, z: 0.28 + 2.19 * depth }
      : { x: sign * (0.13 + 4.27 * k), y: 0.22 + 2.07 * seed, z: 1.1 + 3.89 * depth }
    const drift = Math.sin(i * 41.34)
    const end = add(f.point, 0.54 * drift, 0.47 * Math.cos(i * 6.43), 0.009)
    const start = ((i * 0.32689) % 1) * 2.17 - 0.11
    const duration = 0.58 + 0.41 * ((i * 0.8771) % 1)
    const u = (age - start) / duration
    if (u <= 0 || u > 1.25) continue
    const path = (t) => suction(source, end, t, drift * 0.74)
    let head = path(Math.min(1, u))
    if (i % 4 !== 0 && u < 1) {
      const size = (0.028 + 0.153 * k * k) * ease(0, 0.08, u)
      metal.piece(head, size, 0.006, size * 0.37, i + 9 * u, 15 * u, 7 * u, seed * 0.7)
    }
    for (let j = 1; j <= 6; j++) {
      const t = u - j * 0.048
      if (t >= 1) continue
      if (t <= 0) break
      const tail = path(t)
      const width = (0.035 + 0.105 * seed * seed) * (1.1 - 0.41 * t)
      const strength = (0.235 + 0.52 * k) * Math.sin((Math.PI * j) / 7) * density * ease(0, 0.12, t)
      put(tail, head, width, [0.67, 0.86, 1], strength, 5)
      head = tail
    }
  }
}

function outflow(f, age, put, metal, reduced) {
  gusts(f, age, put, metal, reduced)
  const center = f.point
  const flow = Math.sqrt(f.pressure)
  const flash = Math.exp(-age * 5) * (reduced ? 0.21 : 1)
  put(add(center, 0, 0, 0.06), add(center, 0, 0, 0.06), 1.5, white, flash * 2, 1)
  // Distribute starts throughout the room, with a short initial cloud
  // just inside the pane, then a thinning wake of suspended particles.
  const count = reduced ? 155 : 792
  for (let i = 0; i < count; i++) {
    const plume = i % 4 === 1
    const burst = i % 3 === 0
    const start = ((i * 0.618034) % 1) ** 1.45 * (burst ? 0.42 : ventTime - 0.48)
    const u = (age - start) / (burst ? 0.4 + (0.28 * (i % 9)) / 9 : 0.59 + (0.63 * (i % 11)) / 11)
    if (u <= 0 || u >= 1) continue
    const angle = i * 1.7343
    const d = (0.32 + ((i * 0.1361) % 1)) * (burst ? 1.5 : 3.12)
    const z = burst ? 0.39 + (i % 8) * 0.18 : 1.14 + (i % 19) * 0.24
    const p = add(
      center,
      Math.cos(angle) * d - center.x,
      Math.sin(angle) * Math.min(1.53, d * 0.59) - 0.34,
      z,
    )
    const spin = Math.sin(i * 71.1)
    const end = add(center, 0.19 * spin, 0.17 * Math.cos(i * 31), 0.016)
    const head = suction(p, end, u, spin * 0.52)
    const tail = suction(p, end, Math.max(0, u - (plume ? 0.195 : 0.027)), spin * 0.52)
    const bright = flow * ease(0, 0.24, u) * (1 - ease(0.91, 1, u))
    if (plume) {
      put(
        tail,
        head,
        (0.122 + 0.237 * (1 - u)) * (burst ? 1.2 : 1),
        [0.56 + 0.19 * spin, 0.76, 0.93],
        0.22 * bright,
        4,
      )
    } else if (i % 7 === 1) {
      const size = (0.02 + 0.042 * (i % 3)) * bright
      metal.piece(head, size, 0.007, size * 0.44, angle + u * 11, u * 8, i + u * 3, 0.55)
    } else {
      put(tail, head, 0.0026 + (0.0067 * (i % 4)) / 4, i % 9 === 1 ? white : arc, 1.75 * bright)
    }
  }
}

// A compression wave throws the glazing inward briefly. The escaping air
// carries it back through the torn pane, then each facet coasts and spins.
function shatter(point, age, shards, reduced) {
  for (let i = 1; i <= (reduced ? 264 : 1024); i++) {
    const a = i * 2.39996
    const c = Math.cos(a),
      d = Math.sin(a)
    // Launch the plug first. The wider sheet breaks out across the
    // bowed surface, with the rim splinters the last to peel away.
    const radius = Math.sqrt((i * 0.32472) % 1)
    const trailing = i % 7 === 0
    const plug = i % 4 === 1 && !trailing
    const reach = trailing ? 0.96 + 0.094 * Math.sin(a * 8 + i) : radius
    const x = plug ? point.x + radius * c * 0.57 : 0.48 * point.x + 3.37 * reach * c
    const y = plug ? point.y + radius * d * 0.54 : 1.736 + 1.39 * reach * d
    if (y < 0.43 || y > 2.965) continue
    const t = age - (plug ? radius * 0.054 : 0.052 + reach * 0.254)
    if (t < 0) continue
    const size = 0.032 + (trailing ? 0.23 : plug ? 0.21 : 0.46) * ((i * 0.75131) % 1) ** 3
    const speed = (i * 0.5893) % 1
    // The last edge pieces peel free late enough to stay alongside
    // the observer. A few overtake, others trail against the wreck.
    const spread = 0.2 + 1.55 * ((i * 0.23871) % 1)
    const flight = trailing
      ? Math.max(0, age - (ventTime - 0.29) - 0.26 * ((i * 0.38121) % 1))
      : Math.max(0, t - 0.16)
    const p = ballistic(
      point,
      flight * ease(0, trailing ? 0.14 : 0.36, flight),
      trailing ? spread * c : 11 * c,
      trailing ? spread * d : 7.2 * d,
      trailing ? 4.2 - 8.4 * speed : 17 - 31 * speed,
    )
    p.x += x - point.x
    p.y += y - point.y
    p.z +=
      glassZ(x) - point.z + 0.044 + Math.sin(Math.min(Math.PI, t * 8.1)) * (trailing ? 0.15 : 0.3 + speed * 2)
    const spin = (trailing ? flight + 0.015 * Math.sin(t * 11 + i) : t) * (reduced ? 2 : 5 + speed * 8)
    shards.piece(
      p,
      size,
      0.023,
      size * (0.48 + speed),
      1.56 + spin,
      spin * 0.65 - x * 0.071,
      a + spin * 0.51,
      speed,
    )
  }
}

// The last objects pulled from the cabin cross the aperture behind the
// player. After clearing the sill they keep their velocity in vacuum.
// Stagger the exits so the trail stretches back to the torn frame during
// the turn. No emitter is attached to the camera or restarted on pause.
function trailingWreckage(hit, age, shards, metal, reduced) {
  const side = Math.sign(hit.x)
  for (let i = 1; i <= (reduced ? 33 : 106); i++) {
    const glass = i % 2 === 1
    const spin = Math.sin(i * 7.81)
    const h = (i * 0.75487767) % 1
    const k = (i * 0.2763932) % 1
    const t = age + 0.095 - h * (glass ? 1.26 : 1.58)
    if (t < -0.16) continue
    const x = hit.x * 0.48 + side * Math.sin(i * 38.3) * 2.09
    const y = (1.72 + 0.68 * Math.cos(i * 13.67)) * shellHeight
    const p = {
      x: x + side * (Math.sin(i * 23.17) * 4.97 + 1.04) * t,
      y: y + (0.37 + 5.18 * k) * t,
      z: glassZ(x) - (4.8 + 6.34 * ((i * 0.618034) % 1)) * t,
    }
    const w = (0.059 + (glass ? 0.49 : 0.54) * k ** 2) * ease(-0.16, -0.04, t)
    const rotation = (reduced ? 2.3 : 6.8) * spin * t
    const heat = Math.max(0, spin) * Math.exp(-2.4 * Math.max(0, t))
    const pieces = glass ? shards : metal
    pieces.piece(
      p,
      w,
      glass ? 0.019 : w * 0.11,
      w * (0.25 + h),
      i + rotation,
      i * 3.92 + t * 1.98,
      spin * 3 - 0.47 * rotation,
      0.13 + 0.47 * h,
      heat,
    )
  }
}

// A short pressure wave rolls across both stations. The hot gas mushrooms
// against the ceiling before the outflow pulls the cooler smoke forward.
function flashover(hit, t, fire, put, glow, metal, reduced) {
  const side = Math.sign(hit.x)
  const dim = reduced ? 0.45 : 1
  const broken = t - crossDelay
  const opposite = add(hit, -side * 2.15, -0.022, 0.075)
  if (t < 1.45) {
    // Keep the ignition knot at the wound as the leading lobes expand.
    fire.add(add(hit, 0, 0.18, 0.03), 0.91 * ease(0, 0.1, t), t / 1.13, 0.92)
    for (let i = 1; i <= (reduced ? 21 : 47); i++) {
      const seed = (i * 0.618034) % 1
      const drift = Math.cos(i * 4.32)
      const cross = i % 3 === 0
      const start = cross ? 0.113 + 0.17 * seed : 0.015 + 0.14 * seed
      const u = (t - start) / (0.84 + 0.31 * ((i * 0.413) % 1))
      if (u <= 0 || u >= 1) continue
      const expand = 1 - (1 - u) ** 5
      const lift = 0.11 + (cross ? 0.38 : 1.13) * expand
      const p = add(
        hit,
        side * (cross ? -1.8 + 0.88 * drift : 1.46 * drift - 0.55) * expand,
        lift + expand * (seed - 0.5) * 1.05,
        (0.13 + 1.2 * ((i * 0.821) % 1)) * expand - 3.1 * u * u,
      )
      const size = (cross ? 0.79 : 1.17) * (0.44 + 0.7 * seed) * (0.16 + 0.91 * expand)
      fire.add(p, size * (reduced ? 0.79 : 1), u, i * 2.741)
    }
    const wave = Math.exp(-Math.max(0, t - 0.14) * 4.6)
    const core = add(hit, -side * 0.73, 0.57, 0.55)
    glow(core, 3.8, hot, dim * 0.45 * wave)
    // Blow the opposite power coupler and shower the command well.
    if (broken > 0) {
      const p = add(opposite, 0, 0.113, 0)
      glow(p, 1.14, arc, dim * 2.1 * Math.exp(-broken * 8))
      for (let i = 1; i <= (reduced ? 31 : 136); i++) {
        const k = (i * 0.617) % 1
        const a = broken - 0.16 * k * k
        if (a < 0 || a > 0.66) continue
        const end = (h) =>
          add(
            p,
            side * Math.sin(i * 1.98) * 4.48 * h,
            (1.5 + 6.3 * k) * h - 8.1 * h * h,
            (0.44 + 4.53 * ((i * 0.357) % 1)) * h - 4.4 * h * h,
          )
        const strength = dim * (1 - ease(0.05, 0.66, a))
        put(end(Math.max(0, a - 0.043)), end(a), 0.012, i % 5 ? hot : arc, 1.9 * strength)
      }
    }
  }
  // The second rupture opens the other display and tears live wires
  // through the front of its casing. Their free ends stream forward.
  if (broken > 0) {
    const tear = ease(0, 0.18, broken)
    metal.piece(add(opposite, 0, -0.11, 0), 0.83, 0.026, 0.47, 0.174, 0, 0, 0.01)
    for (let i = -3; i <= 3; i++) {
      const bend = Math.cos(3.46 * i)
      const heat = (0.49 + 0.21 * bend) * Math.exp(-0.81 * broken)
      const contact = add(opposite, 0.092 * i, 0.057 * tear, 0.088 * bend)
      metal.piece(contact, 0.053, 0.018, 0.183, 1.31 * tear * bend, 0.23 * i, -0.2 * i, 0.07, heat)
      glow(contact, 0.128, hot, heat * dim)
      if (i % 2) continue
      let p = add(contact, 0, 0, 0.028)
      const length = tear * (0.041 + 0.013 * Math.cos(i * 3))
      for (let j = 0; j < 9 && length > 0; j++) {
        const angle = 0.61 + 0.24 * j + 0.23 * bend + (reduced ? 0 : 0.17 * Math.sin(9 * t + i + 0.51 * j))
        const y = length * Math.cos(angle),
          z = -length * Math.sin(angle)
        metal.piece(
          add(p, 0, y / 2, z / 2),
          0.013,
          length * 1.12,
          0.013,
          -angle,
          0,
          0,
          0.024,
          j === 8 ? heat : 0,
        )
        p = add(p, 0, y, z)
      }
      glow(p, 0.083, arc, heat * dim * 1.39)
      for (let j = 0; j < 4; j++) {
        const u = (broken * 2.75 + j * 0.25 + 1.1 + i * 0.174) % 1
        const spark = (a) => add(p, side * (0.17 * j - 0.28) * a, 0.87 * a * (1 - a), -1.4 * a * a)
        put(spark(Math.max(0, u - 0.074)), spark(u), 0.008, j ? hot : arc, dim * heat * (1 - u) * 2.4)
      }
    }
  }
  // The overhead lining buckles on the struck side. A row of torn
  // hanging ribs stays visible after the incandescent gases have vented.
  const drop = ease(0.12, 0.52, t)
  if (!drop) return
  const heat = Math.exp(-1.15 * t)
  for (let i = -5; i <= 5; i++) {
    const x = hit.x + i * 0.198
    // Anchor each strip to the forward lip of the ceiling cove.
    const z = -Math.sqrt((3.92 * span) ** 2 - x * x)
    const length = drop * (0.31 + 0.21 * Math.cos(i * 5.51))
    const crease = Math.sin(i * 8) * 0.39
    const p = { x, y: 3.22 - length * 0.39, z: z - length * 0.22 }
    metal.piece(p, 0.146, length, 0.024, 0.53, 0.13 * i, crease, 0.033, heat * 0.18)
    const tip = add(p, crease * 0.45 * length, -0.41 * length, -0.23 * length)
    glow(tip, 0.19, hot, dim * heat * 1.61)
    if (reduced || t > 1.89) continue
    for (let j = 1; j <= 7; j++) {
      const u = (t - 0.16 - ((j * 0.752 + i * 0.43 + 8) % 1) * 1.14) * 1.8
      if (u <= 0 || u >= 1) continue
      const spray = (h) => add(tip, 0.54 * Math.sin(j * i + j) * h, -1.76 * h * h, -1.13 * h * h)
      put(spray(Math.max(0, u - 0.064)), spray(u), 0.009, hot, 2.15 * (1 - u))
    }
  }
}

// The green core continues through the pane. Its trailing edge clears
// the window after the leading edge reaches the console.
function penetration(f, age, put, glow, metal, fire, reduced) {
  const hit = f.console
  const t = Math.abs(age - consoleDelay) < 1e-6 ? 0 : age - consoleDelay
  const side = Math.sign(hit.x)
  const dim = reduced ? 0.31 : 1
  if (t < 0.2) {
    const at = (u) => ({
      x: T.MathUtils.lerp(f.point.x, hit.x, u),
      y: T.MathUtils.lerp(f.point.y, hit.y, u),
      z: T.MathUtils.lerp(f.point.z, hit.z, u),
    })
    const head = at(Math.min(1, age / consoleDelay))
    const tail = at(ease(0.121, 0.35, age))
    const power = dim * (1 - ease(0.012, 0.2, t))
    const green = [0.07, 1, 0.34]
    put(tail, head, 0.53, green, 1.18 * power, 6)
    glow(head, 1.09, green, 1.95 * power)
    for (let i = 1; i < 9; i++) {
      const p = at(i / 9)
      const a = age - (i / 9) * consoleDelay
      if (a > 0) glow(p, 0.34, green, 0.64 * power * Math.exp(-8 * a))
    }
  }
  if (t < 0) return
  const rise = ease(0, 0.13, t)
  const burn = Math.exp(-1.06 * t)
  if (!f.outside) {
    glow(hit, 2.37, hot, dim * (0.68 * burn + 1.43 * Math.exp(-t * 8)))
    glow(hit, 0.43, white, 0.61 * burn)
    // Under the peeled display, expose a charred cavity and its bus bars.
    metal.piece(add(hit, -side * 0.17, -0.145, 0), 1.38, 0.034, 0.61, 0.184, -side * 0.1, 0, 0.013)
    for (let i = -5; i <= 5; i++) {
      const p = add(hit, i * 0.118 - side * 0.15, -0.102, 0.016 * Math.sin(i * 2))
      metal.piece(p, 0.021, 0.029, 0.34, 0.18, 0.14 * i, 0, 0.16, burn * (0.4 + 0.34 * Math.sin(3 * i)))
      const bend = rise * (0.51 + 0.42 * Math.sin(11 * i + 4))
      const length = 0.11 + 0.19 * (0.5 + 0.5 * Math.sin(5 * i + 2))
      const lip = add(
        hit,
        i * 0.126 - side * 0.14,
        0.014 + bend * length * 0.46,
        0.276 + 0.06 * Math.cos(i * 4),
      )
      metal.piece(
        lip,
        0.096 + 0.037 * Math.sin(i * 2),
        0.009,
        length,
        0.18 + bend * 1.83,
        -i * 0.15,
        bend * 0.72,
        0.082,
        0.56 * burn,
      )
      // Exposed contact ends spark as the last charge bleeds away.
      const end = add(lip, 0.02, 0.03 + 0.054 * bend, -0.025)
      glow(end, 0.047, hot, 0.46 + burn)
      const charge = dim * (0.25 + 0.75 * Math.max(0, Math.cos(i * 5 + 19 * t))) * f.pressure
      for (let j = 0; j < 4; j++) {
        const r = t * 3.6 + j * 0.25 + i * 0.137
        const a = r - Math.floor(r)
        const p = add(end, side * (0.32 - a) * 0.34 * a, a * (0.53 + 0.037 * i) - a * a * 0.43, -a * a * 1.38)
        put(add(p, 0, -0.04, 0.11 * a), p, 0.007, i % 2 ? arc : hot, charge * (1 - a) * 1.7)
      }
    }
    flashover(hit, t, fire, put, glow, metal, reduced)
  }
  // Ripped strips and hot fragments have an initial inward velocity.
  // After that impulse the same pressure jet takes them out through
  // the glass and they coast alongside the observer.
  for (let i = 1; i <= (reduced ? 68 : 204); i++) {
    const h = (i * 0.618034) % 1,
      k = (i * 0.28351) % 1,
      spin = Math.sin(i * 43.82)
    const elapsed = t - h * h * 0.28
    if (elapsed < 0) continue
    const loose = i % 3 === 0
    if (!loose && elapsed > 1.05) continue
    const duration = 0.87 + 0.68 * k
    const flight = Math.max(0, elapsed - duration)
    const u = Math.min(1, elapsed / duration)
    const lift = 4 * u * (1 - u)
    const p = flight
      ? ballistic(f.point, flight, spin * 3, 5 * (k - 0.5), 8 * (h - 0.5))
      : add(
          suction(hit, f.point, u, 0.72 * spin),
          (spin * 2.61 - side * 0.79) * lift,
          (0.068 + 1.54 * k) * lift,
          (0.88 + 3.48 * h) * lift,
        )
    const heat = Math.exp(-elapsed * (2.4 + 2 * h))
    if (loose) {
      const w = 0.038 + 0.204 * h ** 3
      metal.piece(
        p,
        w,
        0.008 + w * 0.055,
        w * (0.21 + 0.55 * k),
        elapsed * spin * 9,
        i + elapsed * 5,
        elapsed * 8,
        0.048 + k * 0.23,
        heat,
      )
    }
    if (flight || elapsed > 1.05) continue
    const trail = Math.min(u, 0.029 + 0.022 * k)
    const back = 4 * trail * (1 - 2 * u + trail)
    const tail = add(
      p,
      (-spin * 2.61 + side * 0.79) * back,
      (-0.068 - 1.54 * k) * back - trail,
      (-0.88 - 3.48 * h) * back + 6 * u * trail,
    )
    put(tail, p, 0.009 + 0.013 * h, i % 6 ? hot : arc, 2.13 * heat * dim)
    glow(p, 0.052 + 0.082 * k, hot, heat * dim)
  }
}

export function bridgeDamage(scene, reduced) {
  const faults = new WeakMap()
  let metal,
    shards,
    fire,
    wound,
    light,
    active = false
  return (s) => {
    if (!s?.faults.length) {
      if (active) {
        wound?.(-1, 1)
        metal.finish()
        light.finish()
        shards?.finish()
        fire?.begin()
        fire?.flush()
        active = false
      }
      return
    }
    active = true
    metal ??= cladding(scene)
    light ??= discharge(scene)
    const { put } = light
    const glow = (p, width, color, v) => put(p, p, width, color, v, 1)
    const vent = s.failure?.opened ? s.time - s.failure.opened : -1
    const air = s.failure?.pressure ?? 1
    if (vent >= 0 && !fire) {
      wound = injury(scene, reduced)
      fire = fireballs(scene, true)
      fire.mesh.name = 'Console fire'
      fire.mesh.layers.enable(1)
      fire.mesh.renderOrder = 20
    }
    wound?.(vent, s.failure ? Math.sign(s.failure.point.x) : 1)
    fire?.begin()
    if (vent >= 0) {
      shards ??= cladding(scene, true)
      shatter(s.failure.point, vent, shards, reduced)
      if (s.failure.outside)
        trailingWreckage(s.failure.point, s.time - s.failure.outside, shards, metal, reduced)
      if (s.failure.console) penetration(s.failure, vent, put, glow, metal, fire, reduced)
    }
    fire?.flush()
    shards?.finish()
    if (vent >= 0 && air > 0) outflow(s.failure, vent, put, metal, reduced)
    for (const fault of s.faults) {
      if (!faults.has(fault)) faults.set(fault, buildFault(fault, reduced))
      const { source, panel, consoleHit, glass, armor, fragments, sparks, cracks } = faults.get(fault)
      const t = s.time - fault.born
      for (const f of fragments) {
        const a = t - f.start
        if (a < 0) continue
        const delay = 0.76 * (1 + Math.cos(f.speed))
        const duration = f.width > 0.11 ? 1.01 + (0.15 * f.phase) / 6.28 : 0.59 + (0.55 * f.phase) / 6.28
        const spread = f.width > 0.11 ? 0.21 : 1
        const sweep = Math.max(0, (vent - delay) / duration)
        const free = Math.max(0, vent - delay - duration)
        const p = free
          ? ballistic(
              s.failure.point,
              free,
              spread * Math.sin(f.phase) * 6.5,
              spread * Math.cos(f.phase) * 5.7,
              spread * f.speed * 1.34,
            )
          : sweep
            ? suction(f.at(a), s.failure.point, sweep, Math.cos(f.phase) * 0.43)
            : f.at(a)
        const roll = Math.max(Math.min(sweep, 1), 1 - ease(f.hit, f.settle, a))
        const rot = f.speed * (Math.min(f.settle, a) + Math.min(sweep, 1) + free / duration)
        const warm = Math.max(0, Math.cos(f.phase)) * Math.exp(-a * 2.9)
        metal.piece(
          p,
          f.width,
          f.thickness,
          f.depth,
          roll * (rot + f.phase),
          rot * 0.57 + f.phase,
          roll * (rot * 0.83),
          f.shade,
          warm,
        )
        if (a > f.hit && a < f.settle) glow(f.impact, 0.14, hot, warm * 1.7)
      }
      if (s.failure?.outside) continue
      const factor = reduced ? 0.27 : 1
      const heat = Math.exp(-t * 0.95)
      const pop = Math.exp(-t * 9) + 0.58 * Math.exp(-Math.abs(t - 0.605) * 16)
      const drop = ease(0, 0.22, t)
      metal.piece(add(source, 0, 0.051, -0.039), 0.63, 0.116, 0.207, 0, -fault.side * 0.086, 0, 0.013)
      // One face is still bolted in, the torn side hangs below the frame.
      metal.piece(
        add(source, -0.23 * fault.side, -0.036 * drop, 0.11),
        0.28,
        0.039,
        0.118,
        -0.18,
        0.23,
        -0.43 * fault.side * drop,
        0.24,
      )
      metal.piece(
        add(source, 0.23 * fault.side, -0.055 * drop, 0.12),
        0.21,
        0.032,
        0.167,
        0.19,
        -0.06,
        0.92 * fault.side * drop,
        0.47,
      )
      for (const f of armor) {
        const tilt = f.bend + (reduced ? 0 : 0.32 * Math.exp(-t * 2) * Math.sin(t * 16 + f.length * 17))
        const h = f.length * drop
        metal.piece(
          add(f.p, 0, -0.39 * h, h * 0.18),
          0.052,
          h + 0.03,
          0.023,
          -0.39,
          tilt,
          tilt,
          f.shade,
          heat * 0.48,
        )
      }
      glow(source, 0.78, arc, 2.1 * pop * factor)
      if (vent < 0.1) for (const { p, q, width } of cracks) put(p, q, width, [0.031, 0.056, 0.085], 0.78, 3)
      for (let i = 0; i < 3; i++) {
        const k = t * (8 + i) + i
        const r = 0.18 + 0.13 * i
        const swing = (reduced ? 0 : 0.46 * Math.sin(k) * Math.exp(-t * 1.86)) + 0.18 * i - 0.14
        let p = add(source, (i - 1) * 0.16, 0.02, 0.06)
        for (let j = 0; j < 7; j++) {
          const tilt = swing + 0.2 * Math.sin(j * 1.02 + i)
          const h = (r * drop) / 7
          const end = add(p, h * Math.sin(tilt), -h * Math.cos(tilt), h * 0.16)
          metal.piece(
            add(p, (end.x - p.x) * 0.5, (end.y - p.y) * 0.5, h * 0.08),
            0.014,
            h + 0.006,
            0.014,
            -0.16,
            0,
            tilt,
            i === 1 ? 0.089 : 0.018,
          )
          p = end
        }
        const flicker = reduced ? 0 : Math.pow(Math.max(0, Math.sin(k * 0.63) * Math.cos(t * 14.62 + i)), 7)
        glow(p, 0.081, hot, 0.79 + flicker + heat)
        glow(p, 0.32, hot, 0.094 + heat * 0.4 + flicker * 0.44)
        if (!reduced && (pop > 0.19 || flicker > 0.64)) {
          let q = p
          for (let j = 1; j <= 7; j++) {
            const end = add(
              p,
              (i === 2 ? -1 : 1) * j * 0.023,
              j * 0.01 + Math.sin(j * 32 + t * 64) * 0.024,
              0.005,
            )
            put(q, end, 0.012, arc, 0.91)
            q = end
          }
        }
      }
      if (consoleHit || glass) {
        const start = t - 0.13
        if (start > 0) {
          const power = Math.exp(-start * 2.52)
          glow(panel, 0.94, arc, power * 2.31 * factor)
          glow(panel, 0.27, hot, 0.25 + power * 0.49)
          for (let k = 0; k < 6; k++) {
            const off = (k - 2.5) * 0.042
            metal.piece(
              add(panel, off, -0.013 + 0.011 * Math.sin(k * 8), 0.047 * Math.cos(k * 9)),
              0.087,
              0.029,
              0.046,
              0.43 * Math.cos(k),
              k * 3.25,
              0.51 * Math.sin(k),
              0.023,
              power,
            )
          }
        }
      }
      if (t < 2)
        for (const s of sparks) {
          const a = t - s.start
          if (a < 0 || a >= s.lifetime) continue
          const p = s.at(a)
          const l = 1 - ease(s.lifetime * 0.46, s.lifetime, a)
          const q = s.at(Math.max(0, a - 0.013 - 0.012 * Math.cos(s.phase) ** 2))
          put(q, p, s.width, hot, 2.9 * l * factor)
          put(q, p, s.width * 0.39, white, 2.1 * l * factor)
          glow(p, s.width * 6, hot, l * 0.62 * factor)
        }
      // Hot droplets occasionally break free from exposed copper. No
      // recurring flashes or motion in the reduced-motion presentation.
      if (t > 1.8 && t < 17 && !reduced && vent < 0) {
        const cycle = 2.9 + (fault.seed % 5) * 0.25
        const age = (t - 1.8 + cycle * 0.63) % cycle
        for (let i = 0; i < 7; i++) {
          const a = age - i * 0.043
          if (a < 0 || a > 0.655) continue
          const ember = (b) =>
            add(source, 0.16 + Math.cos(i * 5) * b * 0.51, -0.39 - 1.03 * b - 4.9 * b * b, 0.1 + b * 0.32)
          const p = ember(a)
          const l = 1 - ease(0.33, 0.655, a)
          put(ember(Math.max(0, a - 0.029)), p, 0.007, hot, 2.2 * l)
          glow(p, 0.039, hot, l * 0.87)
        }
      }
      // Cool smoke curls upward from a shorted panel, then disperses.
      if (t < 8 && air)
        for (let i = 0; i < 16; i++) {
          const a = t - 0.075 - i * 0.127
          if (a < 0) continue
          const low = i % 2 && (consoleHit || glass)
          const p = add(
            low ? panel : source,
            0.18 * Math.sin(a * 1.6 + i * 13) + a * 0.055,
            low ? a * 0.36 : -0.37 * (1 - Math.exp(-a * 4)) + 0.083 * a,
            0.08 + a * 0.11,
          )
          const opacity = 0.46 * ease(0, 0.38, a) * (1 - ease(1.18, 4.8, a))
          const drift = vent < 0 ? 0 : Math.min(1, vent / (0.5 + 0.033 * i))
          const front = drift ? suction(p, s.failure.point, drift, 0.19) : p
          put(
            drift ? suction(p, s.failure.point, drift * 0.76, 0.19) : p,
            front,
            0.161 + Math.sqrt(a) * 0.32,
            [0.067 + i * 0.013, 0.075 + i * 0.008, 0.087 + i * 0.006],
            opacity * (1 - drift),
            2,
          )
        }
    }
    metal.finish()
    light.finish()
  }
}
