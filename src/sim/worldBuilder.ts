// Procedural low-poly archipelago. Every mesh in the scene is built here with
// zero external models: faceted island heightfields, instanced pine forests,
// harbor cottages, striped lighthouse, tarmac runway, cloud puffs, the aircraft,
// the ghost plane, golden rings, mail drop zones, the ocean shader and sky dome.
import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { ISLANDS, MAIN_ISLAND, RUNWAY, LIGHTHOUSE_POS, terrainHeight, runwayMask } from './terrain'
import { hash2, mulberry32 } from './noise'

export const PALETTE = {
  golden: '#FF9E5E',
  sky: '#3B7DD8',
  lagoon: '#1C8C9E',
  terracotta: '#E05A47',
  sand: '#F2D7A0',
  pine: '#2E6F52',
  hud: '#0D1524',
  cream: '#F4ECD8',
  paper: '#F4F7FC',
  amber: '#FFB547',
}

export const OCEAN_ISLAND_SLOTS = 12

export interface OceanUniforms {
  uTime: { value: number }
  uCenter: { value: THREE.Vector3 }
  uAmp: { value: number }
  uDeep: { value: THREE.Color }
  uShallow: { value: THREE.Color }
  uSky: { value: THREE.Color }
  uSunColor: { value: THREE.Color }
  uSunDir: { value: THREE.Vector3 }
  uFoam: { value: THREE.Color }
  uFogColor: { value: THREE.Color }
  uFogNear: { value: number }
  uFogFar: { value: number }
  uIslands: { value: Float32Array }
  uIslandCount: { value: number }
}

export interface WorldHandles {
  clouds: THREE.Group
  cloudMaterial: THREE.MeshStandardMaterial
  innerOcean: THREE.Mesh
  lighthouseBeam: THREE.Group
  beaconMaterial: THREE.MeshStandardMaterial
  lanternMaterial: THREE.MeshStandardMaterial
  beamMaterials: THREE.MeshBasicMaterial[]
  stars: THREE.Points<THREE.BufferGeometry, THREE.PointsMaterial>
  ocean: OceanUniforms
  sky: {
    uTop: { value: THREE.Color }
    uHorizon: { value: THREE.Color }
    uBottom: { value: THREE.Color }
    uSunColor: { value: THREE.Color }
    uSunDir: { value: THREE.Vector3 }
    uSunSharp: { value: number }
  }
}

const OCEAN_VERT = /* glsl */ `
uniform float uTime;
uniform vec3 uCenter;
uniform float uAmp;
varying vec3 vWorldPos;
varying float vCrest;

void addWave(vec2 p, vec2 dir, float wavelength, float speed, float amp, inout float h, inout vec2 grad) {
  float k = 6.2831853 / wavelength;
  float ph = dot(p, dir) * k + uTime * speed * k;
  h += amp * sin(ph);
  grad += dir * k * amp * cos(ph);
}

void main() {
  vec3 wp = (modelMatrix * vec4(position, 1.0)).xyz;
  vec2 p = wp.xz;
  float dist = distance(p, uCenter.xz);
  float atten = 1.0 - smoothstep(1200.0, 2600.0, dist);
  float h = 0.0;
  vec2 g = vec2(0.0);
  addWave(p, normalize(vec2(1.0, 0.3)), 130.0, 9.0, 0.6, h, g);
  addWave(p, normalize(vec2(-0.4, 1.0)), 74.0, 6.0, 0.3, h, g);
  wp.y += h * uAmp * atten;
  vCrest = h;
  vWorldPos = wp;
  gl_Position = projectionMatrix * viewMatrix * vec4(wp, 1.0);
}
`

