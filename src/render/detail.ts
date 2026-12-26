import * as THREE from 'three'
import { frameUniforms, uNoise } from './shaders'
import { surfaceUniforms } from './surfaces'

type Kind = 'skin' | 'cloth' | 'hair' | 'leather' | 'metal' | 'fur' | 'wood' | 'thatch' | 'stone' | 'plaster'

const KINDS: Array<[RegExp, Kind]> = [
  [/skin|^MI_Regular/i, 'skin'],
  [/hide$|deer|fleece|fur|mane|cow|rabbit|sheep/i, 'fur'],
  [/hair|crest(?!cord)/i, 'hair'],
  [/leather|jerkin|apron|boot/i, 'leather'],
  [/iron|steel|brass|mail|gold/i, 'metal'],
  [/wood|plank|bark|trough|door/i, 'wood'],
  [/thatch|straw|turf|wicker/i, 'thatch'],
  [/plaster/i, 'plaster'],
  [/brick|rock|stone|tile|trim/i, 'stone'],
  [/cloth|wool|tunic|robe|cloak|tabard|skirt|gambeson|ringcoat|linen|sack|canvas|sacking|sail|hat|gown|peasant|ranger/i, 'cloth'],
]

/** Colour and height at a point `p`, in metres. `tone` multiplies the colour, `relief` is the bump. */
const SURFACES: Record<Kind, string> = {
  skin: `float m = n3(p * 34.0); float pore = n3(p * 640.0), fine = n3(p * 260.0); tone = mix(vec3(1.05, 0.94, 0.90), vec3(0.96, 1.0, 1.0), m) * (0.93 + 0.09 * n3(p * 190.0) + 0.05 * fine); tone *= 1.0 - vec3(0.10, 0.17, 0.20) * smoothstep(0.80, 0.90, n3(p * 230.0 + 7.0)) * close; relief = (pore * 0.00010 + fine * 0.00016) * close; rough = 0.80 + 0.26 * m + 0.12 * pore;`,
  cloth: `float w = shot(uLinen, p, 0.42); float f = n3(p * vec3(16.0, 5.0, 16.0)); tone = vec3(0.74 + 0.40 * f + 0.05) * mix(1.0, w, 0.85); relief = f * 0.0075 + w * 0.0011 * close; rough = 1.0; faded = 0.26;`,
  // Combed hair says which way it lies in its uv. The rest is taken to hang straight down.
  hair: `float s = vStrand.x > 0.5 ? n3(vec3(vStrand.x * 5.0, vStrand.y * 1.2, 3.0)) * 0.6 + n3(vec3(vStrand.x * 11.0, vStrand.y * 1.6, 7.0)) * 0.4 : n3(p * vec3(230.0, 14.0, 230.0)); tone = vec3(0.50 + 0.85 * s) * (0.85 + 0.3 * n3(p * 28.0)); relief = s * (vStrand.x > 0.5 ? 0.0004 : 0.0016); rough = 0.62 + 0.3 * s;`,
  leather: `float c = n3(p * 85.0), l = shot(uLeather, p, 0.30); float worn = smoothstep(0.55, 0.85, n3(p * 11.0)); tone = vec3(0.76 + 0.20 * c) * l * mix(vec3(1.0), vec3(1.22, 1.12, 1.0), worn); relief = l * 0.0012 + c * 0.0005 + n3(p * 14.0) * 0.003; rough = 0.85 + 0.25 * c - worn * 0.2;`,
  metal: `float d = n3(p * 26.0); tone = vec3(0.72 + 0.36 * d) * mix(vec3(1.0), vec3(0.85, 0.66, 0.50), smoothstep(0.66, 0.9, n3(p * 9.0)) * 0.6); relief = d * 0.0012; rough = 0.85 + 0.6 * n3(p * 60.0);`,
  fur: `float s = n3(p * vec3(150.0, 150.0, 26.0)); float patch_ = n3(p * 5.0); tone = vec3(0.56 + 0.62 * s) * (0.78 + 0.42 * patch_); relief = s * 0.0032 + n3(p * vec3(40.0, 40.0, 14.0)) * 0.005; rough = 1.0;`,
  // The boards of the photograph run across it, and those of a door run up it.
  wood: `float g = upright(uPlanks, p, 1.5), a = n3(p * 1.1); tone = mix(vec3(0.74, 0.70, 0.66), vec3(1.04, 0.97, 0.88), a) * (0.22 + 0.74 * g); relief = g * 0.0026; rough = 1.05; faded = 0.30;`,
  thatch: `float g = n3(p * vec3(46.0, 11.0, 46.0)); float a = n3(p * 0.7); tone = mix(vec3(0.58, 0.57, 0.55), vec3(1.0, 0.95, 0.84), a) * (0.60 + 0.62 * g); relief = g * 0.011; rough = 1.1; faded = 0.32;`,
  stone: `float g = n3(p * 9.0); float a = n3(p * 0.55); tone = mix(vec3(0.70, 0.73, 0.70), vec3(1.06, 1.0, 0.93), a) * (0.76 + 0.36 * g + 0.10 * n3(p * 60.0)); relief = g * 0.006 + n3(p * 42.0) * 0.0022; rough = 1.0; faded = 0.22;`,
  plaster: `float a = n3(p * 0.8), g = n3(p * 5.0); tone = mix(vec3(0.76, 0.74, 0.69), vec3(1.0, 0.98, 0.94), a) * (0.84 + 0.24 * g); relief = g * 0.005 + n3(p * 38.0) * 0.0013; rough = 1.05; faded = 0.18;`,
}

