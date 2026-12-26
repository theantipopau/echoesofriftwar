import * as THREE from 'three'
import { surfaceUniforms } from './surfaces'

/** Shared by every material that moves or fades, updated once a frame. */
export const frameUniforms = {
  uTime: { value: 0 },
  /** Player's chest, for wind parting and for seeing through canopies. */
  uFocus: { value: new THREE.Vector3() },
  /** How wet everything is, how hard it is raining, and how hard it blows. 1 is an ordinary breeze. */
  uWet: { value: 0 },
  uRain: { value: 0 },
  uGust: { value: 1 },
}

/**
 * Chance, kept in a picture so that a shader can look it up instead of working it out: one read in place of
 * eight sums. Green is red from 37 across and 17 down, which makes it the next layer of a block of noise.
 */
function chance(): THREE.DataTexture {
  const size = 256
  const own = new Float32Array(size * size)
  let seed = 7
  for (let i = 0; i < own.length; i++) {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
    own[i] = ((seed ^ (seed >>> 15)) >>> 8) / 0x1000000
  }
  const data = new Uint16Array(own.length * 2)
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    data[(y * size + x) * 2] = THREE.DataUtils.toHalfFloat(own[y * size + x])
    data[(y * size + x) * 2 + 1] = THREE.DataUtils.toHalfFloat(own[((y + 17) % size) * size + ((x + 37) % size)])
  }
  const texture = new THREE.DataTexture(data, size, size, THREE.RGFormat, THREE.HalfFloatType, THREE.UVMapping, THREE.RepeatWrapping, THREE.RepeatWrapping, THREE.LinearFilter, THREE.LinearFilter)
  texture.needsUpdate = true
  return texture
}
export const uNoise = { value: chance() }

/** True on the low setting: the ground is laid from one picture each, without pebbles. Read as each shader is built. */
export const plain = { on: false }
const plainly = (): string => (plain.on ? '#define PLAIN\n' : '')

const NOISE = /* glsl */ `
  float hash21(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }  // holds up far from the origin
  float vnoise(vec2 p) {
    vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash21(i), hash21(i + vec2(1, 0)), f.x), mix(hash21(i + vec2(0, 1)), hash21(i + vec2(1, 1)), f.x), f.y);
  }
  float fbm(vec2 p) { return vnoise(p) * 0.55 + vnoise(p * 2.3 + 7.1) * 0.29 + vnoise(p * 5.1 + 3.7) * 0.16; }
`
/** The same, looked up. For colour only: its steps are too coarse to take a slope from. */
const QUICK_NOISE = 'uniform highp sampler2D uNoise;' + NOISE.replace(/vec2 i = floor\(p\)[^]*?f\.y\);/, 'vec2 i = floor(p), f = p - i; return textureLod(uNoise, (i + f * f * (3.0 - 2.0 * f) + 0.5) / 256.0, 0.0).r;')

/**
 * Photographed ground. Each layer is a picture divided by its own average, then given
 * its colour here, so grass keeps its hue from region to region.
 */
