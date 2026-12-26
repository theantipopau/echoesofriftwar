import * as THREE from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { frameUniforms, uNoise } from './shaders'

/** Metres across and high of the sheet a rift is drawn on. The tear itself is narrower: the rest is for its light. */
const [WIDE, TALL] = [7, 10.6]
const sheet = new THREE.PlaneGeometry(WIDE, TALL).translate(0, TALL / 2 - 0.2, 0)

const VERTEX = /* glsl */ `
  varying vec2 vAt; varying vec3 vWorld; varying float vFoot;
  void main() {
    vAt = position.xy;
    // It faces whoever looks at it, from every side at once.
    vec3 middle = modelMatrix[3].xyz;
    vFoot = middle.y;
    vec2 away = normalize(cameraPosition.xz - middle.xz + 1e-4);
    vWorld = middle + vec3(away.y, 0.0, -away.x) * position.x + vec3(0.0, position.y, 0.0);
    gl_Position = projectionMatrix * viewMatrix * vec4(vWorld, 1.0);
  }`

const FRAGMENT = /* glsl */ `
  varying vec2 vAt; varying vec3 vWorld; varying float vFoot;
  uniform float uTime; uniform float uNight; uniform float uOpen; uniform highp sampler2D uNoise;
  float noise(vec2 p) { vec2 i = floor(p), f = p - i; return textureLod(uNoise, (i + f * f * (3.0 - 2.0 * f) + 0.5) / 256.0, 0.0).r; }
  float fbm(vec2 p) { return noise(p) * 0.55 + noise(p * 2.3 + 7.1) * 0.29 + noise(p * 5.1 + 3.7) * 0.16; }
  // Straight from one chance height to the next, so that the edge has corners.
  float torn(float x, float row) { float i = floor(x); return mix(textureLod(uNoise, vec2(i + 0.5, row) / 256.0, 0.0).r, textureLod(uNoise, vec2(i + 1.5, row) / 256.0, 0.0).r, x - i) - 0.5; }

  // The red country: a dead river, broken tablelands, a white sun, and dust that never settles.
  vec3 beyond(vec3 way) {
    vec2 round = normalize(way.xz);
    float up = way.y / length(way.xz);
    vec3 haze = vec3(0.86, 0.40, 0.17);
    vec3 seen;
    if (up < -0.004) {
      float far = 9.0 / -up;
      vec2 at = (cameraPosition.xz + round * far) * 0.12;
      float bed = abs(at.x * 0.35 + sin(at.y * 0.22) * 2.6 + sin(at.y * 0.071) * 6.0 - 3.0);
      float dry = smoothstep(2.4, 1.7, bed);
      vec3 floor_ = mix(vec3(0.36, 0.105, 0.045), vec3(0.62, 0.36, 0.21), dry) * (0.62 + 0.62 * fbm(at * 2.0));
      // Mud that shrank as it dried.
      float crack = min(abs(noise(at * 4.0) - 0.5), abs(noise(at * 4.0 + 40.0) - 0.5));
      floor_ *= mix(1.0, smoothstep(0.0, 0.05, crack) * 0.55 + 0.45, dry * smoothstep(120.0, 20.0, far));
      seen = mix(floor_, haze, 1.0 - exp(-far * 0.0055));
    } else {
      vec3 sun = normalize(vec3(-0.55, 0.42, 0.6));
      float toSun = max(dot(way, sun), 0.0);
      vec3 sky = mix(haze, vec3(0.20, 0.055, 0.060), smoothstep(0.0, 0.62, up));
      sky += vec3(1.0, 0.55, 0.25) * fbm(vec2(up * 9.0, round.x * 3.0 + round.y * 5.0) + uTime * 0.02) * 0.34 * smoothstep(0.6, 0.0, up);
      sky += vec3(1.0, 0.72, 0.42) * pow(toSun, 14.0) * 0.45 + vec3(5.0, 4.4, 3.6) * smoothstep(0.9982, 0.9990, toSun);
      seen = sky;
      // Three lines of tablelands, each nearer, redder and sharper than the last.
      if (up < 0.24) for (int i = 0; i < 3; i++) {
        float n = float(i);
        vec2 at = round * (5.0 + n * 4.0) + n * 31.7;
        float height = smoothstep(0.38, 0.58, fbm(at)) * (0.20 - n * 0.045) + noise(at * 7.0) * 0.014 + 0.014 - n * 0.024;
        vec3 rock = mix(vec3(0.17, 0.040, 0.028), haze, 0.60 - n * 0.24) * (0.86 + 0.28 * noise(vec2(up * 150.0, noise(at) * 3.0)));
        seen = mix(seen, rock, smoothstep(0.004, -0.002, up - height));
      }
    }
    float blown = fbm(vec2(dot(round, vec2(3.0, 4.0)) * 3.0 - uTime * 0.22, up * 16.0 + sin(uTime * 0.13)));
    return mix(seen, haze, smoothstep(0.55, 0.95, blown) * 0.55 * smoothstep(0.35, -0.05, up));
  }

  void main() {
    float v = (vAt.y - 0.15) / 9.3;
    float body = pow(max(sin(3.14159 * clamp(v, 0.0, 1.0)), 0.0), 0.75);
    float breathe = 1.0 + 0.05 * sin(uTime * 0.7);
    float shift = 0.5 * sin(v * 4.6 + 0.7) + torn(v * 6.0, 3.5) * 0.5 + 0.03 * sin(uTime * 1.3 + v * 9.0);
    float x = vAt.x - shift;
    float side = x < 0.0 ? 11.5 : 29.5;
    float live = noise(vec2(v * 26.0 + side, uTime * 1.6)) - 0.5;
    float reach = body * breathe * (1.12 + torn(v * 13.0, side) * 0.9 + torn(v * 41.0, side + 7.0) * 0.28) * mix(0.05, 1.0, uOpen) + live * 0.07 * body - 0.02;
    float inside = reach - abs(x);
    float soft = max(fwidth(inside), 0.004);
    float hole = smoothstep(-soft, soft, inside);

    vec3 colour = vec3(0.0);
    if (hole > 0.0) {
      // The air bends near the edge, as it does over hot stone.
      // Its horizon stands a third of the way up the tear, whatever height you look from.
      vec3 way = vWorld - cameraPosition;
      way.y = vWorld.y - mix(vFoot + 4.3, cameraPosition.y, 0.18);
      way = normalize(way);
      float bend = exp(-inside * 5.0) * 0.22;
      way += vec3(live, noise(vec2(uTime * 0.9, v * 18.0)) - 0.5, -live) * bend;
      // Deep colours, or the glare of the edge turns them to chalk.
      vec3 land = beyond(way);
      colour = land * mix(vec3(dot(land, vec3(0.3, 0.6, 0.1))), land, 0.6) * mix(1.5, 1.15, uNight) * hole;
    }
    vec3 cold = vec3(0.34, 0.80, 0.95);
    float ends = smoothstep(0.0, 0.05, v) * smoothstep(1.0, 0.95, v);
    float rim = exp(-abs(inside) * (inside > 0.0 ? 24.0 : 26.0));
    // Threads of the sky, pulled loose and drifting off the edge.
    float out_ = max(-inside, 0.0);
    float strand = 1.0 - smoothstep(0.0, 0.055, abs(noise(vec2(vAt.y * 5.5 + side - out_ * 2.2 + sin(uTime * 0.5 + out_ * 3.0) * 0.25, out_ * 1.7 - uTime * 0.25 + side)) - 0.5));
    float halo = exp(-out_ * 2.4) * 0.16 + exp(-out_ * 6.0) * 0.2;
    float fade = ends * smoothstep(${(WIDE / 2).toFixed(1)}, ${(WIDE / 2 - 1).toFixed(1)}, abs(vAt.x));
    float strength = mix(0.75, 1.0, uNight) * smoothstep(0.0, 0.3, uOpen) * mix(0.5, 1.0, uOpen);
    colour += cold * (rim * 1.9 + (halo + strand * exp(-out_ * 2.8) * 0.75) * (1.0 - hole)) * fade * strength;
    float left = smoothstep(0.0, 0.08, uOpen);
    gl_FragColor = vec4(colour * left, hole * left);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }`

