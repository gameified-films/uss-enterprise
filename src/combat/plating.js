// Shared by the curved viewscreen and the exterior model.
export const plating = /* glsl */ `
uniform vec4 batteryLight,plasmaLight,tubeLight,impactLight;
float footprint(vec3 p,vec4 lamp,vec3 falloff){
  vec3 d=(p-lamp.xyz)*falloff;
  return lamp.w/(1.+dot(d,d));
}
vec3 passingLight(vec3 p){
  vec3 narrow=vec3(.187,.152,.076);
  vec3 broad=vec3(.074,.107,.069);
  vec3 c=vec3(1.,.044,.037)*footprint(p,batteryLight,narrow);
  c+=vec3(.062,.95,.43)*footprint(p,plasmaLight,broad);
  c+=vec3(.094,.52,1.)*footprint(p,tubeLight,broad);
  c+=vec3(1.,.292,.054)*footprint(p,impactLight,broad);
  return c;
}

void breakPlating(vec2 hit, inout vec3 paint, inout float coverage){
  if(wounds==0 || coverage<=0.)return;
  float closest=9.;
  float age=0.;
  float rimCut=9.;
  for(int i=0;i<MAX_SCARS;i++){
    if(i>=wounds)break;
    vec4 scar=scars[i];
    vec2 delta=hit-scar.xy;
    if(dot(delta,delta)>1024.*scar.z*scar.z)continue;
    vec2 axial=normalize(scar.xy);
    vec2 local=vec2(dot(delta,vec2(-axial.y,axial.x)),dot(delta,axial));
    float radius=length(scar.xy);
    float rim=smoothstep(56.,62.,radius);
    vec2 section=local*vec2(.203,mix(.099,.064,rim))/scar.z;
    float d=mix(length(section),max(abs(section.x),abs(section.y)),.29);
    if(d<closest){closest=d;age=scar.w;}
    // Adjacent interior damage must never put plating back over open space.
    if(rim>0.)rimCut=min(rimCut,d+.15*(1.-rim));
  }
  if(closest>2.)return;
  vec2 cell=floor(hit*vec2(3.8,1.65));
  vec3 charred=fog(hit*1.21).rgb;
  vec2 distortion=(charred.gb-.5)*1.43;
  float metal=.38*fog(cell).r+.62*fog(hit*vec2(5.31,2.21)+distortion).g;
  float outline=.29*(metal-.5)+.36*(charred.g-.5)+.11*charred.b;
  float cut=closest-outline;
  float heat=.21+.79*exp(-age*.57);
  float flicker=.76+.24*sin(8.*battleTime+.6*hit.x+charred.r*3.);
  float edge=exp(-abs(cut-.76)*10.);
  vec3 hot=vec3(1.2,.21,.021)*edge*heat*(.7+1.27*charred.x);
  hot+=vec3(.85,.59,.16)*edge*edge*heat*metal*flicker;
  hot*=.52+.97*smoothstep(.23,.81,metal);
  paint=mix(paint,vec3(.037,.023,.044)+.16*metal*paint,1.-smoothstep(.89,1.54,cut));
  // The torn edge exposes a second deck with snapped ribs and lit conduits.
  vec2 frame=abs(fract(hit*vec2(.66,.46))-.5);
  float rib=smoothstep(.378,.488,max(frame.x,frame.y))*(.12+.54*metal);
  vec3 deck=vec3(.045,.023,.035)+vec3(.38,.49,.62)*rib;
  deck+=vec3(.96,.189,.023)*smoothstep(.68,.88,metal)*flicker;
  paint=mix(deck,paint,smoothstep(.79,1.19,cut))+hot;
  paint+=vec3(1.6,.55,.22)*exp(-age*2.7-closest*1.32);
  // Only a missing rim exposes sky straight through to space. Interior
  // punctures look down through carbonized framework to a lower deck.
  float hole=1.-smoothstep(.47,.62,cut);
  paint=mix(paint,vec3(.014,.018,.033)+deck*vec3(.2,.25,.34),hole);
  coverage*=smoothstep(.47,.62,rimCut-outline);
}
`

