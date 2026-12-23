import * as THREE from 'three'
import { FullScreenQuad, Pass } from 'three/examples/jsm/postprocessing/Pass.js'

/**
 * Puts a picture drawn small on to a bigger screen: smoothly along edges, then sharpened by what is around each point, never
 * past the brightest or darkest of its neighbours. It works on the finished picture, and so runs last.
 */
export class UpscalePass extends Pass {
  private readonly quad = new FullScreenQuad(new THREE.ShaderMaterial({
    uniforms: { tScene: { value: null as THREE.Texture | null }, uSize: { value: new THREE.Vector2(1, 1) }, uSharp: { value: 0.5 } },
    vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
    fragmentShader: /* glsl */ `
      varying vec2 vUv; uniform sampler2D tScene; uniform vec2 uSize; uniform float uSharp;
      vec3 at(vec2 p) { return texture2D(tScene, p / uSize).rgb; }
      void main() {
        // Catmull-Rom in five reads, the four corners left out.
        vec2 p = vUv * uSize, c = floor(p - 0.5) + 0.5, f = p - c;
        vec2 w0 = f * (-0.5 + f * (1.0 - 0.5 * f)), w1 = 1.0 + f * f * (-2.5 + 1.5 * f), w2 = f * (0.5 + f * (2.0 - 1.5 * f)), w3 = f * f * (-0.5 + 0.5 * f);
        vec2 w = w1 + w2, mid = c + w2 / w;
        vec3 up = at(vec2(mid.x, c.y - 1.0)), left = at(vec2(c.x - 1.0, mid.y)), here = at(mid), right = at(vec2(c.x + 2.0, mid.y)), down = at(vec2(mid.x, c.y + 2.0));
        float a = w.x * w0.y, b = w0.x * w.y, m = w.x * w.y, d = w3.x * w.y, e = w.x * w3.y;
        vec3 color = (up * a + left * b + here * m + right * d + down * e) / (a + b + m + d + e);
        vec3 n = at(p - vec2(0.0, 1.0)), s = at(p + vec2(0.0, 1.0)), l = at(p - vec2(1.0, 0.0)), r = at(p + vec2(1.0, 0.0));
        vec3 low = min(here, min(min(n, s), min(l, r))), high = max(here, max(max(n, s), max(l, r)));
        // Less where the contrast is already strong.
        vec3 room = sqrt(clamp(min(low, 1.0 - high) / max(high, 0.001), 0.0, 1.0));
        color += (color - (n + s + l + r) * 0.25) * uSharp * room;
        gl_FragColor = vec4(clamp(color, low, high), 1.0);
      }`,
    depthTest: false, depthWrite: false,
  }))

  override setSize(width: number, height: number): void {
    ;(this.quad.material as THREE.ShaderMaterial).uniforms.uSize.value.set(width, height)
  }

  override render(renderer: THREE.WebGLRenderer, write: THREE.WebGLRenderTarget, read: THREE.WebGLRenderTarget): void {
    ;(this.quad.material as THREE.ShaderMaterial).uniforms.tScene.value = read.texture
    renderer.setRenderTarget(this.renderToScreen ? null : write)
    this.quad.render(renderer)
  }
}
