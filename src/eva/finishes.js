import * as T from 'three'
import { box, cyl, group, mesh, plane, texture, decal, pi, tau } from '../parts.js'

// A separate set of materials keeps the suit bay out of the bridge's
// precomputed reflections. All distances and strip lights are chamber local.
export function finishes(inverse, grain) {
  const pressure = { value: 1 }
  const daylight = { value: 0 }
  function paint(color, metal = 0.12, rough = 0.35, glow = 0, weave = 0) {
    const holder = new T.MeshBasicMaterial({ color })
    holder.userData.finish = new T.ShaderMaterial({
      uniforms: {
        light: { value: new T.Color(color) },
        metal: { value: metal },
        rough: { value: rough },
        glow: { value: glow },
        weave: { value: weave },
        transformToBay: inverse,
        pressure,
        daylight,
        grain,
      },
      vertexShader: `
        varying vec3 P,N,E;
        uniform mat4 transformToBay;
        void main(){
          vec4 v = modelViewMatrix*vec4(position,1.);
          vec4 w = modelMatrix*vec4(position,1.);
          P = (transformToBay*w).xyz;
          E = (transformToBay*vec4(cameraPosition-w.xyz,0.)).xyz;
          N = mat3(transformToBay)*transpose(mat3(viewMatrix))*normalMatrix*normal;
          gl_Position = projectionMatrix*v;
        }`,
      fragmentShader: `
        varying vec3 P,N,E;
        uniform vec3 light;
        uniform float metal,rough,glow,weave,pressure,daylight;
        uniform sampler2D grain;
        float lobe(vec3 a, vec3 b,float p){return pow(max(0.,dot(a,b)),p);}
        float band(float y,float h,float blur){return 1.-smoothstep(h,h+blur,abs(y));}
        void main(){
          vec3 v=normalize(E),n=normalize(N);
          vec3 r=reflect(-v,n);
          float f=pow(1.-max(0.,dot(v,n)),4.);
          vec2 st=P.xz+P.y*vec2(.71,.83);
          vec2 grainVec=texture2D(grain,st*vec2(.65,2.4)).xy-.5;
          if(weave>0.){
            vec2 uv=st*vec2(380.,610.);
            vec2 waves=sin(uv)*clamp(1.5-fwidth(uv)*.42,0.,1.);
            grainVec+=waves*.45;
          }
          float noise=dot(grainVec,vec2(.072,.132))*(.73+weave+.62*metal);
          vec3 base=light*(1.+noise);
          float y=clamp((P.y-.08)*.77,0.,1.);
          float wall=max(abs(P.x),abs(P.z));
          float proximity=clamp((1.56-wall)*3.,0.,1.);
          float ceiling=1.-smoothstep(2.55,2.84,P.y);
          float occlusion=(.58+.42*y)*(.75+.25*proximity)*(.74+.26*ceiling);
          float floorLight=1.-smoothstep(.08,.4,P.y);
          float radial=length(P.xz);
          if(P.y<.11)occlusion*=.5+.5*smoothstep(.67,.99,radial);
          vec3 warm=vec3(1.,.817,.63);
          vec3 cool=vec3(.70,.87,1.);
          vec3 d=vec3(.285,.279,.286)+vec3(.18,.14,.11)*n.y;
          // Reflected strips, dark floor and horizon trim give the
          // curved rail a highlight that follows the viewer's head.
          float blur=rough*.26;
          vec3 env=mix(vec3(.05,.051,.07),vec3(.44,.406,.38),smoothstep(-.28,.44,r.y));
          env*=1.-.83*band(r.y+.012,.045,blur);
          env+=cool*.45*band(r.y-.18,.022,blur);
          env+=warm*.45*band(r.y+.27,.012,blur);
          env+=vec3(1.,.97,.87)*1.65*band(r.x+r.z*.12,.013,blur)*smoothstep(-.44,.22,r.y);
          env+=cool*.8*band(r.z-r.x*.29,.018,blur);
          float width=mix(180.,15.,rough);
          for(int j=0;j<2;j++){
            float side=j==0?-1.:1.;
            vec3 to=vec3(side*1.21,2.6,clamp(P.z,-1.03,.98))-P;
            float mag=1./(.87+.41*dot(to,to));
            vec3 a=normalize(to);
            vec3 lampColor=j==0?warm:cool;
            d+=lampColor*(.157+.79*max(0.,dot(a,n)))*mag;
            env+=lampColor*lobe(r,a,width)*2.1;
            vec3 rail=normalize(vec3(1.42*side,.19,clamp(P.z,-1.18,1.23))-P);
            d+=warm*(.019+.43*floorLight)*max(0.,dot(rail,n));
            env+=warm*lobe(r,rail,width)*.93;
            vec3 lightbar=normalize(vec3(side*1.01,clamp(P.y,.2,2.39),1.61)-P);
            d+=warm*.114*max(0.,dot(n,lightbar));
            env+=warm*lobe(r,lightbar,width)*1.18;
          }
          vec3 front=normalize(vec3(-.1,2.19,2.13)-P);
          d+=vec3(.196,.192,.198)*max(0.,dot(n,front));
          env+=vec3(.18,.24,.35)*lobe(r,front,7.);
          vec3 tint=vec3(.41,.68,1.);
          float exterior=smoothstep(2.34,2.86,P.y)*daylight;
          d=mix(d,d*vec3(.52,.65,.8)+tint*.15,1.-pressure);
          d=mix(d,vec3(.22,.31,.43)+.69*max(0.,dot(n,normalize(vec3(-.7,.56,.3)))),exterior);
          env=mix(env,tint*(.057+.41*max(0.,-r.y))+vec3(1.5,1.27,1.)*lobe(r,normalize(vec3(-.7,.56,.3)),44.)+
            vec3(1.,.75,.4)*.92*band(r.y+.03,.014,blur)+env*.29,exterior);
          vec3 spec=mix(vec3(.036),base,metal);
          if(rough<.08){
            // The pressure visor catches the bay's strip lighting and
            // silver doorway even when its deep blue backing is dark.
            spec=vec3(.125,.142,.16);
            env+=cool*.89*band(r.y-.41,.013,.025)*band(r.x+.1,.39,.026);
            env+=warm*1.37*band(r.x+.64,.031,.015)*band(r.y-.064,.43,.02);
            env+=vec3(.12,.42,.73)*band(r.y+.23,.008,.012);
          }
          vec3 col=(base*d*(1.-.87*metal)+env*(spec+.24*f))*occlusion;
          float peak=max(col.r,max(col.g,col.b));
          col*=peak<.67?1.:(1.-.33*exp(-3.03*(peak-.67)))/peak;
          col+=light*glow;
          gl_FragColor=vec4(col,1.);
          #include <colorspace_fragment>
        }`,
    })
    return holder
  }
  return {
    pressure,
    daylight,
    sealLight: paint(0xff9852, 0.075, 0.18, 1.14),
    ceramic: paint(0xeceae6, 0.11, 0.26),
    snow: paint(0xfffefa, 0.14, 0.2),
    silver: paint(0xb5bcc6, 0.49, 0.33),
    trim: paint(0x677381, 0.64, 0.26),
    graphite: paint(0x242b36, 0.33, 0.28),
    rubber: paint(0x0d1420, 0.03, 0.6),
    chrome: paint(0xd8e4ec, 0.91, 0.125),
    white: paint(0xfff2da, 0.01, 0.29, 1.32),
    orange: paint(0xffb964, 0.1, 0.25, 1.52),
    blue: paint(0x70d6ff, 0.1, 0.12, 1.68),
    red: paint(0xa02721, 0.21),
    gold: paint(0xfcb350, 0.955, 0.104),
    brass: paint(0xd5943c, 0.56, 0.44, 0, 2.3),
    pad: paint(0xdedddc, 0.065, 0.53, 0, 1.27),
    cloth: paint(0xf4f3ed, 0.083, 0.42, 0, 1.94),
    visor: paint(0x172736, 0.7, 0.05),
    rope: paint(0xffdfb4, 0.025, 0.3, 0, 3.02),
  }
}

