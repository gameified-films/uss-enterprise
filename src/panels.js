import * as THREE from 'three'
import { breaker, damageLights, puncture } from './combat/response.js'
import { combatUniforms } from './combat/exterior.js'
import { maxScars } from './combat/encounter.js'

// Each display is painted once. The sweep, pulse and sensor traces run on the
// GPU, sharing one clock across all stations, even when instanced.
const displays = new Map()
const seconds = { value: 0 }
const readiness = { value: new THREE.Vector4() }
const contact = { value: new THREE.Vector2() }
const shorted = { value: new THREE.Vector2() }
const sizes = {
  helm: [1024, 512],
  keys: [768, 192],
  wide: [1456, 560],
  panorama: [2000, 320],
  dial: [640, 640],
  square: [696, 480],
  vertical: [312, 600],
}
const mode = { keys: 0, helm: 1, wide: 2, square: 3, vertical: 4, panorama: 2, dial: 5 }

export function updatePanels(timeSeconds, battle, reduced = false) {
  seconds.value = timeSeconds
  shorted.value.setScalar(0)
  if (battle) {
    for (const f of battle.faults) {
      if (f.site !== 'helm' && f.site !== 'canopy') continue
      const age = battle.time - f.born - 0.135
      if (age > 0)
        shorted.value[f.side < 0 ? 'x' : 'y'] = reduced ? 0.61 : 0.69 + 0.31 * Math.exp(-age * 0.68)
    }
  }
  if (battle?.phase) {
    const s = battle
    readiness.value.set(
      s.phase === 'victory' ? 0 : reduced ? 0.66 : 0.62 + 0.25 * Math.sin(s.time * 3.44),
      s.shield * 0.01,
      s.hull * 0.01,
      s.lock ? s.visibility : 0,
    )
    contact.value.set(s.target.x / 335, Math.min(1, -s.target.z / 490))
  } else if (battle) readiness.value.set(0, battle.shield * 0.01, battle.hull * 0.01, 0)
  else readiness.value.setScalar(0)
}

export function panel(kind, variant = 0) {
  const v = Math.abs(variant | 0) % 6
  const id = kind + '-' + v
  if (!displays.has(id)) {
    const canvas = document.createElement('canvas')
    ;[canvas.width, canvas.height] = sizes[kind]
    const planUV = draw(canvas, kind, v)
    const map = new THREE.CanvasTexture(canvas)
    map.colorSpace = THREE.SRGBColorSpace
    map.anisotropy = 4
    map.name = id
    const mat = new THREE.MeshBasicMaterial({ map, toneMapped: false, name: id })
    mat.userData.animatedPanel = true
    mat.onBeforeCompile = (shader) => {
      shader.uniforms.breaker = breaker
      shader.uniforms.blackout = damageLights.blackout
      shader.uniforms.consoleHit = damageLights.consoleHit
      shader.uniforms.consoleGlow = damageLights.consoleGlow
      shader.vertexShader =
        'varying vec3 panelPoint;\n' +
        shader.vertexShader.replace(
          '#include <worldpos_vertex>',
          '#include <worldpos_vertex>\n panelPoint = (modelMatrix * vec4(transformed,1.)).xyz;',
        )
      shader.uniforms.screenTime = seconds
      shader.uniforms.planUV = { value: planUV }
      shader.uniforms.wounds = combatUniforms.wounds
      shader.uniforms.scars = combatUniforms.scars
      shader.uniforms.readiness = readiness
      shader.uniforms.contact = contact
      shader.uniforms.shorted = shorted
      shader.uniforms.displayType = { value: mode[kind] }
      shader.uniforms.channel = { value: v }
      shader.fragmentShader =
        `
        uniform vec3 breaker;
        varying vec3 panelPoint;
        ${puncture}
        uniform float blackout;
        uniform float screenTime, displayType, channel;
        uniform vec4 readiness, planUV;
        uniform int wounds;
        uniform vec4 scars[${maxScars}];
        uniform vec2 contact, shorted;
      ` +
        shader.fragmentShader.replace(
          '#include <map_fragment>',
          `
        #include <map_fragment>
        vec2 screenUV = vec2(vMapUv.x, 1.-vMapUv.y);
        float clk = screenTime + channel * 2.84;
        // Amber indicators have separate clocks for each bank.
        float led = step(diffuseColor.g * 1.5 + .04, diffuseColor.r);
        float bank = floor(screenUV.x*10.) + floor(screenUV.y*6.) * 2.6;
        diffuseColor.rgb *= 1. - led * .42 * smoothstep(.6, .87, sin(clk*3. + bank));
        if (displayType == 1. || displayType == 5. || displayType == 4.) {
          vec2 planar = (screenUV - vec2(424./1024., 237./512.)) * vec2(2., 1.);
          if (displayType == 5.) planar = (screenUV - .5) * .9;
          if (displayType == 4.) planar = (screenUV - vec2(.5, .45)) * vec2(.78, 1.5);
          float d = length(planar);
          if (d < .353) {
            if(readiness.w>0.) {
              float mark=length(planar-vec2(contact.x*.58,-contact.y*.235));
              float ring=1.-smoothstep(.003,.009,abs(mark-.042));
              diffuseColor.rgb+=readiness.w*vec3(1.45,.20,.053)*(ring+exp(-84.*mark));
            }
            float a = clk*.55;
            float s = dot(planar, vec2(cos(a), sin(a)));
            float trail = max(0., 1. - abs(s) * 29.);
            float ray = 1. - smoothstep(.001, .0035, abs(s));
            diffuseColor.rgb += vec3(.015, .29, .34) * (.33*trail+ray) *
                 step(0., dot(planar, vec2(-sin(a), cos(a))));
          }
        } else if (displayType == 2. || displayType == 3.) {
          float p = screenUV.x - fract(clk*.076);
          float beam = 1. - smoothstep(.0007,.002,abs(p));
          float band = max(0.,1. - abs(p+.03)*10.);
          diffuseColor.rgb += vec3(.04, .21, .34) * (beam + band*band*.12)
               * smoothstep(.08,.14,screenUV.y) * (1.-smoothstep(.84,.91,screenUV.y));
        }
        if(planUV.z>0. && wounds>0){
          // The bow points left on plan drawings. Project each real
          // fracture onto the drawing, sharing the glass's XZ buffer.
          vec2 local=(screenUV-planUV.xy)*planUV.zw;
          if(length(local)<84.){
            float strength=0.;
            float circle=0.;
            for(int i=0;i<${maxScars};i++){
              if(i>=wounds)break;
              vec4 hit=scars[i];
              float r=length(local-vec2(hit.y,-hit.x))/hit.z;
              float alert=1.-smoothstep(.36,2.,hit.w);
              strength=max(strength,(1.+.9*alert)*exp(-.087*r));
              circle=max(circle,(1.-smoothstep(1.,3.,abs(r-9.-alert*5.))));
            }
            diffuseColor.rgb*=1.-.72*smoothstep(.15,.59,strength);
            diffuseColor.rgb+=vec3(1.,.048,.009)*1.83*strength+vec3(1.,.46,.083)*circle;
          }
        }
        if(readiness.x>0.){
          diffuseColor.rgb*=1.-.89*blackout;
          if(breaker.z>.01){
            float row=floor(screenUV.y*26.);
            float skip=fract(sin(row*35.43+floor(screenTime*16.)+channel*4.)*1367.);
            float error=step(skip,breaker.z*.77);
            diffuseColor.rgb*=1.-min(.94,.54*breaker.z+.46*error);
            diffuseColor.rgb+=vec3(.28,.59,.84)*error*step(.91,fract(screenUV.y*26.));
          }
          vec2 edge=min(screenUV,1.-screenUV);
          float border=1.-smoothstep(.002,.015,min(edge.x,edge.y));
          float glow=exp(-21.*edge.y);
          diffuseColor.rgb+=readiness.x*vec3(.87,.054,.008)*(.32*glow+border*.91);
        }
        if(readiness.x>0. || readiness.z>0.){
          if(displayType>0. && screenUV.x>.075 && screenUV.x<.925 && screenUV.y>.86 && screenUV.y<.927){
            float f=(screenUV.x-.075)/.85;
            bool shield=screenUV.y<.893;
            float fill=shield?readiness.y:readiness.z;
            vec3 tint=fill<.22?vec3(1.,.051,.012):shield?vec3(.08,.72,1.):vec3(.91,.74,.43);
            float level=step(f,fill)*step(.105,fract(f*32.));
            diffuseColor.rgb=.20*diffuseColor.rgb+tint*level*.72;
          }
          if(displayType==1. && dot(shorted,shorted)>0.) {
            float side=channel<.5?shorted.x:shorted.y;
            vec2 p=screenUV-vec2(channel<.5?.27:.73,.41);
            float split=fract(sin(floor(p.y*48.)*143.26)*143.6);
            float vignette=1.-smoothstep(.1,.55,length(p*vec2(1.31,.82))+.16*split);
            diffuseColor.rgb*=1.-min(.98,side*(.45+vignette));
            diffuseColor.rgb+=vec3(.83,.11,.02)*side*vignette*step(.93,split)*.5;
          }
          diffuseColor.rgb=tornConsole(diffuseColor.rgb,panelPoint);
        }
      `,
        )
    }
    displays.set(id, mat)
  }
  return displays.get(id)
}

