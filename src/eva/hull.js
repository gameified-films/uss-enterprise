import * as T from 'three'
import { bowPaint, plating } from '../combat/plating.js'
import { maxScars } from '../combat/encounter.js'
import { environment } from './sky.js'

const surfaceVertex = `
  varying vec2 st;
  varying vec3 P,N;
  #ifdef EVA_TRIM
    attribute vec4 finish;
    attribute float intensity;
    varying vec3 pigment;
    varying float metal, emission;
  #endif
  void main(){
    #ifdef EVA_TRIM
      pigment=finish.rgb;
      metal=finish.a;
      emission=intensity;
    #endif
    st=uv;
    P=(modelMatrix*vec4(position,1.)).xyz;
    N=transpose(mat3(viewMatrix))*normalMatrix*normal;
    gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
  }`

// Add hand-scale engraving only on approach. The polar paint underneath
// uses the same ray functions, seams and ship-space damage as the glass.
const metalShader = `
  varying vec2 st;
  varying vec3 P,N;
  uniform sampler2D paint,bow,uGrain;
  uniform float destination,heading,t;
  uniform vec3 courseView,spill,boots;
  #ifdef EVA_TRIM
    varying float metal,emission;
    varying vec3 pigment;
  #else
    uniform float metal,emission;
    uniform vec3 pigment;
  #endif
  uniform vec4 flight;
  uniform bool collector,panels;
  uniform mat4 intoBay;
  uniform int wounds;
  #define MAX_SCARS ${maxScars}
  uniform vec4 scars[MAX_SCARS];
  vec4 fog(vec2 p){return texture(uGrain,(p+.5)/256.);}
  ${plating}
  ${bowPaint}
  float boxDistance(vec2 p,vec2 b,float r){
    vec2 q=abs(p)-b+r;
    return length(max(q,0.))+min(max(q.x,q.y),0.)-r;
  }
  vec3 detail(vec2 point, vec3 col, float radial, vec3 view){
    float d=length(P-cameraPosition);
    float weight=1.-smoothstep(8.,24.,d);
    if(weight<=0.)return col;
    // Stagger panel breaks in pairs. Use a different radial pitch on
    // the command collar so a join doesn't grow as it approaches the dome.
    float a=atan(point.x,-point.y);
    float count=radial<21.?48.:radial<37.?96.:144.;
    float layer=radial*.48;
    vec2 uv=vec2(a*count*.15915494+.5*mod(floor(layer),2.),layer);
    vec2 id=floor(uv);
    vec2 size=vec2(max(.77,radial*6.283185/count),2.08333);
    vec2 q=(fract(uv)-.5)*size;
    vec3 variation=fog(id+84.).rgb;
    float g=boxDistance(q,.5*size-.009,.036);
    float aa=clamp(.56*length(fwidth(point)),.0004,.074);
    float slot=1.-smoothstep(.003-aa,.003+aa,abs(g));
    float edge=1.-smoothstep(.002-aa,.002+aa,abs(g+.008));
    float mask=1.-.61*slot+.28*edge;
    // Countersunk fasteners with a bright bevel and a dark hex socket.
    vec2 hole=abs(q)-size*.5+vec2(.068,.078);
    float b=length(hole);
    float screw=1.-smoothstep(.016-aa,.016+aa,b);
    mask-=screw*(.52+.24*sin(hole.y*224.));
    mask+=.32*(1.-smoothstep(.004-aa,.004+aa,abs(b-.018)));
    float latch=boxDistance(abs(q)-vec2(size.x*.5-.148,.812),vec2(.057,.088),.024);
    float notch=1.-smoothstep(.003-aa,.003+aa,abs(latch));
    mask-=notch*step(.52,variation.r)*.61;
    float access=boxDistance(q-vec2(.042,.06),vec2(.32,.208),.069);
    float cover=step(.78,variation.g);
    mask-=cover*(.56*(1.-smoothstep(.005-aa,.005+aa,abs(access)))+.096*step(access,0.));
    vec2 halfPanel=abs(q)-vec2(size.x*.5-.2,.85);
    float vents=boxDistance(halfPanel,vec2(.092,.072),.019);
    float louvre=stripe(fract(halfPanel.x*38.)-.5,.37);
    mask-=step(variation.r,.17)*(.19+.53*louvre)*(1.-smoothstep(-.004-aa,.002+aa,vents));
    float bevel=1.-smoothstep(.002-aa,.004+aa,abs(vents-.008));
    mask+=step(variation.r,.17)*bevel*.31;
    float hatch=boxDistance(abs(q)-vec2(.237,.141),vec2(.031,.021),.003);
    mask-=cover*.62*(1.-smoothstep(-.001-aa,.002+aa,hatch));
    vec2 recess=abs(q)-vec2(size.x*.5-.125,.15);
    float channel=boxDistance(recess,vec2(.039,.28),.024);
    mask-=step(.7,variation.b)*(.25+.44*stripe(channel,.006))*(1.-smoothstep(.001-aa,.001+aa,channel));
    vec2 grain=fog(point*vec2(96.,310.)+variation.y).rg-.5;
    // Fine brushed metal below the larger painted Aztec tiles.
    float dry=fog(point*vec2(1.3,54.)+id).b-.5;
    mask+=.067*grain.r+.055*grain.g+.108*dry+.089*(variation.g-.5);
    return col*mix(1.,mask,weight);
  }
  void main(){
    vec3 bay=(intoBay*vec4(P,1.)).xyz;
    #ifdef BOW
      if(boxDistance(bay.xz,vec2(1.134,.928),.178)<0.)discard;
    #endif
    vec3 n=normalize(N),v=normalize(cameraPosition-P),r=reflect(-v,n);
    float f=pow(1.-clamp(dot(n,v),0.,1.),4.);
    vec3 key=normalize(vec3(-.46,.72,-.54));
    vec3 rim=normalize(vec3(.74,.19,.35));
    vec3 albedo=pigment;
    #ifdef PAINT
      albedo*=texture2D(paint,st).rgb;
    #endif
    vec3 tone=vec3(.914,.948,.992)+spill*1.77;
    vec3 diffuse=vec3(.094,.135,.21)+max(0.,dot(n,key))*vec3(.46,.51,.54);
    diffuse+=max(0.,dot(n,rim))*vec3(.21,.155,.126);
    vec3 col=sqrt(max(vec3(0.),albedo))*diffuse*tone;
    float radial=length(P.xz);
    float spec=pow(max(0.,dot(r,key)),66.)*.7+pow(max(0.,dot(r,rim)),44.)*.5;
    col+=metal*spec*tone+f*vec3(.18,.28,.39);
    #ifdef BOW
      float a=atan(abs(P.x),-P.z);
      float forward=1.-smoothstep(.53,1.35,a);
      col=mix(col,bowPaint(P.xz,-v),forward);
      float lane=texture2D(bow,vec2(min(a,3.14159265-a)*.63662,log(max(radial,6.)/6.)*.40243)).r-.5;
      col*=1.+.59*lane*(1.-forward);
      col+=vec3(.36,.57,.88)*pow(max(0.,dot(r,normalize(vec3(-.177,.155,-.98)))),47.)*.42;
      float x=abs(abs(P.x)-33.);
      float blue=exp(-abs(P.z-75.)*.053-x*.127);
      col+=vec3(.045,.247,.49)*blue*(.45+1.17*f);
      vec3 toLamp=normalize(vec3(sign(P.x)*33.,-.97,75.)-P);
      col+=vec3(.055,.325,.64)*pow(max(dot(r,toLamp),0.),25.)*.83;
      vec3 sunDir=normalize(vec3(.501,.162,.849));
      col+=vec3(.63,.338,.147)*pow(max(dot(r,sunDir),0.),22.)*(1.-forward);
      col+=vec3(.12,.058,.013)*pow(max(dot(r,sunDir),0.),5.)*(1.-forward);
      // Soft contact below existing raised hatches and light banks.
      float az=mod(a+.1308997,.2617994)-.1308997;
      float lock=mod(a+.2617994,.5235988)-.2617994;
      vec2 near=vec2(sin(az)*radial,cos(az)*radial);
      vec2 keyhole=vec2(sin(lock)*radial,cos(lock)*radial-56.387);
      float edge=boxDistance(keyhole,vec2(1.14,.91),.07);
      float lights=boxDistance(near-vec2(0.,49.72),vec2(2.32,.41),.045);
      if(a<.92 || a>3.01)lights=10.;
      float inner=boxDistance(near-vec2(0.,19.43),vec2(1.67,.4),.057);
      float recess=min(min(lights,inner),length(bay.xz)>2.?edge:1.);
      col*=1.-.41*exp(-max(0.,recess)*7.);
      col*=1.-.35*exp(-6.*max(0.,boxDistance(bay.xz,vec2(1.16,.94),.19)));
      col=detail(P.xz,col,radial,v);
    #else
      if(panels && P.y> -8.8 && radial<69.6){
        col=detail(P.xz,col,radial,v);
        float a=atan(P.x,-P.z);
        float line=stripe(fract(a*7.6394+.5)-.5,.009);
        float joint=stripe(fract(P.y*2.34+.28)-.5,.012);
        col*=1.-.33*line-.24*joint;
        col+=vec3(.044,.085,.152)*pow(1.-abs(n.y),1.6);
      }
    #endif
    if(emission>0.)col=mix(col,sqrt(max(pigment,vec3(0.)))*(.84+.23*emission),min(1.,emission));
    if(collector){
      vec2 lens=vec2(n.x,.965*n.y-.263*n.z);
      float a=atan(lens.y,lens.x),rho=length(lens);
      float flow=.5+.5*sin(7.1*rho-1.72*t+7.*a);
      float current=pow(.5+.5*cos(a*28.+.48*flow+.13*sin(t)),5.);
      float plasma=texture2D(uGrain,lens*.19+vec2(.21,.44-.012*t)).r;
      float bands=.5+.5*cos(39.*rho+.53*flow);
      col=mix(vec3(.34,.894,1.),vec3(.022,.062,.21),smoothstep(.16,.974,rho));
      col+=vec3(.036,.34,.72)*(.3*bands+.47*flow*plasma+1.23*current);
      col+=vec3(.43,.57,.65)*pow(max(0.,1.-rho),4.);
      col+=vec3(.21,.34,.41)*pow(max(0.,1.-rho),1.92);
    }
    if(P.y> -9.76 && radial<70.){
      float mask=1.;
      breakPlating(P.xz,col,mask);
      if(mask<.3)discard;
      vec2 d=P.xz-boots.xz;
      float under=exp(-4.7*dot(d,d));
      vec2 shadow=d-vec2(.37,.45);
      col*=1.-.48*under-.24*exp(-dot(shadow,shadow)*2.71);
    }
    gl_FragColor=sRGBTransferEOTF(vec4(clamp(col,0.,1.),1.));
    #include <colorspace_fragment>
  }
`

