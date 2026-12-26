import * as THREE from 'three'
import { foliage } from './shaders'

/** Sides a tree is pictured from. */
const VIEWS = 8
const KIND_LIMIT = 24

interface Tree { kind: string; matrix: THREE.Matrix4 }
export interface Stand {
  /** Every tree in one draw, as pictures. */
  far: THREE.Mesh<THREE.InstancedBufferGeometry>
  trees: Tree[]
  /** Which trees are drawn whole at present. */
  whole: string
  middle: THREE.Vector3
  radius: number
}

/** Write a surface's own colour, or the way it faces, instead of its light. Black and clear where there is no tree. */
function bared(source: THREE.Material, what: 'color' | 'normal'): THREE.Material {
  const material = source.clone()
  material.side = source.side
  material.onBeforeCompile = (shader, renderer) => {
    source.onBeforeCompile.call(source, shader, renderer)
    shader.fragmentShader = shader.fragmentShader.replace('#include <opaque_fragment>', what === 'color'
      ? 'gl_FragColor = vec4(sqrt(clamp(diffuseColor.rgb, 0.0, 1.0)), 1.0);'
      : 'gl_FragColor = vec4(inverseTransformDirection(normal, viewMatrix) * 0.5 + 0.5, 1.0);')
  }
  material.customProgramCacheKey = () => `bare:${what}:${source.customProgramCacheKey()}`
  return material
}

const VERTEX = /* glsl */ `
  attribute vec4 aRoot; attribute vec3 aSize; uniform vec3 uBox[${KIND_LIMIT}];
  varying vec2 vAt; varying float vView; varying float vKind; varying vec2 vTurn;`
const STAND = /* glsl */ `
  vec3 box = uBox[int(aRoot.w + 0.5)];
  // A shadow is cast by the side that faces the sun. (Three.js does not set isOrthographic when it draws shadows.)
  bool sun = projectionMatrix[3][3] > 0.5;
  vec3 toEye = sun ? vec3(viewMatrix[0].z, viewMatrix[1].z, viewMatrix[2].z) : cameraPosition - aRoot.xyz;
  vec2 way = normalize(toEye.xz + vec2(0.0001, 0.0));
  vView = fract((atan(way.x, way.y) - aSize.z) / 6.2831853) * ${VIEWS}.0;
  vKind = aRoot.w; vAt = position.xy + vec2(0.5, 0.0); vTurn = vec2(sin(aSize.z), cos(aSize.z));
  transformed = aRoot.xyz + vec3(way.y, 0.0, -way.x) * position.x * box.x * aSize.x + vec3(0.0, (box.y + position.y * box.z) * aSize.y, 0.0);
  // Cast from behind the crown, or the side facing the sun would cut a line of shade across the side being looked at.
  if (sun) transformed -= normalize(toEye) * box.x * aSize.x * 0.5;`
const LOOK = /* glsl */ `
  // Half way between two sides, some points show the one and some the other.
  float grain = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
  vec3 leafAt = vec3(vAt, floor(vKind + 0.5) * ${VIEWS}.0 + mod(floor(vView + 0.5 + (grain - 0.5) * 0.3), ${VIEWS}.0));
  vec4 seen = texture(uTrees, leafAt);
  vec2 texel = vAt * vec2(textureSize(uTrees, 0).xy);
  float shrunk = max(0.0, 0.5 * log2(max(dot(dFdx(texel), dFdx(texel)), dot(dFdy(texel), dFdy(texel)))));
  if (seen.a * (1.0 + shrunk * 0.24) < 0.42) discard;`

/** Trees too far off to walk round are drawn as pictures of themselves: two triangles, lit like the real ones. */
export class FarTrees {
  private readonly kinds = new Map<string, number>()
  private readonly boxes = Array.from({ length: KIND_LIMIT }, () => new THREE.Vector3(1, 0, 1))
  private readonly material = new THREE.MeshStandardMaterial({ roughness: 1, side: THREE.DoubleSide })
  private readonly shade = new THREE.MeshDepthMaterial({ side: THREE.DoubleSide })
  private readonly quad = new THREE.PlaneGeometry(1, 1).translate(0, 0.5, 0)

