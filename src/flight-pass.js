import * as T from 'three'
import { spill } from './space.js'
import { breaker, damageLights, scorched } from './combat/response.js'
import { alertLamps } from './combat/exterior.js'

// CPU WebGL fallback for a stationary eye. Keep the depth of the actual
// room so the helm can occlude the moving artwork, even off axis. The
// window, animated displays, HUD and optical sprites are always live.
export function flightPass(renderer, scene, camera, bow) {
  // The fallback uses angular recoil about a fixed eye. Render an overscan
  // margin once and reproject its color AND depth with the live camera.
  const rest = new T.PerspectiveCamera()
  const light = { value: new T.Vector3() }
  const project = { value: new T.Matrix4() },
    unproject = { value: new T.Matrix4() }
  const margin = new T.Vector2()
  // Portrait tracking changes yaw continuously. Reuse the existing depth
  // image while all four new corners fit, with space for recoil and drift.
  const crop = new T.Matrix4(),
    corner = new T.Vector3()
  let tracking = false,
    trackAspect = 0
  function coversView() {
    if (
      !valid ||
      trackAspect !== camera.aspect ||
      !rest.position.equals(camera.position) ||
      rest.fov !== camera.fov
    )
      return false
    camera.updateMatrixWorld()
    crop
      .multiplyMatrices(rest.projectionMatrix, rest.matrixWorldInverse)
      .multiply(camera.matrixWorld)
      .multiply(camera.projectionMatrixInverse)
    for (let i = 0; i < 4; i++) {
      corner.set(i & 1 ? 1 : -1, i & 2 ? 1 : -1, 0).applyMatrix4(crop)
      if (corner.z > 1 || Math.abs(corner.x) > 0.82 || Math.abs(corner.y) > 0.85) return false
    }
    return true
  }
  function prepare(idle = false, track = false) {
    if (track && tracking && coversView()) return rest
    tracking = track
    trackAspect = camera.aspect
    rest.copy(camera, false)
    // A forward stretch exposes more scenery above the helm at launch.
    // Reserve per-axis headroom once per pose, including at maximum zoom.
    // The projection and target grow together to keep native texel density.
    const aspect = camera.aspect
    const tight = Math.max(0, 1 / Math.tan((camera.fov * Math.PI) / 360) - 1.5)
    if (idle) margin.set(1.025 + 0.02 / aspect, 1.029 + 0.008 * aspect)
    else margin.set(1.485 + 0.074 / aspect + 0.027 * tight, 1.47 + 0.046 * aspect + 0.024 * tight)
    rest.zoom = 1 / margin.y
    rest.aspect = (aspect * margin.x) / margin.y
    rest.updateProjectionMatrix()
    rest.updateMatrixWorld()
    return rest
  }
  // Layer 0 remains intact for normal rendering and interaction raycasts.
  const dynamic = 1,
    fixed = 2
  scene.traverse((o) => {
    if (
      o.isSprite ||
      o.name === 'Forward observation glass' ||
      o.name === 'Window HUD' ||
      o.material?.userData?.animatedPanel
    )
      o.layers.enable(dynamic)
    else o.layers.enable(fixed)
  })
  const target = new T.WebGLRenderTarget(1, 1, {
    depthTexture: new T.DepthTexture(1, 1, T.UnsignedIntType),
    minFilter: T.LinearFilter,
    magFilter: T.LinearFilter,
  })
  const screen = new T.Scene()
  const ortho = new T.OrthographicCamera(-1, 1, 1, -1, 0, 1)
  const quad = new T.Mesh(
    new T.PlaneGeometry(2, 2),
    new T.ShaderMaterial({
      uniforms: {
        light,
        base: { value: target.texture },
        depths: { value: target.depthTexture },
        spill,
        alertLamps,
        breaker,
        ...damageLights,
        restToWorld: { value: new T.Matrix4() },
        project,
        unproject,
      },
      vertexShader: `
      varying vec2 tc;
      void main(){tc=uv;gl_Position=vec4(position.xy,0.,1.);}
    `,
      fragmentShader: `
      varying vec2 tc;
      uniform sampler2D base,depths;
      uniform vec3 spill,light,breaker;
      uniform float alertLamps;
      uniform mat4 project,unproject,restToWorld;
      ${scorched}
      void main(){
        vec4 v=project*vec4(tc*2.-1.,0.,1.);
        vec2 ndc=v.xy/v.w;
        vec2 uv=ndc*.5+.5;
        float depth=texture2D(depths,uv).x;
        vec4 pos=unproject*vec4(ndc,depth*2.-1.,1.);
        gl_FragDepth=depth>=1.?1.:clamp(pos.z/pos.w*.5+.5,0.,1.);
        vec3 c=texture2D(base,uv).rgb;
        float beam=.18+.82*light.z*(1.-smoothstep(.28,.85,length(tc-light.xy)));
        c+=alertLamps*(vec3(.024,.003,.002)+c*vec3(.22,-.43,-.49));
        c*=1.-.54*breaker.z;
        c+=breaker.y*(.061+.4*c)*(.75+.62*breaker.x*(tc.x-.5));
        c+=spill*(.057+.43*c)*beam;
        if(faults>0 && depth<1.){
          vec4 p=restToWorld*vec4(ndc,depth*2.-1.,1.);
          c=damagedFinish(c,p.xyz/p.w);
        }
        gl_FragColor=vec4(c,1.);
        #include <colorspace_fragment>
      }`,
    }),
  )
  screen.add(quad)
  const matrix = new T.Matrix4(),
    previous = new T.Matrix4(),
    size = new T.Vector2()
  const tint = new T.Vector3()
  let valid = false
  function render() {
    renderer.getDrawingBufferSize(size)
    size.multiply(margin).ceil()
    matrix.multiplyMatrices(rest.projectionMatrix, rest.matrixWorldInverse)
    project.value.copy(matrix).multiply(camera.matrixWorld).multiply(camera.projectionMatrixInverse)
    unproject.value.copy(project.value).invert()
    if (!valid || target.width !== size.x || target.height !== size.y || !previous.equals(matrix)) {
      target.setSize(size.x, size.y)
      previous.copy(matrix)
      rest.layers.set(fixed)
      quad.material.uniforms.restToWorld.value.copy(matrix).invert()
      const active = damageLights.faults.value
      damageLights.faults.value = 0
      const warning = alertLamps.value
      alertLamps.value = 0
      tint.copy(spill.value)
      spill.value.setScalar(0)
      valid = false
      const output = renderer.getRenderTarget()
      try {
        renderer.setRenderTarget(target)
        renderer.render(scene, rest)
        valid = true
      } finally {
        renderer.setRenderTarget(output)
        damageLights.faults.value = active
        alertLamps.value = warning
        spill.value.copy(tint)
      }
    }
    // Center the cached optical wash on the same bow reference as the live window.
    const v = light.value.copy(bow).applyMatrix4(camera.matrixWorldInverse)
    const facing = T.MathUtils.smoothstep(-v.z, 0.01, 0.35)
    if (facing > 0) {
      v.applyMatrix4(camera.projectionMatrix)
      v.set(v.x * 0.5 + 0.5, v.y * 0.5 + 0.5, facing)
    } else v.setScalar(0)
    renderer.render(screen, ortho)
    const background = scene.background
    scene.background = null
    camera.layers.set(dynamic)
    renderer.autoClear = false
    try {
      renderer.render(scene, camera)
    } finally {
      camera.layers.set(0)
      scene.background = background
      renderer.autoClear = true
    }
  }
  return {
    prepare,
    render,
    invalidate() {
      valid = false
    },
  }
}