const OCEAN_FRAG = /* glsl */ `
precision highp float;
uniform float uTime;
uniform vec3 uDeep;
uniform vec3 uShallow;
uniform vec3 uSky;
uniform vec3 uSunColor;
uniform vec3 uSunDir;
uniform vec3 uFoam;
uniform vec3 uFogColor;
uniform float uFogNear;
uniform float uFogFar;
uniform vec4 uIslands[${OCEAN_ISLAND_SLOTS}];
uniform int uIslandCount;
uniform vec3 uCenter;
uniform float uInnerHalf;
uniform int uIsOuter;
varying vec3 vWorldPos;
varying float vCrest;

float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float noise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x), f.y);
}
void addWave(vec2 p, vec2 dir, float wavelength, float speed, float amp, inout vec2 grad) {
  float k = 6.2831853 / wavelength;
  float ph = dot(p, dir) * k + uTime * speed * k;
  grad += dir * k * amp * cos(ph);
}

void main() {
  if (uIsOuter == 1 && abs(vWorldPos.x - uCenter.x) < uInnerHalf && abs(vWorldPos.z - uCenter.z) < uInnerHalf) discard;
  vec2 p = vWorldPos.xz;
  vec2 g = vec2(0.0);
  addWave(p, normalize(vec2(1.0, 0.3)), 130.0, 9.0, 0.6, g);
  addWave(p, normalize(vec2(-0.4, 1.0)), 74.0, 6.0, 0.3, g);
  addWave(p, normalize(vec2(0.6, -0.8)), 31.0, 4.0, 0.1, g);
  addWave(p, normalize(vec2(-0.7, -0.5)), 13.0, 2.4, 0.04, g);
  addWave(p, normalize(vec2(0.9, 0.2)), 6.5, 1.7, 0.02, g);
  vec3 N = normalize(vec3(-g.x, 1.0, -g.y));
  vec3 V = normalize(cameraPosition - vWorldPos);
  float fres = pow(1.0 - max(dot(N, V), 0.0), 3.0);

  float shore = 0.0;
  for (int i = 0; i < ${OCEAN_ISLAND_SLOTS}; i++) {
    if (i >= uIslandCount) break;
    vec4 isl = uIslands[i];
    float d = distance(p, isl.xy) / isl.z;
    shore = max(shore, 1.0 - smoothstep(0.84, 1.04, d));
  }
  float n = noise(p * 0.08 + vec2(uTime * 0.15, uTime * 0.1)) * 0.6 + noise(p * 0.3 - vec2(uTime * 0.2, 0.0)) * 0.4;
  float band = shore * smoothstep(0.42, 0.72, n + shore * 0.3 + 0.15 * sin(uTime * 1.6 - shore * 14.0));
  float crest = smoothstep(0.72, 1.1, vCrest) * smoothstep(0.5, 0.8, n) * 0.55;
  float foam = clamp(band + crest, 0.0, 1.0);

  vec3 base = mix(uDeep, uShallow, clamp(0.4 + vCrest * 0.35 + shore * 0.45, 0.0, 1.0));
  vec3 reflect = mix(uSky, uShallow, 0.45);
  vec3 col = mix(base, reflect, fres * 0.45);
  vec3 H = normalize(normalize(uSunDir) + V);
  float ndh = max(dot(N, H), 0.0);
  col += uSunColor * pow(ndh, 240.0) * 1.6;
  col += uSunColor * pow(ndh, 18.0) * 0.07;
  col = mix(col, uFoam, foam * 0.92);

  float dist = distance(cameraPosition, vWorldPos);
  float f = smoothstep(uFogNear, uFogFar, dist);
  col = mix(col, uFogColor, f);
  gl_FragColor = vec4(col, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`

const SKY_VERT = /* glsl */ `
varying vec3 vDir;
void main() {
  vDir = position;
  vec4 wp = modelMatrix * vec4(position, 1.0);
  gl_Position = projectionMatrix * viewMatrix * wp;
}
`

const SKY_FRAG = /* glsl */ `
precision highp float;
uniform vec3 uTop;
uniform vec3 uHorizon;
uniform vec3 uBottom;
uniform vec3 uSunColor;
uniform vec3 uSunDir;
uniform float uSunSharp;
varying vec3 vDir;
void main() {
  vec3 d = normalize(vDir);
  float h = d.y;
  vec3 col = mix(uHorizon, uTop, smoothstep(0.0, 0.5, h));
  col = mix(uBottom, col, smoothstep(-0.12, 0.02, h));
  float s = max(dot(d, normalize(uSunDir)), 0.0);
  col += uSunColor * pow(s, uSunSharp) * 1.8;
  col += uSunColor * pow(s, 28.0) * 0.32;
  col += uSunColor * pow(s, 5.0) * 0.1;
  gl_FragColor = vec4(col, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`

function makeOceanMaterial(uniforms: OceanUniforms, isOuter: boolean, innerHalf: number) {
  return new THREE.ShaderMaterial({
    vertexShader: OCEAN_VERT,
    fragmentShader: OCEAN_FRAG,
    uniforms: {
      ...uniforms,
      uInnerHalf: { value: innerHalf },
      uIsOuter: { value: isOuter ? 1 : 0 },
    },
  })
}

// ---------------------------------------------------------------- islands

const C_SAND = new THREE.Color(PALETTE.sand)
const C_GRASS = new THREE.Color('#8CC26E')
const C_PINE = new THREE.Color(PALETTE.pine)
const C_ROCK = new THREE.Color('#A39E92')

function terrainColor(h: number, x: number, z: number, out: THREE.Color) {
  const v = (hash2(Math.round(x * 0.5), Math.round(z * 0.5), 7) - 0.5) * 0.07
  if (h < 1.4) {
    out.copy(C_SAND)
  } else if (h < 5) {
    out.copy(C_SAND).lerp(C_GRASS, (h - 1.4) / 3.6)
  } else if (h < 105) {
    const t = Math.min(1, (h - 5) / 100)
    out.copy(C_GRASS).lerp(C_PINE, 0.25 + t * 0.7)
  } else {
    out.copy(C_PINE).lerp(C_ROCK, Math.min(1, (h - 105) / 55))
  }
  out.offsetHSL(0, 0, v)
}

function buildIslandMesh(isl: (typeof ISLANDS)[number], segments: number): THREE.Mesh {
  const size = isl.r * 2.7
  const geo = new THREE.PlaneGeometry(size, size, segments, segments)
  geo.rotateX(-Math.PI / 2)
  const pos = geo.attributes.position as THREE.BufferAttribute
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i) + isl.x
    const z = pos.getZ(i) + isl.z
    pos.setY(i, terrainHeight(x, z))
  }
  const flat = geo.toNonIndexed()
  geo.dispose()
  const fp = flat.attributes.position as THREE.BufferAttribute
  const colors = new Float32Array(fp.count * 3)
  const c = new THREE.Color()
  for (let i = 0; i < fp.count; i += 3) {
    const h = (fp.getY(i) + fp.getY(i + 1) + fp.getY(i + 2)) / 3
    const x = (fp.getX(i) + fp.getX(i + 1) + fp.getX(i + 2)) / 3 + isl.x
    const z = (fp.getZ(i) + fp.getZ(i + 1) + fp.getZ(i + 2)) / 3 + isl.z
    if (h < 0) c.copy(C_SAND).multiplyScalar(0.8)
    else terrainColor(h, x, z, c)
    for (let k = 0; k < 3; k++) {
      colors[(i + k) * 3] = c.r
      colors[(i + k) * 3 + 1] = c.g
      colors[(i + k) * 3 + 2] = c.b
    }
  }
  flat.setAttribute('color', new THREE.BufferAttribute(colors, 3))
  flat.computeVertexNormals()
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 1, metalness: 0 })
  const mesh = new THREE.Mesh(flat, mat)
  mesh.position.set(isl.x, 0, isl.z)
  return mesh
}

