import * as T from 'three'
import { flagship } from '../../cinematic/enterprise.js'
import { shellMap, skinMap } from '../../cinematic/paint.js'
import { celestial } from '../celestial.js'
import { voyage } from '../voyage.js'
import { maxScars, ventTime } from './encounter.js'
import { bowPaint, plating } from './plating.js'
import { driftNacelle } from './nacelle.js'
import { shellHeight } from '../layout.js'
import { commandDeck } from './command-deck.js'
import { fracture } from './fracture.js'
import { bridgeSkin } from './bridge-skin.js'

// Both ships, all projectiles and the debris field occupy the same space
// used by the glass. The orbit camera renders directly to the canvas in
// the skirmish shaders' display space. Looking back through the breach,
// blend the live room into the recessed wreckage as it recedes.
export function* orbitView(renderer, scene, uniforms) {
  // Paint and upload the three maps across separate frames after disablement.
  const top = shellMap(true, 1536)
  renderer.initTexture(top)
  yield
  const body = skinMap('drive', 0.25)
  renderer.initTexture(body)
  yield
  const drive = skinMap('engine', 1 / 3)
  renderer.initTexture(drive)
  yield
  const { ship, nacelles } = flagship({ top, body, drive })
  ship.scale.setScalar(70 / 27.1)
  ship.position.y = -11.35
  const camera = new T.PerspectiveCamera(44, 1, 1.5, 4200)
  const nacelle = { value: new T.Vector3() }
  // World transform for the lights, inverse for damage attached to the
  // casing. Reset both engines from the docked poses, even on a rematch.
  const drift = new T.Matrix4(),
    rest = { value: new T.Matrix4() }
  ship.updateMatrixWorld(true)
  const toLocal = ship.matrixWorld.clone().invert()
  const { deck, pane } = commandDeck()
  deck.applyMatrix4(toLocal)
  ship.add(deck)
  pane.material = new T.ShaderMaterial({
    uniforms,
    transparent: true,
    vertexShader: `
      varying vec3 P;
      void main(){
        P=(modelMatrix*vec4(position,1.)).xyz;
        gl_Position=projectionMatrix*viewMatrix*vec4(P,1.);
      }`,
    fragmentShader: `
      varying vec3 P;
      uniform sampler2D cabinView;
      uniform vec2 cabinSize;
      uniform float cabinLight;
      #define THROUGH_BREACH
      float opacity=1.;
      vec3 bridgeView(){
        opacity=cabinLight;
        return texture2D(cabinView,gl_FragCoord.xy/cabinSize).rgb;
      }
      const float PI=3.14159265;
      ${fracture}
      void main(){
        vec3 tint=vec3(.025,.07,.118)+.046*P.y;
        vec2 glass=vec2(P.x,P.y/${shellHeight});
        float crush=exp(-6.*min(abs(glass.y-.36),abs(glass.y-3.03)));
        tint*=1.-.83*crush;
        vec3 color=fracturedGlass(tint,tint,glass);
        gl_FragColor=vec4(color,opacity);
      }`,
  })
  for (const e of nacelles) {
    e.matrixAutoUpdate = false
    e.userData.docked = e.matrixWorld.clone()
    e.traverse((o) => {
      o.userData.side = e.userData.side
    })
  }
  function moveDrive(engine, time) {
    const side = engine?.side ?? 0
    nacelle.value.set(side, engine ? time - engine.hit : 0, engine?.severed ? 1 : 0)
    driftNacelle(engine, time, drift)
    rest.value.copy(drift).invert()
    for (const e of nacelles) {
      e.matrix.copy(e.userData.docked)
      if (e.userData.side === side) e.matrix.premultiply(drift)
      e.matrix.premultiply(toLocal)
      e.matrixWorldNeedsUpdate = true
    }
    return drift
  }
  const cache = new Map()
  const grain = `
    uniform sampler2D uGrain;
    vec4 fog(vec2 p){return texture(uGrain,(p+.5)/256.);}
  `
  ship.traverse((o) => {
    if (!o.isMesh || o === pane) return
    const mat = o.material
    const side = o.userData.side ?? 0
    const key = mat.id + ':' + side
    if (!cache.has(key)) {
      const m = new T.ShaderMaterial({
        defines: mat.userData.drydock ? { BOW: 1 } : {},
        uniforms: {
          ...uniforms,
          nacelle,
          rest,
          assembly: { value: side },
          paint: { value: mat.map },
          pigment: { value: mat.color },
          metal: { value: mat.userData.metal },
          emission: { value: mat.userData.emit },
          collector: { value: mat.userData.zone === 2 },
          mapped: { value: mat.userData.drydock ? 2 : mat.map ? 1 : 0 },
        },
        vertexShader: `
          varying vec3 P,N,docked;
          uniform float assembly;
          uniform mat4 rest;
          uniform vec3 nacelle;
          varying vec2 st;
          void main(){
            st=uv;
            P=(modelMatrix*vec4(position,1.)).xyz;
            N=normalize(mat3(modelMatrix)*normal);
            docked=assembly*nacelle.x>.5?(rest*vec4(P,1.)).xyz:P;
            gl_Position=projectionMatrix*viewMatrix*vec4(P,1.);
          }`,
        fragmentShader: `
          varying vec3 P,N,docked;
          uniform float assembly;
          varying vec2 st;
          uniform sampler2D paint,bow;
          uniform vec3 pigment;
          uniform float metal,emission,mapped,battleTime;
          uniform bool collector;
          uniform vec3 nacelle;
          uniform int wounds;
          #define MAX_SCARS ${maxScars}
          const float ventTime = ${ventTime};
          uniform vec4 scars[MAX_SCARS];
          ${grain}
          ${plating}
          #ifdef BOW
          uniform float destination,heading;
          uniform vec3 courseView,spill;
          uniform vec4 flight;
          ${bowPaint}
          #endif
          const float shellHeight = ${shellHeight};
          ${bridgeSkin}
          void main(){
            // The full-size room occupies the centre until the camera clears
            // the opening. Keep the collar, but never draw the roof inside it.
            bool inside=rupture.w<ventTime || (rupture.w==ventTime && calm<.5);
            if(inside && dot(P.xz,P.xz)<55. && P.y>-.1)discard;
            vec3 n=normalize(N),v=normalize(cameraPosition-P);
            vec3 key=normalize(vec3(-.58,.72,-.42));
            vec3 rim=normalize(vec3(.62,.42,.19));
            vec3 albedo=pigment;
            if(mapped>.5)albedo*=texture2D(paint,st).rgb;
            if(mapped>1.5){
              float angle=atan(abs(P.x),-P.z);
              float radial=length(P.xz);
              vec2 hullUV=vec2(min(angle,3.14159265-angle)*.63661977,log(max(radial,6.)/6.)*.4024296);
              float dry=texture2D(bow,hullUV).r-.502;
              float seam=abs(fract(radial*.48+.5)-.5);
              float aa=max(.004,fwidth(radial)*.35);
              float band=1.-smoothstep(.018-aa,.018+aa,seam);
              float lane=1.-smoothstep(.033,.046,angle);
              float paintLine=1.-smoothstep(.002,.007,abs(angle-.18));
              float mask=smoothstep(.19,.55,albedo.r);
              albedo*=1.+mask*(1.5*dry-.19*band-.62*lane);
              albedo=mix(albedo,vec3(.5,.066,.036),mask*paintLine*.89);
            }
            vec3 col=sqrt(max(vec3(.0),albedo))*(vec3(.051,.084,.141)+max(0.,dot(n,key))*vec3(.39,.46,.57)
                        +max(0.,dot(n,rim))*vec3(.2,.16,.16));
            float limb=pow(max(0.,dot(n,normalize(vec3(-.14,.92,-.32)))),6.);
            col*=.69+.31*limb;
            col+=vec3(.42,.58,.74)*pow(max(0.,dot(reflect(-v,n),normalize(vec3(.57,.38,-.73)))),28.);
            col+=vec3(.051,.091,.153)*exp(-abs(abs(P.x)-33.)*.13-abs(P.z-82.)*.051);
            float f=pow(1.-clamp(dot(n,v),0.,1.),3.);
            vec3 ref=reflect(-v,n);
            col+=vec3(.44,.67,.98)*(.29*f+pow(max(0.,dot(ref,key)),34.)*.71);
            col+=vec3(.98,.48,.29)*pow(max(0.,dot(ref,rim)),24.)*metal*.73;
            col+=vec3(.191,.065,.039)*max(0.,-n.y)*(.56+.51*f);
            if(emission>0.)col=mix(col,pigment*(.97+.49*emission),min(1.,emission));
            if(collector){
              // A dying collector seen over the dish. Use the normal of
              // the tilted glass for concentric ribs and radial vanes.
              vec2 lens=vec2(n.x,.965*n.y+.263*n.z);
              float r=length(lens), a=atan(lens.y,lens.x);
              float rings=.5+.5*cos(r*40.);
              float vanes=pow(.5+.5*cos(a*28.+1.9*r),4.);
              float current=.5+.5*sin(6.*a+5.*r);
              col=mix(vec3(.089,.53,.94),vec3(.023,.065,.29),smoothstep(.16,1.,r));
              col+=vec3(.17,.27,.47)*(.39*rings+.21*current+.75*vanes);
              col+=vec3(.45,.76,.97)*pow(max(0.,1.-r),4.);
            }
            if(assembly*nacelle.x>.5) {
              float age=nacelle.y, blown=step(.01,nacelle.z);
              vec3 q=docked-vec3(nacelle.x*33.,1.,79.);
              float d=length(q*vec3(1.,.88,.57));
              float grain=fog(docked.xz*3.+docked.y).g;
              float cut=d+3.*grain-9.-blown*3.4;
              float surge=.5+.5*sin(12.*age+grain*2.);
              float heat=exp(-abs(cut)*.69)*(.44+.65*surge);
              col*=mix(.18,1.,smoothstep(0.,7.,cut));
              if(blown>.5)col*=emission>0.?.14:.87;
              if(collector)col*=.09+.36*surge*exp(-age);
              col+=vec3(.96,.19,.034)*(heat+.47*step(cut,0.)*grain*grain);
              if(blown>.5 && cut<-.7)discard;
            }
            if(nacelle.z>.5 && docked.x*nacelle.x>21. && docked.z>78.) {
              // Expose the scorched ends of the pylon and the torn socket.
              vec3 h=docked-vec3(nacelle.x*31.,-10.8,102.);
              float grain=fog(docked.xz*1.7+docked.y).g;
              float dist=length(h*vec3(1.,.68,.62))+grain*2.5;
              if(assembly==0. && dist<16. && h.y>2.1*grain-.3)discard;
              col*=.19+.81*smoothstep(3.,11.,dist);
              col+=vec3(1.,.25,.04)*grain*max(0.,1.-dist*.1);
            }
            #ifdef BOW
            // Keep the bow markings in ship space. At oblique angles
            // retain the hull map's registry and the lit rim hardware.
            if(P.z<0.) {
              float forward=1.-smoothstep(.55,1.32,atan(abs(P.x),-P.z));
              float high=smoothstep(5.,21.,cameraPosition.y);
              vec3 enamel=bowPaint(P.xz,-v);
              col=mix(col,enamel,forward*(1.-.86*high));
            }
            #endif
            if(assembly==0. && P.y>-10.2 && length(P.xz)<71.){
              float hull=1.;
              breakPlating(P.xz,col,hull);
              if(hull<.5)discard;
            }
            col+=passingLight(P)*(.54+albedo*.79);
            if(assembly==0. && P.y > -1.7 && dot(P.xz,P.xz)<340.)
              dressBridge(P,n,col);
            gl_FragColor=vec4(col,1.);
          }`,
      })
      cache.set(key, m)
    }
    o.material = cache.get(key)
  })
  scene.add(ship)
  const sky = new T.Mesh(
    new T.PlaneGeometry(2, 2),
    new T.ShaderMaterial({
      uniforms,
      depthWrite: false,
      vertexShader: `
      varying vec3 dir;
      void main(){
        vec3 d=vec3(position.x/projectionMatrix[0][0],position.y/projectionMatrix[1][1],-1.);
        dir=d*mat3(viewMatrix);
        gl_Position=vec4(position.xy,1.,1.);
      }`,
      fragmentShader: `
      varying vec3 dir;
      uniform float t,flares;
      uniform vec3 courseView;
      uniform sampler2D night,clouds;
      const float PI=3.14159265;
      mat2 turn(float a){float c=cos(a),s=sin(a);return mat2(c,s,-s,c);}
      ${grain}
      ${celestial}
      ${voyage}
      void main(){
        vec3 n=normalize(dir);
        vec2 angle=vec2(atan(n.x,-n.z),asin(n.y));
        // The glass uses longitude and latitude only in the forward
        // cone. Blend to three planar star fields for the full rotation
        // so neither the poles nor the +/-pi wrap become visible.
        vec3 w=pow(abs(n),vec3(7.));
        w/=dot(w,vec3(1.));
        vec3 stars=pointStars(n.yz+1.23)*w.x+pointStars(n.zx-1.47)*w.y+pointStars(n.xy)*w.z;
        vec3 dust=texture2D(milkyWay,n.xy*vec2(.21,.43)+vec2(.59,.49)).rgb;
        vec3 back=vec3(.005,.011,.026)+stars+.52*dust;
        vec3 c=mix(back,kharon(angle-courseView.xy),smoothstep(.28,.71,-n.z));
        gl_FragColor=vec4(c*.84,1.);
      }`,
    }),
  )
  sky.frustumCulled = false
  sky.renderOrder = 20
  scene.add(sky)
  if (renderer.extensions.has('KHR_parallel_shader_compile')) renderer.compileAsync(scene, camera)
  ship.visible = sky.visible = false
  return { ship, sky, deck, moveDrive }
}