const ink = '#020d1a',
  white = '#eeffff',
  cyan = '#78f6ff',
  ice = '#a5d9ff'
const blue = '#398adf',
  frost = '#8bbaca',
  aqua = '#28cdf5',
  gold = '#ffb058'
const orange = '#ff6f4b',
  muted = '#45869f',
  dark = '#0b3451',
  tau = 2 * Math.PI
const stations = ['FLIGHT CONTROL', 'NAVIGATION', 'ENGINEERING', 'SCIENCES', 'COMMUNICATIONS', 'OPERATIONS']
const tabs = [
  ['IMPULSE', 'THRUST', 'YAW', 'PITCH', 'ROLL', 'TRIM', 'SYNC'],
  ['CHART', 'COURSE', 'ARC', 'MARK', 'RANGE', 'LOCK', 'TRACK'],
  ['CORE', 'PLASMA', 'EPS', 'FLUX', 'FUEL', 'FUSION', 'POWER'],
  ['SCAN', 'TARGET', 'RANGE', 'FOCUS', 'SWEEP', 'FILTER', 'PROBE'],
  ['LINK', 'ARRAY', 'BAND', 'GAIN', 'AUX', 'SYNC', 'RELAY'],
  ['SYSTEM', 'HULL', 'DECKS', 'AIR', 'FIELD', 'SHIELD', 'GRID'],
]

