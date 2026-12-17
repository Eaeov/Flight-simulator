import { useEffect, useRef, useState } from 'react'
import { MAIL_ZONES, RING_COURSE, type Activity, type HudSnapshot } from '../sim/FlightSim'
import { ISLANDS, RUNWAY } from '../sim/terrain'
import { instruments } from '../content'

function useMobile() {
  const [m, setM] = useState(() => window.innerWidth < 768)
  useEffect(() => {
    const on = () => setM(window.innerWidth < 768)
    window.addEventListener('resize', on)
    return () => window.removeEventListener('resize', on)
  }, [])
  return m
}

export function Radar({ hud, activity, size }: { hud: HudSnapshot; activity: Activity; size: number }) {
  const ref = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    const c = ref.current
    if (!c) return
    const dpr = Math.min(window.devicePixelRatio || 1, 2)
    if (c.width !== size * dpr) {
      c.width = size * dpr
      c.height = size * dpr
    }
    const ctx = c.getContext('2d')
    if (!ctx) return
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    const half = size / 2
    const range = 1900
    const k = (half - 5) / range
    ctx.clearRect(0, 0, size, size)
    ctx.save()
    ctx.beginPath()
    ctx.arc(half, half, half - 1, 0, Math.PI * 2)
    ctx.clip()
    ctx.fillStyle = 'rgba(59, 125, 216, 0.16)'
    ctx.fillRect(0, 0, size, size)

    // grid
    ctx.strokeStyle = 'rgba(244,247,252,0.14)'
    ctx.lineWidth = 1
    for (const r of [0.5, 1]) {
      ctx.beginPath()
      ctx.arc(half, half, (half - 5) * r, 0, Math.PI * 2)
      ctx.stroke()
    }
    ctx.beginPath()
    ctx.moveTo(half, 2)
    ctx.lineTo(half, size - 2)
    ctx.moveTo(2, half)
    ctx.lineTo(size - 2, half)
    ctx.stroke()

    // islands
    for (const isl of ISLANDS) {
      const dx = (isl.x - hud.px) * k
      const dz = (isl.z - hud.pz) * k
      const r = isl.r * k
      if (Math.hypot(dx, dz) - r > half) continue
      ctx.fillStyle = 'rgba(242,215,160,0.55)'
      ctx.beginPath()
      ctx.arc(half + dx, half + dz, r, 0, Math.PI * 2)
      ctx.fill()
      ctx.fillStyle = 'rgba(46,111,82,0.65)'
      ctx.beginPath()
      ctx.arc(half + dx, half + dz, r * 0.8, 0, Math.PI * 2)
      ctx.fill()
    }
    // runway
    const rx = (RUNWAY.cx - hud.px) * k
    const rz = (RUNWAY.cz - hud.pz) * k
    ctx.strokeStyle = activity === 'landing' ? '#FFB547' : '#F4F7FC'
    ctx.lineWidth = 2
    ctx.beginPath()
    ctx.moveTo(half + rx - (RUNWAY.length / 2) * k, half + rz)
    ctx.lineTo(half + rx + (RUNWAY.length / 2) * k, half + rz)
    ctx.stroke()

    // mail zones
    MAIL_ZONES.forEach(([x, z], i) => {
      const dx = (x - hud.px) * k
      const dz = (z - hud.pz) * k
      if (Math.hypot(dx, dz) > half) return
      const delivered = i < hud.mailDelivered
      ctx.fillStyle = activity === 'mail' ? (delivered ? 'rgba(127,230,239,0.35)' : '#7FE6EF') : 'rgba(127,230,239,0.45)'
      ctx.beginPath()
      ctx.arc(half + dx, half + dz, activity === 'mail' && i === hud.mailInZone ? 4 : 2.5, 0, Math.PI * 2)
      ctx.fill()
    })
    // rings
    RING_COURSE.forEach(([x, , z], i) => {
      const dx = (x - hud.px) * k
      const dz = (z - hud.pz) * k
      if (Math.hypot(dx, dz) > half) return
      const next = activity === 'rings' && i === hud.ringIndex && !hud.runDone
      const passed = activity === 'rings' && i < hud.ringIndex
      ctx.fillStyle = passed ? 'rgba(127,230,239,0.6)' : next ? '#FFD27A' : 'rgba(255,181,71,0.55)'
      ctx.beginPath()
      ctx.arc(half + dx, half + dz, next ? 4.5 : 2.5, 0, Math.PI * 2)
      ctx.fill()
      if (next) {
        ctx.strokeStyle = 'rgba(255,210,122,0.6)'
        ctx.lineWidth = 1
        ctx.beginPath()
        ctx.arc(half + dx, half + dz, 7, 0, Math.PI * 2)
        ctx.stroke()
      }
    })
    // ghost
    if (hud.ghostX !== null && hud.ghostZ !== null) {
      ctx.fillStyle = '#5EE6F2'
      ctx.beginPath()
      ctx.arc(half + (hud.ghostX - hud.px) * k, half + (hud.ghostZ - hud.pz) * k, 3, 0, Math.PI * 2)
      ctx.fill()
    }
    // player
    ctx.save()
    ctx.translate(half, half)
    ctx.rotate((hud.heading * Math.PI) / 180)
    ctx.fillStyle = '#F4F7FC'
    ctx.beginPath()
    ctx.moveTo(0, -6)
    ctx.lineTo(4.2, 5)
    ctx.lineTo(0, 2.6)
    ctx.lineTo(-4.2, 5)
    ctx.closePath()
    ctx.fill()
    ctx.restore()
    ctx.restore()

    // frame + north
    ctx.strokeStyle = 'rgba(244,247,252,0.28)'
    ctx.lineWidth = 1
    ctx.beginPath()
    ctx.arc(half, half, half - 1, 0, Math.PI * 2)
    ctx.stroke()
    ctx.fillStyle = 'rgba(244,247,252,0.85)'
    ctx.font = '600 8px "JetBrains Mono", monospace'
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.fillText(instruments.north, half, 6)
  }, [hud, activity, size])
  return <canvas ref={ref} style={{ width: size, height: size }} className="block rounded-md" aria-label={instruments.radarTitle} />
}

