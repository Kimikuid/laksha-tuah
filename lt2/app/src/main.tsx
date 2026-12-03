import React from 'react'
import ReactDOM from 'react-dom/client'
import App from './App'
// Font Inter dimuat SATU kali lewat @font-face di ./index.css (woff2
// @fontsource, self-hosted) — jangan tambah impor @fontsource di sini.
import './index.css'

/** Error Boundary (M10): satu throw saat render tidak boleh membuat
 *  seluruh aplikasi layar putih tanpa jalan keluar. Fallback memakai gaya
 *  inline agar tetap tampil walau CSS utama gagal dimuat. */
class ErrorBoundary extends React.Component<{ children: React.ReactNode }, { hasError: boolean; message: string }> {
  constructor(props: { children: React.ReactNode }) {
    super(props)
    this.state = { hasError: false, message: '' }
  }

  static getDerivedStateFromError(error: unknown) {
    return { hasError: true, message: error instanceof Error ? error.message : 'Terjadi kesalahan.' }
  }

  componentDidCatch(error: unknown) {
    // Hanya dicatat ke console perangkat; tidak ada data pengguna yang dikirim ke mana pun.
    console.error('Laksha error boundary:', error)
  }

  render() {
    if (this.state.hasError) {
      return (
        <div style={{ minHeight: '100dvh', display: 'flex', alignItems: 'center', justifyContent: 'center', background: '#FAF6EF', padding: 16, fontFamily: 'Inter, system-ui, sans-serif' }}>
          <div style={{ maxWidth: 480, width: '100%', background: '#ffffff', border: '1px solid #e7e5e4', borderRadius: 20, padding: 24, textAlign: 'center', boxShadow: '0 12px 30px -20px rgba(15,23,42,0.45)' }}>
            <h1 style={{ margin: 0, fontSize: 18, fontWeight: 800, color: '#1c1917' }}>Terjadi kesalahan</h1>
            <p style={{ margin: '8px 0 0', fontSize: 13, lineHeight: 1.6, color: '#57534e' }}>
              Halaman tidak bisa ditampilkan. Coba muat ulang — data pendaftaran Anda tetap aman di server.
            </p>
            {this.state.message && (
              <p style={{ margin: '8px 0 0', fontSize: 11, lineHeight: 1.5, color: '#a8a29e', wordBreak: 'break-word' }}>{this.state.message}</p>
            )}
            <button
              type="button"
              onClick={() => window.location.reload()}
              style={{ marginTop: 16, background: '#7C1D3E', color: '#ffffff', border: 0, borderRadius: 12, padding: '10px 20px', fontSize: 14, fontWeight: 700, cursor: 'pointer' }}
            >
              Muat ulang halaman
            </button>
          </div>
        </div>
      )
    }
    return this.props.children
  }
}

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <ErrorBoundary>
      <App />
    </ErrorBoundary>
  </React.StrictMode>,
)

if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register(`${import.meta.env.BASE_URL}sw.js`).catch(() => {})
  })
}
