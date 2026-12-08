
import React from 'react'
import ReactDOM from 'react-dom/client'

import StayLocal from './pages/StayLocal'

const root = document.getElementById('staylocal-root')

if (!root) {
  throw new Error('StayLocal root element not found.')
}

ReactDOM.createRoot(root).render(
  <React.StrictMode>
    <StayLocal />
  </React.StrictMode>
)