export function Instruments({ hud, activity }: { hud: HudSnapshot; activity: Activity }) {
  const mobile = useMobile()
  return (
    <div className="pointer-events-none absolute bottom-4 left-4 z-10 flex flex-col items-start gap-1.5 md:flex-row md:items-end md:gap-2">
      <div className="glass rounded-lg p-1.5">
        <Radar hud={hud} activity={activity} size={mobile ? 76 : 118} />
      </div>
      <div className="glass flex w-[128px] flex-col gap-1.5 rounded-lg px-2.5 py-2 md:w-auto md:min-w-[124px] md:px-3">
        <Readout label={instruments.airspeed} value={hud.speedKts} unit={instruments.kts} />
        <Readout label={instruments.altitude} value={hud.altFt} unit={instruments.ft} />
        <div className="flex items-center gap-2">
          <span className="font-mono text-[9px] tracking-wider text-paper/60">{instruments.throttle}</span>
          <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-white/15">
            <div className="h-full rounded-full bg-amber transition-[width] duration-150" style={{ width: `${hud.throttle * 100}%` }} />
          </div>
          <span className="w-7 text-right font-mono text-[11px] font-medium tabular-nums text-amber">{Math.round(hud.throttle * 100)}%</span>
        </div>
        <div className="hidden items-center justify-between font-mono text-[9px] tracking-wider text-paper/60 md:flex">
          <span>
            {instruments.heading} {String(hud.heading).padStart(3, '0')}°
          </span>
          <span className={hud.vsFpm > 50 ? 'text-aqua' : hud.vsFpm < -50 ? 'text-amber' : ''}>{hud.vsFpm > 0 ? '+' : ''}{hud.vsFpm} 英尺/分</span>
        </div>
        {hud.stall > 0 && (
          <div
            className={`rounded-md py-0.5 text-center font-display text-[11px] font-bold tracking-[0.2em] ${
              hud.stall > 1 ? 'animate-pulse bg-terra text-paper' : 'bg-amber/20 text-amber'
            }`}
          >
            {instruments.stall}
          </div>
        )}
      </div>
    </div>
  )
}

function Readout({ label, value, unit }: { label: string; value: number; unit: string }) {
  return (
    <div className="flex items-baseline gap-1.5">
      <span className="w-[34px] font-mono text-[9px] tracking-wider text-paper/60 md:w-[58px]">{label}</span>
      <span className="font-mono text-[18px] font-semibold leading-none tabular-nums text-paper md:text-[20px]">{value}</span>
      <span className="font-mono text-[9px] text-paper/70">{unit}</span>
    </div>
  )
}
