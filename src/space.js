import * as THREE from 'three'
import { combatUniforms } from './combat/exterior.js'
import { maxScars } from './combat/encounter.js'
import { bowPaint, plating } from './combat/plating.js'
import { fracture } from './combat/fracture.js'
import damage from './combat/damage.glsl?raw'
import driveField from './drive.glsl?raw'
import { voyage } from './voyage.js'
import { celestial } from './celestial.js'

// Trace through the curved pane in bridge coordinates. The HUD is a distinct
// surface in front of it and does not move with the distant sky.
const time = { value: 0 }
export const spill = { value: new THREE.Vector3() }
const driveTime = { value: -1 }
const exitTime = { value: 6.82 }
const heading = { value: 0 }
const attitude = { value: new THREE.Vector3() }
const approach = { value: new THREE.Vector2() }
const flight = { value: new THREE.Vector4() }
const destination = { value: 0 },
  calm = { value: 0 }
const optics = { value: 1 }
// The drive axis is a point over the far edge of the physical center stripe.
// The tunnel, wake, star streaks and bridge projection share this world point.
export const driveAxis = new THREE.Vector3(0, 1.692, -69.8)
const courseView = { value: new THREE.Vector3() }

const vertexShader = /* glsl */ `
  uniform vec3 driveAxis;
  varying vec2 vUv;
  varying vec3 forward, rightAxis, upAxis;
  varying vec3 world, normalGlass;

  void main() {
    vUv = uv;
    forward = normalize(driveAxis - cameraPosition);
    rightAxis = normalize(cross(forward, vec3(0.,1.,0.)));
    upAxis = cross(rightAxis,forward);
    world = (modelMatrix * vec4(position,1.)).xyz;
    normalGlass = mat3(modelMatrix) * normal;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`

