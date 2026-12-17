import { Aperture, Circle, Mail, Moon, Plane, PlaneLanding, Sun, Sunset, Video, Volume2, VolumeX } from 'lucide-react'
import type { Activity, CameraMode, HudSnapshot } from '../sim/FlightSim'
import type { TimeOfDay } from '../sim/environment'
import { activities, landingGuide, math, meta, topBar } from '../content'

const TIME_ICON = { sunset: Sunset, day: Sun, night: Moon }


function missionText(a: Activity, hud: HudSnapshot | null): string {
  if (!hud) return activities.free.mission
  if (a === 'free') return activities.free.mission
  if (a === 'rings') {
    if (hud.runDone) return activities.rings.done.replace('{time}', math.fmtTime(hud.ringTime)).replace('{best}', math.fmtTime(hud.bestRing))
    if (hud.ringTime === null) return activities.rings.ready
    return activities.rings.running.replace('{n}', String(hud.ringIndex)).replace('{time}', math.fmtTime(hud.ringTime))
  }
  if (a === 'mail') {
    const base = hud.mailInZone >= 0 ? activities.mail.inRange : activities.mail.outOfRange
    return base.replace('{n}', String(hud.mailDelivered)).replace('{score}', String(hud.mailScore))
  }
  const L = hud.landing
  if (L.grounded) return activities.landing.grounded
  if (L.last && L.dist < 40) return activities.landing.result.replace('{grade}', String(L.last.grade)).replace('{best}', String(L.best ?? '-'))
  const dir = L.lateral > 0 ? landingGuide.north : landingGuide.south
  const dist = math.fmtDist(L.dist)
  if (Math.abs(L.lateral) < 12) return activities.landing.aligned.replace('{dist}', dist)
  return activities.landing.offset.replace('{dist}', dist).replace('{dir}', dir).replace('{m}', String(Math.round(Math.abs(L.lateral))))
}

interface Props {
  activity: Activity
  onActivity: (a: Activity) => void
  time: TimeOfDay
  onTime: () => void
  camera: CameraMode
  onCamera: (c: CameraMode) => void
  sound: boolean
  onSound: () => void
  onPhoto: () => void
  onDrop: () => void
  hud: HudSnapshot | null
}

const PILLS: { id: Activity; label: string; Icon: typeof Plane }[] = [
  { id: 'free', label: activities.free.label, Icon: Plane },
  { id: 'rings', label: activities.rings.label, Icon: Circle },
  { id: 'mail', label: activities.mail.label, Icon: Mail },
  { id: 'landing', label: activities.landing.label, Icon: PlaneLanding },
]