export function ring(parent, m, r, tube, x, y, z, flat = false, n = 56) {
  const o = mesh(parent, new T.TorusGeometry(r, tube, 8, n), m, x, y, z)
  if (flat) o.rotation.x = pi / 2
  return o
}
export function button(parent, m, r, d, x, y, z, sides = 36) {
  const o = cyl(parent, m, r, r, d, x, y, z, sides)
  o.rotation.x = pi / 2
  return o
}
export function bolt(parent, mats, x, y, z, scale = 1, flat = false) {
  const root = group(parent, x, y, z)
  if (flat) root.rotation.x = -pi / 2
  root.scale.setScalar(scale)
  button(root, mats.graphite, 0.014, 0.004, 0, 0, 0, 12)
  button(root, mats.chrome, 0.011, 0.004, 0, 0, 0.002, 12)
  button(root, mats.trim, 0.005, 0.002, 0, 0, 0.004, 6)
}
export function strip(g, m, light, x, y, z, width, h, vertical = false) {
  const b = group(g, x, y, z)
  if (vertical) b.rotation.z = pi / 2
  box(b, m.trim, width + 0.075, h + 0.046, 0.022, 0, 0, 0, 0.011)
  box(b, m.rubber, width + 0.041, h + 0.025, 0.018, 0, 0, 0.01, 0.009)
  box(b, light, width, h, 0.018, 0, 0, 0.016, 0.009)
}
export function stencil(g, label, w, h, x, y, z, ink = '#263746') {
  const map = texture(512, 96, (ctx) => {
    ctx.fillStyle = ink
    ctx.textAlign = 'center'
    ctx.font = 'bold 67px Arial'
    ctx.fillText(label, 256, 73, 497)
  })
  return plane(g, decal(map), w, h, x, y, z)
}
export function drum(g, m, x, y, z, radius) {
  const spool = group(g, x, y, z)
  button(spool, m.graphite, radius + 0.038, 0.045, 0, 0, 0)
  button(spool, m.gold, radius + 0.022, 0.054, 0, 0, 0.02)
  button(spool, m.trim, radius + 0.009, 0.038, 0, 0, 0.043)
  for (let i = 0; i < 10; i++)
    ring(spool, m.rope, radius - 0.009 - i * 0.0132, 0.0078, 0, 0, 0.063 + i * 0.0025)
  button(spool, m.brass, 0.074, 0.075, 0, 0, 0.076)
  ring(spool, m.gold, 0.07, 0.009, 0, 0, 0.11)
  button(spool, m.gold, 0.046, 0.054, 0, 0, 0.128, 12)
  for (let i = 0; i < 8; i++) {
    const a = (i * tau) / 8
    bolt(spool, m, Math.cos(a) * (radius + 0.013), Math.sin(a) * (radius + 0.013), 0.048, 0.44)
  }
  return spool
}
