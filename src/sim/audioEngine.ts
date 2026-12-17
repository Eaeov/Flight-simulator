// Synthesized Web Audio: propeller hum, throttle pitch, wind rush, ring chime,
// mail drop whoosh, splash and landing thud. No audio files.
export class AudioEngine {
  private ctx: AudioContext | null = null
  private master: GainNode | null = null
  private engineGain: GainNode | null = null
  private engineOsc: OscillatorNode | null = null
  private engineOsc2: OscillatorNode | null = null
  private lfo: OscillatorNode | null = null
  private lfoGain: GainNode | null = null
  private windGain: GainNode | null = null
  private windFilter: BiquadFilterNode | null = null
  private beeperGain: GainNode | null = null
  private noiseBuffer: AudioBuffer | null = null
  private stallPhase = 0
  enabled = true

  /** Create/resume the context. Must be called from a user gesture. */
  unlock() {
    if (!this.ctx) {
      try {
        this.build()
      } catch {
        return
      }
    }
    if (this.ctx && this.ctx.state === 'suspended') void this.ctx.resume()
    this.applyEnabled()
  }

  private build() {
    const AC = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext
    if (!AC) return
    const ctx = new AC()
    this.ctx = ctx
    const master = ctx.createGain()
    master.gain.value = 0
    master.connect(ctx.destination)
    this.master = master

    // engine: saw + triangle through a lowpass, chopped by a prop-rate LFO
    const engineGain = ctx.createGain()
    engineGain.gain.value = 0.05
    const filter = ctx.createBiquadFilter()
    filter.type = 'lowpass'
    filter.frequency.value = 700
    filter.Q.value = 0.8
    const osc = ctx.createOscillator()
    osc.type = 'sawtooth'
    osc.frequency.value = 70
    const osc2 = ctx.createOscillator()
    osc2.type = 'triangle'
    osc2.frequency.value = 141
    const osc2Gain = ctx.createGain()
    osc2Gain.gain.value = 0.5
    osc.connect(filter)
    osc2.connect(osc2Gain).connect(filter)
    filter.connect(engineGain).connect(master)
    const lfo = ctx.createOscillator()
    lfo.type = 'square'
    lfo.frequency.value = 28
    const lfoGain = ctx.createGain()
    lfoGain.gain.value = 0.025
    lfo.connect(lfoGain).connect(engineGain.gain)
    osc.start()
    osc2.start()
    lfo.start()
    this.engineGain = engineGain
    this.engineOsc = osc
    this.engineOsc2 = osc2
    this.lfo = lfo
    this.lfoGain = lfoGain

    // wind: looping white noise through a bandpass
    const len = ctx.sampleRate * 2
    const buf = ctx.createBuffer(1, len, ctx.sampleRate)
    const data = buf.getChannelData(0)
    for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1
    this.noiseBuffer = buf
    const src = ctx.createBufferSource()
    src.buffer = buf
    src.loop = true
    const windFilter = ctx.createBiquadFilter()
    windFilter.type = 'bandpass'
    windFilter.frequency.value = 500
    windFilter.Q.value = 0.6
    const windGain = ctx.createGain()
    windGain.gain.value = 0
    src.connect(windFilter).connect(windGain).connect(master)
    src.start()
    this.windGain = windGain
    this.windFilter = windFilter

    // stall beeper
    const beeper = ctx.createOscillator()
    beeper.type = 'square'
    beeper.frequency.value = 420
    const beeperGain = ctx.createGain()
    beeperGain.gain.value = 0
    beeper.connect(beeperGain).connect(master)
    beeper.start()
    this.beeperGain = beeperGain
  }

  setEnabled(on: boolean) {
    this.enabled = on
    this.applyEnabled()
  }

  private applyEnabled() {
    if (!this.ctx || !this.master) return
    this.master.gain.setTargetAtTime(this.enabled ? 0.75 : 0, this.ctx.currentTime, 0.08)
  }

