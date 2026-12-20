import { Component, lazy, StrictMode, Suspense, type ReactNode } from 'react'
import { isHi, t, useLang } from './lang.ts'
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
const NightPage = lazy(() => import('./pages/Night.tsx').then((m) => ({ default: m.NightPage })))
const StreetPage = lazy(() => import('./pages/Street.tsx').then((m) => ({ default: m.StreetPage })))
const BoxPage = lazy(() => import('./pages/Box.tsx').then((m) => ({ default: m.BoxPage })))
const AccuracyPage = lazy(() => import('./pages/Accuracy.tsx').then((m) => ({ default: m.AccuracyPage })))
const CallPage = lazy(() => import('./pages/Call.tsx').then((m) => ({ default: m.CallPage })))
const AskPage = lazy(() => import('./pages/Ask.tsx').then((m) => ({ default: m.AskPage })))
const WardPage = lazy(() => import('./pages/Ward.tsx').then((m) => ({ default: m.WardPage })))

/** A page that fails to load (a new deploy, a dropped connection) says so and offers a reload, instead of a blank screen. */
class Boundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false }
  static getDerivedStateFromError() {
    return { failed: true }
  }
  render() {
    if (!this.state.failed) return this.props.children
    return (
      <div className="grid min-h-dvh place-items-center bg-bg p-6 text-center">
        <div className="max-w-md">
          <p className="title text-[1.75rem]">{t('This page did not load', 'यह पन्ना नहीं खुला')}</p>
          <p className="mt-2 text-muted">{t('Usually a weak connection or a new version of the site. Reloading fixes it.', 'अक्सर कमज़ोर इंटरनेट या साइट का नया संस्करण इसकी वजह होता है। दोबारा खोलने से ठीक हो जाता है।')}</p>
          {!isHi() && <p className="hindi mt-1 text-muted">पेज लोड नहीं हुआ। दोबारा लोड कीजिए।</p>}
          <button type="button" onClick={() => window.location.reload()} className="mt-5 h-11 rounded-full bg-ember px-6 font-semibold text-accent-ink">
            {t('Reload', 'दोबारा खोलिए')}
          </button>
          <p className="mt-6 text-[0.875rem] text-faint">
            {t('In an emergency do not wait for this page: open the windows, take everyone outside and call 112.', 'आपात स्थिति में इस पन्ने का इंतज़ार मत कीजिए: खिड़कियाँ खोलिए, सबको बाहर ले जाइए और 112 पर फ़ोन कीजिए।')}
          </p>
        </div>
      </div>
    )
  }
}

/** The installed app opens /room: the room this phone was last left in. */
function lastRoom() {
  try {
    return localStorage.getItem('subahtak-room') || 'demo'
  } catch {
    return 'demo'
  }
}

/** A new language redraws everything from the top. */
function Root() {
  const lang = useLang()
  return <App key={lang} />
}

function App() {
  const [, page, id] = window.location.pathname.split('/')
  const roomId = id || 'demo'
  if (page === 'room') return <RoomPage roomId={id || lastRoom()} />
  if (page === 'family') return <FamilyPage roomId={roomId} />
  if (page === 'plan') return <PlanPage />
  if (page === 'system') return <SystemPage />
  if (page === 'safety') return <SafetyPage />
  if (page === 'night') return <NightPage />
  if (page === 'street') return <StreetPage />
  if (page === 'box') return <BoxPage />
  if (page === 'accuracy') return <AccuracyPage />
  if (page === 'call') return <CallPage />
  if (page === 'ask') return <AskPage />
  if (page === 'ward') return <WardPage />
  return <Home />
}

startSmoothScroll()

// offline pages for the room phone; in production only, so the dev server is never served from a cache
if (import.meta.env.PROD && 'serviceWorker' in navigator) window.addEventListener('load', () => void navigator.serviceWorker.register('/sw.js').catch(() => undefined))

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <Boundary>
      <Suspense fallback={<div className="min-h-dvh bg-bg" />}>
        <Root />
      </Suspense>
    </Boundary>
    <Toaster
      theme="dark"
      position="bottom-right"
      closeButton
      toastOptions={{
        style: {
          background: '#221f1c',
          border: '1px solid #4a453e',
          color: '#f4eee6',
          fontFamily: '"Hanken Grotesk", Mukta, sans-serif',
          fontSize: 15,
        },
      }}
    />
  </StrictMode>,
)
