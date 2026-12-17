// The simulation orchestrator: renderer, loop, autopilot, cameras, activities
// (Ring Course + Ghost Replay, Mail Delivery, Runway Landing), audio and HUD feed.
import * as THREE from 'three'
import {
  buildWorld,
  buildAircraft,
  buildRing,
  buildMailZone,
  buildMailSack,
  buildSplash,
  type WorldHandles,
  type RingHandle,
  type MailZoneHandle,
  type Aircraft,
} from './worldBuilder'
import { Environment, type TimeOfDay } from './environment'
import { AudioEngine } from './audioEngine'
import { FlightModel, type ControlInput } from './flightModel'
import { terrainHeight, onRunway, RUNWAY } from './terrain'
import { site, autopilot as autopilotCopy, toasts, landingLabels } from '../content'

export type Activity = 'free' | 'rings' | 'mail' | 'landing'
export type CameraMode = 'chase' | 'cockpit'
export type ToastTone = 'gold' | 'teal' | 'red' | 'slate'

export interface LandingInfo {
  dist: number
  lateral: number
  grounded: boolean
  active: boolean
  last: { grade: number; label: string } | null
  best: number | null
}

export interface HudSnapshot {
  speedKts: number
  altFt: number
  throttle: number
  stall: number
  heading: number
  vsFpm: number
  px: number
  pz: number
  ghostX: number | null
  ghostZ: number | null
  autopilot: boolean
  ringIndex: number
  ringTotal: number
  ringTime: number | null
  runDone: boolean
  bestRing: number | null
  mailDelivered: number
  mailScore: number
  mailInZone: number
  landing: LandingInfo
}

export interface SimEvents {
  onHud(s: HudSnapshot): void
  onToast(text: string, tone: ToastTone): void
  onCameraToggle(): void
}

export const RING_COURSE: [number, number, number][] = [
  [-600, 170, -700],
  [100, 200, -1300],
  [1000, 220, -1200],
  [1700, 200, -300],
  [1500, 200, 700],
  [800, 180, 1300],
  [0, 170, 1200],
  [-1100, 190, 700],
]
export const MAIL_ZONES: [number, number][] = [
  [-250, 1050],
  [150, 1150],
  [520, 980],
]
export const MAIL_RADIUS = 78
const ORBIT_RADIUS = 1000
const ORBIT_CX = -1400
const ORBIT_CZ = 0
const ORBIT_ALT = 230
const ORBIT_SPEED = 62
const LS_BEST_RING = 'vf-flight-sim:best-ring'
const LS_GHOST = 'vf-flight-sim:ghost-ring'
const LS_BEST_LANDING = 'vf-flight-sim:best-landing'

type RingState = 'idle' | 'next' | 'passed'

interface Sack {
  mesh: THREE.Group
  vel: THREE.Vector3
  age: number
}
interface Splash {
  mesh: THREE.Mesh<THREE.RingGeometry, THREE.MeshBasicMaterial>
  age: number
}

function readNumber(key: string): number | null {
  try {
    const v = localStorage.getItem(key)
    return v === null ? null : Number(v)
  } catch {
    return null
  }
}
function write(key: string, value: string) {
  try {
    localStorage.setItem(key, value)
  } catch {
    /* storage unavailable */
  }
}
function fmtTime(t: number): string {
  const m = Math.floor(t / 60)
  const s = t - m * 60
  return `${String(m).padStart(2, '0')}:${s.toFixed(1).padStart(4, '0')}`
}

export class FlightSim {
  private renderer: THREE.WebGLRenderer
  private scene = new THREE.Scene()
  private camera: THREE.PerspectiveCamera
  private world: WorldHandles
  private env: Environment
  private audio = new AudioEngine()
  private model = new FlightModel()
  private aircraft: Aircraft
  private ghost: Aircraft
  private rings: (RingHandle & { pos: THREE.Vector3; normal: THREE.Vector3 })[] = []
  private zones: (MailZoneHandle & { x: number; z: number; delivered: boolean })[] = []
  private sacks: Sack[] = []
  private splashes: Splash[] = []
  private reduced = false
  private raf = 0
  private last = performance.now()
  private elapsed = 0
  private hudAcc = 0
  private autopilot = true
  private theta = -Math.PI / 2 + 0.35
  private recovering = 0
  private activity: Activity = 'free'
  private cameraMode: CameraMode = 'chase'
  private keys = new Set<string>()
  private touch: ControlInput = { pitch: 0, roll: 0, throttleDelta: 0 }
  private camPos = new THREE.Vector3()
  private camUp = new THREE.Vector3(0, 1, 0)
  private tmp = new THREE.Vector3()
  private tmp2 = new THREE.Vector3()
  private snap: HudSnapshot
  // ring course
  private ringIndex = 0
  private ringTime: number | null = null
  private runDone = false
  private bestRing = readNumber(LS_BEST_RING)
  private ghostData: number[][] | null = null
  private recording: number[][] = []
  private recAcc = 0
  private ghostCursor = 0
  private prevPos = new THREE.Vector3()
  // landing
  private lastLanding: { grade: number; label: string } | null = null
  private bestLanding = readNumber(LS_BEST_LANDING)
  private wasGrounded = false

