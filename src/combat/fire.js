import * as T from 'three'

// Advect folds of noise through expanding shells. One quad per knot of
// burning gas. Premultiplied output can add light AND blot out stars as
// the cooler sheath overtakes the flame.
export function fireballs(scene, interior = false) {
  const capacity = 112
  const geo = new T.InstancedBufferGeometry().copy(new T.PlaneGeometry(2, 2))
  geo.instanceCount = 0
  const centers = new T.InstancedBufferAttribute(new Float32Array(capacity * 4), 4)
  const phases = new T.InstancedBufferAttribute(new Float32Array(capacity * 4), 4)
  for (const [name, attr] of [
    ['centerSize', centers],
    ['evolution', phases],
  ]) {
    geo.setAttribute(name, attr.setUsage(T.DynamicDrawUsage))
  }
  let seed = 347731
  const bytes = new Uint8Array(128 * 128 * 4)
  for (let i = 0; i < bytes.length; i++) {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
    bytes[i] = seed >>> 24
  }
  const noise = new T.DataTexture(bytes, 128, 128)
  noise.wrapS = noise.wrapT = T.RepeatWrapping
  noise.magFilter = T.LinearFilter
  noise.minFilter = T.LinearMipmapLinearFilter
  noise.generateMipmaps = true
  noise.needsUpdate = true
  const mat = new T.ShaderMaterial({
    uniforms: { noiseField: { value: noise } },
    defines: interior ? { INTERIOR: 1 } : {},
    transparent: true,
    premultipliedAlpha: true,
    depthWrite: false,
    vertexShader: `
      attribute vec4 centerSize,evolution;
      varying vec4 phase;
      varying vec2 local;
      void main(){
        phase=evolution;
        local=position.xy;
        vec4 p=modelViewMatrix*vec4(centerSize.xyz,1.);
        p.xy+=local*centerSize.w*vec2(1.,mix(.59,1.13,phase.w));
        gl_Position=projectionMatrix*p;
      }`,
    fragmentShader: `
      uniform sampler2D noiseField;
      varying vec4 phase;
      varying vec2 local;
      vec4 curl(vec2 p){return texture2D(noiseField,p/128.);}
      void main(){
        float r=dot(local,local);
        if(r>.995)discard;
        float age=phase.x;
        vec2 st=local*3.4+phase.yz;
        vec2 wind=vec2(.81,-2.9)*age;
        vec4 a=curl(st+wind);
        vec4 b=curl(st*2.48+2.6*a.rg+wind.yx);
        vec4 c=curl(st*5.6+a.ba+1.5*b.rg-wind);
        vec4 d=curl(st*15.+1.7*c.br-2.4*wind);
        float f=dot(vec4(a.x,b.y,c.z,d.w)-.5,vec4(.86,.63,.34,.21));
        float depth=.44-r+f*.75;
        float mask=smoothstep(-.155,.2,depth)*(1.-smoothstep(.67,.99,r));
        float life=1.-smoothstep(.52,1.,age);
        float heat=clamp(.85+.46*phase.w+.87*f-.79*r-age*1.97,0.,1.4);
        vec3 gas=mix(vec3(.032,.022,.031),vec3(.21,.144,.109),clamp(.42+f,0.,1.));
        gas*=.52+.48*life;
        gas+=vec3(.94,.219,.047)*smoothstep(.06,.5,heat);
        gas+=vec3(.28,.51,.26)*smoothstep(.49,.94,heat);
        gas+=vec3(.4,.44,.56)*smoothstep(.8,1.24,heat);
        #ifdef INTERIOR
          // Retain hot orange folds as overlapping lobes fill the cabin.
          gas=gas/(1.+gas*vec3(.5,.97,1.38))*vec3(1.16,1.18,1.14);
          gas+=vec3(.17,.32,.39)*smoothstep(.99,1.39,heat);
        #endif
        float cover=mask*life;
        gl_FragColor=vec4(gas*cover,.89*cover);
      }`,
  })
  const mesh = new T.Mesh(geo, mat)
  mesh.frustumCulled = false
  mesh.renderOrder = 1
  scene.add(mesh)
  return {
    mesh,
    begin() {
      geo.instanceCount = 0
    },
    add(p, size, age, h) {
      if (geo.instanceCount >= capacity || age >= 1 || age < 0 || size <= 0.001) return
      const i = geo.instanceCount++
      centers.setXYZW(i, p.x, p.y, p.z, size)
      phases.setXYZW(i, age, (h * 79.4) % 128, (h * 13.4) % 128, h % 1)
    },
    flush() {
      mesh.visible = geo.instanceCount > 0
      centers.needsUpdate = phases.needsUpdate = true
    },
  }
}