// ---------------------------------------------------------------- forests

function buildForests(): THREE.Group {
  const group = new THREE.Group()
  const trunkGeo = new THREE.CylinderGeometry(0.45, 0.7, 4, 5)
  trunkGeo.translate(0, 2, 0)
  const c1 = new THREE.ConeGeometry(3.4, 7, 6)
  c1.translate(0, 6.2, 0)
  const c2 = new THREE.ConeGeometry(2.4, 6, 6)
  c2.translate(0, 10.8, 0)
  const foliageGeo = mergeGeometries([c1, c2])!

  const placements: { x: number; y: number; z: number; s: number; rot: number; shade: number }[] = []
  ISLANDS.forEach((isl, idx) => {
    const count = idx === MAIN_ISLAND ? 620 : Math.round(260 * (isl.r / 600))
    const rnd = mulberry32(isl.seed * 101)
    let placed = 0
    for (let k = 0; k < count * 4 && placed < count; k++) {
      const a = rnd() * Math.PI * 2
      const rad = Math.sqrt(rnd()) * isl.r * 0.94
      const x = isl.x + Math.cos(a) * rad
      const z = isl.z + Math.sin(a) * rad
      const h = terrainHeight(x, z)
      if (h < 4 || h > 125) continue
      if (runwayMask(x, z) > 0.02) continue
      if (idx === MAIN_ISLAND && z > 450 && Math.abs(x) < 720 && rnd() < 0.8) continue // keep harbor open
      if (idx === MAIN_ISLAND && z < -60 && z > -260 && x > -520 && x < 220) continue // runway clear
      placements.push({ x, y: h - 0.4, z, s: 0.75 + rnd() * 0.9, rot: rnd() * Math.PI * 2, shade: rnd() })
      placed++
    }
  })
  const trunkMat = new THREE.MeshStandardMaterial({ color: '#6B4A2B', flatShading: true, roughness: 1 })
  const foliageMat = new THREE.MeshStandardMaterial({ color: '#ffffff', flatShading: true, roughness: 1 })
  const trunks = new THREE.InstancedMesh(trunkGeo, trunkMat, placements.length)
  const foliage = new THREE.InstancedMesh(foliageGeo, foliageMat, placements.length)
  const m = new THREE.Matrix4()
  const q = new THREE.Quaternion()
  const s = new THREE.Vector3()
  const p = new THREE.Vector3()
  const col = new THREE.Color()
  placements.forEach((t, i) => {
    q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), t.rot)
    p.set(t.x, t.y, t.z)
    s.set(t.s, t.s, t.s)
    m.compose(p, q, s)
    trunks.setMatrixAt(i, m)
    foliage.setMatrixAt(i, m)
    col.set(PALETTE.pine).offsetHSL(0.02 * (t.shade - 0.5), 0, (t.shade - 0.5) * 0.16)
    foliage.setColorAt(i, col)
  })
  trunks.instanceMatrix.needsUpdate = true
  foliage.instanceMatrix.needsUpdate = true
  if (foliage.instanceColor) foliage.instanceColor.needsUpdate = true
  group.add(trunks, foliage)
  return group
}

// ---------------------------------------------------------------- harbor