/** Hair ends in single hairs, not in a cut edge: a lock thins out towards its sides and tip, and the scalp towards the hairline. */
const FRAY = /* glsl */ `
  float frayClose = 1.0 - smoothstep(4.0, 9.0, length(vViewPosition));
  if (vStrand.x > 0.5 && vStrand.y < 50.0) {
    float side = abs(fract(vStrand.x) * 2.0 - 1.0);
    if (n3(vec3(vStrand.x * 17.0, vStrand.y * 1.1, 5.0)) < (0.72 * smoothstep(0.45, 1.0, side)) * frayClose) discard;
  } else if (vStrand.x > 0.0 && vStrand.x < 0.5) {
    if ((vStrand.x - 0.12) * 5.0 < (n3(vSpot * vec3(620.0, 60.0, 620.0)) * 0.75 + n3(vSpot * 90.0) * 0.4) * frayClose) discard;
  }`

/** Light the standard material does not know about. The sun is the first directional light. */
const LIT: Partial<Record<Kind, string>> = {
  // Red creeps past the edge of the shadow, and thin parts glow when the sun is behind them.
  skin: `vec3 sun = directionalLights[0].direction, eye = normalize(vViewPosition); float facing_ = dot(normal, sun);
    float edge = smoothstep(-0.42, 0.05, facing_) * (1.0 - smoothstep(0.05, 0.50, facing_));
    float through = pow(clamp(dot(eye, -sun), 0.0, 1.0), 3.0) * pow(1.0 - clamp(dot(normal, eye), 0.0, 1.0), 2.0);
    reflectedLight.directDiffuse += diffuseColor.rgb * directionalLights[0].color * (vec3(0.055, 0.017, 0.010) * edge + vec3(0.16, 0.045, 0.022) * through);`,
  // Loose fibres catch the light at the edge of wool, most of all against the sun.
  cloth: `vec3 sun = directionalLights[0].direction, eye = normalize(vViewPosition);
    float fuzz = pow(1.0 - clamp(dot(normal, eye), 0.0, 1.0), 3.0), behind = 0.35 + 0.65 * clamp(dot(eye, -sun) * 0.5 + 0.5, 0.0, 1.0);
    reflectedLight.directDiffuse += (diffuseColor.rgb * 0.7 + 0.02) * directionalLights[0].color * fuzz * behind * smoothstep(-0.35, 0.35, dot(normal, sun)) * 0.10;`,
  // Two bands across the strands: a pale one, and one that has been through the hair.
  hair: `vec3 sun = directionalLights[0].direction, eye = normalize(vViewPosition), upward = (viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz;
    vec3 strand = normalize(upward - normal * dot(upward, normal) + 0.0001), midway = normalize(sun + eye);
    float jitter = n3(vSpot * vec3(210.0, 20.0, 210.0)) - 0.5, lit = smoothstep(-0.15, 0.45, dot(normal, sun));
    float one = dot(normalize(strand + normal * (0.10 + jitter * 0.35)), midway), two = dot(normalize(strand + normal * (-0.16 + jitter * 0.45)), midway);
    reflectedLight.directSpecular += directionalLights[0].color * lit * (vec3(0.035) * pow(sqrt(max(0.0, 1.0 - one * one)), 90.0) + diffuseColor.rgb * 0.16 * pow(sqrt(max(0.0, 1.0 - two * two)), 22.0));`,
}

