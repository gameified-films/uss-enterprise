import * as T from 'three'
import { faultOrigin, impactPoint, incomingPoint, maxFaults, socket } from './encounter.js'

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
  faults: { value: 0 },
  feeds: { value: Array.from({ length: maxFaults }, () => new T.Vector4()) },
}
export const scorched = /* glsl */ `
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
    return color;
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
  damageLights.blackout.value = f ? Math.min(0.45, 0.12 + f.strikes * 0.047) + 0.55 * (1 - f.pressure) : 0
  if (!s) return
  const dim = reduced ? 0.22 : 1
  for (const [i, f] of s.faults.entries()) {
    const p = faultOrigin(f),
      a = s.time - f.born
    const flash = 3.7 * Math.exp(-a * 8) + 1.13 * Math.exp(-Math.abs(a - 0.61) * 13)
    damageLights.feeds.value[i].set(p.x, p.y, p.z, flash * dim)
  }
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
