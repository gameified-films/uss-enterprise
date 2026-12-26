// Use the Kharon exterior finish in both cameras. Keep the glazing tint
// in display space and the sill falloff in unscaled cabin coordinates.
export const pressureGlass = /* glsl */ `
  float sillShade(float y){
    return 1.-.83*exp(-6.*min(abs(y-.36),abs(y-3.03)));
  }
  vec3 glassTint(float y,float cabinY){
    return (vec3(.025,.07,.118)+.046*y)*sillShade(cabinY);
  }`

export const exteriorLight = /* glsl */ `
  vec3 exteriorLight(vec3 P,vec3 n,vec3 v,vec3 key,vec3 rim,vec3 albedo,vec3 pigment,float metal,float emission){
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
    return col;
  }`

export const bridgeSkin = /* glsl */ `// Hull coordinates stay fixed as the observer spins. Use the same drydock
// plate atlas as the saucer, unrolled vertically on the cylindrical wall.
uniform vec4 rupture;
uniform float calm;
float seamLine(float u, float width) {
  float aa=max(.001,fwidth(u));
  return (1.-smoothstep(width-aa,width+aa,abs(fract(u+.5)-.5)))*min(1.,width*2./aa);
}
void dressBridge(vec3 p, vec3 n, inout vec3 col){
  float r=length(p.xz);
  float a=atan(abs(p.x),-p.z);
  if(p.y>2.66 && r<2.89) {
    // Glazed observation cap. The ribs disappear in the distance.
    float ring=seamLine(r*.82,.023);
    float rib=seamLine(a*3.81972,.018);
    float fresnel=1.-clamp(dot(n,normalize(cameraPosition-p)),0.,1.);
    col=mix(col,vec3(.03,.09,.16),.26+.37*max(ring,rib));
    col+=vec3(.12,.29,.41)*fresnel*fresnel;
    return;
  }
  float arc=min(a,3.14159265-a)*.63661977;
  float run=r-.94*p.y;
  float dry=texture2D(bow,vec2(arc,.12+.71*clamp((run+1.)/21.,0.,1.))).r-.502;
  vec2 tile=vec2(a*22.91831,run*1.17);
  vec2 cell=floor(tile);
  vec2 uv=fract(tile);
  vec3 alloy=fog(cell+16.).rgb;
  float key=step(.16,uv.x)*step(uv.x,.83)*step(.27,uv.y)*step(uv.y,.6);
  float join=seamLine(tile.y,.016)+seamLine(tile.x*.5,.009);
  float fine=seamLine(tile.y-.039,.012)+seamLine(tile.x*.5-.022,.007);
  float paint=(alloy.r-.5)*.25+(alloy.b-.5)*.25*key;
  float aa=1.-smoothstep(.4,1.3,fwidth(tile.x)+fwidth(tile.y));
  float fade=1.-smoothstep(15.,18.2,r);
  float cabin=step(-5.19,p.z)*step(abs(p.x),4.93)*step(p.z,.41)*step(p.y,3.15*shellHeight)*step(.0,p.y);
  float dark=1.-.19*exp(-abs(r-8.65)*2.1)-.23*exp(-abs(r-4.05)*3.4);
  float finish=clamp(.88+dry*2.05+paint*aa-.33*join+.19*fine,.28,1.38);
  col*=mix(1.,finish*dark,fade*(1.-.79*min(emission,1.)));
  #ifndef INTACT_DECK
  // Carbon splashes radiate from the strike along the top and lower flange.
  vec3 q=p-vec3(.97*rupture.x,1.71*shellHeight,-6.23);
  vec2 st=vec2(q.x,q.y+.87*q.z);
  vec3 grain=fog(st*2.14+p.y).rgb;
  vec3 soot=fog(st*8.9+2.*grain.rb).rgb;
  float scale=length(q*vec3(.213,.42,.247));
  float plume=atan(st.y,st.x);
  float streak=fog(vec2(plume*19.,scale*2.)).r;
  float dent=scale+.26*(grain.r-.5)+.16*(soot.g-.5)+.51*(streak-.5);
  float smoke=1.-smoothstep(.71,1.89,dent);
  float heat=exp(-.36*max(0.,rupture.w-ventTime));
  float glint=.72+(1.-calm)*(.22*sin(7.*battleTime+grain.y*11.)+.06*sin(17.*battleTime));
  float charred=1.-smoothstep(.72,1.19,dent);
  col*=mix(1.,.048+.1*soot.x,max(cabin,smoke));
  col*=1.-.48*charred;
  col+=vec3(.08,.032,.023)*smoke*(1.-charred)*grain.b;
  float sparks=smoothstep(.59,.99,soot.b)*smoothstep(.37,.9,grain.r);
  col+=vec3(1.65,.36,.04)*sparks*charred*glint*(.18+heat);
  col+=vec3(.38,.074,.004)*exp(-abs(dent-.82)*6.5)*streak*streak*heat;
  // The underside of the torn lip is lit by the cabin and a very thin
  // line of incandescent metal at the tips of the bent clamps.
  if(p.z < -5.4 && p.z > -7.1 && abs(p.x)<4.1) {
    col+=vec3(1.,.27,.038)*(emission+.15*max(0.,-n.y))*heat;
  }
  if(cabin>.5) {
    float console=length(vec3(abs(p.x)-1.12,p.y-1.113*shellHeight,p.z+1.866));
    float c=exp(-console*1.35);
    col+=vec3(1.4,.29,.035)*(c*(.21+.79*soot.b)+emission)*glint*(.22+heat);
  }
  #endif
}
`