  constructor(renderer: THREE.WebGLRenderer, models: Array<[string, THREE.Object3D]>, small: boolean) {
    const plain = models.filter(([, model]) => {
      let ok = true
      model.traverse((node) => {
        if (node instanceof THREE.Mesh) for (const m of [node.material].flat() as THREE.MeshStandardMaterial[]) ok &&= !(m.transparent && !m.map) && m.emissive.getHex() === 0
      })
      return ok
    }).slice(0, KIND_LIMIT)
    const layers = Math.max(1, plain.length * VIEWS)
    const album = (size: number) => {
      const target = new THREE.WebGLArrayRenderTarget(size, size, layers, { generateMipmaps: false, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter })
      target.texture.anisotropy = 4
      return target
    }
    const albums = { color: album(small ? 128 : 256), normal: album(small ? 128 : 256) }
    this.photograph(renderer, plain, albums)

    const uniforms = { uTrees: { value: albums.color.texture }, uFaces: { value: albums.normal.texture }, uBox: { value: this.boxes } }
    const stand = (shader: THREE.WebGLProgramParametersWithUniforms) => {
      Object.assign(shader.uniforms, uniforms)
      shader.vertexShader = shader.vertexShader.replace('#include <common>', `#include <common>\n${VERTEX}`).replace('#include <begin_vertex>', `#include <begin_vertex>\n${STAND}`)
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', '#include <common>\nuniform highp sampler2DArray uTrees, uFaces; varying vec2 vAt; varying float vView; varying float vKind; varying vec2 vTurn;')
        .replace('#include <map_fragment>', LOOK)
    }
    this.shade.onBeforeCompile = stand
    this.material.onBeforeCompile = (shader) => {
      stand(shader)
      shader.vertexShader = shader.vertexShader.replace('#include <beginnormal_vertex>', 'vec3 objectNormal = vec3(0.0, 1.0, 0.0);')
      shader.fragmentShader = shader.fragmentShader
        .replace(LOOK, `${LOOK}\nvec3 own = seen.rgb / max(seen.a, 0.01); diffuseColor.rgb = own * own;`)
        .replace('#include <normal_fragment_begin>', /* glsl */ `#include <normal_fragment_begin>
          vec4 face = texture(uFaces, leafAt); vec3 lean = face.rgb / max(face.a, 0.01) * 2.0 - 1.0;
          lean.xz = vec2(lean.x * vTurn.y + lean.z * vTurn.x, lean.z * vTurn.y - lean.x * vTurn.x);
          normal = normalize((viewMatrix * vec4(lean + vec3(0.0, 0.0001, 0.0), 0.0)).xyz);`)
    }
    this.material.customProgramCacheKey = () => 'far-trees'
    this.shade.customProgramCacheKey = () => 'far-trees-shade'
  }

  has(kind: string): boolean {
    return this.kinds.has(kind)
  }

