import * as THREE from 'three'
import { FullScreenQuad, Pass } from 'three/examples/jsm/postprocessing/Pass.js'

const VERTEX = 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }'
const DEPTH = /* glsl */ `
  varying vec2 vUv; uniform sampler2D tDepth; uniform vec2 uClip;
  float away(vec2 uv) { float z = textureLod(tDepth, uv, 0.0).r * 2.0 - 1.0; return 2.0 * uClip.x * uClip.y / (uClip.y + uClip.x - z * (uClip.y - uClip.x)); }`

/** Soft shade where surfaces meet, found from depth alone at half size, then a gentle grade over the picture. */
export class OcclusionPass extends Pass {
  private readonly half = new THREE.WebGLRenderTarget(1, 1, { depthBuffer: false })
  private readonly quad = new FullScreenQuad()
  private readonly find: THREE.ShaderMaterial
  private readonly apply: THREE.ShaderMaterial

  constructor(private readonly camera: THREE.PerspectiveCamera) {
    super()
    const shared = { tDepth: { value: null as THREE.Texture | null }, uClip: { value: new THREE.Vector2() } }
    this.find = new THREE.ShaderMaterial({
      uniforms: { ...shared, uLens: { value: new THREE.Vector2() } },
      vertexShader: VERTEX,
      fragmentShader: /* glsl */ `
        ${DEPTH} uniform vec2 uLens;
        vec3 spot(vec2 uv) { return vec3((uv * 2.0 - 1.0) * uLens, 1.0) * away(uv); }
        void main() {
          float depth = away(vUv);
          if (depth > 130.0) { gl_FragColor = vec4(1.0); return; }
          vec3 here = spot(vUv), dx = dFdx(here), dy = dFdy(here), n = normalize(cross(dy, dx));
          float spin = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) * 6.2832;
          float reach = 0.85, shade = 0.0;
          for (int i = 0; i < 12; i++) {
            float a = spin + float(i) * 2.39996, r = reach * sqrt((float(i) + 0.5) / 12.0);
            vec2 uv = vUv + vec2(cos(a), sin(a)) * min(vec2(0.12), r / (depth * uLens * 2.0));
            vec3 to = spot(uv) - here; float d = length(to);
            shade += max(0.0, dot(to, n) / (d + 0.001) - 0.12) * (1.0 - smoothstep(reach * 0.5, reach * 1.6, d));
          }
          gl_FragColor = vec4(mix(1.0 - min(1.0, shade / 12.0 * 2.3), 1.0, smoothstep(60.0, 130.0, depth)));
        }`,
    })
    this.apply = new THREE.ShaderMaterial({
      uniforms: { ...shared, tScene: { value: null }, tShade: { value: this.half.texture }, uStep: { value: new THREE.Vector2() } },
      vertexShader: VERTEX,
      fragmentShader: /* glsl */ `
        ${DEPTH} uniform sampler2D tScene, tShade; uniform vec2 uStep;
        void main() {
          vec4 color = texture2D(tScene, vUv);
          float depth = away(vUv), shade = 0.0, total = 0.0;
          for (int x = -2; x <= 1; x++) for (int y = -2; y <= 1; y++) {
            vec2 uv = vUv + (vec2(x, y) + 0.5) * uStep;
            float w = 1.0 / (0.02 + abs(away(uv) - depth) / depth * 12.0);
            shade += textureLod(tShade, uv, 0.0).r * w; total += w;
          }
          color.rgb *= mix(vec3(0.16, 0.15, 0.17), vec3(1.0), shade / total);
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
    apply.uniforms.tScene.value = read.texture
    quad.material = find
    renderer.setRenderTarget(this.half)
    quad.render(renderer)
    quad.material = apply
    renderer.setRenderTarget(this.renderToScreen ? null : write)
    quad.render(renderer)
  }
}
