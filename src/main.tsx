import { createRoot } from 'react-dom/client'
import '@fontsource/space-grotesk/600.css'
import '@fontsource/space-grotesk/700.css'
import '@fontsource/jetbrains-mono/400.css'
import '@fontsource/jetbrains-mono/500.css'
import '@fontsource/jetbrains-mono/600.css'
import './index.css'
import App from './App'
import { site } from './content'

if (!window.location.hash) window.history.replaceState(null, '', site.route)
document.title = `${site.brand} · ${site.archipelago} Flight Simulator`

createRoot(document.getElementById('root')!).render(<App />)
