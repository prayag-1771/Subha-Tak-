import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import { Toaster } from 'sonner'
import 'lenis/dist/lenis.css'
import { startSmoothScroll } from './scroll.ts'
import { Home } from './pages/Home.tsx'
import { RoomPage } from './pages/Room.tsx'
import { FamilyPage } from './pages/Family.tsx'
import { PlanPage } from './pages/Plan.tsx'
import { SafetyPage } from './pages/Safety.tsx'
import { SystemPage } from './pages/System.tsx'

function App() {
  const [, page, roomId = 'demo'] = window.location.pathname.split('/')
  if (page === 'room') return <RoomPage roomId={roomId} />
  if (page === 'family') return <FamilyPage roomId={roomId} />
  if (page === 'plan') return <PlanPage />
  if (page === 'system') return <SystemPage />
  if (page === 'safety') return <SafetyPage />
  return <Home />
}

startSmoothScroll()

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
    <Toaster theme="light" position="bottom-right" richColors closeButton />
  </StrictMode>,
)
