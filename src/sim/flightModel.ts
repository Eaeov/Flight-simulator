// Arcade aerodynamics: throttle → speed, pitch/roll inputs, coordinated turns,
// stall behaviour, ground roll and take-off. All units are metres / seconds.
import * as THREE from 'three'

export interface ControlInput {
  /** +1 = nose up (pull), -1 = nose down (push) */
  pitch: number
  /** +1 = roll right, -1 = roll left */
  roll: number
  /** +1 throttle up (Shift), -1 throttle down (Ctrl) */
  throttleDelta: number
}

const AXIS_X = new THREE.Vector3(1, 0, 0)
const AXIS_Y = new THREE.Vector3(0, 1, 0)
const AXIS_Z = new THREE.Vector3(0, 0, 1)
const GEAR_HEIGHT = 2.4
export const STALL_FULL = 30 // m/s
export const STALL_WARN = 37

function damp(current: number, target: number, lambda: number, dt: number) {
  return target + (current - target) * Math.exp(-lambda * dt)
}

export class FlightModel {
  position = new THREE.Vector3()
  quaternion = new THREE.Quaternion()
  speed = 62
  throttle = 0.6
  grounded = false
  verticalSpeed = 0
  stall = 0
  bank = 0
  pitchDeg = 0
  heading = 0
  forward = new THREE.Vector3(0, 0, -1)
  private pitchSm = 0
  private rollSm = 0
  private tmpQ = new THREE.Quaternion()
  private prevY = 0

  reset(position: THREE.Vector3, quaternion: THREE.Quaternion) {
    this.position.copy(position)
    this.quaternion.copy(quaternion)
    this.speed = 62
    this.throttle = 0.6
    this.grounded = false
    this.stall = 0
    this.pitchSm = 0
    this.rollSm = 0
    this.prevY = position.y
    this.updateDerived()
  }

  /** Place the aircraft on the scenic orbit around `center`. */
  setOrbitPose(theta: number, radius: number, altitude: number, centerX = 0, centerZ = 0, bank = 0.22) {
    const fwd = new THREE.Vector3(-Math.sin(theta), 0, Math.cos(theta))
    this.position.set(centerX + Math.cos(theta) * radius, altitude, centerZ + Math.sin(theta) * radius)
    const r0 = new THREE.Vector3().crossVectors(fwd, AXIS_Y).normalize()
    const up = new THREE.Vector3().copy(AXIS_Y).multiplyScalar(Math.cos(bank)).addScaledVector(r0, Math.sin(bank)).normalize()
    const m = new THREE.Matrix4().lookAt(new THREE.Vector3(0, 0, 0), fwd, up)
    this.quaternion.setFromRotationMatrix(m)
    this.updateDerived()
  }

  private updateDerived() {
    this.forward.set(0, 0, -1).applyQuaternion(this.quaternion)
    const right = new THREE.Vector3(1, 0, 0).applyQuaternion(this.quaternion)
    this.bank = Math.asin(THREE.MathUtils.clamp(right.y, -1, 1))
    this.pitchDeg = THREE.MathUtils.radToDeg(Math.asin(THREE.MathUtils.clamp(this.forward.y, -1, 1)))
    this.heading = (THREE.MathUtils.radToDeg(Math.atan2(this.forward.x, -this.forward.z)) + 360) % 360
  }

  /**
   * Advance one frame. `groundY` is the surface height under the aircraft
   * (runway tarmac or terrain) or null over water.
   */
  step(dt: number, input: ControlInput, groundY: number | null) {
    const q = this.quaternion
    this.prevY = this.position.y
    this.pitchSm = damp(this.pitchSm, THREE.MathUtils.clamp(input.pitch, -1, 1), 5, dt)
    this.rollSm = damp(this.rollSm, THREE.MathUtils.clamp(input.roll, -1, 1), 5, dt)
    this.throttle = THREE.MathUtils.clamp(this.throttle + input.throttleDelta * 0.45 * dt, 0, 1)

    // speed
    if (this.grounded) {
      const thrust = (this.throttle - 0.15) * 30
      this.speed = Math.max(0, this.speed + (thrust - this.speed * 0.035 - 0.5) * dt)
    } else {
      const target = 18 + this.throttle * 74
      this.speed += (target - this.speed) * (1 - Math.exp(-dt * 0.55))
      this.speed += -this.forward.y * 9.81 * 0.55 * dt
      this.speed = THREE.MathUtils.clamp(this.speed, 12, 135)
    }
    this.stall = this.grounded ? 0 : this.speed < STALL_FULL ? 2 : this.speed < STALL_WARN ? 1 : 0

    // rotations
    const auth = this.grounded ? (this.speed > 40 ? 0.6 : 0) : this.stall === 2 ? 0.35 : 1
    q.multiply(this.tmpQ.setFromAxisAngle(AXIS_X, 1.25 * this.pitchSm * auth * dt))
    q.multiply(this.tmpQ.setFromAxisAngle(AXIS_Z, -1.9 * this.rollSm * auth * dt))
    if (this.stall === 2 && !this.grounded) q.multiply(this.tmpQ.setFromAxisAngle(AXIS_X, -0.55 * dt))

    let right = new THREE.Vector3(1, 0, 0).applyQuaternion(q)
    const bank = Math.asin(THREE.MathUtils.clamp(right.y, -1, 1))
    const fwd = new THREE.Vector3(0, 0, -1).applyQuaternion(q)

    if (this.grounded) {
      // ground roll: steer with A/D and stay level
      const yaw = Math.atan2(-fwd.x, -fwd.z) - this.rollSm * 0.5 * dt * Math.min(1, this.speed / 25)
      q.setFromAxisAngle(AXIS_Y, yaw)
      if (this.speed > 46 && this.pitchSm > 0.2) {
        this.grounded = false
        q.multiply(this.tmpQ.setFromAxisAngle(AXIS_X, 0.18))
        this.position.y += 0.4
      }
    } else {
      // gentle auto-trim when the stick is centred
      if (Math.abs(this.rollSm) < 0.05) q.multiply(this.tmpQ.setFromAxisAngle(AXIS_Z, -bank * 0.5 * dt))
      if (Math.abs(this.pitchSm) < 0.05) {
        const nose = Math.asin(THREE.MathUtils.clamp(fwd.y, -1, 1))
        q.multiply(this.tmpQ.setFromAxisAngle(AXIS_X, -nose * 0.25 * dt))
      }
      // coordinated turn from bank
      right = new THREE.Vector3(1, 0, 0).applyQuaternion(q)
      const b = Math.asin(THREE.MathUtils.clamp(right.y, -1, 1))
      const yawRate = (9.81 / Math.max(this.speed, 25)) * Math.tan(THREE.MathUtils.clamp(b, -1.2, 1.2))
      q.premultiply(this.tmpQ.setFromAxisAngle(AXIS_Y, yawRate * dt))
    }
    q.normalize()
    this.updateDerived()

    // translate
    this.position.addScaledVector(this.forward, this.speed * dt)
    this.verticalSpeed = dt > 0 ? (this.position.y - this.prevY) / dt : 0

    // surface contact
    const floor = (groundY ?? -10) + GEAR_HEIGHT
    if (groundY !== null) {
      if (this.position.y <= floor) {
        this.position.y = floor
        this.grounded = true
        this.verticalSpeed = Math.min(this.verticalSpeed, (this.position.y - this.prevY) / Math.max(dt, 1e-4))
      } else if (this.position.y > floor + 0.6) {
        this.grounded = false
      }
    } else {
      this.grounded = false
    }
  }
}
