import * as T from 'three'
import { warbirdScale } from './encounter.js'

// A continuous upper crescent and a second, forward-swept spar curl around
// two open bays. Each rib is a tapered elliptical section. Build these into
// one draw, retaining a pivot per piece for the final breakup.
export function raider() {
  const pos = [],
    normal = [],
    palette = [],
    uv = [],
    groups = [],
    indices = []
  const jade = [0.105, 0.198, 0.189],
    jade2 = [0.173, 0.282, 0.274],
    dark = [0.061, 0.138, 0.163],
    gunmetal = [0.129, 0.219, 0.241],
    black = [0.022, 0.043, 0.065],
    copper = [0.6, 0.407, 0.225],
    pearl = [0.54, 0.64, 0.52],
    light = [0.34, 1.42, 0.74],
    glass = [0.18, 0.84, 0.64]
  let serial = 0
  // Row = station, transverse center, altitude, half beam, half thickness, camber.
  function shell(rows, color, side = 0, count = 16) {
    const pivot = rows[Math.floor(rows.length / 2)]
    const part = ++serial
    const point = (i, angle) => {
      const [d, center, y, w, h, skew = 0] = rows[i]
      const x = w * Math.cos(angle)
      const rise = y + h * Math.sin(angle) + skew * x
      return side ? [d * side, rise, center + x] : [center + x, rise, d]
    }
    let span = 0
    for (let i = 0; i < rows.length; i++) {
      if (i) span += Math.abs(rows[i][0] - rows[i - 1][0])
      for (let j = 0; j <= count; j++) {
        const theta = (2 * Math.PI * j) / count
        const v = point(i, theta)
        pos.push(...v)
        palette.push(...color)
        groups.push(side ? side * pivot[0] : pivot[1], pivot[2], side ? pivot[1] : pivot[0], part)
        uv.push(span, j / count)
        const a = new T.Vector3()
          .fromArray(point(i, theta + 0.004))
          .sub(new T.Vector3().fromArray(point(i, theta - 0.004)))
        const b = new T.Vector3()
          .fromArray(point(Math.min(i + 1, rows.length - 1), theta))
          .sub(new T.Vector3().fromArray(point(Math.max(i - 1, 0), theta)))
        const n = a.cross(b).normalize()
        if (
          (n.y * Math.sin(theta) < 0 && Math.abs(Math.sin(theta)) > 0.01) ||
          (Math.abs(Math.sin(theta)) <= 0.01 && (side ? n.z : n.x) * Math.cos(theta) < 0)
        )
          n.negate()
        normal.push(...n.toArray())
        if (i && j) {
          const c = pos.length / 3 - 1,
            d = c - count - 1
          indices.push(d - 1, c - 1, d, c - 1, c, d)
        }
      }
    }
  }
  // Keel, recessed forward emitter and upper carapace.
  shell(
    [
      [-16, 0, 0.2, 0.2, 0.14],
      [-12, 0, 0.32, 2, 1.05],
      [-7, 0, 0.56, 4.3, 2.3],
      [-3, 0, 0.8, 5, 2.62],
      [2, 0, 1, 4.3, 2.6],
      [5, 0, 0.82, 3.1, 2.1],
      [8, 0, 0.72, 2.12, 1.22],
      [12, 0, 0.32, 0.26, 0.17],
    ],
    dark,
  )
  shell(
    [
      [-13, 0, 1.08, 0.21, 0.15],
      [-9, 0, 1.43, 2.32, 1.22],
      [-3, 0, 2.16, 4.6, 2.42],
      [2, 0, 2.72, 4.38, 2.58],
      [6, 0, 2.63, 3.56, 2.14],
      [9, 0, 2.15, 2.28, 1.59],
      [12, 0, 1.19, 1.36, 0.93],
      [14.4, 0, 0.21, 0.22, 0.22],
    ],
    jade2,
    0,
    24,
  )
  shell(
    [
      [-10, 0, 1.8, 0.21, 0.29],
      [-3, 0, 3.76, 2.56, 1.14],
      [1, 0, 4.3, 2.61, 1.39],
      [5, 0, 4.49, 1.96, 0.97],
      [7, 0, 4.28, 1.11, 0.49],
      [8.7, 0, 3.3, 0.1, 0.15],
    ],
    jade,
  )
  shell(
    [
      [0.1, 0, 5.48, 0.36, 0.2],
      [3, 0, 5.54, 0.86, 0.47],
      [5, 0, 5.26, 0.84, 0.31],
      [6.72, 0, 4.88, 0.29, 0.11],
    ],
    gunmetal,
  )
  shell(
    [
      [-12, 0, -1, 0.34, 0.07],
      [-4, 0, -2.11, 3.17, 0.98],
      [1, 0, -2.13, 3.2, 1.39],
      [7, 0, -1.6, 2, 0.83],
      [11, 0, -1.42, 0.58, 0.23],
    ],
    jade,
  )
  shell(
    [
      [7, 0, -0.38, 0.95, 0.8],
      [10, 0, -0.6, 1.27, 0.97],
      [11.4, 0, -0.63, 1.16, 0.88],
      [11.85, 0, -0.59, 0.86, 0.71],
    ],
    black,
  )
  shell(
    [
      [11.5, 0, -0.64, 0.75, 0.62],
      [11.94, 0, -0.58, 0.69, 0.56],
      [12.2, 0, -0.6, 0.39, 0.35],
    ],
    light,
  )
  // The heavy hull has a recessed hangar between two stacks of armor.
  // Keep the pilot house proud of the shoulders in a head-on silhouette.
  shell(
    [
      [-18, 0, 0, 0.1, 0.1],
      [-10, 0, 1, 5.3, 3],
      [-5, 0, 1, 7.2, 4.1],
      [2, 0, 1, 6.4, 3.94],
      [6, 0, 1.2, 5.15, 2.83],
      [10, 0, 1, 3.51, 1.84],
      [12, 0, 1, 1.46, 0.42],
    ],
    jade,
    0,
    24,
  )
  shell(
    [
      [-15, 0, 1.19, 0.05, 0.1],
      [-6, 0, 4.4, 3.6, 1.53],
      [0.1, 0, 5.26, 3.17, 1.6],
      [5, 0, 5.01, 2.8, 1.32],
      [8, 0, 4.22, 1.85, 0.93],
      [11.85, 0, 1.63, 0.17, 0.17],
    ],
    gunmetal,
  )
  shell(
    [
      [-6, 0, 5.21, 0.34, 0.39],
      [0.18, 0, 6.38, 2.15, 0.81],
      [2.8, 0, 6.42, 1.62, 0.93],
      [6.27, 0, 5.68, 0.33, 0.3],
    ],
    jade2,
  )
  shell(
    [
      [-15, 0, -1.21, 0.09, 0.09],
      [-7, 0, -3.57, 4.56, 1.81],
      [2, 0, -4.09, 4.2, 1.88],
      [6, 0, -3.93, 3.1, 1.37],
      [11, 0, -3.14, 1.54, 0.96],
      [14, 0, -2.61, 0.32, 0.2],
    ],
    gunmetal,
  )
  shell(
    [
      [-11, 0, -3.04, 0.4, 0.41],
      [-5, 0, -5.17, 2.17, 1.24],
      [2, 0, -5.79, 1.82, 1.23],
      [7, 0, -5.09, 0.94, 0.63],
      [11, 0, -3.6, 0.17, 0.13],
    ],
    dark,
  )
  for (const side of [-1, 1]) {
    // The crescent, trailing feathers and a thin metallic leading edge.
    shell(
      [
        [2, -1, 1.77, 6.9, 1.3],
        [5, -2.3, 3.3, 7.74, 1.72],
        [9, -3.3, 4.33, 8.8, 1.3],
        [13, -4, 4.71, 8.64, 1.03],
        [17, -4.6, 4.28, 7.7, 1.04, 0.006],
        [21, -4.6, 2.89, 5.8, 1.15, 0.04],
        [24, -3.2, 0.92, 4.3, 0.89, 0.068],
        [26, -1.4, -1.44, 1.62, 0.64],
        [26.5, 0.1, -2.4, 0.1, 0.13],
      ],
      jade,
      side,
    )
    shell(
      [
        [3, 5, 1.05, 0.64, 0.28],
        [6, 5.19, 2.56, 1.42, 0.62],
        [10, 5, 3.9, 1.37, 0.76],
        [15, 3.77, 4.19, 1.4, 0.63],
        [19, 2.76, 3.35, 1.16, 0.64],
        [22, 1.8, 2.06, 1, 0.6],
        [24.8, 1, 0.14, 0.47, 0.4],
      ],
      gunmetal,
      side,
    )
    shell(
      [
        [4.4, 6, 1.73, 0.23, 0.16],
        [7, 6.6, 3.13, 0.24, 0.16],
        [10, 6.43, 3.86, 0.24, 0.15],
        [15, 5.11, 4.1, 0.17, 0.09],
        [19, 3.88, 3.2, 0.15, 0.07],
        [22, 2.8, 2, 0.12, 0.05],
      ],
      copper,
      side,
      8,
    )
    for (let i = 0; i < 5; i++) {
      const r = i * 2.64
      const y = [3.96, 4.6, 4.79, 4.6, 4.07][i]
      shell(
        [
          [4.9 + r, 3, y - 0.5, 0.18, 0.14],
          [6.8 + r, -1, y + 0.71, 4.46, 0.9],
          [7.78 + r, -6.3, y + 1.01, 6, 0.79],
          [8.28 + r, -10.98, y + 0.61, 4.78, 0.47],
          [8.5 + r, -16.4 + r * 0.43, y + 0.17, 0.25, 0.04],
        ],
        i % 2 ? jade2 : jade,
        side,
        10,
      )
    }
    // Lower return spars are separated by a wide void from the main shell.
    shell(
      [
        [1.75, 1, -2, 3.6, 0.72],
        [4.7, 0, -3.72, 3.74, 0.91],
        [10, -0.31, -5.13, 3.6, 0.72],
        [15, -0.18, -5.49, 3.46, 0.67],
        [19, 0.71, -4.93, 3.54, 0.74],
        [22, 1.69, -3.77, 3.5, 0.96],
        [24, 3, -1.64, 3.17, 0.7],
        [24.7, 3, -0.28, 2, 0.4],
      ],
      jade,
      side,
    )
    shell(
      [
        [3, 4, -2.61, 0.64, 0.18],
        [6, 3.72, -4.08, 1.17, 0.47],
        [10, 3.38, -5.14, 1.22, 0.36],
        [15, 3.27, -5.54, 1.22, 0.29],
        [19, 4.17, -5.13, 0.74, 0.37],
        [23.25, 5.3, -3.09, 0.25, 0.12],
      ],
      gunmetal,
      side,
    )
    shell(
      [
        [5.66, 4.94, -4.13, 0.1, 0.08],
        [10, 4.61, -5.14, 0.14, 0.07],
        [15, 4.5, -5.56, 0.14, 0.06],
        [18, 4.84, -5.21, 0.1, 0.05],
      ],
      glass,
      side,
      8,
    )
    // Engine pods, keel knives and claw lights.
    const pod = (rows, c, n) =>
      shell(
        rows.map(([z, x, ...rest]) => [z, x * side, ...rest]),
        c,
        0,
        n,
      )
    // Load-bearing shoulders, descending into swept armor at each nacelle.
    // The gap between the two wings remains clear through the gun decks.
    shell(
      [
        [1, -4, 2.3, 7.6, 1.92],
        [5, -5, 3.17, 9.6, 2.74],
        [10, -5.3, 4.28, 9.48, 2.31],
        [15, -6, 4.83, 8.96, 2.07],
        [19, -6.9, 4.1, 8.1, 1.85],
        [23, -6, 2.57, 6.4, 1.51],
        [26.1, -2, 0.08, 3.7, 1.29],
        [28, -1, -2.32, 0.15, 0.08],
      ],
      jade2,
      side,
      20,
    )
    shell(
      [
        [1, -1, -3.1, 5.7, 1.79],
        [6, -0.45, -3.61, 6.23, 1.35],
        [11, 0.07, -4.77, 4.47, 1.14],
        [16, 0.45, -5.37, 4.36, 0.91],
        [21, 0.39, -4.63, 4.48, 1.38],
        [24.15, 0.19, -1.77, 2.25, 0.51],
      ],
      dark,
      side,
    )
    for (let j = 0; j < 5; j++) {
      const x = 5 + j * 3.92
      const h = [5.16, 6.03, 6.53, 6.35, 5.06][j]
      const nose = 5.3 - j * 1.51
      pod(
        [
          [nose - 24, x + 4.5, h - 3.16, 0.07, 0.06],
          [nose - 16, x + 2.7, h - 0.31, 1.48, 0.69],
          [nose - 10, x + 1.61, h, 2.15, 0.87],
          [nose - 5, x + 0.38, h - 0.41, 2.08, 0.69],
          [nose - 1, x - 0.6, h - 1.25, 1.01, 0.45],
          [nose, x - 0.78, h - 1.82, 0.07, 0.1],
        ],
        j % 2 ? jade : gunmetal,
      )
      pod(
        [
          [nose - 14, x + 2.48, h + 0.44, 0.17, 0.09],
          [nose - 10, x + 1.61, h + 0.86, 0.14, 0.11],
          [nose - 5, x + 0.38, h + 0.27, 0.14, 0.08],
          [nose - 1, x - 0.64, h - 0.84, 0.03, 0.04],
        ],
        j === 2 ? copper : jade2,
        8,
      )
    }
    // Forward command decks slope inward to the plasma throat.
    pod(
      [
        [-11, 6.8, 0.65, 0.34, 0.13],
        [-5, 5.5, 1.54, 2.71, 2.94],
        [2, 5.8, 2.6, 2.74, 2.31],
        [7, 4.64, 2.09, 2.26, 2.12],
        [11, 3.48, 1.23, 1.71, 1.3],
        [14.2, 1.4, -0.41, 0.13, 0.22],
      ],
      jade2,
    )
    pod(
      [
        [-11, 6.7, -1.22, 0.37, 0.12],
        [-6, 6.1, -1.03, 2.37, 2.46],
        [2, 5.26, -1.19, 2.28, 2.54],
        [8, 4.69, -1.76, 1.39, 1.73],
        [13.5, 2.31, -2.71, 0.22, 0.16],
      ],
      dark,
    )
    pod(
      [
        [-17, 25, 3.13, 0.15, 0.19],
        [-11, 24.74, 1.16, 2.18, 2.07],
        [-6, 24.67, 0.15, 2.71, 2.76],
        [1, 23.61, -1.28, 3.15, 2.63],
        [5, 23.37, -2.04, 2.75, 1.97],
        [8.9, 22.7, -2.2, 1.16, 0.86],
      ],
      jade,
    )
    pod(
      [
        [-12, 25.44, 1.03, 0.48, 0.14],
        [-6, 26.7, 0.14, 1.34, 0.99],
        [2, 26.21, -0.93, 1.5, 1.16],
        [7, 25.5, -2.45, 1.21, 0.88],
        [11, 24.21, -4.03, 0.1, 0.11],
      ],
      gunmetal,
    )
    pod(
      [
        [-9, 26.79, 1.48, 0.14, 0.15],
        [-3, 27.63, 0.34, 0.31, 0.27],
        [3.8, 26.93, -1.07, 0.33, 0.31],
        [6.8, 26.45, -2.21, 0.22, 0.2],
        [10.4, 24.54, -3.81, 0.06, 0.03],
      ],
      glass,
      8,
    )
    pod(
      [
        [-14, 23, 1.41, 0.16, 0.09],
        [-10, 23.6, 0.65, 1.3, 1.21],
        [-5, 23.55, 0.09, 2.06, 1.74],
        [2, 23, -0.92, 2.35, 1.74],
        [7, 22.7, -1.82, 1.36, 1.31],
        [10, 22.29, -2.16, 0.41, 0.3],
      ],
      dark,
    )
    pod(
      [
        [-10, 23.92, 1.19, 0.62, 0.32],
        [-4, 23.97, 1.2, 1.77, 1.16],
        [2, 23.57, 0.29, 2.04, 1.13],
        [6.5, 23.05, -0.72, 1.5, 0.88],
        [9.2, 22.41, -1.31, 0.4, 0.23],
      ],
      jade2,
    )
    pod(
      [
        [-7, 24, -0.4, 0.14, 0.14],
        [0, 23.25, -1.87, 2.2, 1.36],
        [4.9, 22.86, -2.54, 1.96, 1.19],
        [8, 22.27, -3.19, 1.43, 0.69],
        [14.6, 21.2, -4.6, 0.04, 0.056],
      ],
      jade,
    )
    pod(
      [
        [6, 22.7, -1.71, 1.23, 0.43],
        [9.35, 22.35, -1.98, 1.04, 0.57],
        [9.89, 22.28, -2, 0.6, 0.26],
      ],
      light,
    )
    for (let i = 0; i < 4; i++)
      pod(
        [
          [-6 + i * 2.6, 25.64 - i * 0.18, 0.44 - i * 0.32, 0.12, 0.11],
          [-4.23 + i * 2.6, 25.72 - i * 0.16, 0.26 - i * 0.32, 0.13, 0.16],
        ],
        glass,
        8,
      )
    // Raised shoulder armour, mandibles and narrow green eye.
    pod(
      [
        [-4, 4.2, 3.7, 1.42, 0.39],
        [0.6, 4.43, 3.6, 2.16, 0.79],
        [4.3, 4.21, 3.46, 1.98, 0.83],
        [9.6, 2.54, 2.78, 0.74, 0.57],
        [12.9, 1.12, 1.81, 0.14, 0.09],
      ],
      jade,
    )
    pod(
      [
        [4.3, 3.9, 2.82, 0.68, 0.19],
        [9, 2.93, 2.33, 0.77, 0.32],
        [11.9, 1.74, 1.53, 0.35, 0.12],
        [12.75, 1.26, 1.24, 0.09, 0.05],
      ],
      black,
    )
    pod(
      [
        [6, 3.81, 2.84, 0.29, 0.09],
        [9.6, 2.94, 2.28, 0.47, 0.16],
        [12.14, 1.76, 1.47, 0.18, 0.09],
      ],
      light,
    )
    pod(
      [
        [-6, 2.8, -0.29, 0.51, 0.3],
        [1, 4, 0.07, 1.54, 1.56],
        [6.8, 3.42, 0.26, 1.34, 1.21],
        [10.4, 2.64, -0.11, 0.82, 0.67],
        [14, 1.76, -1.76, 0.1, 0.08],
      ],
      jade2,
    )
    pod(
      [
        [8.8, 2.93, -0.26, 0.26, 0.21],
        [12.2, 2.36, -1.14, 0.33, 0.29],
        [14.1, 1.78, -1.76, 0.084, 0.06],
      ],
      copper,
      8,
    )
    for (let i = 0; i < 3; i++) {
      const r = i * 0.38
      shell(
        [
          [4, 6.3, 0.89 + r, 0.09, 0.07],
          [5.8, 6.12, 1.62 + r, 0.11, 0.086],
          [7, 5.7, 2.05 + r, 0.11, 0.072],
        ],
        pearl,
        side,
        8,
      )
    }
  }
  const geometry = new T.BufferGeometry()
  for (const [name, values, width] of [
    ['position', pos, 3],
    ['normal', normal, 3],
    ['color', palette, 3],
    ['uv', uv, 2],
    ['part', groups, 4],
  ]) {
    geometry.setAttribute(name, new T.Float32BufferAttribute(values, width))
  }
  geometry.setIndex(indices)
  const material = new T.ShaderMaterial({
    vertexColors: true,
    side: T.DoubleSide,
    uniforms: {
      clock: { value: 0 },
      hit: { value: new T.Vector4() },
      launch: { value: new T.Vector4() },
      count: { value: 0 },
      burns: { value: Array.from({ length: 6 }, () => new T.Vector4()) },
      reveal: { value: 0 },
      fracture: { value: 0 },
      damage: { value: 0 },
      pulse: { value: 0 },
    },
    vertexShader: `
      attribute vec4 part;
      uniform float fracture;
      varying vec3 p,n,c,eye;
      varying vec2 tile;
      mat2 spin(float a){float f=sin(a),g=cos(a);return mat2(g,f,-f,g);}
      void main(){
        p=position; c=color; tile=uv;
        vec3 v=p, m=normal;
        if(fracture>0.){
          vec3 r=fract(sin(part.w*vec3(3.57,1.05,5.98))*835.23)-.5;
          v-=part.xyz;
          mat2 rot=spin(r.x*fracture*4.);
          v.xy=rot*v.xy;m.xy=rot*m.xy;
          rot=spin(r.y*fracture*3.);
          v.yz=rot*v.yz;m.yz=rot*m.yz;
          // Large sections tumble past the core while smaller ejecta outrun them.
          v+=part.xyz*(1.+fracture*.54)+r*fracture*16.;
        }
        vec4 world=modelViewMatrix*vec4(v,1.);
        n=normalMatrix*m;eye=-world.xyz;
        gl_Position=projectionMatrix*world;
      }`,
    fragmentShader: `
      uniform float clock,reveal,damage,pulse,fracture;
      uniform vec4 burns[6],hit,launch;
      uniform int count;
      varying vec3 p,n,c,eye;
      varying vec2 tile;
      float hash(vec2 a) {return fract(sin(dot(a,vec2(17.31,41.43)))*7501.18);}
      void main(){
        vec2 plates=tile*vec2(.71,9.);
        float f=hash(floor(plates));
        // A wave traverses both wings. The buffer stores premultiplied
        // coverage, so a fading panel reveals the stars directly behind it.
        float cover=.28+.43*abs(p.x)/26.+.066*sin(p.z*.64+p.y*.54-clock*2.2)+.085*f;
        float visible=smoothstep(cover-.21,cover+.14,reveal);
        float transition=4.*reveal*(1.-reveal);
        vec3 N=normalize(n),V=normalize(eye);
        vec3 key=normalize(vec3(-.68,.56,.31));
        vec3 fill=normalize(vec3(.62,.64,-.15));
        float rim=pow(1.-abs(dot(N,V)),2.);
        vec2 d=abs(fract(plates)-.5);
        float line=smoothstep(.429,.495,max(d.x,d.y));
        float ndl=max(dot(N,key),0.);
        vec3 diffuse=c*(vec3(.19,.25,.34)+ndl*vec3(1.44,1.24,1.09)+.63*max(0.,dot(N,fill)));
        diffuse*=.78+.31*f-.25*line;
        vec3 refl=reflect(-V,N);
        vec3 col=diffuse+vec3(.8,.92,1.)*pow(max(0.,dot(refl,fill)),23.)*.74;
        col+=vec3(1.,.79,.54)*pow(max(0.,dot(refl,key)),15.)*.75;
        col+=mix(vec3(.68,.55,.42),vec3(.29,.64,.59),smoothstep(-12.,6.,p.x))*rim*.34;
        col+=vec3(.74,.21,.07)*max(0.,dot(N,vec3(-.77,-.64,0.)))*.31;
        if(c.g>.8) col=c*(.89+.11*sin(clock*3.+p.z*.18)+pulse);
        // Deck lights follow the armor, fading below a pixel at long range.
        vec2 zone=vec2(abs(p.x)+.32*p.z,p.y+.07*p.z);
        vec2 port=zone*vec2(2.25,2.14);
        vec2 aa=max(fwidth(port),.035);
        float block=hash(floor(port*vec2(.19,1.)));
        vec2 lit=1.-smoothstep(vec2(.075,.04),vec2(.22,.135)+.27*aa,abs(fract(port)-.5));
        if(c.g<.8 && block>.62 && abs(N.y)<.77) {
          float light=lit.x*lit.y*(1.-smoothstep(.49,1.24,max(aa.x,aa.y)));
          col+=mix(vec3(.56,1.,.93),vec3(1.,.69,.33),step(.89,block))*light;
        }
        float belt=exp(-abs(p.y-.14*p.z-2.21)*8.)*smoothstep(4.,7.,abs(p.x));
        col=mix(col,vec3(.016,.048,.061),.62*belt);
        col+=vec3(.094,.59,.34)*belt*smoothstep(.16,.33,f);
        col+=vec3(.01,.128,.086)*exp(-.57*abs(p.y+.5))*smoothstep(.36,2.,abs(p.x));
        float scorch=smoothstep(.08,.65,damage)*(1.-smoothstep(.0,3.7,length(p-vec3(4.,2.,4.))+1.1*f));
        scorch+=smoothstep(.47,.89,damage)*(1.-smoothstep(.2,5.,length(p-vec3(-15.,4.,3.))+1.45*f));
        col=mix(col,vec3(.028,.016,.044)+vec3(1.52,.41,.09)*f*f*(.82+.18*sin(3.*clock+p.z)),scorch);
        for(int i=0;i<6;i++){
          if(i>=count)break;
          vec4 mark=burns[i];
          float d=length(p-mark.xyz)/mark.w+.32*(f-.5);
          float edge=exp(-abs(d-.72)*7.);
          vec3 tear=vec3(.032,.02,.033)+vec3(1.1,.29,.026)*edge*(.3+f*f);
          col=mix(col,tear,1.-smoothstep(.69,1.39,d));
        }
        vec3 flare=hit.xyz-p;
        float wash=hit.w/(1.+.043*dot(flare,flare));
        col+=wash*vec3(1.42,.23,.08)*(.56+1.5*c);
        col+=vec3(.25,1.1,.45)*launch.w/(1.+.058*dot(launch.xyz-p,launch.xyz-p));
        vec3 iridescence=mix(vec3(.13,.68,.98),vec3(.24,1.,.65),f);
        vec3 boundary=iridescence*transition*(.26*rim+.66*exp(-19.*abs(cover-reveal)));
        col+=vec3(.48,1.,.65)*pulse*exp(-.14*length(p-vec3(0.,0.,12.)));
        col*=1.-.94*smoothstep(.14,1.36,fracture);
        col+=vec3(1.,.34,.08)*min(fracture*7.,1.)*exp(-fracture*1.8);
        float opacity=visible*(1.-smoothstep(.89,2.24,fracture));
        gl_FragColor=vec4(col*opacity+boundary,opacity);
      }`,
  })
  const model = new T.Mesh(geometry, material)
  model.scale.copy(warbirdScale)
  model.frustumCulled = false
  return model
}
