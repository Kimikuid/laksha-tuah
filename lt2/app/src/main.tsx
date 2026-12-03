import React from 'react'
import ReactDOM from 'react-dom/client'
import App from './App'
// Font Inter dimuat SATU kali lewat @font-face di ./index.css (woff2
// @fontsource, self-hosted) — jangan tambah impor @fontsource di sini.
import './index.css'

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
)

if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register(`${import.meta.env.BASE_URL}sw.js`).catch(() => {})
  })
}
