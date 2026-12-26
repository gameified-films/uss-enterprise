import * as T from 'three'
import { group, box, cyl, pipe } from '../parts.js'
import { bolt, ring } from './finishes.js'
import { ease } from '../course.js'
import { intoShip, distance, route } from './surface.js'
import { tetherGrip } from './suit.js'
import { flightFloor } from './flight.js'

const guide = { x: -0.869, z: 1.085 }
const swivel = intoShip(guide.x, guide.z)
const lengthStep = 0.31,
  samples = 600,
  facets = 10
const { lerp } = T.MathUtils

// A sealed fairlead beside the hatch receives the reel as the platform
// rises. The cable leaves from the rotating grommet, clear of both doors.
export function fairlead(trim, m) {
  const g = group(trim, guide.x, 0, guide.z)
  box(g, m.graphite, 0.327, 0.042, 0.207, 0, 0.007, 0, 0.017)
  box(g, m.trim, 0.313, 0.039, 0.194, 0, 0.017, 0, 0.015)
  box(g, m.gold, 0.244, 0.017, 0.171, 0, 0.038, 0, 0.008)
  for (const k of [-1, 1]) for (const j of [-1, 1]) bolt(g, m, 0.099 * k, 0.048, 0.065 * j, 0.7, true)
  cyl(g, m.chrome, 0.056, 0.073, 0.046, 0, 0.062, 0, 30)
  ring(g, m.graphite, 0.051, 0.012, 0, 0.082, 0, true)
  ring(g, m.gold, 0.04, 0.006, 0, 0.088, 0, true)
  pipe(
    g,
    m.chrome,
    [
      [-0.114, 0, 0.012],
      [-0.105, 0.089, 0.012],
      [-0.056, 0.116, 0.012],
      [0, 0.123, 0.012],
      [0.056, 0.116, 0.012],
      [0.105, 0.089, 0.012],
      [0.114, 0, 0.012],
    ],
    0.008,
    false,
    12,
    36,
  )
}

function braid() {
  const geometry = new T.BufferGeometry()
  for (const [name, size] of [
    ['position', 3],
    ['normal', 3],
    ['uv', 2],
  ]) {
    const a = new T.BufferAttribute(new Float32Array(samples * facets * size), size)
    geometry.setAttribute(name, a.setUsage(T.DynamicDrawUsage))
  }
  const index = []
  for (let i = 0; i < samples - 1; i++)
    for (let j = 0; j < facets; j++) {
      const a = facets * i + j,
        b = facets * i + ((j + 1) % facets)
      index.push(a, b, a + facets, b, b + facets, a + facets)
    }
  geometry.setIndex(index)
  const material = new T.ShaderMaterial({
    side: T.DoubleSide,
    vertexShader: `
      varying vec3 normalW;
      varying vec2 twist;
      void main(){
        normalW=normal;
        twist=uv;
        gl_Position=projectionMatrix*viewMatrix*vec4(position,1.);
      }`,
    fragmentShader: `
      varying vec3 normalW;
      varying vec2 twist;
      void main(){
        vec3 n=normalize(normalW);
        float angle=twist.x;
        float bias=twist.y*105.;
        float u=angle+bias;
        float v=angle-bias;
        float aa=1.-smoothstep(.52,2.8,fwidth(u)+fwidth(v));
        float weave=.71+aa*(.2*cos(2.*u)+.16*cos(2.*v)+.07*sin(5.*u));
        float tracer=1.-smoothstep(.08,.14,abs(fract(twist.y*6.+.16*angle)-.5));
        vec3 col=mix(vec3(.91,.812,.648),vec3(.537,.097,.045),tracer*(.21+.77*aa));
        float rim=dot(n,normalize(vec3(-.55,.9,.43)));
        col*=weave*(vec3(.47,.55,.67)+max(0.,rim)*.92);
        col+=vec3(.57,.79,.9)*.19*pow(max(0.,-rim),5.);
        gl_FragColor=vec4(col,1.);
        #include <colorspace_fragment>
      }`,
  })
  const hose = new T.Mesh(geometry, material)
  hose.name = 'Braided lifeline'
  hose.frustumCulled = false
  return hose
}