export const riftNight = { value: 0 }

/** The tear itself, with another country behind it. `open` is 1 when it stands wide and 0 when it has healed. */
export function rift(open: { value: number }): THREE.Mesh {
  const material = new THREE.ShaderMaterial({
    name: 'Rift', transparent: true, depthWrite: false, side: THREE.DoubleSide,
    // Premultiplied: the view covers what is behind it, and the light round it adds.
    blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
    uniforms: { uTime: frameUniforms.uTime, uNight: riftNight, uNoise, uOpen: open },
    vertexShader: VERTEX, fragmentShader: FRAGMENT,
  })
  return new THREE.Mesh(sheet, material)
}

/** Water going the wrong way: ropes of it leave the ground, wind inward and go in at the middle. */
function ropes(): THREE.BufferGeometry {
  return mergeGeometries(Array.from({ length: 7 }, (_, i) => {
    const [turn, far, top] = [i / 7 * Math.PI * 2 + 0.3, 2.6 + (i * 0.618 % 1) * 1.2, 3.2 + (i * 0.382 % 1) * 2.8]
    const line = Array.from({ length: 14 }, (_, k) => {
      const t = k / 13
      const out = far * (1 - t) ** 1.5
      return new THREE.Vector3(Math.cos(turn + t * 1.1) * out, 0.02 + top * t ** 1.8, Math.sin(turn + t * 1.1) * out)
    })
    const tube = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(line), 36, 0.1, 8)
    tube.setAttribute('aRope', new THREE.BufferAttribute(new Float32Array(tube.attributes.position.count).fill(0.12 + (i * 3 % 7) * 0.12), 1))
    return tube
  }))
}