  constructor(container: HTMLElement, private events: SimEvents) {
    this.reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    const narrow = window.innerWidth < 768
    this.renderer = new THREE.WebGLRenderer({
      antialias: true,
      preserveDrawingBuffer: true,
      powerPreference: 'high-performance',
    })
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, narrow ? 1.5 : 2))
    this.renderer.setSize(window.innerWidth, window.innerHeight)
    this.renderer.toneMapping = THREE.NeutralToneMapping
    this.renderer.toneMappingExposure = 1.0
    this.renderer.domElement.style.display = 'block'
    container.appendChild(this.renderer.domElement)

    this.camera = new THREE.PerspectiveCamera(65, window.innerWidth / window.innerHeight, 0.5, 20000)
    this.world = buildWorld(this.scene)
    this.env = new Environment(this.scene, this.world, 'sunset')

    this.aircraft = buildAircraft()
    this.ghost = buildAircraft(true)
    this.ghost.group.visible = false
    this.scene.add(this.aircraft.group, this.ghost.group)

    RING_COURSE.forEach((p, i) => {
      const handle = buildRing()
      const pos = new THREE.Vector3(p[0], p[1], p[2])
      const next = RING_COURSE[(i + 1) % RING_COURSE.length]
      const normal = new THREE.Vector3(next[0] - p[0], next[1] - p[1], next[2] - p[2]).normalize()
      handle.group.position.copy(pos)
      handle.group.lookAt(this.tmp.copy(pos).add(normal))
      this.scene.add(handle.group)
      this.rings.push({ ...handle, pos, normal })
      this.setRingState(this.rings[i], 'idle')
    })
    MAIL_ZONES.forEach(([x, z]) => {
      const handle = buildMailZone()
      handle.group.position.set(x, 0, z)
      this.scene.add(handle.group)
      this.zones.push({ ...handle, x, z, delivered: false })
    })
    try {
      const g = localStorage.getItem(LS_GHOST)
      const parsed = g ? (JSON.parse(g) as unknown) : null
      if (Array.isArray(parsed) && parsed.length > 1 && Array.isArray(parsed[0])) this.ghostData = parsed as number[][]
    } catch {
      this.ghostData = null
    }

    this.model.setOrbitPose(this.theta, ORBIT_RADIUS, ORBIT_ALT, ORBIT_CX, ORBIT_CZ)
    this.camPos.copy(this.model.position).add(new THREE.Vector3(-2.5, 2.8, 24).applyQuaternion(this.model.quaternion))
    this.prevPos.copy(this.model.position)

    this.snap = {
      speedKts: 0,
      altFt: 0,
      throttle: 0,
      stall: 0,
      heading: 0,
      vsFpm: 0,
      px: 0,
      pz: 0,
      ghostX: null,
      ghostZ: null,
      autopilot: true,
      ringIndex: 0,
      ringTotal: RING_COURSE.length,
      ringTime: null,
      runDone: false,
      bestRing: this.bestRing,
      mailDelivered: 0,
      mailScore: 0,
      mailInZone: -1,
      landing: { dist: 0, lateral: 0, grounded: false, active: false, last: null, best: this.bestLanding },
    }

    window.addEventListener('resize', this.onResize)
    window.addEventListener('keydown', this.onKeyDown)
    window.addEventListener('keyup', this.onKeyUp)
    window.addEventListener('blur', this.onBlur)
    this.raf = requestAnimationFrame(this.frame)
  }

  // ------------------------------------------------------------ public API

  setActivity(a: Activity) {
    if (a === this.activity) return
    this.activity = a
    this.audio.ui()
    this.resetRun()
    if (a !== 'mail') {
      for (const s of this.sacks) this.scene.remove(s.mesh)
      this.sacks = []
    }
  }
  setTimeOfDay(t: TimeOfDay) {
    this.env.setTime(t)
    this.audio.ui()
  }
  setCamera(c: CameraMode) {
    this.cameraMode = c
    this.audio.ui()
  }
  toggleCamera() {
    this.setCamera(this.cameraMode === 'chase' ? 'cockpit' : 'chase')
  }
  setSound(on: boolean) {
    this.audio.setEnabled(on)
    if (on) this.audio.unlock()
  }
  unlockAudio() {
    this.audio.unlock()
  }
  takeControl() {
    if (!this.autopilot) return
    this.autopilot = false
    this.model.speed = ORBIT_SPEED
    this.model.throttle = 0.6
    this.events.onToast(autopilotCopy.toast, 'slate')
    this.audio.unlock()
  }
  dropMail(): boolean {
    if (this.activity !== 'mail') return false
    this.audio.unlock()
    const mesh = buildMailSack()
    mesh.position.copy(this.model.position).add(new THREE.Vector3(0, -2.6, 0))
    this.scene.add(mesh)
    const vel = this.model.forward.clone().multiplyScalar(this.model.speed * 0.25)
    vel.y = -2
    this.sacks.push({ mesh, vel, age: 0 })
    this.audio.mailDrop()
    return true
  }
  setTouch(partial: Partial<ControlInput>) {
    Object.assign(this.touch, partial)
  }
  snapshot(): string {
    this.renderer.render(this.scene, this.camera)
    return this.renderer.domElement.toDataURL('image/png')
  }
  dispose() {
    cancelAnimationFrame(this.raf)
    window.removeEventListener('resize', this.onResize)
    window.removeEventListener('keydown', this.onKeyDown)
    window.removeEventListener('keyup', this.onKeyUp)
    window.removeEventListener('blur', this.onBlur)
    this.renderer.dispose()
    this.renderer.domElement.remove()
  }

  // ------------------------------------------------------------ input

  private onResize = () => {
    const w = window.innerWidth
    const h = window.innerHeight
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, w < 768 ? 1.5 : 2))
    this.renderer.setSize(w, h)
    this.camera.aspect = w / h
    this.camera.updateProjectionMatrix()
  }
  private onKeyDown = (e: KeyboardEvent) => {
    const flight = ['KeyW', 'KeyS', 'KeyA', 'KeyD', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'ShiftLeft', 'ShiftRight', 'ControlLeft', 'ControlRight']
    if (e.code === 'Space' || e.code.startsWith('Arrow')) e.preventDefault()
    if (e.repeat) return
    if (e.code === 'KeyC') {
      this.events.onCameraToggle()
      return
    }
    if (e.code === 'Space') {
      this.dropMail()
      return
    }
    if (flight.includes(e.code)) {
      this.keys.add(e.code)
      this.audio.unlock()
      if (this.autopilot) this.takeControl()
    }
  }
  private onKeyUp = (e: KeyboardEvent) => {
    this.keys.delete(e.code)
  }
  private onBlur = () => {
    this.keys.clear()
    this.touch = { pitch: 0, roll: 0, throttleDelta: 0 }
  }
  private input(): ControlInput {
    const k = this.keys
    const pitch = (k.has('KeyS') || k.has('ArrowDown') ? 1 : 0) - (k.has('KeyW') || k.has('ArrowUp') ? 1 : 0)
    const roll = (k.has('KeyD') || k.has('ArrowRight') ? 1 : 0) - (k.has('KeyA') || k.has('ArrowLeft') ? 1 : 0)
    const thr = (k.has('ShiftLeft') || k.has('ShiftRight') ? 1 : 0) - (k.has('ControlLeft') || k.has('ControlRight') ? 1 : 0)
    return {
      pitch: THREE.MathUtils.clamp(pitch + this.touch.pitch, -1, 1),
      roll: THREE.MathUtils.clamp(roll + this.touch.roll, -1, 1),
      throttleDelta: THREE.MathUtils.clamp(thr + this.touch.throttleDelta, -1, 1),
    }
  }

  // ------------------------------------------------------------ activities

  private setRingState(r: RingHandle & { pos: THREE.Vector3; normal: THREE.Vector3 }, state: RingState) {
    const core = r.core.material
    const halo = r.halo.material
    if (state === 'next') {
      core.color.set('#FFD98A')
      core.emissive.set('#FFB547')
      core.emissiveIntensity = 1.6
      halo.color.set('#FFD27A')
      halo.opacity = 0.26
    } else if (state === 'passed') {
      core.color.set('#7FE6EF')
      core.emissive.set('#1C8C9E')
      core.emissiveIntensity = 0.7
      halo.color.set('#5EE6F2')
      halo.opacity = 0.08
    } else {
      core.color.set('#E4C58A')
      core.emissive.set('#FFB547')
      core.emissiveIntensity = 0.45
      halo.opacity = 0.06
    }
    r.group.scale.setScalar(1)
    r.group.userData.state = state
  }

  private resetRun() {
    this.ringIndex = 0
    this.ringTime = null
    this.runDone = false
    this.recording = []
    this.recAcc = 0
    this.ghostCursor = 0
    this.ghost.group.visible = false
    this.rings.forEach((r) => this.setRingState(r, 'idle'))
    if (this.activity === 'rings' && this.rings[0]) this.setRingState(this.rings[0], 'next')
  }

  private updateRings(dt: number) {
    if (this.activity !== 'rings') {
      this.ghost.group.visible = false
      return
    }
    const boost = 1 + this.env.night * 0.9
    this.rings.forEach((r) => {
      const state = r.group.userData.state as RingState
      if (state === 'next') {
        r.core.material.emissiveIntensity = (1.6 + Math.sin(this.elapsed * 4) * 0.5) * boost
        r.group.scale.setScalar(1 + Math.sin(this.elapsed * 4) * 0.035)
        r.halo.material.opacity = 0.22 + Math.sin(this.elapsed * 4) * 0.08
      } else if (state === 'passed') {
        r.core.material.emissiveIntensity = 0.7 * boost
      } else {
        r.core.material.emissiveIntensity = 0.45 * boost
      }
    })
    if (this.runDone) return
    if (this.ringTime !== null) {
      this.ringTime += dt
      this.recAcc += dt
      if (this.recAcc >= 0.1) {
        this.recAcc = 0
        const p = this.model.position
        const q = this.model.quaternion
        this.recording.push([this.ringTime, p.x, p.y, p.z, q.x, q.y, q.z, q.w])
      }
      this.updateGhost(this.ringTime)
    }
    const ring = this.rings[this.ringIndex]
    if (!ring) return
    const p = this.model.position
    const sideNow = this.tmp.copy(p).sub(ring.pos).dot(ring.normal)
    const sidePrev = this.tmp2.copy(this.prevPos).sub(ring.pos).dot(ring.normal)
    let passed = false
    if (sidePrev !== 0 && Math.sign(sideNow) !== Math.sign(sidePrev)) {
      const t = sidePrev / (sidePrev - sideNow)
      const hit = this.tmp.copy(this.prevPos).lerp(p, t).sub(ring.pos)
      passed = hit.length() < 19.5
    }
    if (!passed && p.distanceTo(ring.pos) < 15) passed = true
    if (passed) {
      this.setRingState(ring, 'passed')
      this.ringIndex++
      if (this.ringTime === null) {
        this.ringTime = 0
        this.recording = []
        this.ghostCursor = 0
        this.events.onToast(toasts.ring.replace('{n}', '1'), 'gold')
      } else {
        this.events.onToast(toasts.ring.replace('{n}', String(this.ringIndex)), 'gold')
      }
      this.audio.ring()
      if (this.ringIndex >= this.rings.length) {
        this.runDone = true
        const time = this.ringTime
        this.audio.courseComplete()
        const isBest = this.bestRing === null || time < this.bestRing
        if (isBest) {
          this.bestRing = time
          write(LS_BEST_RING, String(time))
          this.recording.push([time, p.x, p.y, p.z, this.model.quaternion.x, this.model.quaternion.y, this.model.quaternion.z, this.model.quaternion.w])
          this.ghostData = this.recording
          write(LS_GHOST, JSON.stringify(this.recording))
        }
        this.events.onToast(toasts.ringDone.replace('{time}', fmtTime(time)), 'gold')
        if (isBest) this.events.onToast(toasts.ringBest.replace('{time}', fmtTime(time)), 'teal')
      } else {
        this.setRingState(this.rings[this.ringIndex], 'next')
      }
    }
  }

  private updateGhost(t: number) {
    const d = this.ghostData
    if (!d || d.length < 2) {
      this.ghost.group.visible = false
      return
    }
    while (this.ghostCursor < d.length - 2 && d[this.ghostCursor + 1][0] <= t) this.ghostCursor++
    while (this.ghostCursor > 0 && d[this.ghostCursor][0] > t) this.ghostCursor--
    const a = d[this.ghostCursor]
    const b = d[Math.min(this.ghostCursor + 1, d.length - 1)]
    const span = Math.max(1e-3, b[0] - a[0])
    const f = THREE.MathUtils.clamp((t - a[0]) / span, 0, 1)
    if (t > d[d.length - 1][0] + 0.5) {
      this.ghost.group.visible = false
      return
    }
    this.ghost.group.visible = true
    this.ghost.group.position.set(a[1] + (b[1] - a[1]) * f, a[2] + (b[2] - a[2]) * f, a[3] + (b[3] - a[3]) * f)
    const qa = new THREE.Quaternion(a[4], a[5], a[6], a[7])
    const qb = new THREE.Quaternion(b[4], b[5], b[6], b[7])
    this.ghost.group.quaternion.copy(qa).slerp(qb, f)
  }

  private mailZoneInRange(): number {
    const p = this.model.position
    for (let i = 0; i < this.zones.length; i++) {
      const z = this.zones[i]
      if (z.delivered) continue
      if (Math.hypot(p.x - z.x, p.z - z.z) < MAIL_RADIUS + 30 && p.y < 420) return i
    }
    return -1
  }

  private updateMail(dt: number) {
    const active = this.activity === 'mail'
    const inZone = active ? this.mailZoneInRange() : -1
    this.zones.forEach((z, i) => {
      const near = inZone === i
      const base = z.delivered ? 0.25 : !active ? 0.35 : near ? 1.6 + Math.sin(this.elapsed * 5) * 0.5 : 0.9
      z.ring.material.emissiveIntensity = base * (1 + this.env.night * 0.8)
      z.beam.material.opacity = z.delivered || !active ? 0.02 : near ? 0.2 : 0.08
    })
    for (let i = this.sacks.length - 1; i >= 0; i--) {
      const s = this.sacks[i]
      s.age += dt
      s.vel.y -= 9.81 * dt
      s.mesh.position.addScaledVector(s.vel, dt)
      s.mesh.rotation.x += dt * 3
      s.mesh.rotation.z += dt * 2
      if (s.mesh.position.y <= 0.4) {
        this.spawnSplash(s.mesh.position.x, s.mesh.position.z)
        this.audio.splash()
        let hit = -1
        this.zones.forEach((z, zi) => {
          if (hit < 0 && !z.delivered && Math.hypot(s.mesh.position.x - z.x, s.mesh.position.z - z.z) < MAIL_RADIUS) hit = zi
        })
        if (hit >= 0) {
          const z = this.zones[hit]
          z.delivered = true
          const d = Math.hypot(s.mesh.position.x - z.x, s.mesh.position.z - z.z)
          const pts = d < 20 ? 100 : d < 40 ? 75 : 50
          this.snap.mailScore += pts
          this.snap.mailDelivered++
          this.audio.mailHit()
          this.events.onToast(toasts.mailHit.replace('{score}', String(pts)), 'teal')
          if (this.snap.mailDelivered >= this.zones.length) {
            window.setTimeout(() => this.events.onToast(toasts.mailAll.replace('{score}', String(this.snap.mailScore)), 'gold'), 700)
          }
        } else {
          this.events.onToast(toasts.mailMiss, 'red')
        }
        this.scene.remove(s.mesh)
        this.sacks.splice(i, 1)
      } else if (s.age > 12) {
        this.scene.remove(s.mesh)
        this.sacks.splice(i, 1)
      }
    }
    this.snap.mailInZone = inZone
  }

  private spawnSplash(x: number, z: number) {
    const mesh = buildSplash()
    mesh.position.set(x, 0.5, z)
    this.scene.add(mesh)
    this.splashes.push({ mesh, age: 0 })
  }

  private updateSplashes(dt: number) {
    for (let i = this.splashes.length - 1; i >= 0; i--) {
      const s = this.splashes[i]
      s.age += dt
      const f = s.age / 0.9
      s.mesh.scale.setScalar(1 + f * 14)
      s.mesh.material.opacity = 0.8 * (1 - f)
      if (f >= 1) {
        this.scene.remove(s.mesh)
        s.mesh.geometry.dispose()
        s.mesh.material.dispose()
        this.splashes.splice(i, 1)
      }
    }
  }

  private updateLandingGuide() {
    const L = this.snap.landing
    L.active = this.activity === 'landing'
    L.grounded = this.model.grounded
    L.best = this.bestLanding
    L.last = this.lastLanding
    const p = this.model.position
    const end = this.model.forward.x > 0 ? -1 : 1
    const thrX = RUNWAY.cx + end * (RUNWAY.length / 2)
    L.dist = Math.hypot(p.x - thrX, p.z - RUNWAY.cz)
    L.lateral = p.z - RUNWAY.cz
  }

  private gradeTouchdown() {
    const m = this.model
    const vs = Math.abs(m.verticalSpeed)
    const lateral = Math.abs(m.position.z - RUNWAY.cz)
    const f = m.forward
    const axisAlign = Math.abs((Math.atan2(f.z, Math.abs(f.x)) * 180) / Math.PI)
    let grade = Math.round(100 - Math.max(0, vs - 0.8) * 22 - lateral * 1.1 - axisAlign * 1.6 - (Math.abs(m.bank) > 0.2 ? 15 : 0))
    grade = THREE.MathUtils.clamp(grade, 0, 100)
    const idx = grade >= 92 ? 0 : grade >= 78 ? 1 : grade >= 60 ? 2 : grade >= 40 ? 3 : 4
    const label = landingLabels[idx]
    if (vs > 7) grade = 0
    this.lastLanding = { grade, label }
    if (this.bestLanding === null || grade > this.bestLanding) {
      this.bestLanding = grade
      write(LS_BEST_LANDING, String(grade))
    }
    this.audio.landing(grade)
    if (grade === 0) {
      this.events.onToast(toasts.landingCrash, 'red')
      this.crash('crash')
    } else {
      this.events.onToast(toasts.landing.replace('{grade}', String(grade)).replace('{label}', label), grade >= 78 ? 'teal' : 'gold')
    }
  }

  private crash(kind: 'splash' | 'crash') {
    if (this.recovering > 0) return
    this.recovering = 1.8
    this.keys.clear()
    this.resetRun()
    if (kind === 'splash') {
      this.spawnSplash(this.model.position.x, this.model.position.z)
      this.audio.splash()
    } else {
      this.audio.landing(0)
    }
    this.events.onToast((kind === 'splash' ? toasts.splash : toasts.crash).replace('{harbor}', site.harbor), 'red')
  }

  private finishRecovery() {
    this.model.setOrbitPose(this.theta, ORBIT_RADIUS, ORBIT_ALT, ORBIT_CX, ORBIT_CZ)
    this.model.speed = ORBIT_SPEED
    this.model.throttle = 0.6
    this.model.grounded = false
    this.autopilot = false
    this.camPos.copy(this.model.position).add(new THREE.Vector3(-2.5, 2.8, 24).applyQuaternion(this.model.quaternion))
  }

  // ------------------------------------------------------------ loop

  private frame = (now: number) => {
    this.raf = requestAnimationFrame(this.frame)
    const dt = Math.min(0.05, Math.max(0.001, (now - this.last) / 1000))
    this.last = now
    this.elapsed += dt

    if (this.recovering > 0) {
      this.recovering -= dt
      if (this.recovering <= 0) this.finishRecovery()
    } else if (this.autopilot) {
      this.theta += (ORBIT_SPEED / ORBIT_RADIUS) * dt
      this.model.setOrbitPose(this.theta, ORBIT_RADIUS, ORBIT_ALT, ORBIT_CX, ORBIT_CZ)
      this.model.speed = ORBIT_SPEED
      this.model.throttle = 0.6
      this.model.verticalSpeed = 0
    } else {
      const p = this.model.position
      const t = terrainHeight(p.x, p.z)
      const rwy = onRunway(p.x, p.z, 2)
      const groundY = rwy ? RUNWAY.y : t > 0.5 ? t : null
      this.model.step(dt, this.input(), groundY)
      // water / terrain contact
      if (this.model.position.y - 2.4 <= 0.3 && !rwy) {
        this.crash('splash')
      } else if (this.model.grounded && !rwy) {
        this.crash('crash')
      } else if (this.model.grounded && !this.wasGrounded) {
        this.gradeTouchdown()
      }
      this.wasGrounded = this.model.grounded
    }

    this.updateRings(dt)
    this.updateMail(dt)
    this.updateSplashes(dt)
    this.updateLandingGuide()

    // aircraft pose
    this.aircraft.group.position.copy(this.model.position)
    this.aircraft.group.quaternion.copy(this.model.quaternion)
    this.aircraft.prop.rotation.z += (14 + this.model.throttle * 70) * dt
    this.prevPos.copy(this.model.position)

    // world animation
    const w = this.world
    w.ocean.uTime.value = this.elapsed
    this.env.update(dt)
    const inner = w.innerOcean
    const step = 4000 / 220
    inner.position.set(Math.round(this.camera.position.x / step) * step, 0, Math.round(this.camera.position.z / step) * step)
    w.ocean.uCenter.value.copy(this.camera.position)
    const drift = this.reduced ? 0.3 : 1
    w.clouds.children.forEach((c) => {
      c.position.x += (c.userData.speed as number) * dt * drift
      c.position.z += (c.userData.driftZ as number) * dt * drift
      if (c.position.x > 6000) c.position.x = -6000
    })
    w.lighthouseBeam.rotation.y += (this.reduced ? 0.25 : 0.6) * dt
    const n = this.env.night
    w.beaconMaterial.emissiveIntensity = 0.3 + n * (1.6 + Math.sin(this.elapsed * 4) * 0.8)
    w.lanternMaterial.emissiveIntensity = 0.8 + n * 1.4
    w.beamMaterials.forEach((m) => (m.opacity = 0.12 + n * 0.22))
    w.cloudMaterial.emissiveIntensity = 0.3 * (1 - n) + 0.02

    this.updateCamera(dt)
    this.audio.update(dt, this.model.throttle, this.model.speed, this.model.stall, this.model.grounded)
    this.renderer.render(this.scene, this.camera)

    this.hudAcc += dt
    if (this.hudAcc >= 1 / 15) {
      this.hudAcc = 0
      this.pushHud()
    }
  }

  private updateCamera(dt: number) {
    const m = this.model
    const cam = this.camera
    if (this.cameraMode === 'chase') {
      const desired = this.tmp.set(-2.5, 2.8, 24).applyQuaternion(m.quaternion).add(m.position)
      this.camPos.lerp(desired, 1 - Math.exp(-dt * 4.5))
      const shake = this.reduced ? 0 : (m.speed / 100) * 0.05
      cam.position.copy(this.camPos)
      cam.position.x += Math.sin(this.elapsed * 11) * shake
      cam.position.y += Math.cos(this.elapsed * 13.7) * shake
      const right = this.tmp2.set(1, 0, 0).applyQuaternion(m.quaternion)
      this.camUp.set(0, 1, 0).addScaledVector(right, -m.bank * 0.35).normalize()
      cam.up.copy(this.camUp)
      const target = this.tmp.copy(m.position).addScaledVector(m.forward, 20).addScaledVector(right, 2.5).add(new THREE.Vector3(0, 1.2, 0))
      cam.lookAt(target)
    } else {
      cam.position.copy(this.tmp.set(0, 2.1, -3.2).applyQuaternion(m.quaternion).add(m.position))
      cam.quaternion.slerp(m.quaternion, 1 - Math.exp(-dt * 16))
      cam.up.set(0, 1, 0)
    }
  }

  private pushHud() {
    const s = this.snap
    const m = this.model
    s.speedKts = Math.round(m.speed * 1.94384)
    s.altFt = Math.round(m.position.y * 3.28084)
    s.throttle = m.throttle
    s.stall = m.stall
    s.heading = Math.round(m.heading)
    s.vsFpm = Math.round(m.verticalSpeed * 196.85)
    s.px = m.position.x
    s.pz = m.position.z
    s.ghostX = this.ghost.group.visible ? this.ghost.group.position.x : null
    s.ghostZ = this.ghost.group.visible ? this.ghost.group.position.z : null
    s.autopilot = this.autopilot
    s.ringIndex = this.ringIndex
    s.ringTime = this.ringTime
    s.runDone = this.runDone
    s.bestRing = this.bestRing
    this.events.onHud({ ...s, landing: { ...s.landing } })
  }
}
