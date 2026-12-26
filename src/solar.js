// Earth and the solar limb share identical lighting on both sides of the glass.
export const solar = /* glsl */ `
  // Tilt the polar axis into the image so we can watch weather systems
  // move across the ocean instead of looking straight down at the pole.
  vec2 sphericalUV(vec3 n) {
    n.yz = mat2(0.8021, 0.5972, -0.5972, 0.8021) * n.yz;
    return vec2(atan(n.x, n.z) * (0.5 / PI) + 0.202 + t * 0.00049,
                asin(n.y) / PI + 0.5);
  }

  vec3 earth(vec3 n, float daylight) {
    vec2 uv = sphericalUV(n);
    vec2 wind = uv - vec2(t * 0.00008, 0.013*sin(t*0.001));
    vec3 albedo = texture2D(surface, uv).rgb;
    vec3 cities = texture2D(night, uv).rgb;
    float sea = smoothstep(0.04, 0.23, albedo.b - albedo.r);
    float cover = texture2D(clouds, wind).r;
    float fine = texture2D(clouds, wind * vec2(3.4,2.6) - vec2(.23+t*.00019,.97)).r;
    float detail = texture2D(clouds, vec2(11.*wind.x, .47+.27*sin(wind.y*39.))).r;
    float shadow = texture2D(clouds, wind + vec2(-0.00085, 0.00165)).r;
    float density = clamp(cover * (.87 + fine*.65 + detail*.43) + fine*.11, 0., 1.);
    vec3 land = mix(albedo * vec3(0.85, 0.99, 1.2), vec3(0.034, 0.23, 0.46), sea);
    float glint = max(0., dot(n, normalize(vec3(-0.42, 0.88, 0.29))));
    land += vec3(0.63, 0.52, 0.40) * pow(glint, 54.) * sea;
    land *= 1. - 0.66 * shadow;
    float glimmer=texture2D(clouds,wind+vec2(.0005,-.0007)).r;
    land += sea*vec3(.16,.22,.25)*pow(glint,94.)*(1.-shadow);
    vec3 cloud = vec3(0.95, 0.985, 1.) * (0.87 + 0.11*fine + 0.25*detail);
    vec3 color = mix(land, cloud, smoothstep(0., 0.83, density));
    color += vec3(.32,.28,.22)*(cover-shadow)+.13*(cover-glimmer);

    // Surface tint transitions through violet at the terminator.
    vec3 light = mix(vec3(.033,.053,.11), vec3(1.07, 1.11, 1.15), daylight);
    color *= light;
    // A warm light map comes through the thin high cloud on the night side.
    vec3 lamps = max(vec3(0.), cities - vec3(.05,.05,.10)) * vec3(1.88,1.41,.75);
    color += lamps * (1. - daylight) * (1. -.85*density);
    color+=vec3(.45,.58,.87)*weather(n.xy+vec2(.36,-.74),t)*cover*(1.-daylight);
    float airMass = pow(1. - n.z, 4.);
    color = mix(color, vec3(0.20, 0.54, 0.98)*(.18+.82*daylight), airMass*.9);
    color += vec3(.018, .052, .126) * (daylight+.39);
    return color;
  }

  vec3 sunrise(vec2 q, float altitude) {
    float d = length(q);
    float r = 0.020;
    float disc = 1. - smoothstep(r-0.002, r+0.002, d);
    float angle = atan(q.y,q.x);
    float shafts = 0.5 + 0.5 * sin(angle*12.);
    float glow = .099/(d+.023) * exp(-d*3.1);
    float aureole = pow(shafts, 15.)*exp(-d*11.) * (1. + .34*cos(angle*10.));
    float sky = smoothstep(-.024, .012, altitude);
    vec3 c = vec3(1.5, 1.3, 1.03) * (disc + .29*aureole*flares) * sky;
    c += mix(vec3(1.,.42,.21),vec3(1.,.82,.64), exp(-d*6.)) * glow * (.39+.61*sky);
    c += vec3(1.,.4,.085) * exp(-abs(altitude)*47. - d*5.);
    // A two-scale anamorphic diffraction streak with a white core.
    float x = abs(q.x), y = abs(q.y);
    c += flares * vec3(.59,.74,1.) * (.36*exp(-x*2.1-y*196.) + .16*exp(-x*1.9-y*52.));
    c += flares * vec3(1.,.81,.61) * exp(-x*4.8-y*498.);
    return c;
  }
`
