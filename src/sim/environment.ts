// Time-of-day lighting cycle (Sunset / Day / Night) with smooth transitions.
import * as THREE from 'three'
import type { WorldHandles } from './worldBuilder'

export type TimeOfDay = 'sunset' | 'day' | 'night'

interface Preset {
  top: THREE.Color
  horizon: THREE.Color
  bottom: THREE.Color
  sunColor: THREE.Color
  sunDir: THREE.Vector3
  sunSharp: number
  lightColor: THREE.Color
  lightIntensity: number
  hemiSky: THREE.Color
  hemiGround: THREE.Color
  hemiIntensity: number
  ambient: number
  fogColor: THREE.Color
  fogNear: number
  fogFar: number
  deep: THREE.Color
  shallow: THREE.Color
  sky: THREE.Color
  stars: number
  night: number
}

const P = (hex: string) => new THREE.Color(hex)

const PRESETS: Record<TimeOfDay, Preset> = {
  sunset: {
    top: P('#3568C4'),
    horizon: P('#FF9E5E'),
    bottom: P('#E9A57A'),
    sunColor: P('#FFD9B0'),
    sunDir: new THREE.Vector3(-0.5, 0.16, -0.8).normalize(),
    sunSharp: 700,
    lightColor: P('#FFD3A8'),
    lightIntensity: 2.3,
    hemiSky: P('#FFC08A'),
    hemiGround: P('#2E6F52'),
    hemiIntensity: 0.9,
    ambient: 0.22,
    fogColor: P('#FF9E5E'),
    fogNear: 2600,
    fogFar: 9500,
    deep: P('#0B4F63'),
    shallow: P('#1C8C9E'),
    sky: P('#FF9E5E'),
    stars: 0,
    night: 0,
  },
  day: {
    top: P('#3B7DD8'),
    horizon: P('#CFE8FF'),
    bottom: P('#9CC6E8'),
    sunColor: P('#FFF7E6'),
    sunDir: new THREE.Vector3(0.35, 0.8, -0.45).normalize(),
    sunSharp: 500,
    lightColor: P('#FFF6E8'),
    lightIntensity: 2.5,
    hemiSky: P('#BFE0FF'),
    hemiGround: P('#3C7A5A'),
    hemiIntensity: 1.0,
    ambient: 0.2,
    fogColor: P('#CFE6F7'),
    fogNear: 3200,
    fogFar: 11000,
    deep: P('#0E5E78'),
    shallow: P('#1C8C9E'),
    sky: P('#8FC4F2'),
    stars: 0,
    night: 0,
  },
  night: {
    top: P('#060B1C'),
    horizon: P('#1C2A4C'),
    bottom: P('#0A1020'),
    sunColor: P('#DCE6FF'),
    sunDir: new THREE.Vector3(-0.35, 0.45, -0.8).normalize(),
    sunSharp: 3000,
    lightColor: P('#9FB6E6'),
    lightIntensity: 0.6,
    hemiSky: P('#22305A'),
    hemiGround: P('#0D1B2A'),
    hemiIntensity: 0.4,
    ambient: 0.12,
    fogColor: P('#1C2A4C'),
    fogNear: 2200,
    fogFar: 7500,
    deep: P('#06182A'),
    shallow: P('#0D3247'),
    sky: P('#223866'),
    stars: 1,
    night: 1,
  },
}

function lerpPreset(a: Preset, b: Preset, t: number, out: Preset): Preset {
  const keys = Object.keys(a) as (keyof Preset)[]
  for (const k of keys) {
    const va = a[k]
    const vb = b[k]
    if (va instanceof THREE.Color && vb instanceof THREE.Color) out[k] = va.clone().lerp(vb, t) as never
    else if (va instanceof THREE.Vector3 && vb instanceof THREE.Vector3) out[k] = va.clone().lerp(vb, t).normalize() as never
    else out[k] = ((va as number) * (1 - t) + (vb as number) * t) as never
  }
  return out
}

export class Environment {
  sun: THREE.DirectionalLight
  hemi: THREE.HemisphereLight
  ambient: THREE.AmbientLight
  night = 0
  time: TimeOfDay
  private from: Preset
  private to: Preset
  private t = 1
  private cur: Preset

  constructor(private scene: THREE.Scene, private world: WorldHandles, initial: TimeOfDay = 'sunset') {
    this.time = initial
    const preset = PRESETS[initial]
    this.from = lerpPreset(preset, preset, 0, {} as Preset)
    this.to = preset
    this.cur = lerpPreset(preset, preset, 0, {} as Preset)
    this.sun = new THREE.DirectionalLight(preset.lightColor, preset.lightIntensity)
    this.sun.position.copy(preset.sunDir).multiplyScalar(4000)
    this.hemi = new THREE.HemisphereLight(preset.hemiSky, preset.hemiGround, preset.hemiIntensity)
    this.ambient = new THREE.AmbientLight('#ffffff', preset.ambient)
    scene.add(this.sun, this.sun.target, this.hemi, this.ambient)
    scene.fog = new THREE.Fog(preset.fogColor.clone(), preset.fogNear, preset.fogFar)
    this.apply()
  }

  setTime(t: TimeOfDay) {
    if (t === this.time) return
    this.time = t
    this.from = lerpPreset(this.cur, this.cur, 0, {} as Preset)
    this.to = PRESETS[t]
    this.t = 0
  }

  update(dt: number) {
    if (this.t < 1) {
      this.t = Math.min(1, this.t + dt / 1.4)
      const s = this.t * this.t * (3 - 2 * this.t)
      lerpPreset(this.from, this.to, s, this.cur)
      this.apply()
    }
  }

  private apply() {
    const c = this.cur
    const fog = this.scene.fog as THREE.Fog
    fog.color.copy(c.fogColor)
    fog.near = c.fogNear
    fog.far = c.fogFar
    const o = this.world.ocean
    o.uDeep.value.copy(c.deep)
    o.uShallow.value.copy(c.shallow)
    o.uSky.value.copy(c.sky)
    o.uSunColor.value.copy(c.sunColor)
    o.uSunDir.value.copy(c.sunDir)
    o.uFogColor.value.copy(c.fogColor)
    o.uFogNear.value = c.fogNear
    o.uFogFar.value = c.fogFar
    const s = this.world.sky
    s.uTop.value.copy(c.top)
    s.uHorizon.value.copy(c.horizon)
    s.uBottom.value.copy(c.bottom)
    s.uSunColor.value.copy(c.sunColor)
    s.uSunDir.value.copy(c.sunDir)
    s.uSunSharp.value = c.sunSharp
    this.sun.color.copy(c.lightColor)
    this.sun.intensity = c.lightIntensity
    this.sun.position.copy(c.sunDir).multiplyScalar(4000)
    this.hemi.color.copy(c.hemiSky)
    this.hemi.groundColor.copy(c.hemiGround)
    this.hemi.intensity = c.hemiIntensity
    this.ambient.intensity = c.ambient
    this.world.stars.material.opacity = c.stars
    this.night = c.night
  }
}
