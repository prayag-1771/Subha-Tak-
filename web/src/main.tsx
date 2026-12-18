import { lazy, StrictMode, Suspense } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import { Toaster } from 'sonner'
import 'lenis/dist/lenis.css'
import { startSmoothScroll } from './scroll.ts'

// each page loads only its own code, so the first picture is not waiting for the charts
const Home = lazy(() => import('./pages/Home.tsx').then((m) => ({ default: m.Home })))
const RoomPage = lazy(() => import('./pages/Room.tsx').then((m) => ({ default: m.RoomPage })))
const FamilyPage = lazy(() => import('./pages/Family.tsx').then((m) => ({ default: m.FamilyPage })))
const PlanPage = lazy(() => import('./pages/Plan.tsx').then((m) => ({ default: m.PlanPage })))
const SystemPage = lazy(() => import('./pages/System.tsx').then((m) => ({ default: m.SystemPage })))
const SafetyPage = lazy(() => import('./pages/Safety.tsx').then((m) => ({ default: m.SafetyPage })))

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
    <Suspense fallback={<div className="min-h-dvh bg-night" />}>
      <App />
    </Suspense>
    <Toaster theme="dark" position="bottom-right" closeButton toastOptions={{ style: { background: '#1d2029', border: '1px solid #474d5d', color: '#f5ebdb', fontFamily: 'Mukta, sans-serif', fontSize: 15 } }} />
  </StrictMode>,
)