// Transport a circular profile along the line without allocating new
// geometries on each step. The stripe runs in metres, so paying out
// more line doesn't stretch its weave.
export function lifeline(scene, bay, height, hook) {
  const hose = braid()
  const pickup = tetherGrip(bay, hook)
  scene.add(hose)
  const { position, normal, uv } = hose.geometry.attributes
  const points = Array.from({ length: samples }, () => new T.Vector3())
  const tangent = new T.Vector3(),
    right = new T.Vector3(),
    up = new T.Vector3()
  const reference = new T.Vector3(0, 1, 0)
  const loom = Array.from({ length: facets }, (_, i) => {
    const a = (i * 2 * Math.PI) / facets
    return [Math.cos(a), Math.sin(a), a]
  })
  function draw(count) {
    let length = 0
    for (let i = 0; i < count; i++) {
      const p = points[i]
      if (i) length += p.distanceTo(points[i - 1])
      tangent.subVectors(points[Math.min(i + 1, count - 1)], points[Math.max(0, i - 1)]).normalize()
      if (i === 0) {
        right.crossVectors(reference, tangent)
        if (right.lengthSq() < 0.00001) right.set(1, 0, 0)
        right.normalize()
      }
      up.crossVectors(tangent, right).normalize()
      right.crossVectors(up, tangent)
      const radius = 0.013 + Math.min(0.009, 0.00037 * length)
      for (let j = 0; j < facets; j++) {
        const [cos, sin, a] = loom[j]
        const x = cos * right.x + sin * up.x,
          y = cos * right.y + sin * up.y,
          z = cos * right.z + sin * up.z
        const k = i * facets + j
        position.setXYZ(k, p.x + radius * x, p.y + radius * y, p.z + radius * z)
        normal.setXYZ(k, x, y, z)
        uv.setXY(k, a, length)
      }
    }
    for (const a of [position, normal, uv]) {
      a.clearUpdateRanges()
      a.addUpdateRange(0, count * facets * a.itemSize)
      a.needsUpdate = true
    }
    hose.geometry.setDrawRange(0, (count - 1) * facets * 6)
  }
  const waist = new T.Vector3()
  const start = new T.Vector3(-1.218, 1.082, 0.044)
  const parked = new T.Vector3(-1.217, 0.8, 0.015)
  const end = new T.Vector3()
  const socket = new T.Vector3(swivel.x, height(swivel.x, swivel.z) + 0.097, swivel.z)
  const localSocket = socket.clone().applyMatrix4(bay.matrixWorld.clone().invert())
  // Slide through the side guide while the rails pass the sill.
  function inside(s) {
    const transfer = ease(0.48, 0.82, s.lift)
    const from = points[0].copy(start).lerp(localSocket, transfer)
    end.lerpVectors(parked, waist, s.tether)
    end.y += 0.18 * Math.sin(s.tether * Math.PI)
    pickup(s, end)
    waist.copy(end)
    waist.y += 0.087 * (1 - s.tether)
    const slack = (1 - transfer) * 0.14 * s.tether
    for (let i = 1; i <= 24; i++) {
      const t = i / 24
      const p = points[i].lerpVectors(from, waist, t)
      p.y -= 4 * t * (1 - t) * slack
      p.z += 0.16 * Math.sin(t * Math.PI) * s.mounted * (1 - transfer)
    }
    for (let i = 0; i <= 24; i++) points[i].applyMatrix4(bay.matrixWorld)
    draw(25)
  }

  function outside(s) {
    const flight = s.feet.flight
    const flying = flight.active
    const taut = flying ? ease(0.04, 3.2, flight.altitude) : 0
    // Once above the roof the line can pass over the crown. The sleeve
    // rides on the shell anywhere the direct line would intersect it.
    const path =
      flying && (waist.y > 4 || Math.hypot(waist.x, waist.z) < 10.26)
        ? [waist, swivel]
        : route(waist, swivel, 10.26)
    let length = 0
    for (let i = 1; i < path.length; i++) length += distance(path[i - 1], path[i])
    let count = 0,
      walked = 0
    const slack = ease(0.65, 3, length)
    for (let i = 1; i < path.length; i++) {
      const a = path[i - 1],
        b = path[i],
        segment = distance(a, b)
      const steps = Math.ceil(segment / lengthStep) + (!count ? 12 : 0)
      for (let j = 0; j < steps; j++) {
        const k = j / steps,
          u = length < 0.001 ? k : (walked + k * segment) / length
        const d = walked + k * segment
        const swing = Math.sin(d * 1.79 + s.clock * 0.66) * 0.057 * Math.sin(u * Math.PI) * slack
        const x = lerp(a.x, b.x, k) + swing,
          z = lerp(a.z, b.z, k)
        const near = 1 - ease(0, 1.96, d)
        const deck = flying ? flightFloor(height, x, z) : height(x, z)
        const base = deck + 0.104 + 0.036 * Math.cos(d * 1.6 + s.clock * 0.52)
        const y = lerp(waist.y, socket.y, u)
        const sag = lerp(base, waist.y, near * near)
        points[count++].set(x, Math.max(deck + 0.042, lerp(y, sag, slack * (1 - taut))), z)
      }
      walked += segment
    }
    points[count++].copy(socket)
    // Ease around proud sections of the impulse spine. Keep both ends fixed.
    const slope = 0.17 + (taut * Math.abs(waist.y - socket.y)) / (count - 1)
    for (let i = 1; i < count - 1; i++) points[i].y = Math.max(points[i].y, points[i - 1].y - slope)
    for (let i = count - 2; i > 0; i--) points[i].y = Math.max(points[i].y, points[i + 1].y - slope)
    draw(count)
  }
  return (s) => {
    const p = s.pose
    const dx = Math.cos(p.yaw),
      dz = -Math.sin(p.yaw)
    // Take the last piece of line into the left belt socket, below
    // the edge of the visor, even with the gaze fully depressed.
    waist.set(p.x - 0.148 * dx - 0.413 * dz, p.y - 0.716, p.z - 0.148 * dz + 0.413 * dx)
    if (s.outside) outside(s)
    else inside(s)
  }
}
