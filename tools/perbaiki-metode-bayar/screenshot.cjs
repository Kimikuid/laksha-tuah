const { chromium } = require('/home/hatch/workspace/laksha-test/node_modules/playwright')
const { spawn } = require('node:child_process')
const fs = require('node:fs')
const OUT = '/home/hatch/workspace/lt2/tools/perbaiki-metode-bayar'
const BASE = 'http://127.0.0.1:8898'
const server = spawn('python3', ['-m', 'http.server', '8898', '--directory', '/home/hatch/workspace/lt2/lt2/app/dist'], { stdio: 'ignore' })
;(async () => {
  await new Promise((r) => setTimeout(r, 1200))
  const browser = await chromium.launch()
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, hasTouch: true })
  const page = await ctx.newPage()
  page.on('pageerror', (e) => console.log('PAGEERROR', e.message))
  await page.goto(`${BASE}/#/login`, { waitUntil: 'networkidle' }).catch(() => {})
  await page.waitForTimeout(1200)
  const inputs = page.locator('input')
  if (await inputs.count() >= 4) {
    await inputs.nth(0).fill('Owner Uji'); await inputs.nth(1).fill('owner@uji.local')
    await inputs.nth(2).fill('uji12345'); await inputs.nth(3).fill('uji12345')
    await page.locator('button', { hasText: 'Atur password' }).first().click()
    await page.waitForTimeout(1500)
  }
  // Suntik metode dummy ke state lokal: QRIS (data URL), DANA 0 di depan, BNI.
  const qrisDataUrl = 'data:image/png;base64,' + fs.readFileSync(`${OUT}/qris-dummy.png`).toString('base64')
  await page.evaluate((qris) => {
    const key = 'laksha-tuah-studio-v1'
    const raw = JSON.parse(localStorage.getItem(key))
    const s = raw.state ?? raw
    const open = s.events.find((e) => e.status === 'OPEN') ?? s.events[0]
    s.activeEventId = open.id
    s.paymentMethods = [
      { id: 901, eventId: open.id, methodType: 'QRIS', label: 'QRIS Laksha Tuah', detail: '', accountName: 'Laksha Tuah', qrisImageKey: qris, isActive: true, sortOrder: 1, usageCount: 0 },
      { id: 902, eventId: open.id, methodType: 'EWALLET', label: 'DANA', detail: '0895324577770', accountName: 'Laksha Tuah', isActive: true, sortOrder: 2, usageCount: 0 },
      { id: 903, eventId: open.id, methodType: 'TRANSFER', label: 'BNI', detail: '2145523986', accountName: 'Laksha Tuah', isActive: true, sortOrder: 3, usageCount: 0 },
    ]
    localStorage.setItem(key, JSON.stringify(raw.state ? { ...raw, state: s } : s))
  }, qrisDataUrl)
  await page.goto(`${BASE}/#/owner/pembayaran`, { waitUntil: 'networkidle' }).catch(() => {})
  await page.reload({ waitUntil: 'networkidle' }).catch(() => {})
  await page.waitForTimeout(1800)
  console.log('label QRIS terunggah:', await page.locator('text=Gambar QRIS terunggah').count())
  console.log('label QRIS belum:', await page.locator('text=Gambar QRIS belum diunggah').count())
  console.log('nomor DANA utuh:', await page.locator('text=0895324577770').count())
  await page.screenshot({ path: `${OUT}/01-daftar-metode-owner.png` })

  // Langkah pembayaran peserta: wizard Daftar sampai Pembayaran.
  await page.goto(`${BASE}/#/public/daftar`, { waitUntil: 'networkidle' }).catch(() => {})
  await page.waitForTimeout(1500)
  await page.locator('button', { hasText: 'Lanjut' }).first().click().catch(() => {})
  await page.waitForTimeout(800)
  const fill = async (sel, val) => { const el = page.locator(sel).first(); if (await el.count()) await el.fill(val).catch(() => {}) }
  await fill('input[placeholder="Contoh: Cinta Aulia"]', 'Anak Uji')
  await fill('input[placeholder="dd/mm/yyyy"]', '01/06/2024')
  await fill('input[placeholder="Contoh: Surabaya"]', 'Jakarta')
  await fill('input[placeholder="08xxxxxxxxxx"]', '081234567890')
  await fill('input[placeholder="@username"]', '@uji')
  await page.locator('button', { hasText: 'Lanjut' }).first().click().catch(() => {})
  await page.waitForTimeout(800)
  const fileInput = page.locator('input[type="file"]').first()
  if (await fileInput.count()) await fileInput.setInputFiles([`${OUT}/qris-dummy.png`, `${OUT}/qris-dummy.png`, `${OUT}/qris-dummy.png`]).catch(() => {})
  await page.waitForTimeout(1000)
  await page.locator('button', { hasText: 'Lanjut' }).first().click().catch(() => {})
  await page.waitForTimeout(1500)
  console.log('peserta lihat QRIS siap:', await page.locator('text=siap dipakai').count())
  console.log('peserta lihat belum diunggah:', await page.locator('text=belum diunggah panitia').count())
  console.log('peserta lihat DANA:', await page.locator('text=0895324577770').count())
  await page.screenshot({ path: `${OUT}/02-pembayaran-peserta.png` })
  await browser.close()
  server.kill()
})()
