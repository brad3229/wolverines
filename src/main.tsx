import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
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
