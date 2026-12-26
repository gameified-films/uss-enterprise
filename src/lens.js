import * as T from 'three'

// A single camera pass combines small-scale ambient occlusion, highlight
// diffusion and a restrained cool film response. Geometry is drawn only once.
const vertexShader = `
  varying vec2 tc;
  void main(){
    tc=uv;
    gl_Position=vec4(position.xy,0.,1.);
  }
`
const fragmentShader = `
  varying vec2 tc;
  uniform sampler2D frame;
  uniform sampler2D depths;
  uniform vec2 scale;
  uniform vec2 px;
  uniform vec2 clip;
  uniform float aoStrength, bloomStrength;
  float zAt(vec2 coord){
    float z=texture2D(depths,coord).x;
    return (clip.x*clip.y) / (clip.y-z*(clip.y-clip.x));
  }
  vec3 point(vec2 coord) {
    float dist=zAt(coord);
    return vec3((coord*2.-1.)*scale,-1.)*dist;
  }
  float visibility(vec2 uv){
    vec3 p=point(uv);
    vec3 dx=dFdx(p),dy=dFdy(p);
    vec3 norm=normalize(cross(dx,dy));
    float dist=-p.z;
    float radius=min(.39,dist*.17);
    vec2 reach=.48*radius/(dist*scale);
    vec2 turn=vec2(-.73736888,.67549029);
    // A deterministic spiral avoids temporal shimmer as the eye moves.
    vec2 dir=vec2(1.,0.);
    float occur=0.;
    for(int i=0;i<20;i++){
      float f=(float(i)+1.)*.05;
      dir=mat2(turn.x,turn.y,-turn.y,turn.x)*dir;
      vec3 delta=point(uv+dir*(.042+.958*f*f)*reach)-p;
      float L2=dot(delta,delta);
      float d=dot(norm,delta)*inversesqrt(L2+1e-7);
      float influence=1.-smoothstep(radius*radius*.022,radius*radius,L2);
      occur+=max(0.,d-.104)*influence;
    }
    return clamp(1.-aoStrength*occur*.114,.39,1.);
  }
  vec3 high(vec3 col) {
    return max(vec3(0.),col-.46);
  }
  void main(){
    vec2 uv=tc;
    vec2 span=uv-.5;
    float corner=dot(span,span);
    // Restrict lateral color separation to the edges of the image.
    vec2 split=corner*span*px*1.82;
    vec3 col=vec3(texture2D(frame,uv+split).r,texture2D(frame,uv).g,texture2D(frame,uv-split).b);
    float occ=visibility(uv);
    vec3 soft=textureLod(frame,uv,1.76).rgb;
    vec3 glow=textureLod(frame,uv,3.45).rgb;
    vec3 haze=textureLod(frame,uv,5.43).rgb;
    vec3 bleed=high(soft)*.15+high(glow)*.27+high(haze)*.37;
    vec2 xTap=vec2(.026,0.);
    bleed+=vec3(.05,.094,.197)*(high(textureLod(frame,uv+xTap,4.).rgb)+high(textureLod(frame,uv-xTap,4.).rgb));
    col=col*occ+bloomStrength*bleed;
    col+=vec3(.004,.009,.016)*(.32+.68*col.b);
    col+=haze*vec3(.008,.014,.017);
    col=mix(col,soft,.043);
    col*=vec3(1.005,1.,.99);
    col=mix(vec3(dot(col,vec3(.2126,.7152,.0722))),col,1.054);
    col=pow(max(vec3(0.),col),vec3(1.206,1.178,1.157));
    col*=1.-corner*.575;
    // Shoulder preserves the outlines of bright enamel next to strip lights.
    vec3 highPart=max(vec3(0.),col-.68);
    col=col-highPart+(highPart/(1.+highPart*1.55));
    gl_FragColor=vec4(col,1.);
    #include <colorspace_fragment>
  }
`
export function createLens(renderer, camera) {
  const pass = new T.Scene(),
    ortho = new T.OrthographicCamera(-1, 1, 1, -1, 0, 1)
  const rt = new T.WebGLRenderTarget(2, 2, {
    depthTexture: new T.DepthTexture(2, 2, T.UnsignedIntType),
    samples: 4,
    generateMipmaps: true,
    minFilter: T.LinearMipmapLinearFilter,
    magFilter: T.LinearFilter,
  })
  const u = {
    frame: { value: rt.texture },
    depths: { value: rt.depthTexture },
    scale: { value: new T.Vector2() },
    clip: { value: new T.Vector2(camera.near, camera.far) },
    px: { value: new T.Vector2() },
    aoStrength: { value: 1.26 },
    bloomStrength: { value: 0.87 },
  }
  const material = new T.ShaderMaterial({
    vertexShader,
    fragmentShader,
    uniforms: u,
    depthWrite: false,
    depthTest: false,
  })
  const screen = new T.Mesh(new T.PlaneGeometry(2, 2), material)
  screen.frustumCulled = false
  pass.add(screen)
  const resolution = new T.Vector2()
  function render(scene, draw, eye = camera) {
    renderer.getDrawingBufferSize(resolution)
    const k = Math.tan((eye.getEffectiveFOV() * Math.PI) / 360)
    u.scale.value.set(k * eye.aspect, k)
    u.clip.value.set(eye.near, eye.far)
    u.px.value.set(1 / resolution.x, 1 / resolution.y)
    rt.setSize(resolution.x, resolution.y)
    const output = renderer.getRenderTarget()
    renderer.setRenderTarget(rt)
    try {
      if (draw) draw()
      else renderer.render(scene, eye)
    } finally {
      renderer.setRenderTarget(output)
    }
    renderer.render(pass, ortho)
  }
  return { render, rt, u }
}