function buildHarbor(): THREE.Group {
  const group = new THREE.Group()
  const isl = ISLANDS[MAIN_ISLAND]
  const houseColors = ['#F4ECD8', '#FFFFFF', '#F7E3B5', '#CFE3EA', '#F2C9B8']
  const bodyGeo = new THREE.BoxGeometry(1, 1, 1)
  const roofGeo = new THREE.ConeGeometry(0.72, 0.5, 4)
  roofGeo.rotateY(Math.PI / 4)
  const bodyMat = new THREE.MeshStandardMaterial({ color: '#ffffff', flatShading: true, roughness: 0.9 })
  const roofMat = new THREE.MeshStandardMaterial({ color: PALETTE.terracotta, flatShading: true, roughness: 0.9 })
  const spots: { x: number; y: number; z: number; rot: number; w: number; d: number; h: number; c: number }[] = []
  const rnd = mulberry32(4242)
  const rings = [
    { a0: 0.75, a1: 2.4, n: 16, seek: 2.6 },
    { a0: 0.9, a1: 2.25, n: 12, seek: 9 },
    { a0: 3.4, a1: 4.4, n: 6, seek: 3 },
  ]
  for (const ring of rings) {
    for (let i = 0; i < ring.n; i++) {
      const a = ring.a0 + ((ring.a1 - ring.a0) * (i + 0.5)) / ring.n + (rnd() - 0.5) * 0.06
      let found = -1
      for (let rad = isl.r * 1.02; rad > isl.r * 0.55; rad -= 4) {
        const h = terrainHeight(isl.x + Math.cos(a) * rad, isl.z + Math.sin(a) * rad)
        if (h >= ring.seek) {
          found = rad
          break
        }
      }
      if (found < 0) continue
      const x = isl.x + Math.cos(a) * found
      const z = isl.z + Math.sin(a) * found
      spots.push({
        x,
        y: terrainHeight(x, z) - 0.3,
        z,
        rot: Math.PI / 2 - a + (rnd() - 0.5) * 0.3,
        w: 10 + rnd() * 5,
        d: 8 + rnd() * 4,
        h: 6 + rnd() * 3,
        c: Math.floor(rnd() * houseColors.length),
      })
    }
  }
  const bodies = new THREE.InstancedMesh(bodyGeo, bodyMat, spots.length)
  const roofs = new THREE.InstancedMesh(roofGeo, roofMat, spots.length)
  const m = new THREE.Matrix4()
  const q = new THREE.Quaternion()
  const p = new THREE.Vector3()
  const s = new THREE.Vector3()
  const col = new THREE.Color()
  spots.forEach((hs, i) => {
    q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), hs.rot)
    p.set(hs.x, hs.y + hs.h / 2, hs.z)
    s.set(hs.w, hs.h, hs.d)
    m.compose(p, q, s)
    bodies.setMatrixAt(i, m)
    bodies.setColorAt(i, col.set(houseColors[hs.c]))
    p.set(hs.x, hs.y + hs.h + hs.w * 0.25, hs.z)
    s.set(hs.w * 1.15, hs.w * 1.0, hs.d * 1.15)
    m.compose(p, q, s)
    roofs.setMatrixAt(i, m)
  })
  bodies.instanceMatrix.needsUpdate = true
  roofs.instanceMatrix.needsUpdate = true
  if (bodies.instanceColor) bodies.instanceColor.needsUpdate = true
  group.add(bodies, roofs)

  // wooden piers reaching into the lagoon
  const pierMat = new THREE.MeshStandardMaterial({ color: '#8A6A45', flatShading: true, roughness: 1 })
  const pierGeo = new THREE.BoxGeometry(3, 0.7, 44)
  const piers = new THREE.InstancedMesh(pierGeo, pierMat, 5)
  let pi = 0
  for (let i = 0; i < spots.length && pi < 5; i += 4) {
    const hs = spots[i]
    const dir = Math.PI / 2 - hs.rot
    const dx = Math.sin(dir)
    const dz = Math.cos(dir)
    p.set(hs.x + dx * 26, 1.2, hs.z + dz * 26)
    q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), hs.rot)
    s.set(1, 1, 1)
    m.compose(p, q, s)
    piers.setMatrixAt(pi++, m)
  }
  piers.count = pi
  piers.instanceMatrix.needsUpdate = true
  group.add(piers)

  // harbor breakwater rocks
  const rockGeo = new THREE.DodecahedronGeometry(6, 0)
  const rockMat = new THREE.MeshStandardMaterial({ color: '#7E7A70', flatShading: true, roughness: 1 })
  const rocks = new THREE.InstancedMesh(rockGeo, rockMat, 22)
  for (let i = 0; i < 22; i++) {
    const a = 1.35 + (i / 21) * 0.5
    const rad = isl.r * 1.06
    p.set(isl.x + Math.cos(a) * rad, 0.5, isl.z + Math.sin(a) * rad)
    q.setFromAxisAngle(new THREE.Vector3(0.1, 1, 0.2), i)
    const sc = 0.8 + (i % 3) * 0.4
    s.set(sc, sc * 0.7, sc)
    m.compose(p, q, s)
    rocks.setMatrixAt(i, m)
  }
  rocks.instanceMatrix.needsUpdate = true
  group.add(rocks)
  return group
}

// ---------------------------------------------------------------- runway

function textTexture(text: string): THREE.CanvasTexture {
  const c = document.createElement('canvas')
  c.width = 128
  c.height = 128
  const ctx = c.getContext('2d')!
  ctx.clearRect(0, 0, 128, 128)
  ctx.fillStyle = '#F4F7FC'
  ctx.font = 'bold 96px "Space Grotesk", sans-serif'
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.fillText(text, 64, 70)
  const tex = new THREE.CanvasTexture(c)
  tex.colorSpace = THREE.SRGBColorSpace
  return tex
}

