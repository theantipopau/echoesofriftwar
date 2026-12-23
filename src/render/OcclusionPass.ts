import * as THREE from 'three'
import { FullScreenQuad, Pass } from 'three/examples/jsm/postprocessing/Pass.js'

const toSun = new THREE.Vector3()
const VERTEX = 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }'
const DEPTH = /* glsl */ `
  varying vec2 vUv; uniform sampler2D tDepth; uniform vec2 uClip;
  float away(vec2 uv) { float z = textureLod(tDepth, uv, 0.0).r * 2.0 - 1.0; return 2.0 * uClip.x * uClip.y / (uClip.y + uClip.x - z * (uClip.y - uClip.x)); }`

/** Found from depth alone, at half size: soft shade where surfaces meet, small shadows the shadow map is too coarse for,
 * and shafts of light past whatever stands before the sun. Then a gentle grade over the picture. */
export class OcclusionPass extends Pass {
  private readonly half = new THREE.WebGLRenderTarget(1, 1, { depthBuffer: false })
  private readonly quad = new FullScreenQuad()
  private readonly find: THREE.ShaderMaterial
  private readonly apply: THREE.ShaderMaterial

  /** Set by the stage: which way the sun is, in the world, how strong it is (0..1), and the colour it gives the air. */
  readonly sun = { toward: new THREE.Vector3(0, 1, 0), strength: 0, glow: new THREE.Color() }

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
      uniforms: { ...shared, tScene: { value: null }, tShade: { value: this.half.texture }, uStep: { value: new THREE.Vector2() }, uGlow: { value: this.sun.glow } },
      vertexShader: VERTEX,
      fragmentShader: /* glsl */ `
        ${DEPTH} uniform sampler2D tScene, tShade; uniform vec2 uStep, uLens; uniform vec4 uSun; uniform vec3 uGlow;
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
          // Air between here and there, bright towards the sun.
          float towards = max(0.0, dot(normalize(vec3((vUv * 2.0 - 1.0) * uLens, 1.0)), uSun.xyz));
          float air = 1.0 - exp(-min(depth, 420.0) * 0.006);
          color.rgb += uGlow * uSun.w * air * (0.03 * pow(towards, 3.0) + 0.30 * pow(towards, 7.0) * shade.b / total);
          float grey = dot(color.rgb, vec3(0.2126, 0.7152, 0.0722));
          color.rgb = max(vec3(0.0), mix(vec3(grey), color.rgb, 1.18));
          color.rgb = 0.18 * pow(color.rgb / 0.18, vec3(1.22));
          gl_FragColor = color;
        }`,
    })
  }

  override setSize(width: number, height: number): void {
    this.half.setSize(Math.ceil(width / 2), Math.ceil(height / 2))
    this.apply.uniforms.uStep.value.set(2 / width, 2 / height)
  }

  override render(renderer: THREE.WebGLRenderer, write: THREE.WebGLRenderTarget, read: THREE.WebGLRenderTarget): void {
    const { camera, find, apply, quad } = this
    const tan = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2))
    find.uniforms.tDepth.value = read.depthTexture
    find.uniforms.uClip.value.set(camera.near, camera.far)
    find.uniforms.uLens.value.set(tan * camera.aspect, tan)
    toSun.copy(this.sun.toward).transformDirection(camera.matrixWorldInverse)
    find.uniforms.uSun.value.set(toSun.x, toSun.y, -toSun.z, this.sun.strength) // z runs away from the eye here
    apply.uniforms.tScene.value = read.texture
    quad.material = find
    renderer.setRenderTarget(this.half)
    quad.render(renderer)
    quad.material = apply
    renderer.setRenderTarget(this.renderToScreen ? null : write)
    quad.render(renderer)
  }
}
