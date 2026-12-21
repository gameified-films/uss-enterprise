import { spill } from './space.js'
import { breaker, damageLights, puncture, scorched } from './combat/response.js'
import { alertLamps } from './combat/exterior.js'
import * as T from 'three'

// Project the glove onto the actual chair, desk or rail, including its
// curved lip and lit controls. The transform is only active for the grab.
const contact = { value: new T.Matrix4() }
const gripping = { value: false }
export function gripShadow(hand) {
  gripping.value = !!hand
  if (hand) {
    hand.updateMatrix()
    contact.value.copy(hand.matrix).invert()
  }
}
const handShadow = /* glsl */ `
  uniform mat4 contact;
  uniform bool gripping;
  float visibilityUnderHand(vec3 world) {
    vec3 p=(contact*vec4(world,1.)).xyz;
    if(abs(p.x)>.14 || abs(p.y)>.12 || abs(p.z)>.34)return 1.;
    float lift=smoothstep(.006,.09,-p.y);
    vec2 palm=(p.xz-vec2(0.,.043))/vec2(.062,.086);
    float under=dot(palm,palm);
    vec2 arm=(p.xz-vec2(0.,.129))/vec2(.057,.09);
    under=min(under,dot(arm,arm)+.26);
    float penumbra=1.+lift;
    return 1.-(1.-lift)*(.53*(1.-smoothstep(.3,1.1*penumbra,under))+.25*exp(-under*.85));
  }
`