function buildRunway(beaconMaterial: THREE.MeshStandardMaterial): THREE.Group {
  const g = new THREE.Group()
  const y = RUNWAY.y
  const tarmac = new THREE.Mesh(
    new THREE.BoxGeometry(RUNWAY.length + 24, 0.6, RUNWAY.width + 8),
    new THREE.MeshStandardMaterial({ color: '#2A2E35', roughness: 1 }),
  )
  tarmac.position.set(RUNWAY.cx, y - 0.3, RUNWAY.cz)
  g.add(tarmac)

  const paint = new THREE.MeshStandardMaterial({ color: PALETTE.paper, roughness: 0.8 })
  const dashGeo = new THREE.BoxGeometry(18, 0.12, 1.4)
  for (let i = 0; i < 12; i++) {
    const dash = new THREE.Mesh(dashGeo, paint)
    dash.position.set(RUNWAY.cx - 275 + i * 50, y + 0.08, RUNWAY.cz)
    g.add(dash)
  }
  const barGeo = new THREE.BoxGeometry(3, 0.12, 4)
  for (const end of [-1, 1]) {
    for (let i = -2; i <= 2; i++) {
      const bar = new THREE.Mesh(barGeo, paint)
      bar.position.set(RUNWAY.cx + end * (RUNWAY.length / 2 - 18), y + 0.08, RUNWAY.cz + i * 7)
      g.add(bar)
    }
    const num = new THREE.Mesh(
      new THREE.PlaneGeometry(20, 20),
      new THREE.MeshBasicMaterial({ map: textTexture(end < 0 ? '09' : '27'), transparent: true }),
    )
    num.rotation.x = -Math.PI / 2
    num.rotation.z = end < 0 ? Math.PI / 2 : -Math.PI / 2
    num.position.set(RUNWAY.cx + end * (RUNWAY.length / 2 - 44), y + 0.1, RUNWAY.cz)
    g.add(num)
  }

  // edge beacons
  const count = 22
  const beacons = new THREE.InstancedMesh(new THREE.SphereGeometry(0.9, 6, 5), beaconMaterial, count)
  const m = new THREE.Matrix4()
  let i = 0
  for (let x = -RUNWAY.length / 2; x <= RUNWAY.length / 2; x += 60) {
    for (const side of [-1, 1]) {
      m.makeTranslation(RUNWAY.cx + x, y + 1.2, RUNWAY.cz + side * (RUNWAY.width / 2 + 5))
      beacons.setMatrixAt(i++, m)
    }
  }
  beacons.count = i
  beacons.instanceMatrix.needsUpdate = true
  g.add(beacons)

  // hangar + tower
  const hangar = new THREE.Group()
  const body = new THREE.Mesh(new THREE.BoxGeometry(46, 13, 30), new THREE.MeshStandardMaterial({ color: PALETTE.cream, flatShading: true, roughness: 0.9 }))
  body.position.y = 6.5
  const roof = new THREE.Mesh(new THREE.BoxGeometry(50, 2.5, 34), new THREE.MeshStandardMaterial({ color: PALETTE.terracotta, flatShading: true, roughness: 0.9 }))
  roof.position.y = 14
  const door = new THREE.Mesh(new THREE.BoxGeometry(22, 10, 0.6), new THREE.MeshStandardMaterial({ color: '#3A4049', roughness: 1 }))
  door.position.set(0, 5, 15.1)
  hangar.add(body, roof, door)
  hangar.position.set(RUNWAY.cx - 230, y, RUNWAY.cz - 38)
  g.add(hangar)
  const tower = new THREE.Group()
  const shaft = new THREE.Mesh(new THREE.BoxGeometry(7, 20, 7), new THREE.MeshStandardMaterial({ color: PALETTE.cream, flatShading: true }))
  shaft.position.y = 10
  const cab = new THREE.Mesh(new THREE.BoxGeometry(12, 5, 12), new THREE.MeshStandardMaterial({ color: '#1B2B3C', roughness: 0.3, metalness: 0.2 }))
  cab.position.y = 22
  const cap = new THREE.Mesh(new THREE.BoxGeometry(14, 1.5, 14), new THREE.MeshStandardMaterial({ color: PALETTE.terracotta }))
  cap.position.y = 25.2
  tower.add(shaft, cab, cap)
  tower.position.set(RUNWAY.cx + 170, y, RUNWAY.cz - 40)
  g.add(tower)
  return g
}

// ---------------------------------------------------------------- lighthouse

function buildLighthouse(): { group: THREE.Group; beam: THREE.Group; lantern: THREE.MeshStandardMaterial; beams: THREE.MeshBasicMaterial[] } {
  const group = new THREE.Group()
  const baseY = terrainHeight(LIGHTHOUSE_POS.x, LIGHTHOUSE_POS.z) - 1
  group.position.set(LIGHTHOUSE_POS.x, baseY, LIGHTHOUSE_POS.z)
  const white = new THREE.MeshStandardMaterial({ color: PALETTE.paper, flatShading: true, roughness: 0.8 })
  const red = new THREE.MeshStandardMaterial({ color: PALETTE.terracotta, flatShading: true, roughness: 0.8 })
  const dark = new THREE.MeshStandardMaterial({ color: '#2B2F36', flatShading: true })
  let y = 0
  for (let i = 0; i < 6; i++) {
    const r0 = 7 - i * 0.32
    const seg = new THREE.Mesh(new THREE.CylinderGeometry(r0 - 0.3, r0, 9, 12), i % 2 === 0 ? white : red)
    seg.position.y = y + 4.5
    y += 9
    group.add(seg)
  }
  const gallery = new THREE.Mesh(new THREE.CylinderGeometry(6.6, 6.2, 1.4, 12), dark)
  gallery.position.y = y + 0.7
  y += 1.4
  const lantern = new THREE.MeshStandardMaterial({ color: '#FFE9A8', emissive: '#FFD27A', emissiveIntensity: 1.2, roughness: 0.4 })
  const lamp = new THREE.Mesh(new THREE.CylinderGeometry(3.6, 3.6, 5, 10), lantern)
  lamp.position.y = y + 2.5
  y += 5
  const roof = new THREE.Mesh(new THREE.ConeGeometry(5, 4.5, 10), red)
  roof.position.y = y + 2.25
  group.add(gallery, lamp, roof)

  const beam = new THREE.Group()
  beam.position.y = y - 2.5
  const beams: THREE.MeshBasicMaterial[] = []
  for (const dir of [1, -1]) {
    const mat = new THREE.MeshBasicMaterial({
      color: '#FFE2A0',
      transparent: true,
      opacity: 0.14,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    })
    const cone = new THREE.Mesh(new THREE.ConeGeometry(30, 420, 14, 1, true), mat)
    cone.rotation.z = dir * (Math.PI / 2)
    cone.position.x = dir * 210
    beam.add(cone)
    beams.push(mat)
  }
  group.add(beam)
  const light = new THREE.PointLight('#FFD9A0', 40, 260, 1.6)
  light.position.y = y - 2.5
  group.add(light)

  // keeper's cottage
  const cot = new THREE.Mesh(new THREE.BoxGeometry(14, 7, 10), white)
  cot.position.set(-26, 3.5, 14)
  const cotRoof = new THREE.Mesh(new THREE.ConeGeometry(10, 5, 4), red)
  cotRoof.rotation.y = Math.PI / 4
  cotRoof.position.set(-26, 9.5, 14)
  group.add(cot, cotRoof)
  return { group, beam, lantern, beams }
}

