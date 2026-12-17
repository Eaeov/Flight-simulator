import { Camera, X } from 'lucide-react'
import type { ToastTone } from '../sim/FlightSim'
import { autopilot, photo, site } from '../content'

export function AutopilotPill({ onTakeControl, touch }: { onTakeControl: () => void; touch: boolean }) {
  return (
    <div className="fade-in pointer-events-auto absolute bottom-4 left-1/2 z-10 flex max-w-[calc(100vw-32px)] -translate-x-1/2 items-center gap-3 rounded-full glass py-1.5 pl-4 pr-1.5 max-sm:bottom-[192px]">
      <span className="whitespace-nowrap font-display text-xs font-semibold text-paper">
        {autopilot.text} <span className="text-paper/60">· {touch ? autopilot.hintTouch : autopilot.hint}</span>
      </span>
      <button
        onClick={onTakeControl}
        className="cursor-pointer whitespace-nowrap rounded-full bg-amber px-3.5 py-1.5 font-display text-xs font-bold text-hud transition-transform duration-150 hover:scale-105 active:scale-95"
      >
        {autopilot.button}
      </button>
    </div>
  )
}

const TONE: Record<ToastTone, string> = {
  gold: 'text-amber',
  teal: 'text-aqua',
  red: 'text-[#FF8A7A]',
  slate: 'text-paper',
}

export function Toasts({ items }: { items: { id: number; text: string; tone: ToastTone }[] }) {
  return (
    <div className="pointer-events-none absolute left-1/2 top-[30%] z-10 flex -translate-x-1/2 flex-col items-center gap-2">
      {items.map((t) => (
        <div key={t.id} className={`toast glass whitespace-nowrap rounded-full px-4 py-1.5 font-display text-sm font-semibold ${TONE[t.tone]}`}>
          {t.text}
        </div>
      ))}
    </div>
  )
}

export function PhotoBar({ onExit, onSave }: { onExit: () => void; onSave: () => void }) {
  return (
    <div className="pointer-events-auto absolute bottom-4 left-1/2 z-10 flex -translate-x-1/2 gap-2 rounded-full glass p-1.5">
      <button onClick={onExit} className="hud-btn rounded-full px-4">
        <X className="h-4 w-4" strokeWidth={2.4} />
        {photo.exit}
      </button>
      <button onClick={onSave} className="hud-btn rounded-full bg-amber px-4 text-hud hover:bg-amber hover:text-hud">
        <Camera className="h-4 w-4" strokeWidth={2.4} />
        {photo.save}
      </button>
    </div>
  )
}

export function Credit({ touch }: { touch: boolean }) {
  if (!site.credit.enabled) return null
  return (
    <a
      href={site.credit.href}
      target="_blank"
      rel="noreferrer"
      className={`pointer-events-auto z-10 font-mono text-[10px] text-paper/55 underline-offset-2 hover:text-paper/90 hover:underline ${
        touch ? 'absolute bottom-1 left-1/2 -translate-x-1/2' : 'absolute bottom-1 right-4 hidden'
      }`}
    >
      {site.credit.label}
    </a>
  )
}
