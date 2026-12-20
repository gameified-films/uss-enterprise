// A combat pass and the deck intersection must share a physical eye.
// All wounds are in hull XZ. Looking sideways never moves a scar.
uniform sampler2D skirmish, combatDepth;
uniform vec2 combatClip;
uniform vec2 combatFov;
uniform float battleTime, defense, indicators;
uniform vec4 raider;
// XY is the impact in metres on the curved bridge window. Z and W are
// elapsed simulation time since the first fracture and the final impact.
uniform vec4 rupture;
float sliver(float i){
  return fract(sin(mod(i,48.)*43.711+19.361)*2721.69);
}
vec3 fracturedGlass(vec3 space, vec3 pane, vec2 p){
  vec2 q=(p-rupture.xy)*vec2(1.,1.17);
  float r=length(q);
  float px=max(.002,fwidth(r)*.7);
  if(r>1.68 && rupture.w<=0.) return pane;
  vec2 warp=abs(fract(q.yx*1.7+q*.41)-.5)*.043+abs(fract(q.xy*4.9+q.yx*1.2)-.5)*.013-.014;
  vec2 c=q+warp*smoothstep(.16,.83,r);
  float a=(atan(c.y,c.x)/PI+1.)*24.;
  float i=floor(a), t=fract(a);
  float v=sliver(i), w=sliver(i+1.);
  float hole=smoothstep(0.,.115,rupture.w);
  float spread=.48+.31*smoothstep(1.35,1.72,rupture.z)+.37*hole;
  // The first impact sends fissures along the laminate. The pressure
  // front races along the width of the pane after the plug gives way.
  float peel=smoothstep(.04,.36,rupture.w);
  float reach=spread*(.38+.84*v)*smoothstep(0.,.23,rupture.z);
  float coverage=1.-smoothstep(.02, .19, r-reach);
  vec2 center=mix(rupture.xy,vec2(rupture.x*.48,1.736),peel);
  vec2 torn=(p-center)/vec2(3.39,1.47);
  float radius=length(torn);
  float angle=(atan(torn.y,torn.x)/PI+1.)*24.;
  float key=floor(angle);
  float flank=sliver(key+8.);
  float tooth=mix(flank,sliver(key+9.),fract(angle));
  float serration=abs(fract(angle*2.37)-.5);
  float limit=.735+.365*tooth+.126*serration+.021*cos(24.*angle);
  float ripple=radius-limit*peel;
  float strain=1.-smoothstep(.15,.73,ripple);
  coverage=max(coverage,strain*hole*(.33+.67*w));
  // Each radial splinter has its own length and refraction. Crack edges
  // step sideways at the junctions between concentric layers.
  float layer=length(c)*mix(10.3,4.6,hole)+.66*mix(v,w,t)+.52*abs(fract(a*.25)-.5);
  float facet=sliver(i+floor(layer)*7.);
  float ridge=.18+.41*v+.29*abs(fract(4.42*r+v)-.5)+.12*abs(fract(11.2*r+v)-.5);
  float line=abs(t-ridge)*r*.132;
  float ring=abs(fract(layer)-.5)*mix(.103,.217,hole);
  float split=abs(t-ridge+(.52-fract(layer))*.88)*r*.132;
  line=min(line,ring+step(.5,facet));
  line=min(line,split+step(.27,w)+step(.77,fract(layer)));
  float edge=1.-smoothstep(.0009, .002+px, line);
  vec3 frost=vec3(.57,.83,1.);
  float glare=pow(facet,6.)*.61+.1;
  pane=mix(pane,pane*(.48+.52*v)+frost*(glare*.32+edge*.68),coverage*(.34+.6*w));
  float rim=.345+.205*mix(v,w,t)+.045*sin(a*.785398)+.032*cos(a*.392699)+.027*abs(fract(2.*a+v)-.5);
  // The first plug lets go, then a wide irregular section delaminates.
  float d=min(r-hole*rim,1.48*ripple);
  // The remaining teeth are a few centimetres thick. A pale interior
  // facet and a deep blue bevel make the open sky read through the tear.
  float bevelFacet=sliver(key+floor(angle*3.));
  float glaze=hole*(1.-smoothstep(.024,.16+.23*bevelFacet,d));
  pane=mix(pane,pane*vec3(.23,.47,.68)+frost*(.13+.72*pow(bevelFacet,5.)),glaze);
  pane+=glaze*frost*edge*.38;
  float shear=abs(fract(3.35*radius+.18*tooth+.18*abs(fract(angle*.58)-.5))-.5);
  pane+=hole*frost*(1.-smoothstep(.003,.013+px,shear))*(.24+.5*flank)*strain;
  float hot=exp(-rupture.w*1.13);
  vec3 cut=mix(frost,vec3(1.,.46,.13),hot);
  float bevel=1.-smoothstep(.014,.078,abs(d));
  pane=mix(pane,vec3(.005,.017,.033),bevel*hole*.94);
  pane+=cut*hole*((.42+1.52*w*w)*(1.-smoothstep(.003,.01+px,abs(d)))+
    (.16+facet*.47)*exp(-abs(d-.023)*119.)+.49*exp(-abs(d)*13.)*(hot+facet*.35));
  pane+=frost*exp(-abs(d-.05)*16.)*pow(sliver(i+floor(t*5.)+floor(91.*d)),5.)*.52*hole;
  return mix(pane,space,hole*(1.-smoothstep(-.018-px,-.012+px,d)));
}
uniform vec3 attack;
uniform vec4 scars[MAX_SCARS]; // hull X, Z, blast scale, age
uniform int wounds;
uniform vec4 shock,previousShock; // shield contact XYZ + age
vec3 deflector(vec3 color,vec3 ray,vec4 contact,float power) {
  bool collision=contact.w<.95;
  if(power<=0.&&!collision) return color;
  vec2 aim=ray.xy/max(.01,-ray.z);
  vec3 dir=contact.xyz-cameraPosition;
  vec2 q=aim-dir.xy/max(.01,-dir.z);
  float age=contact.w;
  float d=length(q*vec2(.89,1.24));
  // A disturbance races along the shield. Break up the wave front so
  // only scattered filaments of gas light up around the impact point.
  vec3 gas=fog(aim*11.+battleTime*vec2(-.36,.09)).xyz;
  d+=(gas.x-.5)*.037+(gas.z-.5)*.013;
  float offset=abs(d-.49*age);
  float ring=collision?exp(-offset*82.-age*3.6)*smoothstep(.19,.72,gas.y):0.;
  float hit=collision?exp(-max(0.,d)*10.7-age*4.7):0.;
  float arc=exp(-abs(gas.y-.54)*34.);
  float a=power*(.09+.56*smoothstep(.1,.44,length(aim*vec2(.6,1.2))));
  color+=vec3(.12,.48,1.)*(ring*.37+hit*(.46+.62*gas.z)+a*(.12+.12*gas.z));
  color+=vec3(.57,.94,1.)*arc*(.38*hit+.06*a+ring*.35);
  return color;
}