  update(dt: number, throttle: number, speed: number, stall: number, grounded: boolean) {
    if (!this.ctx || !this.engineGain || !this.engineOsc || !this.engineOsc2 || !this.lfo || !this.lfoGain) return
    const t = this.ctx.currentTime
    const rpm = 0.25 + throttle * 0.75
    const f = 48 + rpm * 75 + Math.min(speed, 100) * 0.18
    this.engineOsc.frequency.setTargetAtTime(f, t, 0.1)
    this.engineOsc2.frequency.setTargetAtTime(f * 2.01, t, 0.1)
    this.lfo.frequency.setTargetAtTime(16 + rpm * 34, t, 0.1)
    this.engineGain.gain.setTargetAtTime(0.035 + rpm * 0.05, t, 0.15)
    this.lfoGain.gain.setTargetAtTime(0.012 + rpm * 0.02, t, 0.15)
    if (this.windGain && this.windFilter) {
      const w = Math.min(1, speed / 95)
      this.windGain.gain.setTargetAtTime(grounded ? w * 0.03 : 0.02 + w * 0.22, t, 0.2)
      this.windFilter.frequency.setTargetAtTime(380 + w * 900, t, 0.2)
    }
    if (this.beeperGain) {
      this.stallPhase += dt * 5
      const on = stall > 0 && Math.sin(this.stallPhase * Math.PI * 2) > 0
      this.beeperGain.gain.setTargetAtTime(on ? (stall > 1 ? 0.06 : 0.03) : 0, t, 0.01)
    }
  }

  private tone(freq: number, start: number, dur: number, type: OscillatorType, vol: number, slideTo?: number) {
    if (!this.ctx || !this.master) return
    const t = this.ctx.currentTime + start
    const o = this.ctx.createOscillator()
    o.type = type
    o.frequency.setValueAtTime(freq, t)
    if (slideTo) o.frequency.exponentialRampToValueAtTime(slideTo, t + dur)
    const g = this.ctx.createGain()
    g.gain.setValueAtTime(0.0001, t)
    g.gain.exponentialRampToValueAtTime(vol, t + 0.012)
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur)
    o.connect(g).connect(this.master)
    o.start(t)
    o.stop(t + dur + 0.05)
  }

  private whoosh(start: number, dur: number, from: number, to: number, vol: number) {
    if (!this.ctx || !this.master || !this.noiseBuffer) return
    const t = this.ctx.currentTime + start
    const src = this.ctx.createBufferSource()
    src.buffer = this.noiseBuffer
    const f = this.ctx.createBiquadFilter()
    f.type = 'bandpass'
    f.frequency.setValueAtTime(from, t)
    f.frequency.exponentialRampToValueAtTime(to, t + dur)
    f.Q.value = 1.2
    const g = this.ctx.createGain()
    g.gain.setValueAtTime(0.0001, t)
    g.gain.exponentialRampToValueAtTime(vol, t + dur * 0.3)
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur)
    src.connect(f).connect(g).connect(this.master)
    src.start(t)
    src.stop(t + dur + 0.05)
  }

  ring() {
    this.tone(1318, 0, 0.5, 'sine', 0.18)
    this.tone(1976, 0.08, 0.6, 'sine', 0.14)
  }
  courseComplete() {
    this.tone(1046, 0, 0.3, 'triangle', 0.16)
    this.tone(1318, 0.12, 0.3, 'triangle', 0.16)
    this.tone(1568, 0.24, 0.5, 'triangle', 0.16)
    this.tone(2093, 0.38, 0.7, 'sine', 0.12)
  }
  mailDrop() {
    this.whoosh(0, 0.7, 1400, 300, 0.16)
  }
  splash() {
    this.whoosh(0, 0.8, 900, 180, 0.3)
    this.tone(220, 0, 0.25, 'sine', 0.1, 90)
  }
  mailHit() {
    this.tone(880, 0, 0.18, 'triangle', 0.16)
    this.tone(1320, 0.1, 0.3, 'triangle', 0.14)
  }
  landing(grade: number) {
    this.tone(grade >= 70 ? 180 : 120, 0, 0.35, 'sine', 0.22, 60)
    this.whoosh(0, 0.4, 600, 200, 0.18)
    if (grade >= 70) {
      this.tone(784, 0.3, 0.3, 'triangle', 0.12)
      this.tone(1175, 0.45, 0.4, 'triangle', 0.1)
    }
  }
  ui() {
    this.tone(660, 0, 0.08, 'square', 0.03)
  }
}