export const bowPaint = /* glsl */ `
  float stripe(float distanceToLine, float width) {
    float aa = max(fwidth(distanceToLine)*.5,.00001);
    return 1. - smoothstep(width-aa,width+aa,abs(distanceToLine));
  }

  // Use the same paint in the glass and on the physical forward deck.
  vec3 bowPaint(vec2 hit, vec3 ray) {
    float radial = length(hit);
    float a = atan(hit.x,-hit.y);
    float sect = a * 22.91831; // 144 radial frames
    float layer = radial * .48;
    float noise = fract(sin(dot(floor(vec2(sect,layer)),vec2(34.15,83.6)))*452.49);
    float bands = stripe(fract(layer+.5)-.5,.010);
    float frames = stripe(fract(sect*.25+.5)-.5,.003);
    float strips = stripe(fract(sect+.5)-.5,.009);
    float seam = stripe(fract(layer*.2+.5)-.5,.010);
    float mark = stripe(abs(a)-.18,.004);
    vec3 plating = vec3(.51,.575,.679)*(.84+.15*noise);
    plating *= 1.-(.16*bands+.13*strips+.43*frames+.35*seam);
    float lane = stripe(a,.046);
    float spine = stripe(a,.031);
    plating = mix(plating,vec3(.13,.17,.23),lane*.88);
    plating += spine*(.088+.07*noise);
    plating += stripe(abs(a)-.039,.0017)*vec3(.33,.48,.61);
    float rim = stripe(radial-67.,.24);
    plating += vec3(.21,.22,.25)*rim;
    plating = mix(plating,vec3(.41,.135,.09),mark*.85);
    float bay = stripe(radial-48.,1.18)*stripe(fract(sect*.125)-.5,.24);
    plating *= 1.-bay*.78;
    float windows = stripe(fract(sect*2. + .5)-.5,.28) * stripe(radial-48.,.48);
    plating += bay*windows*vec3(.5,.73,.95);
    // Bright silver reflection on the curved paint, and deck running lights.
    float glintX = destination<.5 ? -.086 : destination<1.5 ? -.29 : destination<2.5 ? .156 :
                  destination<3.5 ? -.172 : destination<4.5 ? .048 : destination<5.5 ? -.113 : destination<6.5 ? .122 : -.36;
    glintX=(glintX+courseView.x-heading*.86)*(1.-flight.x);
    float spec = exp(-16.*abs(ray.x-glintX+a*.24+.022*(noise-.5)));
    spec *= (.08+.89*smoothstep(10.,60.,radial))*(.6+.4*noise);
    float inset = stripe(radial-25.,1.42)*stripe(fract(sect*.0625)-.5,.25);
    float lip = stripe(radial-26.34,.14)*stripe(fract(sect*.0625)-.5,.25);
    plating *= 1.-inset*.77;
    plating += lip*vec3(.44,.52,.6);
    plating += inset*stripe(fract(sect*1.5)-.5,.34)*stripe(radial-25.6,.24)*vec3(.62,.84,1.);
    plating *= .42+.59*smoothstep(14.,70.,radial);
    vec3 highlight=mix(vec3(1.,.92,.81),vec3(.51,.81,1.),flight.x);
    if(destination>.5)highlight=mix(vec3(.42)+spill*2.,highlight,flight.x);
    plating += (.83+.17*noise)*highlight*spec;
    plating += vec3(.07,.11,.17)*exp(-6.*abs(ray.x-glintX));
    plating += vec3(.35,.74,1.) * stripe(abs(a)-.031,.002)*stripe(fract(layer*.25)-.5,.09);
    // Inlaid running strips and the breaks between the detachable rim panels.
    float grating=stripe(radial-55.,2.1)*stripe(fract(sect*.125)-.50,.15);
    float grille=stripe(fract(sect*3.)-.50,.33);
    plating *= 1.-grating*(.31+.27*grille);
    plating += grating*grille*stripe(radial-55.,.25)*vec3(.61,.72,.86);
    float bays=stripe(fract(sect*.25)-.5,.213);
    plating *= 1.-.67*bays*stripe(radial-64.,.59);
    plating += vec3(.61,.80,.91)*stripe(radial-64.,.27)*bays*stripe(fract(sect*4.)-.5,.25);
    plating += vec3(.31,.38,.46)*stripe(radial-65.34,.137);

    // Drydock paint uses a mirrored angular coordinate and logarithmic distance.
    // All surface details follow the original ray intersection, including in motion.
    vec2 hullUV=vec2(abs(a)*.63661977,log(max(radial,6.)/6.)*.4024296);
    float surf=texture2D(bow,hullUV).r-.502;
    float protect = (1.-.90*inset)*(1.-.93*bay)*(1.-.85*mark)*(1.-.61*lane)*(1.-smoothstep(49.,69.,radial));
    float pearlescence=exp(-4.3*abs(ray.x+.086+a*.24));
    vec3 detail = plating * 1.22 * surf;
    detail+=vec3(.15,.19,.25)*pearlescence*0.73*surf;
    plating+=detail*protect;

    // Interrupted brass trim just inside the red stripes.
    float local=abs(sect);
    float grid=fract(local);
    float ticks=stripe(grid-.225,.066)*stripe(fract(local*28.)-.5,.26);
    float brass=ticks*stripe(fract(layer)-.74,.026)*stripe(fract(local*.25)-.3125,.1);
    brass+=stripe(abs(a)-.173,.0011)*stripe(fract(layer*.333)-.5,.41);
    plating=mix(plating,vec3(.71,.47,.209)*(.65+.32*smoothstep(13.,49.,radial)),brass*.78*protect);

    plating+=spill*(.09+.35*smoothstep(10.,72.,radial)+.32*spec);
    return plating;
  }
`
