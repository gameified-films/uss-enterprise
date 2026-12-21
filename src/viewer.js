import * as T from 'three'
import { paneCurve as curve, windshield } from './layout.js'
import { courseProjection } from './hologram.js'
import { systems } from './course.js'
import { makeSpace } from './space.js'
import {
  pi,
  lit,
  pearl,
  bone,
  gray,
  rim,
  steel,
  chrome,
  rubber,
  graphite,
  neon,
  blue,
  group,
  mesh,
  glow,
  box,
  texture,
  decal,
  batch,
} from './parts.js'
const { width: W, height: H } = windshield
function curvedPlane(w, h, offset) {
  const geometry = new T.PlaneGeometry(w, h, 112, 2)
  const v = geometry.getAttribute('position')
  for (let i = 0; i < v.count; i++) v.setZ(i, curve(v.getX(i)) + offset)
  v.needsUpdate = true
  geometry.computeVertexNormals()
  return geometry
}
// The surround is swept in cross section. Four corner arcs are joined by
// finely sampled horizontal rails matching the bow of the glass.
function contour(pad, z) {
  const x0 = 3.885 + pad,
    y0 = 1.29 + pad,
    r = 0.24 + pad * 0.41
  const points = []
  function point(x, y) {
    x *= 1 - 0.019 * y
    points.push(x, y, z + curve(x))
  }
  for (let j = 0; j < 4; j++) {
    const right = j === 0 || j === 3,
      top = j < 2
    const cx = (right ? 1 : -1) * (x0 - r),
      cy = (top ? 1 : -1) * (y0 - r)
    for (let i = 0; i <= 12; i++) {
      const angle = (pi / 2) * (j + i / 12)
      point(cx + Math.cos(angle) * r, cy + Math.sin(angle) * r)
    }
    if (j % 2 === 0) for (let k = 1; k < 96; k++) point(cx * (1 - (2 * k) / 96), top ? y0 : -y0)
    else for (let k = 1; k < 6; k++) point(right ? x0 : -x0, cy * (1 - (2 * k) / 6))
  }
  return points
}
function profile(g, m, a, z1, b, z2) {
  const s = contour(a, z1),
    t = contour(b, z2),
    n = s.length / 3
  const data = new T.BufferGeometry()
  const index = []
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n
    index.push(i, i + n, j, j, i + n, j + n)
  }
  data.setAttribute('position', new T.Float32BufferAttribute(s.concat(t), 3))
  data.setIndex(index)
  data.computeVertexNormals()
  mesh(g, data, m)
}
function targeting() {
  const map = texture(3584, 1080, (c, w, h) => {
    c.lineJoin = 'round'
    c.lineCap = 'round'
    const blue = '#409fff',
      light = '#8adaff',
      white = '#ddfbff'
    function line(points, color = blue, size = 2) {
      c.strokeStyle = color
      c.lineWidth = size
      c.beginPath()
      points.forEach(([x, y], i) => c[i ? 'lineTo' : 'moveTo'](x, y))
      c.stroke()
    }
    function text(t, x, y, size = 15, col = white) {
      c.font = '500 ' + size + 'px monospace'
      c.fillStyle = col
      c.fillText(t, x, y)
    }
    function block(x, y, bw, bh, color) {
      c.fillStyle = color
      c.fillRect(x, y, bw, bh)
    }
    for (const s of [-1, 1]) {
      c.save()
      if (s === 1) {
        c.translate(w, 0)
        c.scale(-1, 1)
      }
      const fill = c.createLinearGradient(112, 80, 437, 360)
      fill.addColorStop(0, '#005fff8a')
      fill.addColorStop(1, '#0346d300')
      c.fillStyle = fill
      const shape = [
        [89, 434],
        [88, 161],
        [112, 100],
        [201, 75],
        [474, 76],
        [454, 121],
        [329, 121],
        [263, 196],
        [263, 339],
        [209, 392],
        [159, 392],
        [135, 434],
      ]
      line(shape, blue + 'ce', 3)
      c.fill()
      line(
        [
          [126, 436],
          [134, 192],
          [166, 151],
          [238, 151],
          [254, 132],
          [342, 132],
        ],
        light,
        1,
      )
      for (let i = 0; i < 33; i++) {
        block(95, 206 + i * 6, i % 6 ? 8 : 18, 2, light)
        if (i < 17)
          block(159, 250 + i * 5, 25 + 53 * (0.5 + 0.5 * Math.cos(i * 332)), 2, i % 3 ? blue : white)
      }
      for (let i = 0; i < 21; i++) {
        block(147 + i * 8, 98, 5, i % 4 ? 9 : 17, white)
        block(195 + i * 7, 356, 4, 16, blue)
      }
      line(
        [
          [124, 705],
          [124, 857],
          [159, 923],
          [307, 923],
          [371, 971],
          [677, 971],
        ],
        blue,
        2,
      )
      line(
        [
          [139, 653],
          [139, 838],
          [180, 884],
          [221, 884],
          [282, 917],
          [326, 917],
        ],
        light,
        1,
      )
      for (let i = 0; i < 19; i++) block(151, 663 + i * 9, i % 3 ? 20 : 31, 3, blue)
      for (let i = 0; i < 27; i++) block(201 + i * 4, 936, i % 4 ? 2 : 3, 17, light)
      for (let i = 0; i < 6; i++) {
        const a = 181 + i * 32
        line(
          [
            [a, 374],
            [a + 6, 382],
            [a + 14, 374],
          ],
          white,
        )
      }
      c.restore()
    }
    text('NCC–1701', 159, 193, 24)
    text('PRIMARY  /  01', 159, 219, 14, light)
    text('OPTICAL   1.00', 179, 349, 12)
    text('HDG', 3303, 193, 18, light)
    text(systems[0].id, 3310, 217, 16)
    text('TRACK', 179, 761)
    text('051.3', 179, 786, 20)
    text('INERTIAL', 3302, 762)
    text('0.002', 3302, 789, 20)
    c.globalAlpha = 0.8
    for (let i = -27; i <= 27; i++) {
      block(w / 2 + i * 9, 989 - (i % 5 === 0 ? 16 : 6), 2, i % 5 === 0 ? 16 : 6, light)
    }
    line(
      [
        [w / 2 - 268, 981],
        [w / 2 - 213, 947],
        [w / 2 + 213, 947],
        [w / 2 + 268, 981],
      ],
      blue,
      2,
    )
    line(
      [
        [w / 2 - 14, 938],
        [w / 2, 922],
        [w / 2 + 14, 938],
      ],
      white,
      3,
    )
    text('GEO', w / 2 - 325, 982)
    text('SYNC', w / 2 + 280, 982)
    c.globalAlpha = 0.08
    const grad = c.createLinearGradient(0, 0, 0, h)
    for (const [pos, color] of [
      [0, '#72d9ff'],
      [0.14, '#459cff00'],
      [0.84, '#ffeac200'],
      [1, '#3098ff'],
    ])
      grad.addColorStop(pos, color)
    block(0, 0, w, h, grad)
  })
  // Select a small, pre-drawn tag instead of uploading the entire HUD
  // at the busiest moment of the exit. The Sol tag stays in the main map.
  const material = decal(map, 0.85, T.AdditiveBlending)
  const tags = texture(128, 256, (c) => {
    c.font = '500 16px monospace'
    c.fillStyle = '#ddfbff'
    systems.forEach(({ id }, i) => c.fillText(id, 4, i * 32 + 20))
  })
  // Pre-rasterized heading numerals share one sampler on every course.
  const numerals = texture(240, 40, (c) => {
    c.font = '500 31px monospace'
    c.fillStyle = '#ddfbff'
    for (let i = 0; i < 10; i++) c.fillText(String(i), i * 24 + 2, 31)
  })
  const hdg = { value: 84 }
  const selected = { value: 0 }
  const compass = { value: 84 }
  const telemetry = { value: new T.Vector4() }
  material.setSystem = (frame) => {
    hdg.value = frame.bearing ?? 84
    selected.value = frame.system
    compass.value = frame.reduced ? 84 : (frame.compass ?? hdg.value)
    // The existing scales track turn, energy and braking. No texture uploads.
    const turn = frame.bank || 0
    const power = Math.max(frame.field || 0, (frame.charge || 0) * 0.74)
    const brake = frame.approach?.speed || 0
    telemetry.value.set(turn, power, brake, frame.reduced ? 0 : frame.t || 0)
  }
  material.onBeforeCompile = (shader) => {
    shader.uniforms.tags = { value: tags }
    shader.uniforms.selected = selected
    shader.uniforms.hdg = hdg
    shader.uniforms.motion = telemetry
    shader.uniforms.compass = compass
    shader.uniforms.numerals = { value: numerals }
    shader.fragmentShader =
      'uniform sampler2D tags,numerals; uniform float selected,hdg,compass; uniform vec4 motion;\n' +
      shader.fragmentShader.replace(
        '#include <map_fragment>',
        `
        vec2 tag=vec2(vMapUv.x,1.-vMapUv.y)*vec2(3584.,1080.)-vec2(3306.,197.);
        vec2 digit=tag-vec2(49.,-35.);
        if(digit.x>=0. && digit.x<57. && digit.y>=0. && digit.y<36.){
          float places=floor(digit.x/19.);
          float value=mod(floor(hdg/(places<.5 ? 100. : places<1.5 ? 10. : 1.)),10.);
          vec2 coord=vec2(24.*value+2.+mod(digit.x,19.),40.-digit.y);
          vec4 glyph=texture2D(numerals,coord/vec2(240.,40.));
          diffuseColor*=mix(texture2D(map,vMapUv),vec4(glyph.rgb,1.),glyph.a);
        } else if(selected>.5 && tag.x>=0. && tag.y>=0. && tag.x<118. && tag.y<28.){
          vec4 glyph=texture2D(tags,vec2(tag.x,256.-tag.y-32.*selected)/vec2(128.,256.));
          vec4 bg=texture2D(map,vec2(vMapUv.x,1.-225./1080.));
          diffuseColor*=mix(bg,vec4(glyph.rgb,1.),glyph.a);
        } else {
          // Scroll the existing lower compass beneath the fixed chevron.
          vec2 p=tag+vec2(3306.,197.);
          vec2 sampleAt=vMapUv;
          float ruler=abs(p.x-1792.);
          if(ruler<242. && p.y>970. && p.y<992.) {
            float shift=mod(compass-84.+360.,5.)*9.;
            sampleAt.x+=(mod(p.x-1792.+shift+112.5,225.)-112.5-(p.x-1792.))/3584.;
          }
          diffuseColor*=texture2D(map,sampleAt);
          float edge=min(p.x,3584.-p.x);
          float side=p.x<1792.?-1.:1.;
          float swing=max(0.,side*motion.x);
          float energy=max(motion.y,motion.z);
          float moving=max(abs(motion.x),energy);
          if(moving>.001) {
            float intensity=0.;
            if(edge>144. && edge<190. && p.y>658. && p.y<834.) {
              float level=(834.-p.y)/176.;
              intensity=1.-smoothstep(energy-.035,energy+.045,level);
            }
            if(edge>142. && edge<316. && p.y>92. && p.y<119.) {
              float wave=fract(.51*motion.w+side*(edge-145.)/169.);
              intensity=(swing+.33*motion.y)*smoothstep(.58,1.,wave);
            }
            if(p.y>970. && p.y<992. && ruler<243.)
              intensity=exp(-abs(p.x-1792.-184.*motion.x)*.029)*moving;
            diffuseColor.rgb*=1.+intensity*vec3(.53,1.17,1.28);
          }
        }`,
      )
  }
  return material
}
export function buildViewer(parent) {
  const g = group(parent, 0, windshield.y, windshield.z)
  const viewer = makeSpace(W + 0.1, H)
  viewer.geometry = curvedPlane(W + 0.1, H, 0)
  g.add(viewer)
  const hud = mesh(g, curvedPlane(W - 0.095, H - 0.104, 0.045), targeting())
  hud.name = 'Window HUD'
  hud.projectCourse = courseProjection(hud, curvedPlane(2.34, 0.73, 0.054))
  // Recess the outside pane behind the graphite gasket. Keep the
  // brushed inner reveal and a single bright edge catching the cabin light.
  const stack = [
    [0, 0.002, rubber],
    [0.009, 0.015, lit(0x72b8cb)],
    [0.015, 0.027, graphite],
    [0.029, 0.057, steel],
    [0.038, 0.064, rubber],
    [0.056, 0.071, graphite],
    [0.067, 0.11, rim],
    [0.079, 0.12, chrome],
    [0.084, 0.125, gray],
    [0.106, 0.143, bone],
    [0.131, 0.153, pearl],
    [0.187, 0.157, pearl],
    [0.208, 0.146, steel],
    [0.218, 0.136, bone],
    [0.275, 0.106, pearl],
    [0.385, 0.061, gray],
    [0.57, -0.08],
  ]
  for (let k = 0; k < stack.length - 1; k++) {
    const [a, z, m] = stack[k],
      [b, z2] = stack[k + 1]
    profile(g, m, a, z, b, z2)
  }
  // A backing enclosure stops light leaks behind the tapered corners.
  const backing = box(g, graphite, 8.55, 3.58, 0.097, 0, 0, -0.159)
  backing.userData.dynamic = true
  backing.name = 'Window backing'
  for (const side of [-1, 1]) {
    box(g, bone, 0.29, 3.33, 0.39, side * 4.216, 0, 0.141, 0.04)
    // Fasteners along the lower sill of the pressure frame.
    for (let j = -5; j <= 5; j++) {
      const x = j * 0.682
      const fixing = group(g, x, side * 1.44, curve(x) + 0.159, -0.063 * x)
      box(fixing, steel, 0.081, 0.018, 0.007, 0, 0, 0, 0.003)
      box(fixing, graphite, 0.054, 0.006, 0.008, 0, 0, 0.002)
    }
  }
  const tray = group(g, 0, -windshield.y, 0.28)
  box(tray, rim, 7.87, 0.38, 0.47, 0, 0.184, 0, 0.075)
  box(tray, graphite, 7.61, 0.27, 0.482, 0, 0.097, 0.013, 0.079)
  box(tray, pearl, 7.6, 0.044, 0.446, 0, 0.349, 0.057, 0.019)
  box(tray, blue, 7.43, 0.027, 0.032, 0, 0.132, 0.255, 0.012)
  box(tray, neon, 7.4, 0.008, 0.036, 0, 0.133, 0.255)
  for (let i = -130; i <= 130; i++) box(tray, gray, 0.005, 0.028, 0.01, i * 0.028, 0.132, 0.276)
  glow(tray, 0, 0.133, 0.31, 10, 0.4, 0x3972ff, 0.38)
  tray.scale.set(1.042, 0.72, 1)
  batch(g)
  return g
}