// Glossy surfaces sample six rendered views of this bridge, projected back
// onto a cylindrical room. The camera can move without re-rendering mirrors.
const vertexShader = /* glsl */ `
  varying vec3 vP, vN, paint;
  varying vec2 texUV;
  void main(){
    vP = (modelMatrix*vec4(position,1.)).xyz;
    vN = normalize(normalMatrix*normal)*mat3(viewMatrix);
    texUV=uv;
    #ifdef USE_COLOR
      paint=color.rgb;
    #else
      paint=vec3(1.);
    #endif
    gl_Position=projectionMatrix*viewMatrix*vec4(vP,1.);
  }
`
const fragmentShader = /* glsl */ `
  varying vec3 vP, vN, paint;
  varying vec2 texUV;
  uniform samplerCube probe;
  uniform float span, alertLamps;
  ${scorched}
  ${handShadow}
  uniform sampler2D tex;
  uniform vec3 albedo, emit, spill, breaker;
  uniform float rough, metalFactor, alpha, floorType;
  uniform int mapped;
  float saturate01(float x){return clamp(x,0.,1.);}
  float sq(float x){return x*x;}
  vec3 fromProbe(vec3 D,float blur) {
    // Distance to the nearer intersection with either the canopy or outer hull.
    vec3 origin=vP/vec3(span,1.,span);
    D.xz/=span;
    float h=dot(origin.xz,D.xz);
    float k=max(dot(D.xz,D.xz),.001);
    float cyl=(-h+sqrt(max(0.,h*h-k*(dot(origin.xz,origin.xz)-36.2))))/k;
    float cap=(D.y>0.?3.26-vP.y:-vP.y)/(D.y+.0001);
    float d=max(.08,min(cyl,cap));
    vec3 proj=origin-vec3(0.,1.481,0.)+D*d;
    vec3 c=textureLod(probe,proj*vec3(-1.,1.,1.),blur).rgb;
    // Restore highlight energy lost in the low dynamic range capture.
    return c*(.58+1.1*c*c);
  }
  void main(){
    vec3 P=vP/vec3(span,1.,span);
    vec3 N=normalize(vN)*(gl_FrontFacing?1.:-1.);
    vec3 eye=normalize(cameraPosition-vP);
    vec3 base=albedo*paint;
    #ifdef PACKED_FINISH
      float roughness=texUV.x, metallic=texUV.y;
    #else
      float roughness=rough, metallic=metalFactor;
    #endif
    #ifndef PACKED_FINISH
    if(mapped==1)base*=texture2D(tex,texUV).rgb;
    if(mapped==2){
      vec3 grain=texture2D(tex,texUV).rgb;
      base*=.46+grain.r*.72;
      N=normalize(N+vec3(grain.r-.715,0.,grain.g-.828)*.23);
    }
    if(floorType>.5){
      vec3 grain=texture2D(tex,P.xz*.52).rgb;
      N=normalize(N+vec3((grain.r-.188)*.37,0.,(grain.b-.021)*.93));
      base=vec3(.112,.020,.016)*(.61+2.1*grain.r);
    }
    #endif
    float radius=length(P.xz);
    float nearDeck=mix(0.,.32,smoothstep(3.54,4.2,radius));
    float nV=saturate01(dot(N,eye));
    float grazing=1.-nV;
    float fresnel=grazing*grazing*grazing*grazing;
    float facingUp=N.y*.5+.5;
    vec3 R=reflect(-eye,N);
    vec3 env=fromProbe(R,.42+roughness*8.4);
    vec3 key=normalize(vec3(-3.2,5.1,1.5)-P);
    vec3 fill=normalize(vec3(2.8,4.6,-3.)-P);
    vec3 center=vec3(0.,3.1,.15)-P;
    vec3 windowLight=vec3(-.45,1.89,-4.866)-P;
    float NdotKey=saturate01(dot(N,key));
    float NdotFill=saturate01(dot(N,fill));
    float underCove=1./(1.+sq(radius-2.99)*1.36);
    float ceiling=smoothstep(2.895,3.39,P.y);
    vec3 diffuse=mix(vec3(.18,.142,.147),vec3(.37,.425,.49),facingUp);
    diffuse+=vec3(.59,.517,.45)*NdotKey+vec3(.26,.386,.558)*NdotFill;
    diffuse+=vec3(.18,.26,.42)*saturate01(dot(N,normalize(windowLight)))/(1.+dot(windowLight,windowLight)*.108);
    diffuse+=vec3(.22,.48,.56)*saturate01(dot(N,normalize(center)))/(1.+dot(center,center)*.44);
    diffuse+=vec3(.24,.32,.39)*underCove*(facingUp+ceiling*.86);
    diffuse+=vec3(.27,.27,.28)*ceiling;
    // Reflected light off the under-lit captain's platform.
    vec2 tileDist=max(abs(P.xz-vec2(0.,1.056))-vec2(1.67,.676),0.);
    float tile=1./(1.+2.4*dot(tileDist,tileDist)+3.8*sq(P.y-.48));
    diffuse+=vec3(.49,.63,.72)*tile*(1.1-facingUp);
    float occlusion= .58+.42*smoothstep(-.09,.93,P.y-nearDeck);
    occlusion=mix(occlusion,1.,smoothstep(.68,.99,N.y));
    occlusion*=1.-.24*smoothstep(4.67,6.,radius)*(1.-smoothstep(.92,2.,P.y));
    float k=1.-roughness;
    float width=8.+k*k*k*184.;
    vec3 spec=vec3(1.,.89,.74)*pow(saturate01(dot(key,R)),width)
             +vec3(.62,.83,1.)*pow(saturate01(dot(fill,R)),width)
             +vec3(.18,.76,.97)*pow(saturate01(dot(normalize(center),R)),width*.58);
    vec3 coating=mix(vec3(.044),base,metallic);
    vec3 reflection=mix(coating,vec3(.81),fresnel*(.74-.34*roughness));
    vec3 color=base*diffuse*(1.-.91*metallic);
    color+=reflection*(env+spec*(.59+k*1.1));
    float zone=1.-smoothstep(3.48,5.08,radius);
    float upright=1.-smoothstep(.7,1.,abs(N.y));
    float nearby=1.-smoothstep(.0,1.7,abs(P.y-1.8));
    // Bounce from blue wall monitors along the sides of glossy cabinets.
    color+=vec3(.004,.015,.042)*(1.-zone)*nearby*upright*(.27+.7*roughness);
    color=color*occlusion+emit;
    #ifndef PACKED_FINISH
    if(floorType>.5){
      color=base*(.72+.28*diffuse)+env*(.029+.235*pow(grazing,2.1))+spec*.081;
      color*=1.-.44*smoothstep(3.99,5.9,radius);
    }
    #endif
    if(alertLamps>0.){
      // Red running lights trace the recessed cove and the outer posts.
      float cove=.75*underCove+.45*ceiling;
      float edge=smoothstep(4.65,5.93,radius);
      float stripe=1./(1.+sq(P.y-2.92)*47.);
      float red=cove*(.22+.44*facingUp)+edge*(.14+stripe*.58);
      float redReflection=pow(saturate01(dot(normalize(center),R)),6.)+.46*fresnel;
      color*=1.-alertLamps*vec3(.24,.43,.47);
      color*=1.-breaker.z*.58;
      float sideWash=clamp(.75+.077*P.x*breaker.x,.36,1.28);
      color+=breaker.y*sideWash*(.44*base+.063)*vec3(1.,.92,.78);
      color+=alertLamps*vec3(.78,.053,.016)*(base*(red+.14)+.41*redReflection);
    }
    if(dot(spill,spill)>0.00001){
      vec3 toward=normalize(windowLight);
      float reflected=pow(saturate01(dot(R,toward)),7.);
      float wash=.08+.62*saturate01(dot(N,toward))+.22*facingUp;
      color+=spill*(base*wash+.42*reflected+.081*fresnel)/(1.+.018*dot(windowLight,windowLight));
    }
    if(faults>0)color=damagedFinish(color,vP);
    if(gripping)color*=visibilityUnderHand(vP);
    gl_FragColor=vec4(color,alpha);
    #include <colorspace_fragment>
  }
`