function draw(canvas, kind, v) {
  // Keep this one-off raster pass off the WebGL command queue.
  const C = canvas.getContext('2d', { alpha: false, willReadFrequently: true })
  const W = canvas.width,
    H = canvas.height
  const planUV = new THREE.Vector4(0, 0, 0, 0)
  const names = tabs[v]
  let seed = 32113 + 27027 * v
  const rand = () => (seed = (Math.imul(1664525, seed) + 1013904223) >>> 0) / 4294967296
  const num = (n = 3) => ((rand() * 10 ** n) | 0).toString().padStart(n, '0')

  function rect(x, y, w, h, color) {
    C.fillStyle = color
    C.fillRect(x, y, w, h)
  }
  function shade(y, h, ...colors) {
    const g = C.createLinearGradient(0, y, 0, y + h)
    colors.forEach((c, i) => g.addColorStop(i / (colors.length - 1), c))
    return g
  }
  function text(s, x, y, size = 11, color = white, align = 'left', mono = false) {
    C.fillStyle = color
    C.font = mono ? size + 'px monospace' : 'bold ' + size + 'px Arial,sans-serif'
    C.textAlign = align
    C.textBaseline = 'middle'
    C.fillText(s, x, y)
  }
  function stroke(color, width = 1) {
    C.strokeStyle = color
    C.lineWidth = width
    C.stroke()
  }
  function line(color, width, ...points) {
    C.beginPath()
    C.moveTo(points[0], points[1])
    for (let i = 2; i < points.length; i += 2) C.lineTo(points[i], points[i + 1])
    stroke(color, width)
  }
  function shape(color, ...points) {
    C.beginPath()
    C.moveTo(points[0], points[1])
    for (let i = 2; i < points.length; i += 2) C.lineTo(points[i], points[i + 1])
    C.fillStyle = color
    C.fill()
  }
  function ring(x, y, r, color, width = 1, a = 0, b = tau, aspect = 1, tilt = 0) {
    C.beginPath()
    C.ellipse(x, y, r, r * aspect, tilt, a, b)
    stroke(color, width)
  }
  function disk(x, y, r, color) {
    C.beginPath()
    C.arc(x, y, r, 0, tau)
    C.fillStyle = color
    C.fill()
  }
  function glow(x, y, r, color) {
    const g = C.createRadialGradient(x, y, 0, x, y, r)
    g.addColorStop(0, color)
    g.addColorStop(1, color.slice(0, 7) + '00')
    rect(x - r, y - r, 2 * r, 2 * r, g)
  }
  function cross(x, y, r, color) {
    rect(x - 1, y - r, 2, r * 2, color)
    rect(x - r, y - 1, r * 2, 2, color)
  }
  function panelBox(x, y, w, h, fill, edge = muted, cut = 8) {
    shape(fill, x + cut, y, x + w, y, x + w, y + h - cut, x + w - cut, y + h, x, y + h, x, y + cut)
    C.closePath()
    if (edge) stroke(edge)
  }
  function ticks(x, y, r, count, len, color, major = 5) {
    C.save()
    C.translate(x, y)
    C.fillStyle = color
    for (let j = 0; j < count; j++) {
      const isMajor = j % major === 0
      C.fillRect(-1, -r, isMajor ? 3 : 1.4, isMajor ? len * 2 : len)
      C.rotate(tau / count)
    }
    C.restore()
  }
  function matrix(x, y, w, h, step, color) {
    C.beginPath()
    for (let i = x; i <= x + w; i += step) {
      C.moveTo(i, y)
      C.lineTo(i, y + h)
    }
    for (let i = y; i <= y + h; i += step) {
      C.moveTo(x, i)
      C.lineTo(x + w, i)
    }
    stroke(color)
  }
  function meter(x, y, w, h, n, level, color = cyan) {
    const seg = w / n
    for (let i = 0; i < n; i++) rect(x + i * seg, y, seg - 2, h, i / n < level ? color : '#24607d')
  }
  function blip(x, y, r, hot = false) {
    glow(x, y, r * 5, hot ? '#ff6b3fad' : '#008dffec')
    ring(x, y, r + 2, hot ? gold : ice)
    disk(x, y, r, white)
    rect(x - 3 * r, y - 0.6, 6 * r, 1.2, white)
  }
  function scope(x, y, w, h, style = 0) {
    rect(x, y, w, h, '#001224df')
    matrix(x, y, w, h, 17, '#1f466999')
    for (let j = 0; j < 2; j++) {
      C.beginPath()
      for (let i = 0; i <= w; i += 2) {
        const f = i / w
        const a = Math.sin(f * 15 + style) * 0.45 + 0.5
        const b = Math.sin(f * (70 + style * 3) + j * Math.cos(20 * f))
        const s = (b * 0.74 + rand() * 0.32 - 0.16) * a + Math.cos(f * 15 + j * 0.5) * 0.2
        C.lineTo(x + i, y + h * (0.5 + s * 0.5))
      }
      stroke(j ? cyan : blue, j ? 1.5 : 3)
    }
    rect(x + Math.floor(w * 0.73), y, 2, h, gold)
    rect(x, y + h / 2, w, 1, ice)
  }
  function readout(x, y, w, color, tag, value, unit) {
    rect(x, y, w, 17, color)
    text(tag, x + 6, y + 9, 12, ink)
    text('0' + (v + 1), x + w - 6, y + 9, 11, ink, 'right')
    rect(x, y + 19, w, 47, '#031221cb')
    text(value, x + 7, y + 43, 32, white, 'left', true)
    text(unit, x + w - 7, y + 44, 17, color, 'right')
    meter(x, y + 67, w, 7, 28, 0.32 + 0.65 * rand(), color)
  }
  function pad(x, y, w, h, tag, state = 0) {
    const c = [frost, cyan, gold, orange][state]
    const g = state ? shade(y, h, white, c, c) : shade(y, h, '#326189', '#16304d', '#265075')
    panelBox(x, y, w, h, g, state ? white : muted, 5)
    rect(x + 6, y + h - 7, w - 12, 3, state ? '#071c3666' : ice)
    text(
      tag,
      x + w / 2,
      y + h * 0.44,
      Math.min(15, (w / (tag.length + 1)) * 1.46),
      state ? ink : white,
      'center',
    )
  }
  function header(title) {
    const w = W - 44
    rect(0, 0, W, 40, '#020f20d0')
    rect(0, 0, W, 3, cyan)
    rect(4, 8, 36, 25, white)
    text('0' + (v + 1), 22, 21, 18, ink, 'center')
    text(title, 53, 21, 19)
    const x = 71 + C.measureText(title).width
    const id = 'NCC-1701   /   SYS   ' + (v + 1) + '  .  ' + num(2)
    text(id, w - 19, 22, 14, ice, 'right', true)
    const length = w - x - C.measureText(id).width - 37
    rect(x, 12, length, 5, aqua)
    rect(x, 21, length, 7, muted)
    for (let i = 0; i < 4; i++) rect(w + i * 10, 9, 7, 22, i === 3 ? gold : cyan)
  }
  function backdrop(wide = false) {
    rect(
      0,
      0,
      W,
      H,
      wide ? shade(0, H, '#061130', '#0a3f81', '#031637') : shade(0, H, '#0e2a44', '#010d1b', '#05182d'),
    )
    glow(W * 0.42, H * 0.58, W * 0.4, wide ? '#1565ffca' : '#025a8091')
    if (wide) {
      C.save()
      C.globalCompositeOperation = 'lighter'
      C.translate(W * 0.5, H * 0.47)
      C.rotate(-0.18)
      for (let i = 0; i < 65; i++) {
        const x = (rand() - 0.5) * W,
          y = (rand() - 0.5) * 0.45 * H
        glow(x, y, 30 + rand() * 146, i % 3 ? '#0e4dd325' : '#572c991a')
      }
      rect(-W, -30, W * 2, 60, shade(-30, 60, '#089cff00', '#269fff42', '#089cff00'))
      C.restore()
    }
    if (!wide) return
    for (let i = 0; i < 1000; i++) {
      const sz = rand() ** 3 * 1.8 + 0.45
      const x = rand() * W,
        y = rand() * H
      if (i % 52 === 0) blip(x, y, sz)
      else rect(x, y, sz, sz, sz > 1.6 ? white : ice)
    }
  }

  // Extended, square-shouldered lettering used on illuminated glass.
  function legend(s, x, y, size, color = white, align = 'left', weight = 1.6) {
    C.save()
    C.translate(x, y)
    C.scale(size / 10, size / 10)
    const width = 18 * s.length - 4
    C.translate(align === 'right' ? -width : align === 'center' ? -width / 2 : 0, -5)
    C.lineJoin = 'round'
    C.lineCap = 'square'
    C.strokeStyle = color
    C.lineWidth = weight
    for (const c of s) {
      if (glyphs[c]) {
        paths[c] ??= new Path2D(glyphs[c])
        C.stroke(paths[c])
      }
      C.translate(18, 0)
    }
    C.restore()
  }
  function data(x, y, n = 5, c = ice) {
    for (let i = 0; i < n; i++)
      text(num(4) + '  ' + num(2) + '.' + num(3) + '   ' + num(3), x, y + i * 11, 10, c, 'left', true)
  }
  function flare(x, y, r = 12, tint = '#5eabff') {
    C.save()
    C.globalCompositeOperation = 'lighter'
    glow(x, y, r * 4, tint + '7f')
    C.translate(x, y)
    C.scale(6, 0.22)
    glow(0, 0, r * 2, tint)
    C.restore()
    glow(x, y, r, '#ffffff')
    disk(x, y, r * 0.37, white)
  }
  function radialDisplay(x, y, r, accent = cyan) {
    disk(x, y, r, '#010915cc')
    glow(x, y, r, '#08495dce')
    for (let j = 0; j < 4; j++) {
      const a = 0.64 + (j * tau) / 4
      ring(x, y, r * 0.975, accent, 5, a, a + 0.67)
      ring(x, y, r * 0.856, white, 9, a, a + 0.45)
      ring(x, y, r * 0.856, accent, 2, a + 0.46, a + 1.1)
      ring(x, y, r * 0.753, muted, 16, a, a + 0.96)
      ring(x, y, r * 0.81, j % 2 ? aqua : orange, 2, a, a + 0.46)
    }
    for (let j = 0; j < 30; j++) {
      const a = (j * tau) / 30
      ring(x, y, r * 0.753, j % 3 ? accent : white, 7, a, a + 0.12)
    }
    ticks(x, y, r * 0.95, 120, 6, ice)
    ticks(x, y, r * 0.7, 72, 3, white, 6)
    ring(x, y, r, accent, 1.5)
    ring(x, y, r * 0.69, cyan, 1)
    ring(x, y, r * 0.58, white, 2)
    const orbit = kind === 'dial' || v < 2
    if (orbit) {
      ring(x, y, r * 0.445, muted, 2)
      ring(x, y, r * 0.28, aqua, 1)
    }
    for (let i = 0; i < 12; i++) {
      const a = (i * tau) / 12,
        dx = Math.sin(a),
        dy = -Math.cos(a)
      if (orbit) line(muted, 1, x + dx * r * 0.13, y + dy * r * 0.13, x + dx * r * 0.56, y + dy * r * 0.56)
      text((i * 30).toString().padStart(3, '0'), x + dx * r * 0.625, y + dy * r * 0.625, 10, white, 'center')
    }
    shape(gold, x, y - r * 0.86, x - 10, y - r * 0.99, x + 10, y - r * 0.99)
    if (!orbit) {
      C.save()
      C.beginPath()
      C.arc(x, y, r * 0.563, 0, tau)
      C.clip()
      if (v === 2) plan(x, y, 0.27)
      if (v === 5) profile(x, y, 0.264)
      if (v === 3 || v === 4) {
        C.translate(x - r * 0.56, y - r * 0.42)
        ;(v === 3 ? subspace : energyField)(r * 1.12, r * 0.84)
      }
      C.restore()
      return
    }
    // Deformed ecliptic and course vector.
    C.save()
    C.translate(x, y)
    C.rotate(-0.45 - 0.15 * v)
    ring(0, 0, r * 0.57, ice, 1.8, 0, tau, 0.4)
    ring(0, 0, r * 0.55, aqua, 1.6, 0, tau, 0.35, 0.1)
    line(gold, 2, -0.49 * r, 0.14 * r, 0.49 * r, -0.14 * r)
    blip(r * 0.445, -r * 0.13, 5, true)
    C.restore()
    disk(x, y, r * 0.13, ink)
    ring(x, y, r * 0.13, white, 2)
    shape(white, x, y - 17, x - 13, y + 10, x, y + 4, x + 13, y + 10)
  }

  // Flight deck controls and the radial instruments on each wall console.
  function helm() {
    backdrop()
    matrix(0, 43, W, 394, 22, '#18607a65')
    glow(430, 228, 298, '#37baa756')
    header(stations[v] + '  /  ' + ['ATTITUDE', 'COORDINATES', 'REACTOR', 'SENSORS', 'UPLINK', 'MONITOR'][v])
    radialDisplay(424, 237, 190, v === 2 ? gold : cyan)
    for (let i = 0; i < 7; i++) {
      const y = 55 + i * 54
      const c = i === v ? white : i === 6 ? gold : aqua
      panelBox(18, y, 180, 47, i === v ? '#177b96' : '#03162c', c, 7)
      rect(24, y + 8, 6, 31, c)
      text(names[i], 40, y + 14, 15, c)
      text('CH.' + num(2), 186, y + 14, 12, white, 'right', true)
      meter(40, y + 28, 147, 9, 18, rand() * 0.7 + 0.3, i === v ? white : cyan)
    }
    for (const x of [208, 640]) {
      for (let i = 0; i < 37; i++) {
        const y = 59 + 9.7 * i
        rect(x, y, i % 5 ? 6 : 12, 2, i % 5 ? muted : white)
      }
    }
    const tags = [
      ['HEADING', 'PITCH', 'ROLL', 'VELOCITY'],
      ['BEARING', 'RANGE', 'INCLINATION', 'VELOCITY'],
      ['OUTPUT', 'LOAD', 'PRESSURE', 'FLUX'],
      ['RADIUS', 'DISTANCE', 'AZIMUTH', 'RESOLUTION'],
      ['FREQUENCY', 'GAIN', 'BANDWIDTH', 'AMPLITUDE'],
      ['INTEGRITY', 'CAPACITY', 'OUTPUT', 'LOAD'],
    ]
    const values = [
      ['270.4', '-1.50', '000.2', '0.025'],
      ['091.2', '0.518', '22.08', '0.025'],
      ['327.8', '71.05', '182.5', '2.458'],
      ['2.718', '0.518', '053.7', '0.016'],
      ['131.5', '21.80', '5.300', '0.951'],
      ['99.97', '88.40', '85.10', '74.60'],
    ]
    const suffix = [
      ['°', '°', '°', 'C'],
      ['°', 'AU', '°', 'C'],
      ['GW', '%', 'kPa', 'T'],
      ['AU', 'AU', '°', 'km'],
      ['GHz', 'dB', 'GHz', 'V'],
      ['%', '%', '%', '%'],
    ]
    for (let i = 0; i < 4; i++) {
      readout(
        669 + (i % 2) * 172,
        55 + (i >> 1) * 88,
        161,
        [cyan, aqua, ice, gold][i],
        tags[v][i],
        values[v][i],
        suffix[v][i],
      )
    }
    text('VECTOR   /   ' + names[v], 670, 244, 15)
    legend(num(3), 996, 244, 12, cyan, 'right')
    scope(670, 260, 331, 100, v)
    for (let i = 0; i < 22; i++) {
      const j = (i + v) % 7
      const c = j === 0 ? orange : j === 1 ? gold : j === 4 ? white : cyan
      rect(670 + 15 * i, 374, 12, 6, c)
      meter(670 + 15 * i, 386, 12, 10, 1, 1, i % 3 ? muted : white)
      rect(670 + 15 * i, 402, 12, 13, i % 4 ? dark : c)
    }
    rect(18, 435, 987, 2, muted)
    for (let i = 0; i < 10; i++) {
      pad(
        18 + i * 99,
        449,
        94,
        48,
        ['SELECT', '+', '−', 'FINE', 'HOLD', 'AUX A', 'AUX B', 'CLEAR', 'SET', 'ENTER'][i],
        [1, 0, 0, 1, 0, 0, 0, 3, 2, 1][i],
      )
    }
  }
  function dial() {
    rect(0, 0, W, H, ink)
    const x = W * 0.5,
      y = H * 0.5
    glow(x, y, 330, '#038491')
    ring(x, y, 312, white, 5)
    ring(x, y, 302, aqua, 5)
    ticks(x, y, 298, 180, 7, cyan)
    radialDisplay(x, y, 255, v % 2 ? cyan : white)
    const direction = ['FWD', 'STBD', 'AFT', 'PORT']
    for (let i = 0; i < 4; i++) {
      C.save()
      C.translate(x, y)
      C.rotate((i * tau) / 4)
      const c = i % 2 ? orange : white
      rect(-62, -303, 124, 42, ink)
      legend(direction[i], 0, -280, 14, c, 'center')
      ring(0, 0, 275, c, 14, -1.25, -0.94)
      ring(0, 0, 275, ice, 5, -0.91, -0.62)
      C.restore()
    }
  }
  function keys() {
    rect(0, 0, W, H, shade(0, H, '#103249', '#000711', '#0e273e'))
    rect(6, 6, W - 12, 2, ice)
    rect(6, H - 9, W - 12, 2, muted)
    for (let i = 0; i < 7; i++) {
      const x = 14 + i * 82,
        b = (i + v) % 7
      text(names[i], x + 37, 25, 13, b === 2 ? gold : cyan, 'center')
      for (let j = 0; j < 3; j++) {
        const y = 40 + 46 * j
        const s = (b + 2 * j) % 7
        const c = [cyan, white, '#4398ef', '#c8eeff', orange, '#59cdd4', gold][s]
        const on = s === 0 || s === 4 || s === 2
        const g = shade(y, 37, on ? white : c, on ? c : '#092133', on ? c : '#18314c')
        panelBox(x, y, 74, 37, g, c, 5)
        rect(x + 6, y + 6, 5, 25, on ? ink : c)
        text(j + 1 + '.' + (i + 1), x + 42, y + 18, 16, on ? ink : white, 'center', true)
      }
    }
    rect(592, 14, 3, 165, ice)
    legend('AUX', 675, 32, 18, white, 'center')
    for (let j = 0; j < 3; j++) {
      const y = 58 + j * 41
      meter(608, y, 141, 12, 18, rand() * 0.44 + 0.55, j === 2 ? gold : cyan)
      text(['SYNC', 'AUTO', 'EXT'][j], 608, y + 23, 11)
      text('0' + num(3), 747, y + 23, 12, ice, 'right', true)
    }
  }
  // The middle glass of the three-part flight console carries the globe.
  function vertical() {
    const x = 156,
      y = 270
    rect(0, 0, W, H, shade(0, H, '#081523', '#030914', '#01050d'))
    matrix(0, 0, W, H, 17, '#0f486143')
    C.save()
    C.translate(x, y)
    C.rotate(v === 1 ? -0.3 : 0.85)
    for (let i = 0; i < 16; i++) {
      const col = i % 3 ? '#559ec3' : white
      ring(0, 0, 130 + 4.8 * i, col, i % 3 ? 1 : 2, 0.9 + i * 0.056, 3.3)
      ring(0, 0, 130 + 4.8 * i, col, 1, -2.6, -1.6 + i * 0.051)
    }
    ring(0, 0, 125, muted, 20, 1, 2.3)
    ring(0, 0, 168, ice, 9, 1.4, 2.15)
    ring(0, 0, 131, cyan, 5, 1.11, 2.3)
    ring(0, 0, 119, orange, 4, 0.71, 0.86)
    ticks(0, 0, 200, 150, 5, ice)
    ticks(0, 0, 115, 120, 7, white)
    ring(0, 0, 144, white, 2)
    C.restore()
    glow(x, y, 194, v === 1 ? '#077f9e' : '#001425')
    disk(x, y, 111, ink)
    if (v === 1 || v === 3) {
      const g = C.createRadialGradient(x + 38, y - 28, 1, x, y, 119)
      g.addColorStop(0, '#e5ffff')
      g.addColorStop(0.4, '#19d4ff')
      g.addColorStop(0.76, '#0d62b3')
      g.addColorStop(0.94, '#093463')
      g.addColorStop(1, white)
      disk(x, y, 116, g)
      C.save()
      C.beginPath()
      C.arc(x, y, 114, 0, tau)
      C.clip()
      C.translate(x, y)
      C.rotate(0.19)
      for (let i = 1; i < 7; i++) {
        ring(0, 0, 116, '#bbebffab', 1, 0, tau, i / 7)
        ring(0, 0, 116, '#020f2f9a', 1, 0, tau, i / 7, tau / 4)
      }
      for (let i = 0; i < 4; i++) {
        const a = -128 + i * 48
        line('#011b34ba', 14, a, -110, a + 90, -6, a + 11, 105)
        line(ice, 2, a + 8, -110, a + 98, -6, a + 19, 105)
      }
      C.restore()
      flare(x - 38, y + 59, 15)
      glow(x, y - 152, 120, '#2ee8e370')
      ring(x, y, 122, cyan, 4)
    } else {
      for (let i = 0; i < 45; i++) {
        const a = rand() * tau,
          r = rand() * 95
        const dx = x + Math.sin(a) * r,
          dy = y + Math.cos(a) * r
        if (i % 13 === 0) blip(dx, dy, 2, true)
        else rect(dx, dy, 2, 2, ice)
      }
      line(blue, 2, 13, 122, x, y, 232, 427)
      ring(x, y, 91, muted, 1, 0, tau, 0.47, 0.87)
      ring(x, y, 60, blue)
      cross(x, y, 7, white)
    }
    rect(0, 63, W, 84, shade(63, 84, '#02132400', '#020e22ed', '#020e22bf', '#02132400'))
    rect(0, 404, W, 82, shade(404, 82, '#02132400', '#020e22e1', '#020e22bf', '#02132400'))
    for (let i = 0; i < 5; i++) {
      text('0' + i + '  /  ' + num(4), 15, 19 + i * 13, 11, muted, 'left', true)
      meter(113, 13 + i * 13, 174, 8, 22, 0.6 + rand() * 0.4, i === 0 ? cyan : dark)
    }
    legend(v === 1 ? '338' : '629', 12, 92, 18)
    legend(v === 1 ? '055' : '593', 300, 92, 18, white, 'right')
    text(stations[v], 12, 116, 13, ice)
    text('NCC-1701', 300, 116, 12, ice, 'right')
    data(16, 435, 4, frost)
    legend('0' + num(3), 297, 442, 13, white, 'right')
    text('RANGE / ' + num(4), 298, 468, 11, aqua, 'right', true)
    rect(11, 492, 290, 2, cyan)
    for (let j = 0; j < 2; j++) {
      const yy = 520 + 42 * j
      legend(['270', '267'][j], 12, yy, 22, j ? '#ff4846' : white)
      legend(['268', '052'][j], 299, yy, 22, white, 'right')
      text(['CRS', 'HDG'][j], 156, yy, 12, ice, 'center')
    }
    rect(12, 589, 287, 2, muted)
  }

  // Diagnostic imagery shared between the narrow overhead ribbons and the
  // closer, independently addressed monitors below the light rails.
  function horizon(x, y, r, hot = false) {
    // Spherical atmosphere, lit from upper right.
    C.save()
    C.translate(x, y)
    C.rotate(-0.64)
    glow(0, 0, r * 1.32, hot ? '#ff8936db' : '#37d8ffcd')
    for (let i = 0; i < 10; i++) ring(0, 0, r + i * 1.6, hot ? '#ff962416' : '#36cfff17', 6, -2.9, -0.25)
    const g = C.createRadialGradient(-0.18 * r, 0.44 * r, 0.14 * r, 0, 0, r)
    g.addColorStop(0, '#040719')
    g.addColorStop(0.48, hot ? '#523d63' : '#172c72')
    g.addColorStop(0.83, hot ? '#dc7d55' : '#146cca')
    g.addColorStop(0.96, hot ? '#ffc18c' : '#63c0ff')
    g.addColorStop(1, '#d8feff')
    disk(0, 0, r, g)
    C.save()
    C.beginPath()
    C.arc(0, 0, r, 0, tau)
    C.clip()
    C.rotate(0.83)
    for (let i = 0; i < 32; i++) {
      const a = rand() * Math.PI
      ring(
        Math.sin(a) * r,
        Math.cos(a) * r + 2.55 * r,
        r * (2.7 + rand() * 0.3),
        '#d6faff17',
        rand() * 6,
        4.1,
        5.05,
        0.9,
        0.2,
      )
    }
    C.restore()
    ring(0, 0, r, white, 2, -2.85, -0.8)
    ring(0, 0, r + 11, ice, 1, -2.85, -0.8)
    C.restore()
    flare(x + 0.34 * r, y - 0.936 * r, Math.max(5, r * 0.06))
  }
  function vectorGrid(w, h) {
    matrix(0, 0, w, h, 32, '#6ecdff29')
    for (let i = 0; i < w; i += 128) {
      for (let j = 0; j < h; j += 128) cross(i, j, 4, '#73d6ff9d')
    }
    C.beginPath()
    for (let i = -10; i <= 10; i++) {
      C.moveTo(w * 0.5 + i * 70, h * 0.44)
      C.lineTo(w * 0.5 + i * 360, h)
    }
    for (let i = 1; i <= 14; i++) {
      const y = h * (0.44 + 0.56 * (i / 14) ** 2)
      C.moveTo(0, y)
      C.lineTo(w, y)
    }
    stroke('#91d9ff33')
  }
  function orbits(w, h) {
    const x = w * 0.42,
      y = h * 0.5
    C.save()
    C.translate(x, y)
    C.rotate(-0.19)
    for (let j = 0; j < 7; j++) {
      const l = (0.1 + j * 0.114) * w,
        d = (0.1 + j * 0.053) * h
      ring(0, 0, l, j % 3 ? ice : cyan, j % 3 ? 1.2 : 3, 0, tau, d / l)
      ring(0, 0, l + 12, '#72ccff69', 2, 0, tau, d / l)
      const a = 1.2 + j * 2
      const px = l * Math.cos(a),
        py = d * Math.sin(a)
      if (j % 3 === 1) horizon(px, py, 11 + j * 4, j === 1)
      else blip(px, py, 5, j % 2 === 0)
      line(ice, 1, px + 8, py, px + 39, py - 31, px + 113, py - 31)
      text(num(3) + ' . ' + num(3), px + 42, py - 42, 13, white, 'left', true)
    }
    glow(0, 0, h * 0.4, '#ff9032c3')
    disk(0, 0, h * 0.066, '#ffdc81')
    C.restore()
    flare(x, y, h * 0.128, '#ff994b')
  }
  function energyField(w, h) {
    C.save()
    C.scale(w / 1000, h / 320)
    C.translate(0, 162)
    C.globalCompositeOperation = 'lighter'
    const color = ['#4b8cff74', '#00afff92', '#74d8ff6f', '#deedff4e']
    for (let j = 0; j < 46; j++) {
      C.beginPath()
      for (let i = 0; i <= 1000; i += 5) {
        const a = i * 0.019
        const e = Math.sin(Math.PI * i * 0.001)
        const f = j / 46
        const t = Math.cos(a) * e * 48
        const z = Math.sin(a * 1.47 + f * 4 + v) * e * 77
        const y = Math.cos(a * 0.45 + f * 2.7) * 79 + z + t
        C.lineTo(i, y)
      }
      stroke(color[(j / 12) | 0], j % 10 ? 1.2 : 3)
    }
    for (let i = 0; i <= 1000; i += 4) {
      const s = (Math.sin(i * 0.023 + v) * 0.5 + 0.5) ** 3
      const d = 0.2 + 0.8 * Math.sin(i * 0.004) ** 2
      const a = (s * d * 109 + 15) * (0.36 + rand() * 0.68)
      rect(i, -a, 1.5, 2 * a, '#58f8ff78')
      rect(i, -a * (1 + 0.05 * rand()), 1.5, 3, '#fffdf6be')
    }
    rect(0, -1, 1000, 2, ice)
    rect(0, -39, 1000, 78, shade(-39, 78, '#0091fe00', '#0060da91', '#0091fe00'))
    C.restore()
    flare(w * 0.67, h * 0.51, 19)
  }
  function subspace(w, h) {
    C.save()
    C.globalCompositeOperation = 'lighter'
    // A twisted field rendered as cross sections and longitudinal field lines.
    const point = (u, t) => {
      const r = 1.1 + Math.cos(u * 12 + v) * 0.45
      const a = u * 3.1 + t
      return [w * u + 35 * r * Math.sin(a), h * (0.5 + Math.sin(u * 9) * 0.13 + 0.18 * Math.cos(a) * r)]
    }
    for (let j = 0; j <= 56; j++) {
      C.beginPath()
      for (let i = 0; i <= 40; i++) C.lineTo(...point(j / 56, (tau * i) / 40))
      stroke(j % 6 ? '#1899ff69' : '#51dbffca', j % 6 ? 1 : 2)
    }
    for (let j = 0; j < 24; j++) {
      C.beginPath()
      for (let i = 0; i <= 80; i++) C.lineTo(...point(i / 80, (tau * j) / 24))
      stroke(j % 4 ? '#329eff74' : '#70e9ffca', 1.5)
    }
    C.restore()
    flare(...point(0.34, 0.4), 19)
    flare(...point(0.7, 0.4), 12)
  }
  function chart(w, h) {
    const cx = w * 0.57,
      cy = h * 0.51
    const r = Math.min(w * 0.33, h * 0.86)
    C.save()
    C.translate(cx, cy)
    C.rotate(-0.33)
    C.globalCompositeOperation = 'lighter'
    for (let j = 0; j < 5; j++) {
      C.beginPath()
      for (let i = 0; i < 380; i++) {
        const d = rand() ** 1.6
        const a = (j * tau) / 5 + d * 3.42 + (rand() - 0.5) * 1.35
        const x = r * d * Math.cos(a)
        const y = r * d * Math.sin(a) * 0.59 + (rand() - 0.5) * 27
        const s = rand() * 2.7
        C.rect(x, y, s, s)
      }
      C.fillStyle = j % 2 ? '#8295ffb0' : '#60ffffa0'
      C.fill()
    }
    C.restore()
    glow(cx, cy, r * 0.51, '#abeaffbd')
    flare(cx, cy, 28)
    ring(cx, cy, r * 0.67, cyan, 1.5)
    ring(cx, cy, r * 0.76, ice, 1.2, -2.5, 0.3)
    ring(cx, cy, r * 0.84, white, 1, -2.98, -1.25)
    ticks(cx, cy, r * 0.73, 144, 6, ice)
    for (let i = 0; i < 5; i++) {
      const a = i * 1.25
      ring(cx, cy, r * 0.8, i === 2 ? orange : white, 9, a, a + 0.56)
    }
    // Route data, rendezvous points and callouts.
    const stars = ['VEGA', 'ALTAIR', 'SOL', 'SIRIUS', 'DENEB', 'REGULUS', 'ANTARES']
    let prev
    for (let i = 0; i < 7; i++) {
      const x = w * (0.1 + i * 0.106),
        y = h * (0.54 + rand() * 0.14)
      if (prev) line(i === 4 ? gold : ice, 2, ...prev, x, y)
      prev = [x, y]
      const c = i === 3 ? gold : white
      ring(x, y, 11, c, 2)
      blip(x, y, 3, i === 3)
      const dx = i === 6 ? -1 : 1
      line(c, 1, x, y - 11, x + dx * 23, y - 43, x + dx * 97, y - 43)
      text(stars[i], x + dx * 28, y - 54, 13, c, dx === 1 ? 'left' : 'right')
    }
  }
  function plan(x, y, s) {
    // Orthographic hull plan, arranged in schematic layers.
    C.save()
    C.translate(x, y)
    C.scale(s, s)
    const shell = '#102e56df',
      wash = '#227dbe9d'
    shape(shell, -200, -20, 82, -38, 227, -13, 227, 13, 82, 38, -200, 20)
    C.closePath()
    stroke(ice, 3)
    for (const sign of [-1, 1]) {
      C.save()
      C.scale(1, sign)
      shape(wash, 29, 27, 123, 113, 169, 110, 95, 30)
      C.closePath()
      stroke(ice, 3)
      for (let i = 0; i < 4; i++) line(aqua, 1, 45 + i * 12, 32, 125 + i * 11, 108)
      panelBox(70, 92, 308, 42, shell, white, 20)
      ring(89, 113, 20, white, 2)
      disk(89, 113, 13, '#f85f48')
      ring(89, 113, 8, white, 2)
      for (let i = 0; i < 3; i++) rect(132, 100 + i * 10, 218 - i * 20, 5, [aqua, blue, ice][i])
      meter(131, 103, 210, 15, 33, 0.87, '#d9ffff88')
      C.restore()
    }
    ring(64, 0, 134, white, 2, 0, tau, 0.22)
    ring(45, 0, 72, cyan, 2, 0, tau, 0.25)
    line(aqua, 3, 119, 0, 197, 0)
    C.translate(-184, 0)
    // Capture the actual painted center and scale on all panel sizes.
    const m = C.getTransform()
    const radius = 167 * m.a
    planUV.set(m.e / W, m.f / H, (70 * W) / radius, (70 * H) / radius)
    disk(0, 0, 167, shell)
    for (const r of [27, 37, 48, 64, 73, 94, 118, 125, 150, 162, 169]) ring(0, 0, r, ice, r % 2 ? 0.9 : 2)
    ticks(0, 0, 144, 72, 10, cyan, 6)
    ticks(0, 0, 109, 48, 8, blue, 8)
    for (let i = 0; i < 24; i++) {
      C.rotate(tau / 24)
      line(ice, 1, 0, -48, 0, -166)
      ring(0, 0, 155, i % 6 ? white : gold, 6, 0.07, 0.12)
      if (i % 6 === 0) ring(0, 0, 78, white, 8, -0.29, 0.29)
    }
    ring(0, 0, 34, aqua, 12)
    disk(0, 0, 19, ice)
    C.restore()
  }
  function profile(x, y, s) {
    C.save()
    C.translate(x, y)
    C.scale(s, s)
    const shell = '#154376dd'
    shape(shell, -176, -64, -96, -64, 19, 14, 121, 30, 13, 56, -112, 46)
    C.closePath()
    stroke(white, 3)
    shape(shell, -74, 24, 38, 12, 228, 40, 140, 53, 46, 86, -67, 74, -103, 52)
    C.closePath()
    stroke(white, 3)
    shape(shell, 23, 16, 96, -66, 183, -76, 88, 25)
    C.closePath()
    stroke(ice, 3)
    shape(shell, -371, -81, -263, -106, -194, -112, -82, -106, 5, -82, -77, -57, -241, -57, -370, -69)
    C.closePath()
    stroke(white, 3)
    for (let i = 0; i < 3; i++) {
      rect(-367, -82 + i * 6, 358 - i * 9, 1.5, cyan)
      meter(-301, -94 + i * 12, 235, 4, 41, 0.94, white)
      meter(-66, 36 + i * 14, 171 - i * 22, 3, 34, 0.75, cyan)
    }
    ring(-82, 52, 26, white, 3, 0, tau, 0.43, tau / 4)
    ring(-82, 52, 18, cyan, 4, 0, tau, 0.34, tau / 4)
    panelBox(46, -106, 325, 53, shell, white, 22)
    panelBox(104, -91, 225, 29, blue, cyan, 6)
    meter(114, -85, 201, 16, 40, 0.86, white)
    disk(70, -80, 16, orange)
    ring(70, -80, 19, ice, 2)
    line(aqua, 2, -182, -111, -182, -122, -151, -122, -146, -110)
    C.restore()
  }
  function schematic(w, h, top) {
    const x = w * 0.49,
      y = h * 0.53
    ring(x, y, h * 0.47, '#4594ad90', 2)
    ring(x, y, h * 0.41, '#4594ad90', 13, -1, 0.89)
    ticks(x, y, h * 0.45, 90, 6, muted)
    cross(x, y, h * 0.51, '#72bfff65')
    const scale = Math.min(w / 870, h / (top ? 365 : 309))
    if (top) plan(x, y, scale)
    else profile(x, y, scale)
    const tags = ['RCS', 'CORE', 'DECK 01', 'DRIVE']
    for (let i = 0; i < 4; i++) {
      const u = i % 2 ? 1 : -1,
        d = i < 2 ? 1 : -1
      const X = x + scale * (u > 0 ? 188 : -197),
        Y = y + scale * d * 44
      const p = x + u * w * (w / h > 3 ? 0.19 : 0.37),
        q = y + d * h * (w / h > 3 ? 0.14 : 0.27)
      line(white, 1, X, Y, p - u * w * 0.05, q, p, q)
      disk(X, Y, 4, gold)
      rect(p - 35, q - 21, 70, 42, '#020c2080')
      text(tags[i], p, q - 12, 14, ice, 'center')
      text(num(3) + '.' + num(3), p, q + 13, 13, white, 'center', true)
    }
    flare(x - 108 * scale, y + 26 * scale, 12)
  }
  function chevrons(x, y, height, angle, n, color) {
    C.save()
    C.translate(x, y)
    C.transform(1, 0, angle, 1, 0, 0)
    for (let i = 0; i < n; i++) {
      rect(i * 12, 0, 5, height, color)
      rect(i * 12 + 7, 0, 1, height, color)
    }
    C.restore()
  }
  // Overhead telemetry stretches across the full six-panel bay.
  function panorama() {
    backdrop(true)
    // Distinct telemetry by station, with a deep ink-to-cobalt drift.
    const g = C.createLinearGradient(0, 0, W, 0)
    g.addColorStop(0, '#030819c0')
    g.addColorStop(0.22, '#030919df')
    g.addColorStop(0.62, '#0109180a')
    g.addColorStop(1, '#030c20b6')
    rect(0, 0, W, H, g)
    vectorGrid(W, H)
    if (v === 0) subspace(W, H)
    if (v === 4) energyField(W, H)
    if (v === 1) orbits(W, H)
    if (v === 3) chart(W, H)
    if (v === 2 || v === 5) schematic(W, H, v === 2)
    const pink = '#ff615c'
    const accent = v === 4 || v === 0 ? pink : cyan
    const accentSoft = v === 4 || v === 0 ? '#ff548c95' : '#81ceff8d'
    const edge = W * 0.14
    shape('#0087a15e', 0, 0, edge, 0, edge - 189, H, 0, H)
    chevrons(edge - 196, H, -H, -0.58, 4, accentSoft)
    chevrons(W - (v === 2 || v === 5 ? 405 : 500), H, -H, 0.68, 4, '#ff4c68b5')
    chevrons(W - 89, H, -H, -0.6, 2, '#dbe5ff9a')
    chevrons(W - 120, 0, H * 0.39, -0.66, 4, ice)
    chevrons(W - 120, H * 0.41, H * 0.38, 0.66, 4, ice)
    for (let i = 0; i < 8; i++) {
      rect(0, 14 + i * 7, W, 1, '#80a8ee48')
      rect(0, H - 41 + i * 5, W, 1, '#84c4ff4f')
    }
    data(24, 22, 6, ice)
    data(W - 342, 38, 5, ice)
    if (W / H > 3 && v !== 5) {
      rect(W * 0.154 - 6, H * 0.21 - 11, 120, 64, '#03112885')
      data(W * 0.154, H * 0.21, 5, aqua)
    }
    const tag = ['VECT', 'STEL', 'EPS', 'SCAN', 'SUB', 'DCK'][v]
    shape('#020d20b3', 0, H - 88, 461, H - 88, 488, H - 61, 488, H - 18, 0, H - 18)
    legend('1701 ' + tag, 36, H - 55, 26, white, 'left', 1.28)
    text(stations[v] + '   /   PRIMARY VISUAL TELEMETRY', 37, H - 25, 13, ice)
    line(ice, 1, 30, H - 88, 329, H - 88, 369, H - 128, 508, H - 128)
    for (let i = 0; i < 9; i++) rect(24 + i * 19, 108, 10, 9, i % 3 ? white : accent)
    for (let i = 0; i < 18; i++) {
      const x = (i * W) / 18
      rect(x, H - 14, W / 18 - 5, 7, i % 4 ? accentSoft : accent)
      rect(x, 0, W / 18 - 12, 4, i % 4 ? dark : accentSoft)
    }
    const right = W - 359
    panelBox(right - 24, H * 0.52 - 42, 214, 133, '#020d20bd', muted, 11)
    legend(num(3), right, H * 0.53, 26, white, 'left', 1.5)
    legend(num(3), right, H * 0.53 + 43, 17, accent)
    text(names[1] + '   /   ' + names[3], right, H * 0.51 - 23, 15, ice)
    text('CH      00' + v + '       •      01701', right, H * 0.53 + 72, 14, white)
    line(ice, 1, right - 26, H * 0.52 - 42, right + 142, H * 0.52 - 42, right + 180, H * 0.52 - 80)
    ring(right - 98, 63, 25, ice, 2)
    ring(right - 98, 63, 19, white, 4, -0.1, 3.9)
    disk(right - 98, 63, 5, white)
    meter(right - 45, H - 49, 201, 9, 23, 0.72, accent)
    const x = W * (v === 5 ? 0.23 : 0.28),
      y = H * 0.22
    shape('#020d20a9', x - 107, y - 37, x + 115, y - 37, x + 115, y + 22, x - 107, y + 22)
    legend(num(3) + ' ' + num(2), x, y, 19, white, 'center', 1.45)
    text(names[0] + '   /   ' + names[2], x, y - 27, 15, ice, 'center')
    line(ice, 1, x - 107, y + 22, x + 113, y + 22, x + 151, y - 14)
    for (let i = 0; i < 5; i++) {
      const x = W * (0.22 + i * 0.135)
      rect(x, 0, 1.5, H, '#a0d4ff5a')
      text(num(4) + '   ' + num(4), x + 7, 24, 12, ice, 'left', true)
      if (i) text(num(2) + ' / ' + num(3), x + 7, H - 33, 13, white, 'left', true)
    }
    flare(W * 0.54, H * 0.08, 11)
  }

  // Secondary monitors mounted directly above the work surfaces.
  function square() {
    backdrop(true)
    rect(0, 0, W, H, '#01091f66')
    vectorGrid(W, H)
    if (v === 0) {
      horizon(158, 546, 380)
      horizon(548, 164, 68, true)
      for (let j = 0; j < 5; j++) ring(113, 438, 400 + 25 * j, j % 2 ? cyan : ice, 2, 0, tau, 0.58, -0.51)
      line(gold, 2, 77, 272, 306, 145, 548, 164)
      blip(305, 145, 6, true)
      flare(380, 238, 18)
    }
    if (v === 1) {
      orbits(W, H)
      ring(292, 235, 128, '#84cdfebb', 3)
      ticks(292, 235, 120, 90, 6, ice)
    }
    if (v === 2) {
      glow(360, 239, 310, '#156cc99a')
      schematic(W, H, true)
      glow(474, 319, 118, '#36edfb66')
    }
    if (v === 3) subspace(W, H)
    if (v === 4) {
      energyField(W, H * 0.87)
      scope(136, 349, 456, 66, 3)
      meter(136, 419, 456, 9, 42, 0.81, ice)
    }
    if (v === 5) {
      horizon(-102, 658, 419)
      schematic(W, H, false)
    }
    rect(0, 0, W, 107, shade(0, 107, '#02081cdf', '#020b21bd', '#000c1400'))
    rect(0, 386, W, 94, shade(386, 94, '#02061b00', '#020c21b0', '#000618ec'))
    chevrons(95, 0, 74, -0.79, 3, '#4edcf77d')
    legend(['ORBIT', 'COURSE', 'POWER', 'FIELD', 'BAND', 'HULL'][v], 169, 33, 19, white, 'left', 1.44)
    text(stations[v] + '   /   1701', 169, 61, 14, cyan)
    legend('C' + num(3), 676, 33, 22, ice, 'right', 1.44)
    text('00' + num(2) + '  /  ' + num(4), 676, 65, 13, white, 'right', true)
    rect(164, 82, 516, 1, ice)
    rect(165, 83, 163, 3, cyan)
    if (v !== 2 && v !== 5) {
      rect(30, 98, 119, 48, '#010b2399')
      data(32, 104, 4, ice)
    }
    for (let i = 0; i < 20; i++) rect(12, 119 + 13 * i, i % 4 === 0 ? 16 : 6, 2, i % 4 === 0 ? white : aqua)
    legend(num(3), 35, 435, 17, white)
    text(names[3] + '  /  ' + names[5], 37, 462, 13, cyan)
    legend(num(3), 668, 436, 17, gold, 'right')
    text('STDBY  ' + num(3), 671, 462, 13, ice, 'right')
    meter(189, 450, 344, 9, 38, 0.84, cyan)
    for (let i = 0; i < 10; i++) rect(668, 111 + i * 8, 14, 6, i < 7 ? '#7eeeff9a' : orange)
  }
  if (kind === 'helm') helm()
  if (kind === 'dial') dial()
  if (kind === 'keys') keys()
  if (kind === 'vertical') vertical()
  if (kind === 'wide' || kind === 'panorama') panorama()
  if (kind === 'square') square()

  // Silk-screened glass, with a very faint phosphor line structure.
  for (let y = 1; y < H; y += 3) rect(0, y, W, 1, '#00091814')
  rect(0, 0, W, H, shade(0, H, '#efffff16', '#e9f7ff00', '#000e1b0b'))
  return planUV
}

