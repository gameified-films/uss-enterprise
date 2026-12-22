import * as T from 'three'
import {
  cabinTime,
  consoleDelay,
  crossDelay,
  faultOrigin,
  impactPoint,
  incomingPoint,
  maxFaults,
  socket,
} from './encounter.js'

// Glazing, bridge spill and recoil read the same short history.
// XYZ = local point, W = irradiance. One slot per light type keeps the
// per-fragment cost independent of particle and volley counts.
export const flashes = {
  batteryLight: { value: new T.Vector4() },
  plasmaLight: { value: new T.Vector4() },
  impactLight: { value: new T.Vector4() },
  tubeLight: { value: new T.Vector4() },
}
// Four distinct cable runs per side. Evaluate the same falloff in the
// material pass and the software renderer's depth reconstruction.
export const damageLights = {
  blackout: { value: 0 },
  consoleGlow: { value: 0 },
  consoleHit: { value: new T.Vector4(0, 0, 0, -1) },
  faults: { value: 0 },
  feeds: { value: Array.from({ length: maxFaults }, () => new T.Vector4()) },
}
// Shared by the desk housing and the animated display over it. Test in
// world space because other stations share the same display material.
export const puncture = /* glsl */ `
  uniform vec4 consoleHit;
  uniform float consoleGlow;
  float charHash(vec3 i){
    i=fract(i*vec3(.1091,.0973,.1127));
    i+=dot(i,i.zxy+31.63);
    return fract((i.x+i.y)*i.z);
  }
  float ashNoise(vec3 p){
    vec3 i=floor(p),f=fract(p);
    f=f*f*(3.-2.*f);
    return mix(
      mix(mix(charHash(i),charHash(i+vec3(1,0,0)),f.x),
          mix(charHash(i+vec3(0,1,0)),charHash(i+vec3(1,1,0)),f.x),f.y),
      mix(mix(charHash(i+vec3(0,0,1)),charHash(i+vec3(1,0,1)),f.x),
          mix(charHash(i+vec3(0,1,1)),charHash(i+1.),f.x),f.y), f.z);
  }
  vec3 tornConsole(vec3 color,vec3 p){
    if(consoleHit.w<0.)return color;
    vec3 q=p-consoleHit.xyz;
    float r2=dot(q,q);
    float age=consoleHit.w;
    float side=sign(consoleHit.x);
    vec3 flame=vec3(1.,.231,.042)*consoleGlow;
    vec3 origin=q+vec3(side*.47,-.61,-.42);
    float bounce=1./(1.+.29*dot(origin,origin));
    color+=flame*(.064+.48*color)*bounce;
    if(age<.025 || r2>46.)return color;
    // Soot follows the broad pressure front, then the ceiling jet.
    // Project the same irregular boundary on chairs, floor, lamps
    // and instrument glass in deck coordinates, without a screen decal.
    vec3 delta=q*vec3(.83,1.23,.93)+vec3(.42*side,0.,-.14);
    float depth=length(delta);
    float crown=smoothstep(2.32,3.1,p.y);
    vec3 jet=vec3(q.x+.44*side,q.y-2.44,q.z+1.1)*vec3(.92,1.31,.72);
    float range=min(depth,mix(10.,length(jet)+.57,crown));
    float wake=smoothstep(.82,1.98,p.y)*smoothstep(2.21,4.16,-q.z);
    range-=wake*2.25;
    float propagation=smoothstep(.025,.38,age);
    if(range>4.5*propagation+.25)return color;
    float grain=charHash(floor(p*226.));
    float n=.625*ashNoise(p*2.53)+.35*ashNoise(p*10.4)+.025*grain;
    float streaks=sin(21.*atan(delta.z,delta.x)+5.1*n);
    float radius=range+1.92*(n-.5)+.17*streaks;
    float soot=1.-smoothstep(1.03,3.73,radius+3.7*(1.-propagation));
    vec3 charred=vec3(.007,.004,.005)+vec3(.071,.057,.052)*pow(n,3.);
    charred+=color*(.029+.096*n)+.075*flame*bounce;
    color=mix(color,charred,clamp(soot*1.27,0.,1.));
    // Broken, glowing seams fade to blued metal along the char boundary.
    float cooled=exp(-age*1.14);
    float seam=1.-smoothstep(.002,.022,abs(n-.77+.064*streaks));
    color+=vec3(1.,.126,.008)*cooled*soot*seam*(.21+.7*grain);
    if(abs(q.y)>.34)return color;
    bool secondary=q.x*side < -1.22;
    if(secondary){
      q+=vec3(2.15*side,.022,-.075);
      age-=${crossDelay};
    }
    if(dot(q,q)>2.2 || age<0.)return color;
    vec2 uv=secondary ? q.xz*vec2(2.29,4.4) : (q.xz+vec2(.14*side,0.))*vec2(1.39,2.94);
    float theta=atan(uv.y,uv.x);
    float tears=.115*sin(theta*7.)+.063*cos(theta*18.)+.098*grain;
    float d=length(uv)+tears;
    float border=d-.87*smoothstep(0.,.09,age);
    if(border<0. && q.y+.187*q.z>-.128 )discard;
    float ash=(1.-smoothstep(.05,1.17,border+.18*grain))*smoothstep(0.,.094,age);
    color=mix(color,vec3(.009,.006,.006)+.02*grain+color*.055,ash);
    float rim=exp(-abs(border)*12.)*(.6+grain)*exp(-age*.52)*smoothstep(0.,.075,age);
    return color+vec3(1.5,.2,.009)*rim;
  }
`
export const scorched = /* glsl */ `
  ${puncture}
  uniform float blackout;
  uniform int faults;
  uniform vec4 feeds[${maxFaults}];
  vec3 damagedFinish(vec3 color,vec3 p){
    color*=1.-blackout*vec3(.88,.82,.73);
    for(int i=0;i<${maxFaults};i++){
      if(i>=faults)break;
      vec3 offset=p-feeds[i].xyz;
      vec3 local=offset*vec3(.78,1.26,1.);
      float d=dot(local,local);
      if(d>6.)continue;
      vec3 grit=fract((p.xyz+p.yzx)*vec3(35.8,44.67,29.13));
      grit+=dot(grit,grit.yzx+33.33);
      float grain=fract((grit.x+grit.y)*grit.z)-.5;
      float soot=1.-smoothstep(.008,.28,d*(1.+.51*grain+.23*sin(p.x*29.+p.y*27.+p.z*9.)));
      color=mix(color,vec3(.017,.012,.018)+color*.065,.97*soot);
      float power=feeds[i].w;
      color+=vec3(.33,.57,1.)*power*(.13+color)/(1.+3.7*d);
      color+=vec3(.42,.062,.004)*exp(-d*8.)*(.39+power)*(.84+.16*grain);
    }
    return tornConsole(color,p);
  }
`
export const breaker = { value: new T.Vector3() }
export const recoil = new T.Vector3()
export function response(s, reduced) {
  const { batteryLight, plasmaLight, impactLight, tubeLight } = flashes
  for (const light of Object.values(flashes)) light.value.w = 0
  recoil.setScalar(0)
  breaker.value.setScalar(0)
  damageLights.faults.value = s?.faults.length ?? 0
  const f = s?.failure
  const hit = damageLights.consoleHit.value
  hit.w = -1
  damageLights.consoleGlow.value = 0
  if (f?.console && (!f.outside || (!reduced && s.time - f.outside < cabinTime))) {
    hit.set(f.console.x, f.console.y, f.console.z, s.time - f.opened - consoleDelay)
    if (Math.abs(hit.w) < 1e-6) hit.w = 0
    if (hit.w >= 0)
      damageLights.consoleGlow.value =
        (reduced ? 0.32 : 1) *
        (3.92 * Math.exp(-4.7 * hit.w) +
          1.93 * Math.exp(-Math.abs(hit.w - 0.24) * 6.8) +
          0.89 * Math.exp(-1.28 * hit.w))
  }
  damageLights.blackout.value = f ? Math.min(0.45, 0.12 + f.strikes * 0.047) + 0.55 * (1 - f.pressure) : 0
  if (!s) return
  const dim = reduced ? 0.22 : 1
  for (const [i, f] of s.faults.entries()) {
    const p = faultOrigin(f),
      a = s.time - f.born
    const flash = 3.7 * Math.exp(-a * 8) + 1.13 * Math.exp(-Math.abs(a - 0.61) * 13)
    damageLights.feeds.value[i].set(p.x, p.y, p.z, flash * dim)
  }
  if (!s.phase) return
  function light(u, p, power) {
    if (u.value.w < power * dim) u.value.set(p.x, p.y, p.z, power * dim)
  }
  for (const shot of s.incoming) {
    if (!shot.origin) continue
    const u = (s.time - shot.born) / shot.duration
    const p = impactPoint(s, shot)
    const a = shot.origin
    light(plasmaLight, incomingPoint(a, p, u), u * u * (shot.heavy ? 2 : 1))
  }
  // Reflect the actual outgoing paths across the plating. The bright
  // discharge stays on its bank while the pool of light races over the rim.
  function outbound(shot, lamp, intensity) {
    const u = (s.time - shot.born) / shot.duration
    const a = shot.origin,
      b = socket(s.target, shot.local)
    const x = a.x + (b.x - a.x) * u
    const y = a.y + (b.y - a.y) * u
    const z = a.z + (b.z - a.z) * u
    light(lamp, { x, y, z }, intensity * (1 - u))
  }
  for (const shot of s.pulses) outbound(shot, batteryLight, 1.72)
  for (const shot of s.shots) outbound(shot, tubeLight, 1.91)
  const b = breaker.value
  for (const e of s.events) {
    const age = s.time - e.born
    if (age > 1.8) continue
    const k = e.kind
    if (k === 'phaser') light(batteryLight, e.point, 1.96 * Math.exp(-age * 16))
    if (k === 'torpedo') light(tubeLight, e.point, 2.13 * Math.exp(-age * 10))
    if (k === 'shield') light(tubeLight, e.point, 2.26 * Math.exp(-age * 5))
    if (k === 'miss') light(plasmaLight, e.point, 1.21 * Math.exp(-age * 11))
    const hull = k === 'breach' || k === 'defeat' || k === 'bombard'
    const shock = k === 'shield'
    const local = k === 'secondary' && !e.local
    if (!(hull || shock || local || k === 'torpedo' || k === 'victory')) continue
    const side = Math.tanh((e.point?.x || 0) * 0.124)
    const power = (hull ? 1 : shock ? (e.guarded ? 0.094 : 0.42) : local ? 0.32 : 0.19) * (e.heavy ? 1.43 : 1)
    const blow = power * Math.exp(-age * 4.9)
    const spring = blow * Math.sin(age * 21)
    const tremor = power * Math.exp(-age * 7.2) * Math.sin(age * 72)
    recoil.x += 0.035 * spring + 0.011 * tremor
    recoil.y += side * (0.026 * spring + 0.007 * tremor)
    recoil.z += side * (0.048 * spring + 0.004 * tremor)
    if (local || hull) light(impactLight, k === 'defeat' ? { x: 3, y: -4, z: -43 } : e.point, 2.94 * blow)
    if (!reduced) {
      b.x += blow * side
      b.y += power * Math.exp(-age * 15)
      // A row drops out just after the flash. Restoration and vibration
      // have different time constants, so loss of power reads separately.
      if (hull || local) {
        const t = age - 0.098
        if (t >= 0) b.z += power * Math.exp(-t * 2.95) * (0.75 + 0.25 * Math.cos(22 * t))
      }
    }
  }
  b.clampScalar(-1, 1)
  recoil.clampScalar(-0.048, 0.048)
}
