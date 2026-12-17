import { useRef, useState, type PointerEvent as RPointerEvent, type RefObject } from 'react'
import { Camera, Minus, Plus, Send } from 'lucide-react'
import type { FlightSim } from '../sim/FlightSim'
import { touch } from '../content'

export function TouchControls({ simRef, onDrop }: { simRef: RefObject<FlightSim | null>; onDrop: () => void }) {
  const stickRef = useRef<HTMLDivElement>(null)
  const [knob, setKnob] = useState({ x: 0, y: 0 })
  const active = useRef<number | null>(null)

  const apply = (e: RPointerEvent<HTMLDivElement>) => {
    const el = stickRef.current
    if (!el) return
    const r = el.getBoundingClientRect()
    let dx = (e.clientX - (r.left + r.width / 2)) / (r.width / 2 - 16)
    let dy = (e.clientY - (r.top + r.height / 2)) / (r.height / 2 - 16)
    const len = Math.hypot(dx, dy)
    if (len > 1) {
      dx /= len
      dy /= len
    }
    setKnob({ x: dx, y: dy })
    simRef.current?.setTouch({ pitch: dy, roll: dx })
  }
  const onDown = (e: RPointerEvent<HTMLDivElement>) => {
    active.current = e.pointerId
    e.currentTarget.setPointerCapture(e.pointerId)
    apply(e)
  }
  const onMove = (e: RPointerEvent<HTMLDivElement>) => {
    if (active.current === e.pointerId) apply(e)
  }
  const onUp = () => {
    active.current = null
    setKnob({ x: 0, y: 0 })
    simRef.current?.setTouch({ pitch: 0, roll: 0 })
  }
  const throttle = (v: number) => () => simRef.current?.setTouch({ throttleDelta: v })
  const stopThrottle = () => simRef.current?.setTouch({ throttleDelta: 0 })

  return (
    <div className="absolute bottom-4 right-4 z-10 flex items-end gap-2">
      <div
        ref={stickRef}
        onPointerDown={onDown}
        onPointerMove={onMove}
        onPointerUp={onUp}
        onPointerCancel={onUp}
        className="glass relative h-[104px] w-[104px] touch-none rounded-lg border border-white/15"
        style={{ cursor: 'grab' }}
        aria-label={touch.stick}
      >
        <div className="absolute left-1/2 top-1/2 h-px w-3/4 -translate-x-1/2 bg-white/15" />
        <div className="absolute left-1/2 top-1/2 h-3/4 w-px -translate-x-1/2 bg-white/15" />
        <div
          className="absolute left-1/2 top-1/2 h-11 w-11 rounded-full border-2 border-amber bg-hud/80 shadow-lg"
          style={{ translate: `calc(-50% + ${knob.x * 28}px) calc(-50% + ${knob.y * 28}px)` }}
        />
      </div>
      <div className="flex flex-col gap-1.5">
        <button className="hud-btn h-11 w-14 justify-center bg-amber/90 text-hud hover:bg-amber hover:text-hud" onPointerDown={throttle(1)} onPointerUp={stopThrottle} onPointerCancel={stopThrottle} onPointerLeave={stopThrottle} aria-label={touch.throttleUp}>
          <Plus className="h-5 w-5" strokeWidth={2.6} />
        </button>
        <button className="hud-btn h-11 w-14 justify-center glass" onPointerDown={throttle(-1)} onPointerUp={stopThrottle} onPointerCancel={stopThrottle} onPointerLeave={stopThrottle} aria-label={touch.throttleDown}>
          <Minus className="h-5 w-5" strokeWidth={2.6} />
        </button>
        <button className="hud-btn h-11 w-16 justify-center gap-1 whitespace-nowrap glass" onClick={onDrop} aria-label={touch.drop}>
          <Send className="h-4 w-4" strokeWidth={2.4} />
          {touch.drop}
        </button>
        <button className="hud-btn h-9 w-14 justify-center glass" onClick={() => simRef.current?.toggleCamera()} aria-label={touch.camera}>
          <Camera className="h-4 w-4" strokeWidth={2.2} />
        </button>
      </div>
    </div>
  )
}