export function groundMaterial(): THREE.MeshStandardMaterial {
  const material = new THREE.MeshStandardMaterial({ roughness: 0.97 })
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uNoise = uNoise
    shader.uniforms.uShot = surfaceUniforms.uShot
    shader.uniforms.uTilt = surfaceUniforms.uTilt
    Object.assign(shader.uniforms, { uTime: frameUniforms.uTime, uWet: frameUniforms.uWet, uRain: frameUniforms.uRain })
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec4 aGround; attribute vec4 aCountry; varying vec4 vGround; varying vec4 vCountry; varying vec3 vWorld; varying vec3 vUp;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvGround = aGround; vCountry = aCountry; vUp = normal; vWorld = (modelMatrix * vec4(position, 1.0)).xyz;')
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', /* glsl */ `
        #include <common>
        ${plainly()}varying vec4 vGround; varying vec4 vCountry; varying vec3 vWorld; varying vec3 vUp;
        uniform highp sampler2DArray uShot, uTilt; uniform float uTime, uWet, uRain;
        ${QUICK_NOISE}
        // Rings spreading from drops, as a lean of the surface.
        vec2 rings(vec2 p) {
          vec2 lean = vec2(0.0);
          for (int k = 0; k < 2; k++) {
            vec2 q = p * (2.6 + float(k) * 1.3) + float(k) * 17.0, cell = floor(q);
            float age = fract(uTime * 1.4 + hash21(cell)), beat = floor(uTime * 1.4 + hash21(cell));
            vec2 off = fract(q) - 0.3 - 0.4 * vec2(hash21(cell + beat), hash21(cell - beat + 9.0));
            float d = length(off);
            lean += off / max(d, 0.01) * sin((d - age * 0.45) * 42.0) * smoothstep(0.09, 0.0, abs(d - age * 0.45)) * (1.0 - age);
          }
          return lean;
        }
        // The same picture twice, turned and resized, taking turns by noise: no repeat to see.
        vec3 shot(float layer, vec2 q, vec2 dx, vec2 dy, float turns, out vec2 tilt) {
          #ifdef PLAIN
          tilt = vec2(0.0);
          return textureGrad(uShot, vec3(q, layer), dx, dy).rgb / max(textureLod(uShot, vec3(0.5, 0.5, layer), 12.0).rgb, 0.01);
          #else
          const mat2 R = mat2(0.5, 0.866, -0.866, 0.5);
          vec2 q2 = R * q * 0.71 + 0.37;
          vec3 a = textureGrad(uShot, vec3(q, layer), dx, dy).rgb, b = textureGrad(uShot, vec3(q2, layer), R * dx * 0.71, R * dy * 0.71).rgb;
          vec2 ta = textureGrad(uTilt, vec3(q, layer), dx, dy).rg * 2.0 - 1.0, tb = textureGrad(uTilt, vec3(q2, layer), R * dx * 0.71, R * dy * 0.71).rg * 2.0 - 1.0;
          tb = vec2(tb.x, -tb.y) * R; tb.y = -tb.y;
          float k = smoothstep(0.35, 0.65, turns + (dot(b - a, vec3(0.33))) * 0.8);
          tilt = mix(ta, tb, k);
          return mix(a, b, k) / max(textureLod(uShot, vec3(0.5, 0.5, layer), 12.0).rgb, 0.01);
          #endif
        }
        vec3 gTilt; float gStone;`)
      .replace('#include <color_fragment>', /* glsl */ `
        vec2 p = vWorld.xz, px = dFdx(p), py = dFdy(p), t;
        float broad = fbm(p * 0.045), mid = fbm(p * 0.42), fine = fbm(p * 2.6), turns = vnoise(p * 0.31 + 5.0);
        float edge = (mid - 0.5) * 0.85 + (fine - 0.5) * 0.35;
        // Country: x snow, y marsh, z ploughland, w heath.
        // Marsh and heath together stand for ash, field and heath for golden steppe.
        float gold = smoothstep(0.25, 0.70, min(vCountry.z, vCountry.w) + edge * 0.4);
        float ash = smoothstep(0.25, 0.70, min(vCountry.y, vCountry.w) + edge * 0.4);
        float bogs = smoothstep(0.25, 0.75, vCountry.y + edge * 0.5) * (1.0 - ash), field = smoothstep(0.4, 0.6, vCountry.z) * (1.0 - gold), heathy = smoothstep(0.25, 0.75, vCountry.w + edge * 0.5) * (1.0 - ash) * (1.0 - gold);
        float litter = smoothstep(0.30, 0.62, vGround.w + edge * 0.7), sand = smoothstep(0.35, 0.62, vGround.z + edge * 0.4);
        float dirt = smoothstep(0.38, 0.62, vGround.x + edge * 0.6), rock = smoothstep(0.32, 0.62, vGround.y + edge * 0.5), snow = smoothstep(0.35, 0.65, vCountry.x + edge * 0.6);
        vec3 ground = vec3(0.0); gTilt = vec3(0.0);
        #define LAY(weight, layer, size, tint) if (weight > 0.01) { vec3 c = shot(layer, p / size, px / size, py / size, turns, t) * (tint); ground = mix(ground, c, weight); gTilt = mix(gTilt, vec3(t.x, 0.0, -t.y), weight); }
        // Grass that something else covers completely is not worked out.
        float all = step(max(max(max(ash, litter), max(sand, dirt)), max(rock, snow)), 0.995), dry = all * smoothstep(0.40, 0.68, broad * 0.6 + mid * 0.4);
        vec3 green = mix(vec3(0.085, 0.125, 0.034), vec3(0.185, 0.195, 0.070), smoothstep(0.3, 0.72, broad * 0.7 + mid * 0.3));
        vec3 heath = mix(vec3(0.150, 0.120, 0.060), vec3(0.160, 0.092, 0.105), smoothstep(0.40, 0.66, broad * 0.4 + mid * 0.6));
        green = mix(green, heath, heathy);
        green = mix(green, mix(vec3(0.235, 0.175, 0.062), vec3(0.340, 0.250, 0.098), smoothstep(0.3, 0.7, broad * 0.6 + mid * 0.4)), gold);
        LAY(all, 0.0, 2.6, green)
        LAY(dry, 1.0, 2.2, green * vec3(1.02, 0.94, 0.90))
        LAY(bogs, 3.0, 3.0, mix(vec3(0.045, 0.055, 0.026), vec3(0.115, 0.115, 0.050), mid))
        float furrow = sin(p.x * 5.2 + fbm(p * 0.7) * 1.2) * 0.5 + 0.5;
        LAY(field, 3.0, 2.4, mix(vec3(0.080, 0.050, 0.030), vec3(0.185, 0.125, 0.078), furrow))
        LAY(ash, 4.0, 3.4, mix(vec3(0.030, 0.028, 0.030), vec3(0.105, 0.094, 0.090), smoothstep(0.25, 0.8, broad * 0.5 + mid * 0.5)))
        LAY(litter, 2.0, 2.8, mix(vec3(0.070, 0.068, 0.030), vec3(0.150, 0.105, 0.052), smoothstep(0.35, 0.7, mid)))
        LAY(sand, 5.0, 3.2, mix(vec3(0.330, 0.270, 0.180), vec3(0.440, 0.370, 0.260), mid))
        LAY(dirt, 4.0, 2.6, mix(vec3(0.155, 0.110, 0.072), vec3(0.265, 0.205, 0.140), broad * 0.4 + mid * 0.6) * mix(vec3(1.0), vec3(0.62, 0.60, 0.64), ash))
        // Wheels and feet leave the middle of a road muddy in patches.
        float muddy = dirt * smoothstep(0.52, 0.70, fbm(p * 0.16 + 9.0)) * 0.85;
        LAY(muddy, 3.0, 2.8, vec3(0.135, 0.100, 0.070))
        if (rock > 0.01) {
          vec3 face = abs(normalize(vUp)); face = pow(face, vec3(4.0)); face /= face.x + face.y + face.z;
          vec3 q = vWorld / 4.5, qx = dFdx(q), qy = dFdy(q), c = vec3(0.0), lean = vec3(0.0);
          if (face.y > 0.02) { c += shot(6.0, q.xz, qx.xz, qy.xz, turns, t) * face.y; lean += vec3(t.x, 0.0, -t.y) * face.y; }
          const vec2 F = vec2(1.0, -1.0);
          if (face.x > 0.02) { c += shot(6.0, q.zy * F, qx.zy * F, qy.zy * F, turns, t) * face.x; lean += vec3(0.0, t.y, t.x) * face.x; }
          if (face.z > 0.02) { c += shot(6.0, q.xy * F, qx.xy * F, qy.xy * F, turns, t) * face.z; lean += vec3(t.x, t.y, 0.0) * face.z; }
          ground = mix(ground, c * mix(vec3(0.140, 0.136, 0.128), vec3(0.275, 0.262, 0.240), fbm(vec2(p.x + p.y, vWorld.y * 2.2) * 0.3)), rock);
          gTilt = mix(gTilt, lean * 1.4, rock);
        }
        // Pebbles on worn earth and by the water, and leaves under trees. Too small to see from far off, so not drawn there.
        float closeBy = 1.0 - smoothstep(9.0, 20.0, length(vViewPosition));
        gStone = 0.0;
        #ifndef PLAIN
        if (closeBy > 0.01) {
          float stony = max(dirt * 0.55, sand * 0.4) * (1.0 - snow) * (1.0 - rock) * (1.0 - muddy) * smoothstep(0.42, 0.66, vnoise(p * 0.5 + 40.0));
          float strewn = max(litter * 0.75, smoothstep(0.02, 0.25, vGround.w) * 0.22) * (1.0 - snow) * (1.0 - rock) * (1.0 - bogs);
          for (int k = 0; k < 2; k++) {
            vec2 s = p * (k == 0 ? 7.0 : 15.0) + float(k) * 31.0, cell = floor(s); float a = hash21(cell), b = hash21(cell + 57.0), turn = a * 6.283;
            vec2 off = fract(s) - 0.5 - 0.34 * (vec2(b, hash21(cell + 13.0)) - 0.5); off = mat2(cos(turn), sin(turn), -sin(turn), cos(turn)) * off;
            if (b < stony) {
              float d = length(off * vec2(1.0, 1.25 + a * 0.5)), size = 0.16 + 0.18 * hash21(cell + 3.0), body = smoothstep(size, size * 0.80, d) * closeBy;
              ground = mix(ground * (1.0 - 0.45 * smoothstep(size * 1.7, size, d) * closeBy), mix(vec3(0.15, 0.14, 0.125), vec3(0.34, 0.32, 0.29), a) * (0.8 + 0.4 * fine), body);
              gTilt = mix(gTilt, vec3(off.x, 0.0, off.y) / size * 0.9, body); gStone = max(gStone, body);
            } else if (a < strewn) {
              float d = abs(off.y) - 0.15 * (1.0 - pow(abs(off.x) / 0.36, 2.0)), leaf = step(abs(off.x), 0.36) * smoothstep(0.02, -0.02, d) * closeBy;
              vec3 hue = mix(vec3(0.26, 0.115, 0.032), vec3(0.32, 0.225, 0.060), hash21(cell + 21.0)) * (0.65 + 0.5 * b);
              ground = mix(ground, hue * (1.0 - 0.35 * smoothstep(0.02, 0.0, abs(off.y))), leaf); gTilt = mix(gTilt, vec3(off.y, 0.0, a - 0.5) * 1.2, leaf);
            }
          }
        }
        #endif
        LAY(snow, 7.0, 3.5, vec3(0.37, 0.41, 0.47))
        ground *= mix(0.55, 1.0, smoothstep(-0.7, 0.5, vWorld.y));  // wet and dark near the tideline
        // Rain soaks the earth dark, then stands in the hollows of flat ground.
        float level_ = smoothstep(0.965, 0.995, normalize(vUp).y) * (1.0 - snow) * (1.0 - field * 0.5);
        float pool = uWet * level_ * smoothstep(0.70 - uWet * 0.10, 0.76 - uWet * 0.10, fbm(p * 0.23 + 31.0) * 0.72 + mid * 0.28 + dirt * 0.07);
        ground *= mix(1.0, 0.56, uWet * (1.0 - snow));
        ground = mix(ground, ground * 0.42 + vec3(0.010, 0.012, 0.013), pool);
        diffuseColor.rgb = ground;`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = mix(roughnessFactor, 0.62, max(muddy, bogs * 0.8) * (1.0 - snow));\nroughnessFactor = mix(mix(roughnessFactor, 0.60, uWet * (1.0 - snow) * 0.8), 0.07, pool);')
      .replace('#include <normal_fragment_maps>', /* glsl */ `
        #include <normal_fragment_maps>
        vec2 q0 = vWorld.xz;
        float near = 1.0 - smoothstep(18.0, 60.0, length(vViewPosition));
        if (field > 0.01 && near > 0.0) gTilt.x += cos(q0.x * 5.2 + fbm(q0 * 0.7) * 1.2) * -0.5 * field * near;
        gTilt *= 1.0 - pool * 0.92;
        if (pool > 0.02 && uRain > 0.02 && near > 0.0) { vec2 ring = rings(q0) * uRain * pool * near * 0.45; gTilt += vec3(ring.x, 0.0, ring.y); }
        normal = normalize(normal + (viewMatrix * vec4(gTilt, 0.0)).xyz * 0.9);`)
  }
  material.customProgramCacheKey = () => `ground:${plain.on}`
  return material
}

/** Sea and river: ripples, depth colour, and foam wherever it meets land. */
export function waterMaterial(heightmap: THREE.DataTexture, bounds: THREE.Vector4): THREE.MeshStandardMaterial {
  const material = new THREE.MeshStandardMaterial({ roughness: 0.13, metalness: 0, transparent: true, color: 0xffffff })
  // Water takes away from the picture's alpha, which nothing else does, so the last pass can tell where to mirror the banks.
  Object.assign(material, { blending: THREE.CustomBlending, blendSrc: THREE.SrcAlphaFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneMinusSrcAlphaFactor })
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = frameUniforms.uTime
    shader.uniforms.uGust = frameUniforms.uGust
    shader.uniforms.uHeights = { value: heightmap }
    shader.uniforms.uBounds = { value: bounds }
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vWorld;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvWorld = (modelMatrix * vec4(position, 1.0)).xyz;')
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\n${plainly()}varying vec3 vWorld; uniform float uTime, uGust; uniform sampler2D uHeights; uniform vec4 uBounds;\n${NOISE}
        float swell(vec2 p) { return fbm(p * 0.16 + uTime * vec2(0.10, 0.04)) * 1.5 + fbm(p * 0.55 - uTime * vec2(0.10, -0.16)) * 0.55; }`)
      .replace('#include <color_fragment>', /* glsl */ `
        vec2 uvH = (vWorld.xz - uBounds.xy) / uBounds.zw;
        float inside = step(0.0, uvH.x) * step(uvH.x, 1.0) * step(0.0, uvH.y) * step(uvH.y, 1.0);
        float depth = mix(12.0, vWorld.y - texture2D(uHeights, uvH).r, inside);
        vec3 water = mix(vec3(0.085, 0.190, 0.180), vec3(0.012, 0.052, 0.082), smoothstep(0.2, 6.0, depth));
        float lap = sin(depth * 5.0 + uTime * 1.5 + fbm(vWorld.xz * 0.5) * 6.0) * 0.5 + 0.5;
        float foam = (1.0 - smoothstep(0.0, 0.75, depth)) * smoothstep(0.42, 0.62, lap * 0.55 + fbm(vWorld.xz * 1.7 + uTime * 0.12) * 0.6);
        foam += (1.0 - smoothstep(0.0, 0.12, depth)) * (0.18 + 0.4 * vnoise(vWorld.xz * 2.2 + uTime * 0.3));
        foam += smoothstep(0.70, 0.80, swell(vWorld.xz) * (0.42 + 0.08 * uGust)) * (0.10 + 0.08 * uGust);
        foam = clamp(foam, 0.0, 1.0);
        diffuseColor.rgb = mix(water, vec3(0.74, 0.79, 0.78), foam);
        diffuseColor.a = clamp(mix(0.50, 0.97, smoothstep(0.0, 2.2, depth)) + foam, 0.0, 1.0) * smoothstep(-0.12, 0.05, depth);`)
      .replace('#include <normal_fragment_maps>', /* glsl */ `
        #include <normal_fragment_maps>
        #ifndef PLAIN
        vec2 w = vWorld.xz; float e = 0.12, h0 = swell(w);
        vec3 ripple = normalize(vec3((h0 - swell(w + vec2(e, 0.0))) * 0.5 / e, 1.0, (h0 - swell(w + vec2(0.0, e))) * 0.5 / e));
        normal = normalize((viewMatrix * vec4(mix(vec3(0, 1, 0), ripple, min(0.9, 0.45 + 0.10 * uGust)), 0.0)).xyz);
        #else
        vec2 w = vWorld.xz; float h0 = vnoise(w * 0.9 + uTime * 0.3);
        normal = normalize((viewMatrix * vec4((vnoise(w * 1.1 - uTime * 0.25) - 0.5) * 0.16, 1.0, (h0 - 0.5) * 0.16, 0.0)).xyz);
        #endif`)
  }
  material.customProgramCacheKey = () => `water:${plain.on}`
  return material
}

