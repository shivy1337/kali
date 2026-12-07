import '@fontsource-variable/inter'
import './theme.css'
import './lib/prefs' // applies the saved theme before the first paint

import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { App } from './App'

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>
)