// ---------------------------------------------------------------- clouds

function buildClouds(): { group: THREE.Group; mat: THREE.MeshStandardMaterial } {
  const group = new THREE.Group()
  const mat = new THREE.MeshStandardMaterial({
    color: '#FFFFFF',
    flatShading: true,
    roughness: 1,
    transparent: true,
    opacity: 0.93,
    emissive: '#FFE8D6',
    emissiveIntensity: 0.3,
  })
  const rnd = mulberry32(777)
  for (let c = 0; c < 36; c++) {
    const parts: THREE.BufferGeometry[] = []
    const n = 4 + Math.floor(rnd() * 4)
    const spread = 60 + rnd() * 70
    for (let k = 0; k < n; k++) {
      const r = 28 + rnd() * 42
      const g = new THREE.IcosahedronGeometry(r, 1)
      g.scale(1.2, 0.55, 1)
      g.translate((rnd() - 0.5) * spread * 2, (rnd() - 0.5) * 18, (rnd() - 0.5) * spread)
      parts.push(g)
    }
    const merged = mergeGeometries(parts)!
    const mesh = new THREE.Mesh(merged, mat)
    mesh.position.set((rnd() - 0.5) * 11000, 150 + rnd() * 600, (rnd() - 0.5) * 11000)
    mesh.userData.speed = 2 + rnd() * 3
    mesh.userData.driftZ = (rnd() - 0.5) * 1.2
    group.add(mesh)
  }
  return { group, mat }
}

// ---------------------------------------------------------------- aircraft

export interface Aircraft {
  group: THREE.Group
  prop: THREE.Group
}

export function buildAircraft(ghost = false): Aircraft {
  const g = new THREE.Group()
  const ghostMat = new THREE.MeshStandardMaterial({
    color: '#5EE6F2',
    emissive: '#1C8C9E',
    emissiveIntensity: 0.9,
    transparent: true,
    opacity: 0.42,
    depthWrite: false,
  })
  const M = (opts: THREE.MeshStandardMaterialParameters) => (ghost ? ghostMat : new THREE.MeshStandardMaterial({ flatShading: true, ...opts }))
  const cream = M({ color: PALETTE.cream, roughness: 0.75 })
  const terr = M({ color: PALETTE.terracotta, roughness: 0.7 })
  const glass = M({ color: '#1B2B3C', roughness: 0.25, metalness: 0.3 })
  const dark = M({ color: '#2B2F36', roughness: 0.6 })

  const add = (geo: THREE.BufferGeometry, mat: THREE.Material, x: number, y: number, z: number, rx = 0, ry = 0, rz = 0) => {
    const mesh = new THREE.Mesh(geo, mat)
    mesh.position.set(x, y, z)
    mesh.rotation.set(rx, ry, rz)
    g.add(mesh)
    return mesh
  }

  // fuselage (nose points -Z)
  add(new THREE.CylinderGeometry(0.78, 1.15, 9, 8), cream, 0, 0.3, 0.5, Math.PI / 2, 0, 0)
  add(new THREE.ConeGeometry(1.15, 2.2, 8), terr, 0, 0.3, -5.1, -Math.PI / 2, 0, 0)
  add(new THREE.ConeGeometry(0.78, 3.6, 8), cream, 0, 0.3, 6.8, Math.PI / 2, 0, 0)
  add(new THREE.SphereGeometry(1, 8, 6), glass, 0, 1.2, -1.7).scale.set(0.85, 0.62, 1.7)
  add(new THREE.BoxGeometry(0.25, 0.34, 8.6), terr, 1.08, 0.42, 0.3)
  add(new THREE.BoxGeometry(0.25, 0.34, 8.6), terr, -1.08, 0.42, 0.3)

  for (const side of [-1, 1]) {
    const wing = new THREE.Group()
    wing.position.set(0, 1.15, -0.4)
    wing.rotation.z = side * 0.055
    const w = new THREE.Mesh(new THREE.BoxGeometry(7.6, 0.28, 2.7), cream)
    w.position.x = side * 3.8
    const tip = new THREE.Mesh(new THREE.BoxGeometry(2.0, 0.3, 2.72), terr)
    tip.position.x = side * 7.0
    wing.add(w, tip)
    g.add(wing)
  }
  add(new THREE.BoxGeometry(5.6, 0.2, 1.7), cream, 0, 0.6, 6.6)
  add(new THREE.BoxGeometry(0.2, 2.6, 2.2), terr, 0, 2.1, 6.9)

  for (const side of [-1, 1]) {
    add(new THREE.BoxGeometry(1.2, 1.0, 7.5), terr, side * 2.3, -1.9, -0.2)
    const nose = add(new THREE.ConeGeometry(0.75, 2.4, 4), terr, side * 2.3, -1.9, -4.6, -Math.PI / 2, 0, Math.PI / 4)
    nose.scale.set(1.5, 1, 0.8)
    add(new THREE.BoxGeometry(0.16, 1.7, 0.16), dark, side * 1.7, -0.3, -0.9, 0, 0, side * 0.25)
    add(new THREE.BoxGeometry(0.16, 1.7, 0.16), dark, side * 1.7, -0.3, 1.2, 0, 0, side * 0.25)
  }
  add(new THREE.BoxGeometry(3.8, 0.14, 0.14), dark, 0, -1.45, -0.6)
  add(new THREE.BoxGeometry(3.8, 0.14, 0.14), dark, 0, -1.45, 0.9)

  // propeller
  const prop = new THREE.Group()
  prop.position.set(0, 0.3, -6.4)
  const hub = new THREE.Mesh(new THREE.SphereGeometry(0.38, 6, 5), dark)
  const bladeGeo = new THREE.BoxGeometry(0.3, 3.8, 0.12)
  const b1 = new THREE.Mesh(bladeGeo, dark)
  const b2 = new THREE.Mesh(bladeGeo, dark)
  b2.rotation.z = Math.PI / 2
  prop.add(hub, b1, b2)
  g.add(prop)
  if (!ghost) {
    const disc = new THREE.Mesh(
      new THREE.CircleGeometry(2.0, 24),
      new THREE.MeshBasicMaterial({ color: PALETTE.paper, transparent: true, opacity: 0.14, side: THREE.DoubleSide, depthWrite: false }),
    )
    disc.position.set(0, 0.3, -6.45)
    g.add(disc)
  }
  return { group: g, prop }
}