const glyphs = {
  0: 'M2 0 H12 Q14 0 14 2 V8 Q14 10 12 10 H2 Q0 10 0 8 V2 Q0 0 2 0Z',
  1: 'M2 3 L9 0 V10',
  2: 'M0 0 H12 Q14 0 14 2 V3 Q14 5 12 5 H2 Q0 5 0 7 V10 H14',
  3: 'M0 0 H12 Q14 0 14 2 V3 Q14 5 12 5 H4 M12 5 Q14 5 14 7 V8 Q14 10 12 10 H0',
  4: 'M0 0 V6 H14 M11 2 V10',
  5: 'M14 0 H0 V5 H12 Q14 5 14 7 V8 Q14 10 12 10 H0',
  6: 'M14 0 H2 Q0 0 0 2 V8 Q0 10 2 10 H12 Q14 10 14 8 V7 Q14 5 12 5 H0',
  7: 'M0 0 H14 L4 10',
  8: 'M2 0 H12 Q14 0 14 2 V3 Q14 5 12 5 H2 Q0 5 0 3 V2 Q0 0 2 0Z M2 5 Q0 5 0 7 V8 Q0 10 2 10 H12 Q14 10 14 8 V7 Q14 5 12 5',
  9: 'M0 10 H12 Q14 10 14 8 V2 Q14 0 12 0 H2 Q0 0 0 2 V3 Q0 5 2 5 H14',
  A: 'M0 10 L7 0 L14 10 M3 7 H11',
  B: 'M0 10 V0 H12 Q14 0 14 2 V3 Q14 5 12 5 H0 M12 5 Q14 5 14 7 V8 Q14 10 12 10 H0',
  C: 'M14 0 H2 Q0 0 0 2 V8 Q0 10 2 10 H14',
  D: 'M0 0 H11 Q14 0 14 3 V7 Q14 10 11 10 H0Z',
  E: 'M14 0 H0 V10 H14 M0 5 H10',
  F: 'M14 0 H0 V10 M0 5 H10',
  G: 'M14 0 H2 Q0 0 0 2 V8 Q0 10 2 10 H14 V5 H9',
  H: 'M0 0 V10 M0 5 H14 M14 0 V10',
  I: 'M7 0 V10',
  K: 'M0 0 V10 M14 0 L6 5 L14 10 M0 5 H6',
  L: 'M0 0 V10 H14',
  M: 'M0 10 V0 L7 7 L14 0 V10',
  N: 'M0 10 V0 L14 10 V0',
  O: 'M2 0 H12 Q14 0 14 2 V8 Q14 10 12 10 H2 Q0 10 0 8 V2 Q0 0 2 0Z',
  P: 'M0 10 V0 H12 Q14 0 14 2 V4 Q14 6 12 6 H0',
  R: 'M0 10 V0 H12 Q14 0 14 2 V4 Q14 6 12 6 H0 M8 6 L14 10',
  S: 'M14 0 H2 Q0 0 0 2 V3 Q0 5 2 5 H12 Q14 5 14 7 V8 Q14 10 12 10 H0',
  T: 'M0 0 H14 M7 0 V10',
  U: 'M0 0 V8 Q0 10 2 10 H12 Q14 10 14 8 V0',
  V: 'M0 0 L7 10 L14 0',
  W: 'M0 0 L3 10 L7 3 L11 10 L14 0',
  X: 'M0 0 L14 10 M14 0 L0 10',
}
const paths = {}
