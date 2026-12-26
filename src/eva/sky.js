import * as T from 'three'
import { celestial } from '../celestial.js'
import { voyage } from '../voyage.js'
import { solar } from '../solar.js'

// Use the same orbit, phase, weather, star charts, roll and bearing as
// the windshield. Blend off-axis into a continuous spherical star field.
export const environment = /* glsl */ `
      uniform sampler2D surface,night,clouds,stars,uGrain;
      uniform float t,flares;
      uniform vec3 courseView,attitude;
      const float PI=3.14159265;
      mat2 turn(float a){float c=cos(a),s=sin(a);return mat2(c,s,-s,c);}
      vec4 fog(vec2 p){return texture(uGrain,(p+.5)/256.);}
      #define BRIDGE_TRANSIT
      ${celestial}
      ${voyage}
      ${solar}
      vec3 sol(vec2 angle) {
        vec2 p=angle*3.48;
        const float radius=1.82;
        vec2 center=vec2(.511,.106+.014*sin(t*.037)-radius);
        vec2 offset=(p-center)/radius;
        float altitude=length(offset)-1.;
        vec2 sun=center+(radius+.014)*vec2(-.443,.89652);
        vec3 n=vec3(offset,sqrt(max(0.,1.-dot(offset,offset))));
        float day=smoothstep(-.16,.58,dot(n,normalize(vec3(-.95,.54,-.55))));
        vec3 c;
        if(altitude<0.) c=earth(n,day);
        else {
          vec2 uv=angle*vec2(.92,2.34)+vec2(.505,.61)+vec2(.014*sin(t*.057),.011*cos(t*.048));
          vec2 margin=abs(uv-.5);
          float band=1.-smoothstep(.38,.50,max(margin.x,margin.y));
          vec3 dust=texture2D(stars,uv).rgb;
          // Never carry even the high-frequency component of a clamped
          // chart off its edges. The spherical stars continue all around.
          c=mix(vec3(.023,.041,.085),dust,band);
          c=c*.79+starlight(angle)*.77;
          c=luna((angle-vec2(.364,.067))/.023,normalize(vec3(-.89,.235,-.37)),c);
        }
        float outer=max(altitude,0.),inner=max(-altitude,0.);
        float solarLight=.26+.74*day;
        c+=vec3(.051,.145,.33)*exp(-outer*21.-inner*24.)*solarLight;
        c+=vec3(.061,.362,.87)*exp(-outer*135.-inner*169.)*solarLight;
        c+=vec3(.58,.87,1.)*exp(-abs(altitude)*516.)*solarLight;
        return c+sunrise(p-sun,altitude);
      }
      vec3 orbit(vec3 dir){
        stretching=0.;
        starAxis=vec2(0.);
        vec3 n=normalize(dir);
        vec2 a=turn(attitude.z)*vec2(atan(n.x,-n.z),asin(clamp(n.y,-1.,1.)))+attitude.xy-courseView.xy;
        vec3 c=vec3(0.);
        if(n.z<-.08) {
          c=destination<.5?sol(a):newSystem(a);
          if(courseView.z>.5)c=cloudBank(a,c);
        }
        if(n.z>-.49){
          vec3 d=n;
          d.xy=turn(attitude.z)*d.xy;
          d.xz=turn(attitude.x)*d.xz;
          d.yz=turn(attitude.y)*d.yz;
          vec3 w=pow(abs(d),vec3(7.));
          w/=dot(w,vec3(1.));
          vec3 stars3=pointStars(d.yz+1.23)*w.x+pointStars(d.zx-1.47)*w.y+pointStars(d.xy)*w.z;
          // Project the aft star chart by angular distance. Flattening
          // d.xy directly would stretch pinpoints into streaks abeam.
          float arc=acos(clamp(d.z,-.99,1.));
          vec2 chart=d.xy*(arc<.001?1.:arc/max(.0001,length(d.xy)));
          vec3 dust=texture2D(milkyWay,vec2(.53,.48)+turn(-.37)*chart*vec2(.21,.218)).rgb;
          float band=exp(-pow(abs(d.y-.31*d.x-.18)*3.,2.));
          vec3 back=vec3(.009,.017,.043)+stars3*1.14+dust*(.68+1.86*band);
          if(courseView.z>.5)back=cloudBank(d.xy,back);
          c=mix(back,c,smoothstep(.08,.49,-n.z));
        }
        return clamp(c,0.,1.);
      }`

export function surround(uniforms) {
  const material = new T.ShaderMaterial({
    uniforms,
    vertexShader: `
      varying vec3 dir;
      void main(){
        dir=transpose(mat3(viewMatrix))*vec3(position.x/projectionMatrix[0][0],
             position.y/projectionMatrix[1][1],-1.);
        gl_Position=vec4(position.xy,1.,1.);
      }`,
    fragmentShader: `
      varying vec3 dir;
      ${environment}
      void main(){
        vec3 c=orbit(dir);
        gl_FragColor=sRGBTransferEOTF(vec4(clamp(c,0.,1.),1.));
        #include <colorspace_fragment>
      }`,
    depthWrite: false,
  })
  const sky = new T.Mesh(new T.PlaneGeometry(2, 2), material)
  sky.renderOrder = 50
  sky.frustumCulled = false
  return sky
}