/** Smooth noise, looked up. Near the eye it is mixed by hand, because the bumps are taken from its slope and the card's own mixing is too coarse for that. */
const NOISE3 = /* glsl */ `
  uniform highp sampler2D uNoise;
  float n3(vec3 p) {
    vec3 i = floor(p), f = p - i; f = f * f * (3.0 - 2.0 * f);
    vec2 at = i.xy + i.z * vec2(37.0, 17.0), two;
    if (vViewPosition.z > 7.0) two = textureLod(uNoise, (at + f.xy + 0.5) / 256.0, 0.0).rg;
    else {
      ivec2 c = ivec2(mod(at, 256.0)), d = (c + 1) & 255;
      two = mix(mix(texelFetch(uNoise, c, 0).rg, texelFetch(uNoise, ivec2(d.x, c.y), 0).rg, f.x), mix(texelFetch(uNoise, ivec2(c.x, d.y), 0).rg, texelFetch(uNoise, d, 0).rg, f.x), f.y);
    }
    return mix(two.x, two.y, f.z);
  }`

/** Brightness of a photograph against its own average, laid on from the three sides at once. */
const SHOT = /* glsl */ `
  uniform sampler2D uLinen, uLeather, uPlanks;
  vec3 facing;
  float shot(sampler2D picture, vec3 p, float size) {
    p /= size;
    vec3 c = texture2D(picture, p.zy).rgb * facing.x + texture2D(picture, p.xz).rgb * facing.y + texture2D(picture, p.xy).rgb * facing.z;
    return c.g / max(textureLod(picture, vec2(0.5), 12.0).g, 0.01);
  }
  /** The same, for a picture whose grain lies across it and should stand up. */
  float upright(sampler2D picture, vec3 p, float size) {
    p /= size;
    float c = texture2D(picture, p.yz).g * facing.x + texture2D(picture, p.xz).g * facing.y + texture2D(picture, p.yx).g * facing.z;
    return c / max(textureLod(picture, vec2(0.5), 12.0).g, 0.01);
  }`

/**
 * Give a plain material the surface of what it is made of: weave, grain, hair, wear.
 * Built from noise at the point itself, so nothing repeats. Cloth and leather add a photographed weave and grain.
 * People and beasts (`living`) are measured in their own pose at rest, so the
 * surface moves with them. A cloned material forgets this and must be given it again. Buildings are measured in the world, so no two match.
 */
