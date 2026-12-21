export const fracture = /* glsl */ `// XY is the impact in metres on the curved bridge window. Z and W are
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
  // Keep depth open on both sides for debris passing through the tear.
  if (hole > 0. && d < -.015) {
    #ifdef THROUGH_BREACH
      if (cabinLight > 0.) return bridgeView();
    #endif
    discard;
  }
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
`