// ---------------------------------------------------------------- rings & mail zones

export interface RingHandle {
  group: THREE.Group
  halo: THREE.Mesh<THREE.TorusGeometry, THREE.MeshBasicMaterial>
  core: THREE.Mesh<THREE.TorusGeometry, THREE.MeshStandardMaterial>
}

export function buildRing(): RingHandle {
  const group = new THREE.Group()
  const core = new THREE.Mesh(
    new THREE.TorusGeometry(18, 1.3, 8, 36),
    new THREE.MeshStandardMaterial({ color: '#FFD98A', emissive: PALETTE.amber, emissiveIntensity: 1.3, roughness: 0.4 }),
  )
  const halo = new THREE.Mesh(
    new THREE.TorusGeometry(18, 3.4, 8, 36),
    new THREE.MeshBasicMaterial({ color: '#FFD27A', transparent: true, opacity: 0.2, blending: THREE.AdditiveBlending, depthWrite: false }),
  )
  group.add(core, halo)
  return { group, halo, core }
}

export interface MailZoneHandle {
  group: THREE.Group
  ring: THREE.Mesh<THREE.TorusGeometry, THREE.MeshStandardMaterial>
  beam: THREE.Mesh<THREE.CylinderGeometry, THREE.MeshBasicMaterial>
}

export function buildMailZone(): MailZoneHandle {
  const group = new THREE.Group()
  const ring = new THREE.Mesh(
    new THREE.TorusGeometry(60, 1.6, 8, 48),
    new THREE.MeshStandardMaterial({ color: '#7FE6EF', emissive: PALETTE.lagoon, emissiveIntensity: 1.4, roughness: 0.4 }),
  )
  ring.rotation.x = -Math.PI / 2
  ring.position.y = 0.9
  const beam = new THREE.Mesh(
    new THREE.CylinderGeometry(60, 60, 180, 28, 1, true),
    new THREE.MeshBasicMaterial({ color: '#5EE6F2', transparent: true, opacity: 0.1, side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending }),
  )
  beam.position.y = 90
  group.add(ring, beam)
  const buoy = new THREE.Group()
  const body = new THREE.Mesh(new THREE.CylinderGeometry(1.6, 2.6, 5, 8), new THREE.MeshStandardMaterial({ color: PALETTE.terracotta, flatShading: true }))
  body.position.y = 1.5
  const stripe = new THREE.Mesh(new THREE.CylinderGeometry(1.85, 2.0, 1.2, 8), new THREE.MeshStandardMaterial({ color: PALETTE.paper }))
  stripe.position.y = 2.6
  const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.12, 8, 4), new THREE.MeshStandardMaterial({ color: '#2B2F36' }))
  mast.position.y = 7
  const flag = new THREE.Mesh(new THREE.BoxGeometry(3, 1.6, 0.1), new THREE.MeshStandardMaterial({ color: '#5EE6F2', emissive: PALETTE.lagoon, emissiveIntensity: 0.5, side: THREE.DoubleSide }))
  flag.position.set(1.5, 10.5, 0)
  buoy.add(body, stripe, mast, flag)
  group.add(buoy)
  return { group, ring, beam }
}

export function buildMailSack(): THREE.Group {
  const g = new THREE.Group()
  const sack = new THREE.Mesh(new THREE.BoxGeometry(1.5, 1.9, 1.3), new THREE.MeshStandardMaterial({ color: '#8A6A45', flatShading: true }))
  const strap = new THREE.Mesh(new THREE.BoxGeometry(1.6, 0.3, 1.4), new THREE.MeshStandardMaterial({ color: '#2B2F36' }))
  strap.position.y = 0.3
  g.add(sack, strap)
  return g
}