export function addDetail(material: THREE.MeshStandardMaterial, living: boolean): void {
  const kind = KINDS.find(([pattern]) => pattern.test(material.name))?.[1]
  if (!kind || material.transparent || material.alphaTest > 0) return
  const photographed = kind === 'cloth' || kind === 'leather' || kind === 'wood'
  const combed = kind === 'hair'
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uNoise = uNoise
    shader.uniforms.uWet = frameUniforms.uWet
    if (photographed) Object.assign(shader.uniforms, { uLinen: surfaceUniforms.uLinen, uLeather: surfaceUniforms.uLeather, uPlanks: surfaceUniforms.uPlanks })
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\nvarying vec3 vSpot; varying float vFoot;${combed ? ' varying vec2 vStrand;' : ''}`)
      .replace('#include <begin_vertex>', /* glsl */ `
        #include <begin_vertex>
        vSpot = position; vFoot = position.y;${combed ? ' vStrand = uv;' : ''}
        ${living ? '' : `#ifdef USE_INSTANCING
          vSpot = (modelMatrix * instanceMatrix * vec4(position, 1.0)).xyz;
        #else
          vSpot = (modelMatrix * vec4(position, 1.0)).xyz;
        #endif`}`)
    if (LIT[kind]) shader.fragmentShader = shader.fragmentShader.replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
      #if NUM_DIR_LIGHTS > 0
      { ${LIT[kind]} }
      #endif`)
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', /* glsl */ `
        #include <common>
        varying vec3 vSpot; varying float vFoot; uniform float uWet;${combed ? ' varying vec2 vStrand;' : ''}
        ${NOISE3}
        ${photographed ? SHOT : ''}
        void surface(vec3 p, float close, out vec3 tone, out float relief, out float rough, out float faded) { faded = 0.0; ${SURFACES[kind]} }`)
      .replace('#include <color_fragment>', /* glsl */ `
        #include <color_fragment>
        ${combed ? FRAY : ''}
        vec3 tone; float relief, rough, faded;
        float detailClose = 1.0 - smoothstep(3.0, 9.0, length(vViewPosition));
        ${photographed ? 'facing = abs(normalize(cross(dFdx(vSpot), dFdy(vSpot)))); facing = facing * facing; facing /= facing.x + facing.y + facing.z;' : ''}
        surface(vSpot, detailClose, tone, relief, rough, faded);
        ${kind === 'hair' ? 'diffuseColor.rgb = min(diffuseColor.rgb, vec3(0.42)); // white hair is not a lamp' : ''}
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(dot(diffuseColor.rgb, vec3(0.30, 0.59, 0.11))), faded) * tone * (1.0 - uWet * ${kind === 'skin' || kind === 'metal' ? '0.06' : kind === 'hair' ? '0.30' : '0.34'});
        ${living ? '' : /* glsl */ `// Splashed and green about the feet of a wall.
        float damp = (1.0 - smoothstep(0.0, 1.3, vFoot + n3(vSpot * 1.7) * 0.9 - 0.3)) * step(-0.5, vFoot);
        diffuseColor.rgb *= mix(vec3(1.0), vec3(0.50, 0.52, 0.42), damp * 0.75);`}`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = clamp(roughnessFactor * rough * (1.0 - uWet * 0.42), 0.12, 1.0);')
      .replace('#include <normal_fragment_maps>', /* glsl */ `
        #include <normal_fragment_maps>
        {
          float fade = 1.0 - smoothstep(12.0, 45.0, length(vViewPosition));
          vec3 sx = dFdx(-vViewPosition), sy = dFdy(-vViewPosition);
          vec3 r1 = cross(sy, normal), r2 = cross(normal, sx);
          float det = dot(sx, r1);
          vec3 slope = sign(det) * (dFdx(relief) * r1 + dFdy(relief) * r2) * fade;
          normal = normalize(abs(det) * normal - slope);
        }`)
    if (kind === 'skin') {
      // Light bleeds a little way through skin, red first, so its shadows are never grey.
      shader.fragmentShader = shader.fragmentShader.replace('#include <opaque_fragment>', /* glsl */ `
        float rim = pow(1.0 - saturate(dot(normal, normalize(vViewPosition))), 3.0);
        outgoingLight += diffuseColor.rgb * vec3(0.16, 0.055, 0.035) * (0.4 + rim) * min(1.0, dot(outgoingLight, vec3(1.6)));
        #include <opaque_fragment>`)
    }
  }
  material.customProgramCacheKey = () => `detail:${kind}:${living}`
}

/** Every material in a loaded model. */
export function detailModel(model: THREE.Object3D, living: boolean): void {
  model.traverse((node) => {
    if (node instanceof THREE.Mesh) for (const material of [node.material].flat()) if (material instanceof THREE.MeshStandardMaterial) addDetail(material, living)
  })
}