// Refract only distant light as the cloak sweeps the ship. At full cloak
// there is no shimmer or reticle to reveal the next attack position.
vec2 distortSky(vec3 ray){
  if(battleTime<0. || raider.w<=0. || raider.w>=1.)return vec2(0.);
  vec3 dir=raider.xyz-cameraPosition;
  vec2 offset=ray.xy/max(.005,-ray.z)*(-dir.z)-dir.xy;
  vec2 q=offset/vec2(66.,33.);
  float r=length(q);
  if(r>1.)return vec2(0.);
  vec2 noise=fog(5.*q+vec2(-battleTime,1.3*battleTime)).xy-.5;
  float bend=(1.-smoothstep(.42,1.,r))*4.*raider.w*(1.-raider.w);
  return bend*(noise*.012+.004*cos(q.yx*18.+battleTime*9.));
}

vec3 battleView(vec3 color,vec3 ray,vec2 deckHit){
  if(battleTime<0.) return color;
  vec2 aim=ray.xy/max(.005,-ray.z);
  vec2 uv=aim*combatFov+.5;
  if(max(abs(uv.x-.5),abs(uv.y-.5))<.5){
    // The ship is opaque. Muzzle glows and sparks add light independently
    // of coverage, including where there is empty sky behind them.
    vec4 shot=texture2D(skirmish,uv);
    float edge=1.-smoothstep(.452,.5,max(abs(uv.x-.5),abs(uv.y-.5)));
    // Use the actual exterior depth for the tumbling plates. A distant
    // wing fragment goes behind the saucer, a fresh shard crosses in front.
    if(shot.a>.003 && deckHit.y>0.){
      float depth=texture2D(combatDepth,uv).x;
      float z=combatClip.x*combatClip.y/(combatClip.y-depth*(combatClip.y-combatClip.x));
      if(depth<1. && z>deckHit.x+.45)edge*=1.-deckHit.y;
    }
    color=color*(1.-shot.a*edge)+shot.rgb*edge;
  }
  color=deflector(color,ray,shock,defense);
  if(previousShock.w<.95)color=deflector(color,ray,previousShock,0.);
  if(indicators>0. && raider.w>.66){
    vec3 dir=raider.xyz-cameraPosition;
    float range=max(1.,-dir.z);
    vec2 px=aim-dir.xy/range;
    vec2 corner=abs(px)-vec2(50.,18.)/range;
    float aa=max(.00067,fwidth(px.x)*.67);
    float gap=max(corner.x,corner.y);
    float arm=smoothstep(-.021,-.008,min(corner.x,corner.y));
    float line=(1.-smoothstep(.0,aa*1.6,abs(gap)))*arm;
    // Only the active layer is shown below the lock. The lower strip
    // turns amber when the hull is exposed. A heavy charge closes in
    // from both sides above the target, synchronized to the warning.
    bool charging = attack.z>=0.;
    vec3 accent=charging?vec3(1.,.58,.23):vec3(.46,1.,.89);
    vec2 gauge=px*range;
    bool protectedHull=attack.x>0.;
    float width=protectedHull?attack.x:attack.y;
    float tick=fract(.5*gauge.x);
    float marks=smoothstep(.035,.18,tick);
    float edgeAA=max(.15,aa*range);
    float lower=1.-smoothstep(.14,.22+edgeAA,abs(gauge.y+19.6));
    float bar=lower*marks*(1.-smoothstep(-.1,.3,abs(gauge.x)-10.));
    float filled=1.-smoothstep(19.9*width,20.*width+.34,10.+gauge.x);
    vec3 strip=protectedHull?vec3(.19,1.,.77):vec3(1.,.44,.17);
    vec3 display=accent*line+strip*bar*(.13+.75*filled);
    if(charging){
      float upper=1.-smoothstep(.16,.25+edgeAA,abs(gauge.y-19.6));
      display+=accent*upper*(1.-smoothstep(0.,.36,abs(gauge.x)-attack.z*18.));
    }
    color+=display*indicators*smoothstep(.66,.9,raider.w);
  }
  return color;
}