/** Make leaves sway, and dissolve canopy that hangs between camera and player. */
export function foliage(source: THREE.MeshStandardMaterial, sway: number, dissolve: boolean): THREE.MeshStandardMaterial {
  const material = source.clone()
  const leafy = source.alphaTest > 0 || source.transparent
  if (leafy) {
    material.side = THREE.DoubleSide
    material.alphaTest = 0.5
    material.transparent = false
  }
  material.roughness = 1
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = frameUniforms.uTime
    shader.uniforms.uGust = frameUniforms.uGust
    shader.uniforms.uFocus = frameUniforms.uFocus
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nuniform float uTime, uGust;')
      .replace('#include <begin_vertex>', /* glsl */ `
        #include <begin_vertex>
        #ifdef USE_INSTANCING
          vec3 root = instanceMatrix[3].xyz;
          float gust = sin(uTime * 1.3 + root.x * 0.11 + root.z * 0.07) * 0.6 + sin(uTime * 3.1 + root.x + position.y * 2.0 + position.x) * 0.25;
          transformed.xz += vec2(1.0, 0.45) * (gust * uGust + (uGust - 1.0) * 0.5) * ${sway.toFixed(3)} * max(position.y, 0.0);
        #endif`)
    if (dissolve) {
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', `#include <common>\nuniform vec3 uFocus;\n#define CLEARED ${leafy ? '1.01' : '0.85'}`)
        .replace('#include <clipping_planes_fragment>', /* glsl */ `
          #include <clipping_planes_fragment>
          vec3 focus = (viewMatrix * vec4(uFocus, 1.0)).xyz;
          vec3 here = -vViewPosition;
          if (here.z > focus.z + 1.0) {
            float off = distance(here.xy * (focus.z / here.z), focus.xy);
            float dither = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
            float clear = max((1.0 - smoothstep(4.5, 8.5, off)), (1.0 - smoothstep(5.0, 8.0, length(here)))) * CLEARED;
            if (clear > dither) discard;
          }`)
    }
    // Shrunken pictures blur a leaf's edge below the cut-off, and far trees go bare. Give the edge back.
    if (leafy) shader.fragmentShader = shader.fragmentShader.replace('#include <map_fragment>', /* glsl */ `
      #include <map_fragment>
      #ifdef USE_MAP
        vec2 texel = vMapUv * vec2(textureSize(map, 0));
        float shrunk = max(0.0, 0.5 * log2(max(dot(dFdx(texel), dFdx(texel)), dot(dFdy(texel), dFdy(texel)))));
        diffuseColor.a *= 1.0 + shrunk * 0.24;
      #endif`)
    // Light passes through a leaf: never let the far side go black.
    if (leafy) shader.fragmentShader = shader.fragmentShader.replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\nnormal = normalize(vNormal);')
  }
  material.customProgramCacheKey = () => `foliage:${sway}:${dissolve}:${leafy}`
  return material
}

