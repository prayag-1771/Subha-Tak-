import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import { Home } from './pages/Home.tsx'
import { RoomPage } from './pages/Room.tsx'
import { FamilyPage } from './pages/Family.tsx'
import { SamplesIndex } from './samples/Index.tsx'
import { WeatherSample } from './samples/Weather.tsx'
import { PaperSample } from './samples/Paper.tsx'
import { ClockSample } from './samples/Clock.tsx'

function App() {
  const [, page, sub = 'demo'] = window.location.pathname.split('/')
  if (page === 'room') return <RoomPage roomId={sub} />
  if (page === 'family') return <FamilyPage roomId={sub} />
  if (page === 'samples') {
    if (sub === 'weather') return <WeatherSample />
    if (sub === 'paper') return <PaperSample />
    if (sub === 'clock') return <ClockSample />
    return <SamplesIndex />
  }
  return <Home />
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
