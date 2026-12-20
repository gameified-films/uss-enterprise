import * as T from 'three'
import { ease } from '../course.js'
import { consoleDelay, ventTime } from './encounter.js'

// The flash reaches the observer after the console fails. Keep the marks
// on the eye, including while the debris group moves into the orbital pass.
export function injury(scene, reduced) {
  const strength = { value: 0 }
  const side = { value: 1 }
  const material = new T.ShaderMaterial({
    uniforms: { strength, side },
    transparent: true,
    depthTest: false,
    depthWrite: false,
    vertexShader: `
      varying vec2 coord;
      void main(){
        coord=uv;
        gl_Position=vec4(position.xy,0.,1.);
      }`,
    fragmentShader: `
      varying vec2 coord;
      uniform float strength, side;
      vec3 random3(vec2 i) {
        vec3 p=fract(i.xyx*vec3(.1031,.11369,.13787));
        p+=dot(p,p.yxz+19.19);
        return fract((p.xxy+p.yzz)*p.zyx);
      }
      float noise(vec2 p) {
        vec2 i=floor(p), f=fract(p);
        f=f*f*(3.-2.*f);
        return mix(mix(random3(i).x,random3(i+vec2(1,0)).x,f.x),
                   mix(random3(i+vec2(0,1)).x,random3(i+1.).x,f.x),f.y);
      }
      // A ragged bead and a much smaller satellite, in square pixels.
      float drops(vec2 p,float amount) {
        vec3 h=random3(floor(p));
        vec2 q=fract(p)-.22-.56*h.xy;
        q.x+=.36*(h.x-.5)*q.y;
        q.y*=.52+.78*h.y;
        float r=.012+.119*pow(h.x,3.);
        float d=min(length(q)-r,length(q-vec2(.09,-.16))-.27*r);
        return (1.-smoothstep(-.012,.017,d))*smoothstep(.62,.88,h.z*amount);
      }
      void main(){
        vec2 uv=coord;
        uv.x=.5+side*(uv.x-.5);
        vec2 border=min(uv,1.-uv);
        float distanceToRim=min(border.x,border.y);
        vec2 scale=fwidth(coord);
        if(distanceToRim>.127)discard;
        vec2 p=uv*max(scale.x,scale.y)/scale;
        float v=noise(p*17.)+.41*noise(p*54.)+.14*noise(p*193.);
        float rim=distanceToRim/(.36+v);
        float mist=1.-smoothstep(.0,.099,rim);
        float stain=1.-smoothstep(.006,.027,rim+.009*noise(98.*p));
        float spray=max(drops(p*20.,v+.29),drops(p*55.+5.,v+.32));
        float fade=1.-smoothstep(.046,.119,distanceToRim);
        float weight=clamp(.63+.31*uv.x+.32*v-.44*uv.y,.25,1.);
        float opacity=clamp(mist*.63+stain*.28+spray*.84,0.,.97);
        vec3 ink=mix(vec3(.72,.018,.012),vec3(.22,.001,.007),max(stain,spray));
        gl_FragColor=vec4(ink,opacity*fade*weight*strength);
      }`,
  })
  const mask = new T.Mesh(new T.PlaneGeometry(2, 2), material)
  mask.name = 'Peripheral injury'
  mask.layers.enable(1)
  mask.frustumCulled = false
  mask.renderOrder = 1000
  scene.add(mask)
  return (age, direction) => {
    const t = age - consoleDelay
    const rise = ease(0.027, reduced ? 0.36 : 0.135, t)
    const fade = 1 - ease(0.55, ventTime + 1.85, t)
    strength.value = rise * fade * (reduced ? 0.54 : 0.84 + 0.3 * Math.exp(-4 * Math.max(0, t - 0.15)))
    side.value = direction
    mask.visible = strength.value > 0.001
  }
}
