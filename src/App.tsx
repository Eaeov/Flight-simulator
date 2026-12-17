import { useEffect, useRef, useState } from 'react'
import { FlightSim, type Activity, type HudSnapshot, type ToastTone } from './sim/FlightSim'
import type { TimeOfDay } from './sim/environment'
import type { CameraMode } from './sim/FlightSim'
import { TopBar } from './components/TopBar'
import { Instruments } from './components/Instruments'
import { TouchControls } from './components/TouchControls'
import { Legend } from './components/Legend'
import { AutopilotPill, Toasts, PhotoBar, Credit } from './components/Overlays'

interface Toast {
  id: number
  text: string
  tone: ToastTone
}

export default function App() {
  const containerRef = useRef<HTMLDivElement>(null)
  const simRef = useRef<FlightSim | null>(null)
  const [hud, setHud] = useState<HudSnapshot | null>(null)
  const [activity, setActivity] = useState<Activity>('free')
  const [time, setTime] = useState<TimeOfDay>('sunset')
  const [camera, setCamera] = useState<CameraMode>('chase')
  const cameraRef = useRef<CameraMode>('chase')
  const [sound, setSound] = useState(true)
  const [photo, setPhoto] = useState(false)
  const [toasts, setToasts] = useState<Toast[]>([])
  const toastId = useRef(0)
  const [touch] = useState(() => window.matchMedia('(pointer: coarse)').matches)

  useEffect(() => {
    const el = containerRef.current
    if (!el) return
    const sim = new FlightSim(el, {
      onHud: setHud,
      onToast: (text, tone) => {
        const id = ++toastId.current
        setToasts((t) => [...t.slice(-3), { id, text, tone }])
        window.setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), 2600)
      },
      onCameraToggle: () => {
        const n = cameraRef.current === 'chase' ? 'cockpit' : 'chase'
        cameraRef.current = n
        setCamera(n)
        sim.setCamera(n)
      },
    })
    simRef.current = sim
    if (import.meta.env.DEV) (window as unknown as { __sim?: FlightSim }).__sim = sim
    const unlock = () => sim.unlockAudio()
    window.addEventListener('pointerdown', unlock)
    return () => {
      window.removeEventListener('pointerdown', unlock)
      sim.dispose()
      simRef.current = null
    }
  }, [])

  const changeActivity = (a: Activity) => {
    setActivity(a)
    simRef.current?.setActivity(a)
  }
  const changeTime = () => {
    const order: TimeOfDay[] = ['sunset', 'day', 'night']
    const n = order[(order.indexOf(time) + 1) % order.length]
    setTime(n)
    simRef.current?.setTimeOfDay(n)
  }
  const changeCamera = (c: CameraMode) => {
    cameraRef.current = c
    setCamera(c)
    simRef.current?.setCamera(c)
  }
  const toggleSound = () => {
    const n = !sound
    setSound(n)
    simRef.current?.setSound(n)
  }
  const takeControl = () => simRef.current?.takeControl()
  const dropMail = () => simRef.current?.dropMail()
  const saveSnapshot = () => {
    const url = simRef.current?.snapshot()
    if (!url) return
    const a = document.createElement('a')
    a.href = url
    a.download = 'aurelia-isles-snapshot.png'
    a.click()
  }

  return (
    <div className="no-select relative h-dvh w-screen overflow-hidden bg-hud">
      <div ref={containerRef} className="absolute inset-0" />

      {photo ? (
        <PhotoBar onExit={() => setPhoto(false)} onSave={saveSnapshot} />
      ) : (
        <>
          <TopBar
            activity={activity}
            onActivity={changeActivity}
            time={time}
            onTime={changeTime}
            camera={camera}
            onCamera={changeCamera}
            sound={sound}
            onSound={toggleSound}
            onPhoto={() => setPhoto(true)}
            onDrop={dropMail}
            hud={hud}
          />
          {hud && <Instruments hud={hud} activity={activity} />}
          {touch ? <TouchControls simRef={simRef} onDrop={dropMail} /> : <Legend />}
          {hud?.autopilot && <AutopilotPill onTakeControl={takeControl} touch={touch} />}
          <Toasts items={toasts} />
          <Credit touch={touch} />
        </>
      )}
    </div>
  )
}
