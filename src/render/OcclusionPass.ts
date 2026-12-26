import * as THREE from 'three'
import { frameUniforms } from './shaders'
import { FullScreenQuad, Pass } from 'three/examples/jsm/postprocessing/Pass.js'

const toSun = new THREE.Vector3()
const VERTEX = 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }'
const DEPTH = /* glsl */ `
  varying vec2 vUv; uniform sampler2D tDepth; uniform vec2 uClip;
  float away(vec2 uv) { float z = textureLod(tDepth, uv, 0.0).r * 2.0 - 1.0; return 2.0 * uClip.x * uClip.y / (uClip.y + uClip.x - z * (uClip.y - uClip.x)); }`

/** Depth of colour, the same at every setting. */
const GRADE = /* glsl */ `
          float grey = dot(color.rgb, vec3(0.2126, 0.7152, 0.0722));
          color.rgb = max(vec3(0.0), mix(vec3(grey), color.rgb, 1.18));
          color.rgb = 0.18 * pow(color.rgb / 0.18, vec3(1.22));
`

/** Found from depth alone, at half size: soft shade where surfaces meet, small shadows the shadow map is too coarse for,
 * and shafts of light past whatever stands before the sun. Then a gentle grade over the picture. */
export class OcclusionPass extends Pass {
  private readonly half = new THREE.WebGLRenderTarget(1, 1, { depthBuffer: false })
  private readonly quad = new FullScreenQuad()
  private readonly find: THREE.ShaderMaterial
  private readonly apply: THREE.ShaderMaterial

  /** Set by the stage: which way the sun is, in the world, how strong it is (0..1), and the colour it gives the air. */
  readonly sun = { toward: new THREE.Vector3(0, 1, 0), strength: 0, glow: new THREE.Color() }

  /** Mist lying on low ground: how much, its colour, and the height of the valley floor hereabouts. */
  readonly mist = { amount: 0, color: new THREE.Color(), floor: 0 }