export function TopBar(p: Props) {
  const hud = p.hud
  const L = hud?.landing
  const glideTarget = L ? L.dist * 0.06 + 12 : 0
  const glide = hud && L ? (hud.altFt * 0.3048 - glideTarget > 45 ? landingGuide.high : hud.altFt * 0.3048 - glideTarget < -45 ? landingGuide.low : landingGuide.onGlide) : ''
  const marker = L ? Math.max(-1, Math.min(1, L.lateral / 80)) : 0

  const iconBar = (
    <div className="glass flex gap-0.5 rounded-lg p-1">
      <button className="hud-btn" onClick={p.onTime} title={`${topBar.timeTitle}：${topBar.timeLabel[p.time]}`} aria-label="Toggle time of day">
        {(() => {
          const Icon = TIME_ICON[p.time]
          return <Icon className="h-4 w-4 text-amber" strokeWidth={2.2} />
        })()}
        <span className="hidden md:inline">{topBar.timeLabel[p.time]}</span>
      </button>
      <button className="hud-btn" onClick={() => p.onCamera(p.camera === 'chase' ? 'cockpit' : 'chase')} title={topBar.cameraTitle} aria-label="Toggle camera">
        <Video className="h-4 w-4 text-paper/85" strokeWidth={2.2} />
        <span className="hidden md:inline">{topBar.cameraLabel[p.camera]}</span>
      </button>
      <button className="hud-btn" onClick={p.onSound} title={p.sound ? topBar.soundOn : topBar.soundOff} aria-label="Toggle sound">
        {p.sound ? <Volume2 className="h-4 w-4 text-paper/85" strokeWidth={2.2} /> : <VolumeX className="h-4 w-4 text-terra" strokeWidth={2.2} />}
      </button>
      <button className="hud-btn" onClick={p.onPhoto} title={topBar.photoTitle} aria-label="Photo mode">
        <Aperture className="h-4 w-4 text-paper/85" strokeWidth={2.2} />
        <span className="hidden md:inline">{topBar.photo}</span>
      </button>
    </div>
  )

  return (
    <div className="pointer-events-none absolute inset-x-4 top-4 z-10 flex flex-col gap-2 md:flex-row md:items-start md:justify-between">
      <div className="flex items-start justify-between gap-2">
        <div className="glass pointer-events-auto rounded-lg px-3 py-2">
          <div className="font-display text-[12px] font-bold leading-tight tracking-wide text-paper md:text-[13px]">
            {meta.badgeTop} <span className="text-amber">·</span> {meta.badgeBottom}
          </div>
          <div className="mt-1 max-w-[200px] font-mono text-[10px] leading-snug text-paper/70 md:max-w-[260px] md:text-[11px]">{missionText(p.activity, hud)}</div>
        </div>
        <div className="pointer-events-auto md:hidden">{iconBar}</div>
      </div>

      <div className="pointer-events-auto -mx-4 overflow-x-auto px-4 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden md:mx-0 md:overflow-visible md:px-0">
        <div className="glass flex w-max gap-0.5 rounded-lg p-1">
          {PILLS.map(({ id, label, Icon }) => (
            <button key={id} className={`hud-pill ${p.activity === id ? 'hud-pill-active' : ''}`} onClick={() => p.onActivity(id)}>
              <Icon className="h-3.5 w-3.5" strokeWidth={2.4} />
              {label}
            </button>
          ))}
        </div>
      </div>

      <div className="pointer-events-auto hidden md:block">{iconBar}</div>

      {p.activity === 'mail' && (
        <div className="pointer-events-auto order-4 flex justify-center md:absolute md:left-1/2 md:top-[60px] md:order-none md:-translate-x-1/2">
          <button
            disabled={!hud || hud.mailInZone < 0}
            onClick={p.onDrop}
            className={`flex h-9 items-center gap-2 rounded-lg px-3 font-display text-xs font-semibold transition-all duration-150 ${
              hud && hud.mailInZone >= 0 ? 'bg-amber text-hud shadow-lg shadow-amber/30' : 'glass text-paper/60'
            }`}
          >
            <Mail className="h-3.5 w-3.5" strokeWidth={2.4} />
            {activities.mail.dropButton}
          </button>
        </div>
      )}

      {p.activity === 'landing' && hud && L && !L.grounded && (
        <div className="glass pointer-events-auto order-5 flex items-center gap-3 rounded-lg px-3 py-1.5 font-mono text-[11px] text-paper/85 md:absolute md:left-1/2 md:top-[60px] md:order-none md:-translate-x-1/2">
          <span className="tabular-nums">{math.fmtDist(L.dist)}</span>
          <div className="relative h-5 w-36 overflow-hidden rounded bg-white/10">
            <div className="absolute inset-x-1 top-1/2 h-0.5 -translate-y-1/2 bg-paper/60" />
            <div className="absolute top-0 h-full w-px bg-amber/60" style={{ left: '50%' }} />
            <div className="absolute top-0.5 h-4 w-2 -translate-x-1/2 rounded-sm bg-amber" style={{ left: `${50 + marker * 46}%` }} />
          </div>
          <span className={`tabular-nums ${Math.abs(L.lateral) < 12 ? 'text-aqua' : 'text-amber'}`}>
            {Math.abs(L.lateral) < 12 ? landingGuide.centerline : `${Math.round(Math.abs(L.lateral))} 米 ${L.lateral > 0 ? landingGuide.south : landingGuide.north}`}
          </span>
          <span className={`tabular-nums ${glide === landingGuide.onGlide ? 'text-aqua' : 'text-amber'}`}>{glide}</span>
        </div>
      )}
    </div>
  )
}
