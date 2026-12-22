// A combat pass and the deck intersection must share a physical eye.
// All wounds are in hull XZ. Looking sideways never moves a scar.
uniform sampler2D skirmish, combatDepth;
uniform vec2 combatClip;
uniform vec2 combatFov;
uniform float battleTime, defense, indicators;
uniform vec4 raider;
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
  if(battleTime<0. && wounds==0) return color;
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
  if(battleTime<0.) return color;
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