  constructor(private readonly camera: THREE.PerspectiveCamera) {
    super()
    const shared = { tDepth: { value: null as THREE.Texture | null }, uClip: { value: new THREE.Vector2() }, uLens: { value: new THREE.Vector2() }, uSun: { value: new THREE.Vector4() } }
    this.find = new THREE.ShaderMaterial({
      uniforms: shared,
      vertexShader: VERTEX,
      fragmentShader: /* glsl */ `
        ${DEPTH} uniform vec2 uLens; uniform vec4 uSun;
        vec3 spot(vec2 uv) { return vec3((uv * 2.0 - 1.0) * uLens, 1.0) * away(uv); }
        vec2 seen(vec3 p) { return p.xy / (p.z * uLens) * 0.5 + 0.5; }
        void main() {
          float depth = away(vUv), dither = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
          // How much open sky lies between here and the sun.
          float shaft = 0.0;
          if (uSun.w > 0.01 && dot(normalize(vec3((vUv * 2.0 - 1.0) * uLens, 1.0)), uSun.xyz) > 0.35 && uSun.z > 0.05) {
            vec2 to = seen(uSun.xyz) - vUv;
            to *= min(1.0, 0.7 / length(to));
            for (int i = 0; i < 14; i++) {
              vec2 uv = vUv + to * (float(i) + dither) / 14.0;
              shaft += any(greaterThan(abs(uv - 0.5), vec2(0.5))) ? 0.6 : smoothstep(180.0, 420.0, away(uv));
            }
            shaft /= 14.0;
          }
          if (depth > 130.0) { gl_FragColor = vec4(1.0, 1.0, shaft, 1.0); return; }
          vec3 here = spot(vUv), dx = dFdx(here), dy = dFdy(here), n = normalize(cross(dy, dx));
          float spin = dither * 6.2832;
          float reach = 0.85, shade = 0.0;
          for (int i = 0; i < 12; i++) {
            float a = spin + float(i) * 2.39996, r = reach * sqrt((float(i) + 0.5) / 12.0);
            vec2 uv = vUv + vec2(cos(a), sin(a)) * min(vec2(0.12), r / (depth * uLens * 2.0));
            vec3 to = spot(uv) - here; float d = length(to);
            shade += max(0.0, dot(to, n) / (d + 0.001) - 0.12) * (1.0 - smoothstep(reach * 0.5, reach * 1.6, d));
          }
          // Walk a hand's breadth towards the sun and see whether anything is in the way.
          float lit = 1.0, facing = dot(n, uSun.xyz);
          if (uSun.w > 0.01 && depth < 45.0 && facing > 0.05) {
            float length_ = 0.22 + depth * 0.012;
            for (int i = 0; i < 9; i++) {
              vec3 p = here + n * (0.008 + depth * 0.0012) + uSun.xyz * length_ * (float(i) + dither) / 9.0;
              vec2 uv = seen(p);
              float behind = p.z - away(uv);
              if (behind > 0.010 + depth * 0.0015 && behind < 0.16 + depth * 0.01) { lit = float(i) / 14.0; break; }
            }
            lit = mix(lit, 1.0, max(smoothstep(20.0, 45.0, depth), 1.0 - smoothstep(0.05, 0.25, facing)));
          }
          gl_FragColor = vec4(mix(1.0 - min(1.0, shade / 12.0 * 2.3), 1.0, smoothstep(60.0, 130.0, depth)), lit, shaft, 1.0);
        }`,
    })
    this.apply = new THREE.ShaderMaterial({
      uniforms: { ...shared, tScene: { value: null }, tShade: { value: this.half.texture }, uStep: { value: new THREE.Vector2() }, uGlow: { value: this.sun.glow }, uMist: { value: new THREE.Vector4() }, uMistColor: { value: this.mist.color }, uEye: { value: new THREE.Vector3() }, uTurn: { value: new THREE.Matrix3() }, uTime: frameUniforms.uTime },
      vertexShader: VERTEX,
      fragmentShader: /* glsl */ `
        ${DEPTH} uniform sampler2D tScene, tShade; uniform vec2 uStep, uLens; uniform vec4 uSun, uMist; uniform vec3 uGlow, uMistColor, uEye; uniform mat3 uTurn; uniform float uTime;
        float h1(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
        float drift(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(h1(i), h1(i + vec2(1, 0)), f.x), mix(h1(i + vec2(0, 1)), h1(i + vec2(1, 1)), f.x), f.y); }
        vec2 seen(vec3 p) { return p.xy / (p.z * uLens) * 0.5 + 0.5; }
        /** What a ray off the water meets on the screen, and how surely. */
        vec4 mirror(vec3 from, vec3 way) {
          float stride = 0.35, dither = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
          vec3 p = from + way * stride * dither;
          for (int i = 0; i < 26; i++) {
            p += way * stride;
            if (p.z < 0.3) break;
            vec2 uv = seen(p);
            if (any(greaterThan(abs(uv - 0.5), vec2(0.5)))) break;
            float past = p.z - away(uv);
            if (past > 0.0) {
              if (past > stride * 1.6 + 0.4) return vec4(0.0);
              for (int k = 0; k < 4; k++) { stride *= 0.5; p += way * (p.z > away(seen(p)) ? -stride : stride); }
              uv = seen(p);
              vec2 rim = smoothstep(vec2(0.0), vec2(0.10), uv) * smoothstep(vec2(0.0), vec2(0.10), 1.0 - uv);
              return vec4(min(textureLod(tScene, uv, 0.0).rgb, vec3(2.0)), rim.x * rim.y);
            }
            stride *= 1.22;
          }
          return vec4(0.0);
        }
        void main() {
          vec4 color = texture2D(tScene, vUv);
          float depth = away(vUv), total = 0.0; vec3 shade = vec3(0.0);
          for (int x = -2; x <= 1; x++) for (int y = -2; y <= 1; y++) {
            vec2 uv = vUv + (vec2(x, y) + 0.5) * uStep;
            float w = 1.0 / (0.02 + abs(away(uv) - depth) / depth * 12.0);
            shade += textureLod(tShade, uv, 0.0).rgb * w; total += w;
          }
          color.rgb *= mix(vec3(0.16, 0.15, 0.17), vec3(1.0), shade.r / total);
          color.rgb *= mix(1.0, mix(0.52, 1.0, shade.g / total), uSun.w);
          vec3 view = vec3((vUv * 2.0 - 1.0) * uLens, 1.0), ray = uTurn * vec3(view.xy, -1.0), spot = uEye + ray * depth;
          // Water leaves its mark in the alpha: it is the only thing that lowers it.
          float wet = clamp(1.0 - color.a, 0.0, 1.0);
          if (wet > 0.4 && depth < 160.0) {
            float stir = 0.05 / (1.0 + depth * 0.05);
            vec3 up = normalize(vec3((drift(spot.xz * 1.9 + uTime * 0.5) - 0.5) * stir * 2.0, 1.0, (drift(spot.xz * 2.3 - uTime * 0.4 + 9.0) - 0.5) * stir * 2.0));
            vec3 off = transpose(uTurn) * reflect(normalize(ray), up);
            vec4 seenThere = mirror(view * depth, vec3(off.xy, -off.z));
            float grazing = 0.05 + 0.95 * pow(1.0 - clamp(dot(-normalize(ray), up), 0.0, 1.0), 3.5);
            color.rgb = mix(color.rgb, seenThere.rgb * vec3(0.80, 0.88, 0.88), seenThere.a * grazing * smoothstep(0.4, 0.8, wet) * smoothstep(160.0, 90.0, depth));
          }
          if (uMist.x > 0.01) {
            // The thickness of a layer that thins with height, along the line of sight.
            float far_ = min(depth, 260.0), rise = ray.y * far_, soft = uMist.z, top = (uEye.y - uMist.y) / soft;
            float slab = exp(-clamp(top, -3.0, 40.0)) * (abs(rise) < 0.01 ? 1.0 : (1.0 - exp(-clamp(rise / soft, -12.0, 40.0))) / (rise / soft)) * far_;
            vec2 q = spot.xz * 0.035 + uTime * vec2(0.012, 0.007);
            float thick = 1.0 - exp(-min(slab, 400.0) * 0.020 * uMist.x * (0.45 + 1.1 * drift(q) * drift(q * 2.7 + 5.0) * 2.0));
            color.rgb = mix(color.rgb, uMistColor, min(0.72, thick));
          }
          // Air between here and there, bright towards the sun.
          float towards = max(0.0, dot(normalize(vec3((vUv * 2.0 - 1.0) * uLens, 1.0)), uSun.xyz));
          float air = 1.0 - exp(-min(depth, 420.0) * 0.006);
          color.rgb += uGlow * uSun.w * air * (0.03 * pow(towards, 3.0) + 0.30 * pow(towards, 7.0) * shade.b / total);
          ${GRADE}
          gl_FragColor = vec4(color.rgb, 1.0);
        }`,
    })
  }

