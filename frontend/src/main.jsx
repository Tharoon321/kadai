import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter } from 'react-router-dom'
import '@fontsource-variable/bricolage-grotesque'
import App from './App'
import { AuthProvider } from './context/AuthContext'
import { BasketProvider } from './context/BasketContext'
import { LocationProvider } from './context/LocationContext'
import './index.css'

// After a new deploy, an open tab asks for page files that no longer exist. Reload to get
// the new ones, but not twice in a minute, so a real outage can't cause a reload loop.
window.addEventListener('vite:preloadError', () => {
  const last = Number(sessionStorage.getItem('kadai.reloaded')) || 0
  if (Date.now() - last < 60000) return
  sessionStorage.setItem('kadai.reloaded', String(Date.now()))
  window.location.reload()
})

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <BrowserRouter>
      <AuthProvider>
        <LocationProvider>
          <BasketProvider>
            <App />
          </BasketProvider>
        </LocationProvider>
      </AuthProvider>
    </BrowserRouter>
  </StrictMode>,
)
