import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import { Toaster } from 'sonner'
import { Home } from './pages/Home.tsx'
import { RoomPage } from './pages/Room.tsx'
import { FamilyPage } from './pages/Family.tsx'

function App() {
  const [, page, roomId = 'demo'] = window.location.pathname.split('/')
  if (page === 'room') return <RoomPage roomId={roomId} />
  if (page === 'family') return <FamilyPage roomId={roomId} />
  return <Home />
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
    <Toaster theme="dark" position="bottom-right" richColors closeButton />
  </StrictMode>,
)
