import { defineConfig, type Plugin } from 'vite'
import react from '@vitejs/plugin-react'

/**
 * Manifest precache untuk service worker (percepatan muat 2026-12-11):
 * SW statis di public/sw.js tidak tahu nama berkas ber-hash hasil build,
 * jadi build menulis daftar JS/CSS entry ke precache-manifest.json dan
 * SW mengunduhnya saat install. Hanya entry (bukan chunk lazy Admin/
 * Owner/mesin desain) supaya code-splitting tetap menghemat unduhan awal;
 * chunk lazy ter-cache runtime saat halamannya dibuka.
 */
function precacheManifest(): Plugin {
  return {
    name: 'laksha-precache-manifest',
    generateBundle(_options, bundle) {
      const files = Object.values(bundle)
        .filter((item) =>
          (item.type === 'chunk' && item.isEntry) ||
          (item.type === 'asset' && item.fileName.endsWith('.css')))
        .map((item) => item.fileName)
        .sort()
      this.emitFile({
        type: 'asset',
        fileName: 'precache-manifest.json',
        source: JSON.stringify({ files }),
      })
    },
  }
}

export default defineConfig({
  base: './',
  plugins: [react(), precacheManifest()],
  server: { port: 5173 },
})