export function grassMaterial(): THREE.MeshStandardMaterial {
  const material = new THREE.MeshStandardMaterial({ side: THREE.DoubleSide, roughness: 1 })
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = frameUniforms.uTime
    shader.uniforms.uGust = frameUniforms.uGust
    shader.uniforms.uFocus = frameUniforms.uFocus
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nuniform float uTime, uGust; uniform vec3 uFocus; varying float vTip;')
      .replace('#include <begin_vertex>', /* glsl */ `
        #include <begin_vertex>
        vec3 root = instanceMatrix[3].xyz;
        float away = distance(root.xz, uFocus.xz);
        float tip = position.y; vTip = tip;
        transformed.y *= (1.0 - smoothstep(27.0, 38.0, away));
        float wind = sin(uTime * 1.7 + root.x * 0.35 + root.z * 0.22) + 0.5 * sin(uTime * 3.7 + root.x * 1.3);
        vec2 part = normalize(root.xz - uFocus.xz + 0.001) * (1.0 - smoothstep(0.2, 1.1, away)) * 0.8;
        transformed.xz += (vec2(0.10, 0.05) * (wind * uGust + (uGust - 1.0) * 1.6) + part) * tip * tip;`)
      .replace('#include <beginnormal_vertex>', 'vec3 objectNormal = vec3(0.0, 1.0, 0.0);')
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying float vTip;')
      .replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.rgb *= mix(vec3(0.42, 0.46, 0.40), vec3(1.55, 1.42, 1.25), vTip);')
      .replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\nnormal = normalize(vNormal);')
  }
  return material
}

