import * as T from 'three'
import { scale } from './surface.js'

// Place the light sources on the front face of each tilted collector.
// They write no depth and are occluded by the same hull as the walker.
// A peripheral source has a smaller, shorter streak.
export function runningLights(ship, lamps, uniforms, reduced) {
  const geometry = new T.PlaneGeometry(1, 1)
  function glow(source, diameter, power, blink, engine) {
    const material = new T.ShaderMaterial({
      uniforms: {
        t: uniforms.t,
        flares: uniforms.flares,
        glowColor: { value: source.color },
        diameter: { value: diameter },
        power: { value: power },
        mode: { value: blink },
        collector: { value: engine },
        motion: { value: reduced ? 0 : 1 },
      },
      blending: T.AdditiveBlending,
      depthWrite: false,
      transparent: true,
      vertexShader: `
        uniform float diameter;
        uniform bool collector;
        varying vec2 local;
        varying float pass;
        void main(){
          vec4 origin=modelViewMatrix*vec4(0.,0.,0.,1.);
          vec2 centre=origin.xy/max(0.0001,-origin.z);
          float d=length(origin.xyz);
          pass=1.-smoothstep(.27,1.06,length(centre))*.73;
          if(collector)pass*=smoothstep(.04,.79,normalize(cameraPosition-(modelMatrix*vec4(0.,0.,0.,1.)).xyz).z*-1.);
          else pass*=smoothstep(.65,4.,d);
          vec2 q=position.xy*vec2(collector?2.14:1.5,1.);
          local=q*2.;
          origin.xy+=q*diameter;
          gl_Position=projectionMatrix*origin;
        }`,
      fragmentShader: `
        varying vec2 local;
        varying float pass;
        uniform bool collector;
        uniform vec3 glowColor;
        uniform float t,motion,mode,flares,power;
        void main(){
          float d=length(local);
          vec2 p=abs(local);
          float a=atan(local.y,local.x);
          float cycle=1.;
          if(mode>0.)cycle=.14+.86*pow(max(.0,cos((t*2.4+mode*.28)*motion)),22.);
          if(collector)cycle=.94+.044*sin(t*1.78*motion)+.016*sin(t*4.87*motion);
          float halo=(exp(-3.5*d)*.23+exp(-25.*d)*.58)*(1.-smoothstep(.44,.99,d));
          float streak=exp(-p.x*1.86)*(exp(-p.y*218.)*.23+exp(-p.y*43.)*.072);
          float ray=pow(abs(cos(a*8.)),8.)*exp(-13.*d)*.25;
          float flare=(streak+ray)*pass*flares;
          vec3 col=(glowColor+vec3(.05,.08,.1))*(halo+flare);
          col+=vec3(.95,.998,1.)*exp(-89.*d)*flares;
          gl_FragColor=vec4(col*power*pass*cycle,1.);
          #include <colorspace_fragment>
        }`,
    })
    const lamp = new T.Mesh(geometry, material)
    lamp.position.copy(source.pos)
    lamp.renderOrder = 60
    lamp.frustumCulled = false
    ship.add(lamp)
  }
  for (const side of [-1, 1]) {
    const centre = new T.Vector3(12.773 * side, 4.345, 32.539)
    centre.add(new T.Vector3(0, 0, -3.31).applyAxisAngle(new T.Vector3(1, 0, 0), -0.266))
    glow({ pos: centre, color: new T.Color(0.08, 0.49, 1) }, 22.8, 1.34, 0, true)
  }
  for (const lamp of lamps) {
    if (lamp.pos.y < 1 || Math.abs(lamp.pos.z * scale) > 70) continue
    lamp.pos.y += 0.063
    glow(lamp, lamp.blink ? 2.8 : 1.76, lamp.power * 0.93, lamp.blink, false)
  }
}