export function buildSplash(): THREE.Mesh<THREE.RingGeometry, THREE.MeshBasicMaterial> {
  const mat = new THREE.MeshBasicMaterial({ color: '#FFFFFF', transparent: true, opacity: 0.8, side: THREE.DoubleSide, depthWrite: false })
  const mesh = new THREE.Mesh(new THREE.RingGeometry(0.6, 1, 24), mat)
  mesh.rotation.x = -Math.PI / 2
  return mesh
}

// ---------------------------------------------------------------- world

export function buildWorld(scene: THREE.Scene): WorldHandles {
  const group = new THREE.Group()

  ISLANDS.forEach((isl, i) => {
    group.add(buildIslandMesh(isl, i === MAIN_ISLAND ? 150 : Math.max(36, Math.round(isl.r / 5))))
  })
  group.add(buildForests())
  group.add(buildHarbor())

  const beaconMaterial = new THREE.MeshStandardMaterial({ color: PALETTE.amber, emissive: PALETTE.amber, emissiveIntensity: 0.4 })
  group.add(buildRunway(beaconMaterial))
  const lh = buildLighthouse()
  group.add(lh.group)

  const { group: clouds, mat: cloudMaterial } = buildClouds()
  group.add(clouds)

  // ocean: fine tile that follows the camera + coarse outer sheet
  const islandData = new Float32Array(OCEAN_ISLAND_SLOTS * 4)
  ISLANDS.slice(0, OCEAN_ISLAND_SLOTS).forEach((i, k) => {
    islandData[k * 4] = i.x
    islandData[k * 4 + 1] = i.z
    islandData[k * 4 + 2] = i.r
  })
  const ocean: OceanUniforms = {
    uTime: { value: 0 },
    uCenter: { value: new THREE.Vector3() },
    uAmp: { value: 1 },
    uDeep: { value: new THREE.Color('#0B4F63') },
    uShallow: { value: new THREE.Color(PALETTE.lagoon) },
    uSky: { value: new THREE.Color(PALETTE.golden) },
    uSunColor: { value: new THREE.Color('#FFD9B0') },
    uSunDir: { value: new THREE.Vector3(-0.5, 0.16, -0.8).normalize() },
    uFoam: { value: new THREE.Color('#FFFFFF') },
    uFogColor: { value: new THREE.Color('#FF9E5E') },
    uFogNear: { value: 2600 },
    uFogFar: { value: 9500 },
    uIslands: { value: islandData },
    uIslandCount: { value: Math.min(ISLANDS.length, OCEAN_ISLAND_SLOTS) },
  }
  const innerHalf = 2000
  const innerGeo = new THREE.PlaneGeometry(innerHalf * 2, innerHalf * 2, 220, 220)
  innerGeo.rotateX(-Math.PI / 2)
  const inner = new THREE.Mesh(innerGeo, makeOceanMaterial(ocean, false, innerHalf))
  inner.frustumCulled = false
  const outerGeo = new THREE.PlaneGeometry(26000, 26000, 110, 110)
  outerGeo.rotateX(-Math.PI / 2)
  const outer = new THREE.Mesh(outerGeo, makeOceanMaterial(ocean, true, innerHalf))
  outer.frustumCulled = false
  outer.renderOrder = -1
  group.add(outer, inner)

  // sky dome + stars
  const sky = {
    uTop: { value: new THREE.Color('#3568C4') },
    uHorizon: { value: new THREE.Color(PALETTE.golden) },
    uBottom: { value: new THREE.Color('#E9A57A') },
    uSunColor: { value: new THREE.Color('#FFD9B0') },
    uSunDir: { value: new THREE.Vector3(-0.5, 0.16, -0.8).normalize() },
    uSunSharp: { value: 700 },
  }
  const dome = new THREE.Mesh(
    new THREE.SphereGeometry(9000, 40, 20),
    new THREE.ShaderMaterial({ vertexShader: SKY_VERT, fragmentShader: SKY_FRAG, uniforms: sky, side: THREE.BackSide, depthWrite: false }),
  )
  dome.frustumCulled = false
  dome.renderOrder = -2
  group.add(dome)

  const starPos = new Float32Array(900 * 3)
  const rnd = mulberry32(99)
  for (let i = 0; i < 900; i++) {
    const a = rnd() * Math.PI * 2
    const e = Math.asin(0.05 + rnd() * 0.95)
    const r = 8500
    starPos[i * 3] = Math.cos(a) * Math.cos(e) * r
    starPos[i * 3 + 1] = Math.sin(e) * r
    starPos[i * 3 + 2] = Math.sin(a) * Math.cos(e) * r
  }
  const starGeo = new THREE.BufferGeometry()
  starGeo.setAttribute('position', new THREE.BufferAttribute(starPos, 3))
  const stars = new THREE.Points(starGeo, new THREE.PointsMaterial({ color: '#FFFFFF', size: 2.4, sizeAttenuation: false, transparent: true, opacity: 0, depthWrite: false }))
  stars.frustumCulled = false
  group.add(stars)

  scene.add(group)
  return { clouds, cloudMaterial, innerOcean: inner, lighthouseBeam: lh.beam, beaconMaterial, lanternMaterial: lh.lantern, beamMaterials: lh.beams, stars, ocean, sky }
}