const fragmentShader = /* glsl */ `
  varying vec2 vUv;
  varying vec3 forward, rightAxis, upAxis;
  varying vec3 world, normalGlass;
  uniform sampler2D stars;
  uniform sampler2D surface;
  uniform sampler2D night;
  uniform sampler2D clouds;
  uniform samplerCube cabin;
  uniform float t;
  uniform float flares;
  uniform vec3 attitude;
  uniform vec2 approach;
  uniform vec3 courseView;
  uniform sampler2D bow;
  const float PI = 3.14159265;
  #define BRIDGE_TRANSIT
  ${celestial}
  ${driveField}
  ${voyage}
  #define MAX_SCARS ${maxScars}
  ${fracture}
  ${damage}
  ${plating}

  // Tilt the polar axis into the image so we can watch weather systems
  // move across the ocean instead of looking straight down at the pole.
  vec2 sphericalUV(vec3 n) {
    n.yz = mat2(0.8021, 0.5972, -0.5972, 0.8021) * n.yz;
    return vec2(atan(n.x, n.z) * (0.5 / PI) + 0.202 + t * 0.00049,
                asin(n.y) / PI + 0.5);
  }

  vec3 earth(vec3 n, float daylight) {
    vec2 uv = sphericalUV(n);
    vec2 wind = uv - vec2(t * 0.00008, 0.013*sin(t*0.001));
    vec3 albedo = texture2D(surface, uv).rgb;
    vec3 cities = texture2D(night, uv).rgb;
    float sea = smoothstep(0.04, 0.23, albedo.b - albedo.r);
    float cover = texture2D(clouds, wind).r;
    float fine = texture2D(clouds, wind * vec2(3.4,2.6) - vec2(.23+t*.00019,.97)).r;
    float detail = texture2D(clouds, vec2(11.*wind.x, .47+.27*sin(wind.y*39.))).r;
    float shadow = texture2D(clouds, wind + vec2(-0.00085, 0.00165)).r;
    float density = clamp(cover * (.87 + fine*.65 + detail*.43) + fine*.11, 0., 1.);
    vec3 land = mix(albedo * vec3(0.85, 0.99, 1.2), vec3(0.034, 0.23, 0.46), sea);
    float glint = max(0., dot(n, normalize(vec3(-0.42, 0.88, 0.29))));
    land += vec3(0.63, 0.52, 0.40) * pow(glint, 54.) * sea;
    land *= 1. - 0.66 * shadow;
    float glimmer=texture2D(clouds,wind+vec2(.0005,-.0007)).r;
    land += sea*vec3(.16,.22,.25)*pow(glint,94.)*(1.-shadow);
    vec3 cloud = vec3(0.95, 0.985, 1.) * (0.87 + 0.11*fine + 0.25*detail);
    vec3 color = mix(land, cloud, smoothstep(0., 0.83, density));
    color += vec3(.32,.28,.22)*(cover-shadow)+.13*(cover-glimmer);

    // Surface tint transitions through violet at the terminator.
    vec3 light = mix(vec3(.033,.053,.11), vec3(1.07, 1.11, 1.15), daylight);
    color *= light;
    // A warm light map comes through the thin high cloud on the night side.
    vec3 lamps = max(vec3(0.), cities - vec3(.05,.05,.10)) * vec3(1.88,1.41,.75);
    color += lamps * (1. - daylight) * (1. -.85*density);
    color+=vec3(.45,.58,.87)*weather(n.xy+vec2(.36,-.74),t)*cover*(1.-daylight);
    float airMass = pow(1. - n.z, 4.);
    color = mix(color, vec3(0.20, 0.54, 0.98)*(.18+.82*daylight), airMass*.9);
    color += vec3(.018, .052, .126) * (daylight+.39);
    return color;
  }

  vec3 sunrise(vec2 q, float altitude) {
    float d = length(q);
    float r = 0.020;
    float disc = 1. - smoothstep(r-0.002, r+0.002, d);
    float angle = atan(q.y,q.x);
    float shafts = 0.5 + 0.5 * sin(angle*12.);
    float glow = .099/(d+.023) * exp(-d*3.1);
    float aureole = pow(shafts, 15.)*exp(-d*11.) * (1. + .34*cos(angle*10.));
    float sky = smoothstep(-.024, .012, altitude);
    vec3 c = vec3(1.5, 1.3, 1.03) * (disc + .29*aureole*flares) * sky;
    c += mix(vec3(1.,.42,.21),vec3(1.,.82,.64), exp(-d*6.)) * glow * (.39+.61*sky);
    c += vec3(1.,.4,.085) * exp(-abs(altitude)*47. - d*5.);
    // A two-scale anamorphic diffraction streak with a white core.
    float x = abs(q.x), y = abs(q.y);
    c += flares * vec3(.59,.74,1.) * (.36*exp(-x*2.1-y*196.) + .16*exp(-x*1.9-y*52.));
    c += flares * vec3(1.,.81,.61) * exp(-x*4.8-y*498.);
    return c;
  }

  ${bowPaint}

  // The shallow forward saucer slopes away from the bridge. Intersect the
  // deck in world units so the bow moves against the stars when leaning in.
  vec3 saucer(vec3 sky, vec3 ray, out vec2 deckHit) {
    float dist = (cameraPosition.y + 1.12) / max(.0001,-ray.y - .105*length(ray.xz));
    vec2 hit = cameraPosition.xz + dist*ray.xz;
    // The parabolic rim falls away toward both sides of the bow.
    for(int i=0;i<3;i++) {
      dist = (cameraPosition.y+1.12+.105*length(hit)+.00085*hit.x*hit.x)/max(.0001,-ray.y);
      hit = cameraPosition.xz + min(120.,dist)*ray.xz;
    }
    // At a glancing angle, fixed-point iteration converges slowly.
    // Refine the intersection so the outer lip of a breach
    // meets the matching 3D fragment even when seen from off the centerline.
    if ((battleTime>=0. || wounds>0) && ray.y<-.09 && dist<115.) {
      for(int i=0;i<3;i++){
        float height=cameraPosition.y+dist*ray.y+1.12+.105*length(hit)+.00085*hit.x*hit.x;
        float slope=ray.y+.105*dot(hit,ray.xz)/max(.1,length(hit))+.0017*hit.x*ray.x;
        dist=clamp(dist-height/min(-.005,slope),0.,130.);
        hit=cameraPosition.xz+dist*ray.xz;
      }
    }
    vec3 plating=bowPaint(hit,ray);
    float hull=1.-smoothstep(69.65,70.,length(hit));
    if(wounds>0) breakPlating(hit,plating,hull);
    if(battleTime>=0. && hull>0.)plating+=passingLight(cameraPosition+ray*dist)*(.35+plating*.67);
    deckHit=vec2(-dist*ray.z,hull);
    vec3 col = mix(sky,plating,hull);
    vec3 lamp = normalize(vec3(0.,-8.31,-68.8)-cameraPosition);
    vec2 d = (ray.xy-lamp.xy)*vec2(.74,1.);
    float pulse = .84+.16*sin(t*2.2);
    return col + vec3(.5,.83,1.)*pulse*(1.35*exp(-length(d)*310.)+.19*exp(-length(d)*79.));
  }

  vec3 glazing(vec3 ray) {
    vec3 N = normalize(normalGlass);
    vec3 R = reflect(ray,N);
    // Project the reflected ray onto the actual room dimensions to avoid
    // reflections sliding with the eye as it passes across the curved pane.
    float h = dot(world.xz,R.xz), k = max(.001,dot(R.xz,R.xz));
    float wall = (-h + sqrt(max(0., h*h-k*(dot(world.xz,world.xz)-37.))))/k;
    float cap = (R.y>0.?3.29-world.y:-world.y)/(R.y+.00001);
    vec3 dir = world + R*max(.1,min(wall,cap)) - vec3(0.,1.481,0.);
    dir.x *= -1.;
    vec3 reflections = textureLod(cabin,dir,1.2).rgb;
    vec3 secondary = textureLod(cabin,dir+vec3(.036,-.065,0.),2.25).rgb;
    float edge = min(vUv.y, min(1.-vUv.y, min(vUv.x,1.-vUv.x)*2.98));
    float fr = pow(max(0.,1.-abs(dot(ray,N))),3.);
    float coat = .073+.34*fr+.079*exp(-edge*12.);
    return (reflections+.3*secondary)*vec3(.75,.89,1.)*coat+
      vec3(.11,.31,.39)*exp(-max(0.,edge-.018)*70.);
  }

  void main() {
    vec3 ray = normalize(world - cameraPosition);
    vec2 local = vec2(atan(ray.x,-ray.z),asin(ray.y));
    // Project each ray onto the ship's travel plane. A lateral step changes
    // which part of the glass intersects the axis, even at arm's length.
    vec2 along = vec2(dot(ray,rightAxis),dot(ray,upAxis));
    vec2 fieldPoint = 1.29*along/max(.46,dot(forward,ray));
    vec2 centerAngles=vec2(atan(forward.x,-forward.z),asin(forward.y));
    vec2 fromBow = turn(attitude.z)*(local-centerAngles);
    vec2 angle = centerAngles + fromBow*(1.+.46*approach.y)
                 + attitude.xy + vec2(heading,.079*abs(heading))-courseView.xy;
    float px=clamp(length(dFdx(fieldPoint)),.00012,.009);
    starAxis=mat2(.89,-.456,.456,.89)*fromBow;
    stretching=calm>.5?0.:smoothstep(.28,1.58,driveTime)*(1.-smoothstep(1.6,2.35,driveTime))*flight.y;
    stretching+=.96*approach.x;
    vec2 p = angle * 3.48;
    float radius = 1.82;
    vec2 center = vec2(.511, .106 + .014*sin(t*.037) - radius);
    vec2 offset = (p - center)/radius;
    float altitude = length(offset) - 1.;
    vec2 sun = center + (radius+.014) * vec2(-.443, .89652);
    vec3 n = vec3(offset, sqrt(max(0., 1.-dot(offset, offset))));
    vec3 direction = normalize(vec3(-.95,.54,-.55));
    float daylight = smoothstep(-.16,.58,dot(n, direction));

    vec3 color=vec3(0.);
    // Below the steepest possible rim, the opaque bow replaces the sky.
    if(ray.y > -.27 && flight.x<1.) {
      if(destination>.5) {
        color=newSystem(angle+distortSky(ray));
        if(courseView.z>.5) color=cloudBank(angle,color);
      }
      else {
        if (altitude < 0.) color = earth(n, daylight);
        else {
          vec2 skyUv = angle * vec2(.92, 2.34) + vec2(.505,.61) + vec2(.014*sin(t*.057), .011*cos(t*.048));
          vec2 margin = abs(skyUv-.5);
          float band = 1.-smoothstep(.38,.50,max(margin.x, margin.y));
          vec3 dust = texture2D(stars,skyUv).rgb;
          // Outside the central dust lane retain only bright point stars.
          color = mix(vec3(.023,.041,.085)+
            max(dust-textureLod(stars,skyUv,3.8).rgb-.082,vec3(0.))*.68,dust,band);
          color = color*.79+starlight(angle)*.77;
          color = luna((angle-vec2(.364,.067))/.023, normalize(vec3(-.89,.235,-.37)),color);
        }

        float outer = max(altitude, 0.);
        float inner = max(-altitude, 0.);
        float solar = .26 + .74*daylight;
        color += vec3(.051, .145, .33) * exp(-outer*21.-inner*24.) * solar;
        color += vec3(.061, .362, .87) * exp(-outer*135.-inner*169.) * solar;
        color += vec3(.58, .87, 1.) * exp(-abs(altitude)*516.) * solar;
      }
    }
    // The sky and hull use display values upstream of the shared EOTF.
    // Map linear field radiance once, before the hull and glazing occlude it.
    float weight=flight.y*smoothstep(.35,1.17,driveTime)*(1.-smoothstep(.08,.43,driveTime-exitTime));
    if(weight>0. && ray.y>-.27){
      vec3 radiance;
      if(calm>.5){
        radiance=slip(fieldPoint,.78+.042*driveTime);
        weight=flight.x;
      }else{
        vec3 linear=sRGBTransferEOTF(vec4(clamp(color,0.,1.),1.)).rgb;
        vec3 orbit=-log(max(vec3(.0001),1.-linear))/1.42;
        radiance=driveField(fieldPoint,driveTime,px,orbit);
      }
      vec3 mapped=1.-exp(-max(vec3(0.),radiance)*1.42);
      color=mix(color,sRGBTransferOETF(vec4(mapped,1.)).rgb,weight);
    }
    // Close particles coast past the glass faster than distant bodies.
    // Use the integral of the same speed, never frame increments.
    if(approach.x>0. && ray.y>-.27 && flight.x<1.) {
      float speed=approach.x;
      vec3 tracks=stellar(fieldPoint,7.1-1.13*approach.y,1.14*speed,.52,px);
      color+=vec3(.65,.81,1.)*(1.-exp(-tracks))*.67*speed*(1.-flight.x);
    }
    vec2 deckHit;
    color = saucer(color,ray,deckHit);
    // The external scene already fills the opening during decompression.
    // Keep the last offscreen battle texture out of the remaining shards.
    if(rupture.w<=0.)color = battleView(color,ray,deckHit);
    if(destination<.5 && flight.x<1.) color += sunrise(p - sun, altitude)*(1.-flight.x);
    vec3 coated = color*vec3(.956,.987,1.) + glazing(ray);
    color = rupture.z>0. ? fracturedGlass(color,coated,world.xy) : coated;
    // Convert the shaded glass to the linear post-process target.
    gl_FragColor = sRGBTransferEOTF(vec4(clamp(color, 0., 1.),1.));
    #include <colorspace_fragment>
  }
`