export function plateShip(ship, deck, pane, uniforms, inverse, boots) {
  const cache = new Map()
  for (const root of [ship, deck])
    root.traverse((o) => {
      if (!o.isMesh || o === pane) return
      const m = o.material
      if (!cache.has(m)) {
        const defines = {}
        if (m.map) defines.PAINT = 1
        if (m.userData.evaTrim) defines.EVA_TRIM = 1
        if (m.userData.drydock) defines.BOW = 1
        cache.set(
          m,
          new T.ShaderMaterial({
            defines,
            uniforms: {
              ...uniforms,
              boots,
              intoBay: inverse,
              paint: { value: m.map },
              pigment: { value: m.color },
              metal: { value: m.userData.metal },
              emission: { value: m.userData.emit },
              collector: { value: m.userData.zone === 2 },
              panels: { value: root === deck || !!m.userData.walkable },
            },
            vertexShader: surfaceVertex,
            fragmentShader: metalShader,
          }),
        )
      }
      o.material = cache.get(m)
    })
}

// The live room is projected through the original curved pane. Never
// draw it across the opaque lip or beyond the edge of the pressure frame.
export function glassMaterial(cabin, weight, screen, orbitUniforms) {
  return new T.ShaderMaterial({
    uniforms: { ...orbitUniforms, cabin, weight, screen },
    side: T.DoubleSide,
    vertexShader: surfaceVertex,
    fragmentShader: `
      varying vec3 P,N;
      uniform vec2 screen;
      uniform float weight;
      uniform sampler2D cabin;
      ${environment}
      void main(){
        vec3 v=normalize(cameraPosition-P),n=normalize(N);
        vec3 r=reflect(-v,n);
        float f=pow(1.-abs(dot(v,n)),3.);
        vec3 col=vec3(.009,.021,.051)+vec3(.012,.043,.088)*P.y;
        vec3 live=texture2D(cabin,gl_FragCoord.xy/screen).rgb;
        col=mix(col,live*vec3(.51,.667,.743),weight*(1.-.91*f));
        // The outer anti-reflective coating still picks up the moving
        // horizon. Suppress the sky below the saucer's own horizon.
        vec3 reflected=orbit(r);
        float horizon=smoothstep(-.24,-.05,r.y);
        vec3 reflectedHull=vec3(.136,.21,.36)*(1.-smoothstep(-.35,-.08,r.y));
        col+=mix(reflectedHull,reflected*reflected,horizon)*(.22+.73*f);
        vec2 d=vec2(4.74-abs(P.x),min(P.y-.179,1.567-P.y)*2.5);
        float edge=min(d.x,d.y);
        col*=.09+.91*smoothstep(0.,.22,edge);
        col+=vec3(.025,.13,.23)*exp(-96.*abs(edge-.074));
        col+=vec3(.15,.27,.39)*exp(-145.*abs(edge-.047));
        col+=vec3(.027,.064,.14)*pow(1.-clamp(abs(r.y-.087),0.,1.),18.);
        col+=vec3(.018,.072,.14)*(f+.27*max(0.,-r.y));
        gl_FragColor=vec4(col,1.);
        #include <colorspace_fragment>
      }`,
  })
}