  private photograph(renderer: THREE.WebGLRenderer, models: Array<[string, THREE.Object3D]>, albums: { color: THREE.WebGLArrayRenderTarget; normal: THREE.WebGLArrayRenderTarget }): void {
    const [scene, camera, size] = [new THREE.Scene(), new THREE.OrthographicCamera(), new THREE.Vector3()]
    const was = { color: renderer.getClearColor(new THREE.Color()), alpha: renderer.getClearAlpha(), shadows: renderer.shadowMap.autoUpdate }
    renderer.setClearColor(0x000000, 0)
    renderer.shadowMap.autoUpdate = false
    models.forEach(([name, source], kind) => {
      this.kinds.set(name, kind)
      const model = source.clone()
      model.position.set(0, 0, 0)
      model.rotation.set(0, 0, 0)
      const box = new THREE.Box3().setFromObject(model)
      box.getSize(size)
      const half = Math.max(Math.hypot(box.min.x, box.min.z), Math.hypot(box.max.x, box.max.z), Math.hypot(box.min.x, box.max.z), Math.hypot(box.max.x, box.min.z)) * 0.86
      this.boxes[kind].set(half * 2, box.min.y, size.y)
      Object.assign(camera, { left: -half, right: half, bottom: box.min.y, top: box.max.y, near: 0.1, far: 200 })
      camera.updateProjectionMatrix()
      const meshes: THREE.Mesh[] = []
      model.traverse((node) => void (node instanceof THREE.Mesh && meshes.push(node)))
      const own = meshes.map(({ material }) => {
        const m = material as THREE.MeshStandardMaterial
        return m.alphaTest > 0 || m.transparent ? foliage(m, 0, false) : m
      })
      scene.add(model)
      for (const what of ['color', 'normal'] as const) {
        meshes.forEach((mesh, i) => (mesh.material = bared(own[i], what)))
        for (let view = 0; view < VIEWS; view++) {
          const angle = (view / VIEWS) * Math.PI * 2
          camera.position.set(Math.sin(angle) * 100, 0, Math.cos(angle) * 100)
          camera.lookAt(0, 0, 0)
          renderer.setRenderTarget(albums[what], kind * VIEWS + view)
          renderer.clear()
          renderer.render(scene, camera)
        }
        meshes.forEach(({ material }) => (material as THREE.Material).dispose())
      }
      scene.remove(model)
    })
    renderer.setRenderTarget(null)
    // One set of smaller copies for each album, once every page is in it.
    const gl = renderer.getContext() as WebGL2RenderingContext
    for (const { texture } of Object.values(albums)) {
      renderer.state.bindTexture(gl.TEXTURE_2D_ARRAY, (renderer.properties.get(texture) as { __webglTexture: WebGLTexture }).__webglTexture)
      gl.generateMipmap(gl.TEXTURE_2D_ARRAY)
      renderer.state.unbindTexture()
    }
    renderer.setClearColor(was.color, was.alpha)
    renderer.shadowMap.autoUpdate = was.shadows
  }

  plant(trees: Tree[]): Stand {
    const geometry = new THREE.InstancedBufferGeometry()
    geometry.index = this.quad.index
    for (const name of ['position', 'normal', 'uv']) geometry.setAttribute(name, this.quad.getAttribute(name))
    geometry.setAttribute('aRoot', new THREE.InstancedBufferAttribute(new Float32Array(trees.length * 4), 4))
    geometry.setAttribute('aSize', new THREE.InstancedBufferAttribute(new Float32Array(trees.length * 3), 3))
    const bounds = new THREE.Box3()
    for (const { matrix } of trees) bounds.expandByPoint(new THREE.Vector3().setFromMatrixPosition(matrix))
    const sphere = bounds.getBoundingSphere(new THREE.Sphere())
    geometry.boundingSphere = new THREE.Sphere(sphere.center.clone(), sphere.radius + 22)
    const far = new THREE.Mesh(geometry, this.material)
    far.customDepthMaterial = this.shade
    far.castShadow = far.receiveShadow = true
    return { far, trees, whole: '', middle: sphere.center, radius: sphere.radius }
  }

  /** Decide tree by tree which are near enough to be drawn whole. `keep` is told which of its kind those are. */
  sort(stand: Stand, focus: THREE.Vector3, limit: number, keep: (kind: string, near: THREE.Matrix4[]) => void): void {
    const gap = Math.hypot(stand.middle.x - focus.x, stand.middle.z - focus.z)
    const near = ({ matrix: { elements: e } }: Tree) => Math.hypot(e[12] - focus.x, e[14] - focus.z) < limit
    const whole = gap - stand.radius > limit ? 'none' : gap + stand.radius < limit ? 'all' : stand.trees.map((tree) => +near(tree)).join('')
    if (whole === stand.whole) return
    stand.whole = whole
    const close = new Map<string, THREE.Matrix4[]>(stand.trees.map(({ kind }) => [kind, []]))
    const { aRoot, aSize } = stand.far.geometry.attributes as Record<string, THREE.InstancedBufferAttribute>
    let count = 0
    for (const tree of stand.trees) {
      const { elements: e } = tree.matrix
      if (whole === 'all' || (whole !== 'none' && near(tree))) close.get(tree.kind)!.push(tree.matrix)
      else {
        aRoot.setXYZW(count, e[12], e[13], e[14], this.kinds.get(tree.kind)!)
        aSize.setXYZ(count++, Math.hypot(e[0], e[2]), e[5], Math.atan2(-e[2], e[0]))
      }
    }
    stand.far.geometry.instanceCount = count
    stand.far.visible = count > 0
    aRoot.needsUpdate = aSize.needsUpdate = true
    for (const [kind, matrices] of close) keep(kind, matrices)
  }
}