// Four independent bytes per texel, sampled as linear noise at all scales.
function makeGrain() {
  let state = 348721
  const bytes = new Uint8Array(256 * 256 * 4)
  for (let i = 0; i < bytes.length; i++) {
    state ^= state << 13
    state ^= state >>> 17
    state ^= state << 5
    bytes[i] = state >>> 24
  }
  const texture = new THREE.DataTexture(bytes, 256, 256, THREE.RGBAFormat, THREE.UnsignedByteType)
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping
  texture.minFilter = THREE.LinearMipmapLinearFilter
  texture.magFilter = THREE.LinearFilter
  texture.generateMipmaps = true
  texture.needsUpdate = true
  return texture
}
export function makeSpace(width, height) {
  const loader = new THREE.TextureLoader()
  const map = (url) => {
    const texture = loader.load(url)
    texture.wrapS = texture.wrapT = THREE.RepeatWrapping
    texture.anisotropy = 4
    return { value: texture }
  }
  const bow = map('./space/drydock.webp')
  bow.value.wrapS = bow.value.wrapT = THREE.ClampToEdgeWrapping
  bow.value.anisotropy = 8
  const material = new THREE.ShaderMaterial({
    uniforms: {
      ...combatUniforms,
      bow,
      flight,
      heading,
      attitude,
      approach,
      driveTime,
      exitTime,
      driveAxis: { value: driveAxis },
      courseView,
      uGrain: { value: makeGrain() },
      destination,
      calm,
      spill,
      stars: map('./space/galaxy.webp'),
      milkyWay: map('./space/4k_stars_milky_way.webp'),
      moon: map('./space/moon.webp'),
      surface: map('./space/4k_earth_daymap.webp'),
      night: map('./space/4k_earth_nightmap.webp'),
      clouds: map('./space/4k_earth_clouds.webp'),
      t: time,
      flares: optics,
      cabin: { value: null },
    },
    vertexShader,
    fragmentShader,
    toneMapped: false,
  })
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(width, height), material)
  // Let closer opaque surfaces write depth before shading the sky.
  mesh.renderOrder = 5
  mesh.name = 'Forward observation glass'
  return mesh
}

