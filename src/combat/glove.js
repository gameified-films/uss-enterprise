import * as T from 'three'
import { damageLights } from './response.js'

// The cross-section coordinates stay stitched to the glove when the
// fingers bend. Each piece uses its own lengthwise pattern.
export const leather = 0,
  back = 1,
  digit = 2,
  guard = 3,
  strap = 4,
  cuff = 5

export function gloveMaterial() {
  return new T.ShaderMaterial({
    vertexColors: true,
    uniforms: {
      consoleHit: damageLights.consoleHit,
      consoleGlow: damageLights.consoleGlow,
    },
    vertexShader: /* glsl */ `
      varying vec3 N, V, dye;
      attribute vec4 tailor;
      varying vec4 cloth;
      varying float contactHeight;
      void main(){
        vec4 p = modelMatrix * vec4(position, 1.);
        N = mat3(modelMatrix) * normal;
        V = cameraPosition - p.xyz;
        dye = color;
        cloth = tailor;
        contactHeight = position.y;
        gl_Position = projectionMatrix * viewMatrix * p;
      }`,
    fragmentShader: /* glsl */ `
      varying vec3 N, V, dye;
      varying vec4 cloth;
      varying float contactHeight;
      uniform vec4 consoleHit;
      uniform float consoleGlow;
      float line(float d, float r){
        float aa=max(.002,.55*fwidth(d));
        return 1.-smoothstep(r-aa,r+aa,abs(d));
      }
      float grain(vec2 cell){
        vec3 h = fract(cell.xyx*vec3(.1031,.1030,.0973));
        h += dot(h,h.yzx+33.33);
        return fract((h.x+h.y)*h.z);
      }
      void main(){
        vec3 n=normalize(N), v=normalize(V);
        vec3 r=reflect(-v,n);
        float edge=pow(1.-clamp(dot(n,v),0.,1.),3.);
        float u=abs(cloth.x), top=smoothstep(.02,.4,cloth.y), t=cloth.z;
        int piece=int(cloth.w+.5);
        float metal=smoothstep(.23,.51,dye.r);
        vec3 base=dye;
        float spec=.74;
        float ao=.55+.45*smoothstep(-.014,.043,contactHeight);
        float seam=0., thread=0., foil=0.;
        // Keep detail sharp at the wrist, then prefilter it as the hand recedes.
        vec2 uv=vec2(cloth.x+.28*cloth.y,t);
        vec2 repeatUV=uv*vec2(56.,118.);
        if(piece==${digit} || piece==${guard})repeatUV.x*=.29;
        if(piece==${cuff})repeatUV*=vec2(1.2,3.);
        vec2 weave=vec2(repeatUV.x+repeatUV.y,repeatUV.y-repeatUV.x)*2.8;
        vec2 twill=cos(weave)*(1.-smoothstep(vec2(1.4),vec2(3.2),fwidth(weave)));
        float graininess=(grain(floor(repeatUV))-.5)*(1.-smoothstep(.9,2.,length(fwidth(repeatUV))));
        if(piece==${back}){
          // Bevelled side rails, two rows of lock stitching, gold insignia.
          vec2 p=vec2(u,t-.5);
          float border=max(u-.74,abs(p.y)*1.44-.405+u*.085);
          seam=top*line(border,.068);
          thread=seam*line(border,.018)*smoothstep(-.33,.37,cos(67.*u+106.*t));
          float inset=1.-smoothstep(.46,.54,u+abs(p.y)*.38);
          base*=1.-top*(.52*inset+.4*line(u-.56,.027));
          foil=top*line(p.y+.062-.33*u,.021)*(1.-smoothstep(.32,.38,u));
          foil+=.6*top*line(p.y+.161-.33*u,.013)*(1.-smoothstep(.23,.27,u));
          spec=.9;
        }else if(piece==${digit}){
          // Flexible leather bellows on the joints and double welt down the sides.
          float flex=max(line(t-.25,.079),line(t-.54,.079));
          float folds=cos(t*142.)*(1.-smoothstep(1.4,3.2,fwidth(t)*142.));
          base*=1.+flex*(.26*folds-.27);
          ao*=1.-.38*smoothstep(.62,.99,u);
          seam=line(cloth.y-.34,.103);
          thread=line(cloth.y-.34,.033)*smoothstep(-.44,.21,cos(t*156.));
        }else if(piece==${guard}){
          float ribs=line(abs(t-.30)-.077,.022);
          seam=max(line(u-.72,.047),ribs)*top;
          base*=1.-.34*line(u-.5,.065)*top;
          spec=1.15;
        }else if(piece==${strap}){
          float rim=max(u-.8,abs(t-.5)*1.35-.37);
          seam=top*line(rim,.076);
          thread=seam*line(rim,.023)*smoothstep(-.49,.24,cos(65.*u+66.*t));
          float latch=top*(1.-smoothstep(.0,.052,max(u-.45,abs(t-.5)-.195)));
          float slots=line(abs(u-.23)-.088,.032);
          base=mix(base,vec3(.13,.18,.216)*(1.-.86*slots),latch);
          foil=latch*line(u,.048);
          spec=1.1;
        }else if(piece==${cuff}){
          // Embroidered rank bands catch light across the diagonal braid.
          base*=1.+metal*dot(twill,vec2(.16,.12));
          spec=.54+metal*.61;
          seam=line(u-.59,.018)*top*(1.-metal);
          ao=mix(ao,1.,.76);
        }
        base*=1.-.72*seam;
        base+=vec3(.18,.218,.236)*thread;
        base=mix(base,vec3(.62,.342,.086),foil);
        metal=max(metal,foil);
        vec3 key=normalize(vec3(-.29,.86,-.38));
        float sky=.5+.5*dot(n,key);
        float strip=pow(max(0.,1.-abs(r.y-.72)),15.)*.091;
        float sheen=.138*pow(max(0.,dot(r,key)),17.)+.08*edge+strip;
        vec3 cool=vec3(.59,.79,1.)*sheen;
        vec3 hot=normalize(consoleHit.xyz-cameraPosition+V);
        float rim=max(0.,dot(n,hot));
        vec3 bounce=vec3(1.,.23,.046)*(.14+consoleGlow*1.21)
                   *(.078*rim+.3*edge*rim+.25*pow(max(0.,dot(r,hot)),8.)+base*rim);
        vec3 col=base*(.27+.94*sky*sky+.35*metal)+bounce;
        col+=spec*(1.-.75*seam)*mix(cool,vec3(1.,.62,.29)*sheen,metal);
        col*=ao*(1.+.33*graininess+dot(twill,vec2(.072,.058)));
        gl_FragColor=vec4(col,1.);
        #include <colorspace_fragment>
      }`,
  })
}