let probe, white
// Deck tiles, light strips and the ceiling diffuser are self-lit. Let
// their circuits darken with the blast and leave soot on the glass.
function damageLamp(shader) {
  Object.assign(shader.uniforms, { contact, gripping })
  shader.uniforms.consoleHit = damageLights.consoleHit
  shader.uniforms.consoleGlow = damageLights.consoleGlow
  shader.vertexShader =
    'varying vec3 lampPoint;\n' +
    shader.vertexShader.replace(
      '#include <worldpos_vertex>',
      '#include <worldpos_vertex>\n lampPoint = (modelMatrix * vec4(transformed,1.)).xyz;',
    )
  shader.fragmentShader =
    'varying vec3 lampPoint;\n' +
    puncture +
    handShadow +
    shader.fragmentShader.replace(
      '#include <opaque_fragment>',
      `if(consoleHit.w>=0.){
        float dim=smoothstep(.067,.48,consoleHit.w);
        outgoingLight*=mix(vec3(1.),vec3(.27,.16,.116),dim);
        outgoingLight=tornConsole(outgoingLight,lampPoint);
      }
      if(gripping)outgoingLight*=visibilityUnderHand(lampPoint);
      #include <opaque_fragment>`,
    )
}

export function applyFinishes(root, size = 1) {
  probe ??= new T.CubeTextureLoader().load([
    './optics/rt.webp',
    './optics/lt.webp',
    './optics/up.webp',
    './optics/dn.webp',
    './optics/bk.webp',
    './optics/ft.webp',
  ])
  probe.colorSpace = T.SRGBColorSpace
  white ??= new T.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1)
  white.needsUpdate = true
  const cache = new Map()
  root.traverse((o) => {
    if (o.material?.uniforms?.cabin) o.material.uniforms.cabin.value = probe
    if (!o.isMesh) return
    const m = o.material
    if (
      m.isMeshBasicMaterial &&
      !m.transparent &&
      m.onBeforeCompile === T.Material.prototype.onBeforeCompile
    ) {
      if (!cache.has(m)) {
        const fixture = m.clone()
        fixture.onBeforeCompile = damageLamp
        cache.set(m, fixture)
      }
      o.material = cache.get(m)
      return
    }
    if (!m.isMeshStandardMaterial) return
    if (!cache.has(m)) {
      const shader = new T.ShaderMaterial({
        uniforms: {
          spill,
          alertLamps,
          ...damageLights,
          contact,
          gripping,
          breaker,
          probe: { value: probe },
          span: { value: size },
          tex: { value: m.map || m.bumpMap || white },
          mapped: { value: m.map ? 1 : m.bumpMap ? 2 : 0 },
          floorType: { value: m.name === 'Deck surface' ? 1 : 0 },
          albedo: { value: m.color },
          emit: { value: m.emissive },
          metalFactor: { value: m.metalness },
          rough: { value: m.roughness },
          alpha: { value: m.opacity },
        },
        defines: m.userData.packed ? { PACKED_FINISH: 1 } : {},
        vertexShader,
        fragmentShader,
        vertexColors: m.vertexColors,
        transparent: m.transparent,
        side: m.side,
        blending: m.blending,
        depthWrite: m.depthWrite,
        depthTest: m.depthTest,
        forceSinglePass: true,
      })
      cache.set(m, shader)
    }
    o.material = cache.get(m)
  })
}