const ROPE_VERTEX = /* glsl */ `
  attribute float aRope; varying float vRope;
  varying vec2 vUvAt; varying vec3 vN; varying vec3 vV; uniform float uTime;
  void main() {
    vUvAt = uv; vRope = aRope;
    // Thick at the foot and a thread at the top, with swellings that climb.
    float thick = mix(1.5, 0.22, pow(uv.x, 0.7)) * (1.0 + 0.22 * sin(uv.x * 34.0 - uTime * 5.0 + position.z)) ;
    vec3 at = position + normal * 0.1 * (thick - 1.0);
    vec4 seen = modelViewMatrix * vec4(at, 1.0);
    vN = normalize(normalMatrix * normal); vV = normalize(-seen.xyz);
    gl_Position = projectionMatrix * seen;
  }`
const ROPE_FRAGMENT = /* glsl */ `
  varying vec2 vUvAt; varying vec3 vN; varying vec3 vV;
  uniform float uTime; uniform float uNight; uniform float uOpen; uniform highp sampler2D uNoise; varying float vRope;
  void main() {
    // One rope lets go after another as the tear narrows.
    float held = smoothstep(vRope, vRope + 0.1, uOpen);
    if (held <= 0.0) discard;
    float rim = pow(1.0 - abs(dot(normalize(vN), normalize(vV))), 2.2);
    float run = texture2D(uNoise, vec2(vUvAt.y * 8.0, vUvAt.x * 7.0 - uTime * 1.5) / 256.0).r;
    float glint = smoothstep(0.62, 0.95, run);
    float foot = smoothstep(0.0, 0.06, vUvAt.x) * smoothstep(1.0, 0.9, vUvAt.x) * held;
    vec3 colour = vec3(0.10, 0.26, 0.31) * 0.5 + vec3(0.42, 0.78, 0.88) * rim * 0.75 + vec3(0.8, 0.95, 1.0) * glint * 0.55;
    // By day it borrows the sky. After dark it has only the light of the tear.
    gl_FragColor = vec4(colour * mix(1.0, 0.7, uNight) * foot, (0.34 + rim * 0.3) * foot);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }`

let strands: THREE.BufferGeometry | null = null
/** As many ropes as the tear has strength for. */
export function climbing(open: { value: number }): THREE.Mesh {
  strands ??= ropes()
  const own = new THREE.Mesh(strands, new THREE.ShaderMaterial({
    name: 'ClimbingRopes', transparent: true, depthWrite: false,
    blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
    uniforms: { uTime: frameUniforms.uTime, uNight: riftNight, uNoise, uOpen: open },
    vertexShader: ROPE_VERTEX, fragmentShader: ROPE_FRAGMENT,
  }))
  // In front of the view through the tear, whichever is nearer.
  own.renderOrder = 1
  return own
}