  /** On the low setting: the colours, without the shade, the mist or the mirror. */
  colorsOnly = false
  private readonly grade = new THREE.ShaderMaterial({
    uniforms: { tScene: { value: null } },
    vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
    // The shade it goes without would have taken about this much light away.
    fragmentShader: `varying vec2 vUv; uniform sampler2D tScene; void main() { vec4 color = texture2D(tScene, vUv) * 0.90; ${GRADE} gl_FragColor = vec4(color.rgb, 1.0); }`,
    depthTest: false, depthWrite: false,
  })

  override setSize(width: number, height: number): void {
    this.half.setSize(Math.ceil(width / 2), Math.ceil(height / 2))
    this.apply.uniforms.uStep.value.set(2 / width, 2 / height)
  }

  override render(renderer: THREE.WebGLRenderer, write: THREE.WebGLRenderTarget, read: THREE.WebGLRenderTarget): void {
    const { camera, find, apply, quad, grade } = this
    if (this.colorsOnly) {
      grade.uniforms.tScene.value = read.texture
      quad.material = grade
      renderer.setRenderTarget(this.renderToScreen ? null : write)
      return quad.render(renderer)
    }
    const tan = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2))
    find.uniforms.tDepth.value = read.depthTexture
    find.uniforms.uClip.value.set(camera.near, camera.far)
    find.uniforms.uLens.value.set(tan * camera.aspect, tan)
    toSun.copy(this.sun.toward).transformDirection(camera.matrixWorldInverse)
    find.uniforms.uSun.value.set(toSun.x, toSun.y, -toSun.z, this.sun.strength) // z runs away from the eye here
    apply.uniforms.tScene.value = read.texture
    apply.uniforms.uMist.value.set(this.mist.amount, this.mist.floor, 2.6, 0)
    apply.uniforms.uEye.value.copy(camera.position)
    apply.uniforms.uTurn.value.setFromMatrix4(camera.matrixWorld)
    quad.material = find
    renderer.setRenderTarget(this.half)
    quad.render(renderer)
    quad.material = apply
    renderer.setRenderTarget(this.renderToScreen ? null : write)
    quad.render(renderer)
  }
}