export interface SkyColors {
  zenith: THREE.Color
  horizon: THREE.Color
  glow: THREE.Color
  cloud: THREE.Color
  /** 0 by day, 1 on a clear night. */
  stars: number
}

/** Gradient sky with drifting cloud, sun or moon, and stars. Also lights the scene. */
export function skyMaterial(sun: THREE.Vector3, colors: SkyColors): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
    uniforms: {
      uNoise, uTime: frameUniforms.uTime, uSun: { value: sun }, uZenith: { value: colors.zenith }, uHorizon: { value: colors.horizon },
      uGlow: { value: colors.glow }, uCloud: { value: colors.cloud }, uStars: { value: colors.stars }, uCover: { value: 0 }, uHaze: { value: 0 }, uHazeColor: { value: new THREE.Color() }, uFlash: { value: 0 },
    },
    vertexShader: 'varying vec3 vDir; void main() { vDir = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: /* glsl */ `
      varying vec3 vDir; uniform float uTime, uStars, uCover, uHaze, uFlash; uniform vec3 uHazeColor;  uniform vec3 uSun, uZenith, uHorizon, uGlow, uCloud; ${QUICK_NOISE}
      void main() {
        vec3 d = normalize(vDir);
        float up = max(d.y, 0.0), facing = max(dot(d, uSun), 0.0);
        vec3 sky = mix(uHorizon, uZenith, pow(up, 0.52));
        sky = mix(sky, uGlow, pow(facing, 5.0) * 0.55 * (1.0 - up * 0.6));
        sky += mix(vec3(1.0, 0.82, 0.58) * (pow(facing, 900.0) * 9.0 + pow(facing, 40.0) * 0.30), vec3(0.75, 0.82, 0.95) * (smoothstep(0.9991, 0.9994, facing) * 1.6 + pow(facing, 60.0) * 0.10), uStars) * (1.0 - uCover * 0.85);
        vec2 spot = d.xz / (d.y + 0.35) * 110.0, cell = floor(spot);
        sky += vec3(0.8, 0.88, 1.0) * step(0.9935, hash21(cell)) * smoothstep(0.42, 0.05, length(fract(spot) - 0.5)) * (0.35 + 2.4 * pow(hash21(cell + 17.0), 4.0)) * uStars * smoothstep(0.02, 0.3, d.y) * (0.6 + 0.4 * sin(uTime * 2.0 + cell.x)) * (1.0 - uCover);
        vec2 p = d.xz / (d.y + 0.16) * 1.5 + uTime * 0.004;
        float cloud = smoothstep(0.48 - uCover * 0.4, 0.82 - uCover * 0.3, fbm(p) * 0.75 + fbm(p * 2.7) * 0.32) * smoothstep(0.0, 0.18, d.y);
        sky = mix(sky, mix(uCloud * 0.72, uCloud + uGlow * facing * 0.35, 0.35 + facing * 0.65), cloud * 0.72);
        if (d.y < 0.0) sky = mix(sky, uHorizon * 0.33, (1.0 - smoothstep(-0.25, 0.0, d.y)));
        // Heavy cloud shuts the sky, and is darker underneath in patches.
        float lid = smoothstep(0.55, 1.0, uCover);
        sky = mix(sky, mix(uHorizon, uCloud, 0.35) * vec3(0.52, 0.56, 0.62) * (0.62 + 0.62 * fbm(p * 1.4 + 4.0)), lid * 0.92 * smoothstep(-0.02, 0.16, d.y));
        sky = mix(sky, uHazeColor, uHaze * (1.0 - smoothstep(0.05, 0.75, d.y) * 0.55));
        sky += vec3(0.62, 0.70, 0.95) * uFlash * (0.35 + fbm(p * 2.0));
        gl_FragColor = vec4(sky, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  })
}
