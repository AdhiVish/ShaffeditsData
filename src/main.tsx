import './arrived'
import { applyTheme } from './theme'
import { startPwa } from './pwa'
import { StrictMode, Suspense, lazy } from 'react'
import { createRoot } from 'react-dom/client'
import { currentPage } from './routes'

// Each page loads on its own, with its own styles (sign-in pages vs the tracker).
const pages = {
  home: lazy(() => import('./app/Tracker')),
  login: lazy(() => import('./pages/Login')),
  owner: lazy(() => import('./pages/Owner')),
  forgot: lazy(() => import('./pages/Forgot')),
  share: lazy(() => import('./pages/Share')),
}
applyTheme()
startPwa()
const Page = pages[currentPage()]

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <Suspense fallback={null}>
      <Page />
    </Suspense>
  </StrictMode>,
)
