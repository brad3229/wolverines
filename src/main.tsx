import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
// Fonts ship with ATLAS instead of loading from Google, so visitors' IP addresses
// don't go to a third party (see the Privacy Policy). Latin characters only.
import '@fontsource/oswald/latin-500.css'
import '@fontsource/oswald/latin-600.css'
import '@fontsource/oswald/latin-700.css'
import '@fontsource/ibm-plex-sans/latin-400.css'
import '@fontsource/ibm-plex-sans/latin-500.css'
import '@fontsource/ibm-plex-sans/latin-600.css'
import '@fontsource/ibm-plex-sans/latin-700.css'
import './index.css'
import App from './App.tsx'
import { parseInviteHash } from './lib/invite'

if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/wolverines/sw.js')
  })
}

// Opening an invite in a tab already on ATLAS only changes the hash, which
// doesn't reload the page by itself.
window.addEventListener('hashchange', () => {
  if (parseInviteHash(window.location.hash)) window.location.reload()
})

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
