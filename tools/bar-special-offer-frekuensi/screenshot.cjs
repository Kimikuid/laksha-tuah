const { chromium } = require('/home/hatch/workspace/laksha-test/node_modules/playwright')
const { spawn } = require('node:child_process')

const OUT = '/home/hatch/workspace/lt2/tools/bar-special-offer-frekuensi'
const BASE = 'http://127.0.0.1:8899'
const server = spawn('python3', ['-m', 'http.server', '8899', '--directory', '/home/hatch/workspace/lt2/lt2/app/dist'], { stdio: 'ignore' })

;(async () => {
  await new Promise((r) => setTimeout(r, 1200))
  const browser = await chromium.launch()
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, hasTouch: true })
  const page = await ctx.newPage()
  page.on('pageerror', (e) => console.log('PAGEERROR', e.message))
  await page.goto(`${BASE}/`, { waitUntil: 'networkidle' }).catch(() => {})
  await page.waitForTimeout(1500)
  await page.evaluate(() => {
    const state = JSON.parse(localStorage.getItem('laksha-tuah-studio-v1'))
    const ev = state.events.find((e) => e.status === 'OPEN') ?? state.events[0]
    const pkg = ev.packages.find((p) => p.price === 30000) ?? ev.packages[1] ?? ev.packages[0]
    state.activeEventId = ev.id
    state.specialOffers = [{
      id: 'so-uji', eventId: ev.id, title: 'Promo Akhir Pekan',
      packageId: pkg.id, packageCode: pkg.packageCode, packageName: pkg.packageName,
      normalPrice: pkg.price, promoPrice: pkg.price - 10000,
      endsAt: new Date(Date.now() + 2 * 86400000 + 5 * 3600000).toISOString(),
      claimLimit: 20, claimedCount: 7, remainingClaims: 13,
      blurb: 'Hanya akhir pekan ini — amankan harga hematnya sebelum berakhir!',
      displayTypes: ['card', 'popup', 'bar'],
      popupFrequency: 'daily', barFrequency: 'daily',
      isActive: true,
    }]
    localStorage.setItem('laksha-tuah-studio-v1', JSON.stringify(state))
  })
  await page.goto(`${BASE}/#/public/beranda`, { waitUntil: 'domcontentloaded' }).catch(() => {})
  await page.reload({ waitUntil: 'networkidle' }).catch(() => {})
  await page.waitForTimeout(2500)
  console.log('popup terlihat:', await page.locator('[role="dialog"][aria-label^="Special offer"]').count())
  // Tutup popup hari ini -> bar lengket muncul.
  await page.locator('button[aria-label^="Tutup promo"]').last().click().catch(() => {})
  await page.waitForTimeout(800)
  await page.screenshot({ path: `${OUT}/01-beranda-bar-lengket.png` })
  console.log('bar terlihat setelah popup ditutup:', await page.locator('a', { hasText: /^Ambil$/ }).count())
  // Tutup bar hari ini -> reload hari yang sama tetap sembunyi.
  await page.locator('button[aria-label^="Tutup bar promo"]').click().catch(() => {})
  await page.waitForTimeout(500)
  await page.reload({ waitUntil: 'networkidle' }).catch(() => {})
  await page.waitForTimeout(2000)
  console.log('bar setelah ditutup + reload hari sama (harus 0):', await page.locator('a', { hasText: /^Ambil$/ }).count())
  // Simulasi kunjungan besok: penutupan tercatat kemarin.
  await page.evaluate(() => {
    const keys = Object.keys(localStorage).filter((k) => k.startsWith('laksha-offer-bar-dismissed:'))
    for (const k of keys) {
      const v = localStorage.getItem(k)
      localStorage.removeItem(k)
      localStorage.setItem(k.replace(/:\d{4}-\d{2}-\d{2}$/, ':2000-01-01'), v)
    }
    console.log('kunci bar digeser ke kemarin:', keys)
  })
  await page.reload({ waitUntil: 'networkidle' }).catch(() => {})
  await page.waitForTimeout(2000)
  console.log('bar kunjungan hari berikutnya (harus 1):', await page.locator('a', { hasText: /^Ambil$/ }).count())
  await page.screenshot({ path: `${OUT}/02-beranda-bar-besok.png` })
  // Form Owner: pilihan frekuensi popup + bar.
  await page.evaluate(() => {
    const state = JSON.parse(localStorage.getItem('laksha-tuah-studio-v1'))
    const owner = (state.users ?? []).find((u) => u.role === 'OWNER') ?? state.users?.[0]
    state.currentRole = 'OWNER'
    if (owner) {
      state.currentUser = owner
      state.sessions = [{ id: 'sesi-uji', userId: owner.id, createdAt: new Date().toISOString() }]
    }
    localStorage.setItem('laksha-tuah-studio-v1', JSON.stringify(state))
  })
  await page.goto(`${BASE}/#/owner/paket`, { waitUntil: 'domcontentloaded' }).catch(() => {})
  await page.reload({ waitUntil: 'networkidle' }).catch(() => {})
  await page.waitForTimeout(2000)
  await page.locator('button', { hasText: 'Promo' }).first().click().catch(() => {})
  await page.waitForTimeout(800)
  await page.locator('button', { hasText: 'Buat Promo' }).first().click().catch(() => {})
  await page.waitForTimeout(1000)
  await page.evaluate(() => {
    const els = [...document.querySelectorAll('*')].filter((e) => e.textContent?.trim() === 'Frekuensi popup')
    els[0]?.scrollIntoView({ block: 'center' })
  })
  await page.waitForTimeout(600)
  await page.screenshot({ path: `${OUT}/03-form-frekuensi-owner.png` })
  console.log('frekuensi popup terlihat:', await page.locator('button[aria-label="Frekuensi popup"]').count())
  console.log('frekuensi bar terlihat:', await page.locator('button[aria-label="Frekuensi bar lengket"]').count())
  await page.locator('button[aria-label="Frekuensi bar lengket"]').click().catch(() => {})
  await page.waitForTimeout(700)
  await page.screenshot({ path: `${OUT}/04-pilihan-frekuensi.png` })
  console.log('pilihan frekuensi tampil:', await page.locator('text=Setiap kunjungan').count(), await page.locator('text=Tiap jam').count(), await page.locator('text=Sekali saja sampai promo berakhir').count())
  await browser.close()
  server.kill()
  console.log('screenshot selesai')
})().catch((e) => { console.error(e); server.kill(); process.exit(1) })