const tint = [
  [0, 0, 0],
  [0.14, 0.065, 0.019],
  [0, 0.108, 0.121],
  [0.19, 0.046, 0.01],
  [0.18, 0.085, 0.034],
  [0.091, 0.052, 0.17],
  [0.018, 0.117, 0.173],
  [0.17, 0.042, 0.017],
]
export function updateSpace(
  timeSeconds,
  flaresEnabled = true,
  state = { system: 0 },
  sky = null,
  view = null,
) {
  const { system, field = 0, visibility = 0, light = 0, charge = 0, reduced = false } = state
  courseView.value.set(view?.yaw || 0, view?.pitch || 0, view?.cloud || 0)
  heading.value = state.heading || 0
  if (sky) attitude.value.copy(sky)
  else attitude.value.setScalar(0)
  approach.value.set(state.approach?.speed || 0, state.approach?.distance || 0)
  driveTime.value = state.driveTime ?? -1
  exitTime.value = 6.82 + (state.extra || 0)
  destination.value = system
  calm.value = Number(reduced)
  flight.value.set(field, visibility, light, charge)
  spill.value.fromArray(tint[system]).multiplyScalar((1 - field) * Math.exp(-Math.abs(heading.value)))
  const swell = reduced
    ? 0
    : 0.077 * Math.sin((driveTime.value - 2.36) * 1.89) + 0.039 * Math.sin((driveTime.value - 2.36) * 7.31)
  const blue =
    ((0.38 + swell) * field + 0.064 * charge + 0.1 * Math.max(0, state.stretch || 0) + 1.68 * light) *
    (reduced ? 0.51 : 1)
  spill.value.x += blue * 0.54
  spill.value.y += blue * 0.85
  spill.value.z += blue
  optics.value = flaresEnabled ? 1 : 0
  time.value = timeSeconds
}
