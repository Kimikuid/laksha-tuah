const { chromium } = require('/home/hatch/workspace/laksha-test/node_modules/playwright')
const { spawn } = require('node:child_process')

const OUT = '/home/hatch/workspace/lt2/tools/amankan-upgrade-paket'
const BASE = 'http://127.0.0.1:8897'
const server = spawn('python3', ['-m', 'http.server', '8897', '--directory', '/home/hatch/workspace/lt2/lt2/app/dist'], { stdio: 'ignore' })

;(async () => {
  await new Promise((r) => setTimeout(r, 1200))
  const browser = await chromium.launch()
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, hasTouch: true })
  const page = await ctx.newPage()
  page.on('pageerror', (e) => console.log('PAGEERROR', e.message))
  await page.goto(`${BASE}/`, { waitUntil: 'networkidle' }).catch(() => {})
  await page.waitForTimeout(1500)
  // Dummy lokal: peserta terverifikasi paket Reguler Rp20.000 (1 foto)
  // di event OPEN + metode pembayaran aktif.
  await page.evaluate(() => {
    const state = JSON.parse(localStorage.getItem('laksha-tuah-studio-v1'))
    const ev = state.events.find((e) => e.status === 'OPEN') ?? state.events[0]
    ev.status = 'OPEN'
    const pkg20 = ev.packages.find((p) => p.price === 20000) ?? ev.packages[0]
    state.activeEventId = ev.id
    state.registrations = [{
      id: 'reg-uji-upgrade', eventId: ev.id, participantNumber: 7,
      childFullName: 'Nayla Uji Upgrade', birthDate: '2024-05-01', category: 'BABY',
      domicile: 'Bandung', instagramHandle: '@nayla.uji', whatsappNumber: '081234567890',
      packageId: pkg20.id, packageName: pkg20.packageName,
      originalAmount: 20000, discountAmount: 0, finalAmount: 20000,
      paymentMethod: 'TRANSFER', intakeSource: 'SELF_SERVICE', status: 'REGISTERED',
      isPostedToIg: false, likes: 0, comments: 0,
      approvedAt: new Date().toISOString(), createdAt: new Date().toISOString(),
      photos: [{ id: 'pho-uji-1', photoIndex: 1, rawPhotoUrl: '', isShortlisted: false }],
    }]
    state.paymentMethods = [
      { id: 901, eventId: ev.id, methodType: 'TRANSFER', label: 'Transfer BCA', detail: '1234567890', accountName: 'Laksha Tuah', isActive: true, sortOrder: 1, usageCount: 0 },
      { id: 902, eventId: ev.id, methodType: 'EWALLET', label: 'DANA', detail: '081234567890', accountName: 'Laksha Tuah', isActive: true, sortOrder: 2, usageCount: 0 },
    ]
    state.packageUpgrades = []
    localStorage.setItem('laksha-tuah-studio-v1', JSON.stringify(state))
  })
  await page.goto(`${BASE}/#/public/status`, { waitUntil: 'domcontentloaded' }).catch(() => {})
  await page.reload({ waitUntil: 'networkidle' }).catch(() => {})
  await page.waitForTimeout(2000)
  const search = page.locator('input').first()
  await search.fill('081234567890')
  await page.locator('button', { hasText: 'Cari Status' }).first().click()
  await page.waitForTimeout(1500)
  console.log('seksi upgrade terlihat:', await page.locator('text=Upgrade Paket — Bayar Selisih Saja').count())
  await page.locator('button', { hasText: 'Upgrade Paket — Bayar Selisih Saja' }).click()
  await page.waitForTimeout(800)
  // Pilih Anti Zonk Rp185.000.
  await page.locator('button[aria-label="Pilih paket tujuan upgrade"]').click()
  await page.waitForTimeout(600)
  console.log('opsi 185 terlihat:', await page.locator('text=185.000').count())
  await page.locator('[role="option"]', { hasText: '185.000' }).first().click()
  await page.waitForTimeout(600)
  await page.evaluate(() => {
    const els = [...document.querySelectorAll('*')].filter((e) => e.textContent?.includes('Sisa yang kamu transfer'))
    els[els.length - 1]?.scrollIntoView({ block: 'center' })
  })
  await page.waitForTimeout(600)
  console.log('sisa 165rb terlihat:', await page.locator('text=Rp165.000').count())
  console.log('pilihan metode terlihat:', await page.locator('text=Pilih metode pembayaran sisa').count())
  await page.locator('[role="radio"]', { hasText: 'DANA' }).click()
  await page.evaluate(() => {
    const els = [...document.querySelectorAll('*')].filter((e) => e.textContent?.includes('Verifikasi identitas'))
    els[els.length - 1]?.scrollIntoView({ block: 'center' })
  })
  await page.waitForTimeout(600)
  await page.screenshot({ path: `${OUT}/01-form-metode-identitas.png` })
  // Unggah bukti dummy lalu ajukan.
  await page.locator('input[type="file"]').first().setInputFiles(`${OUT}/bukti-dummy.png`)
  await page.waitForTimeout(600)
  // Tanggal lahir salah -> ditolak generik (orang asing tidak bisa).
  await page.locator('input[type="date"]').first().fill('2020-01-01')
  await page.locator('button', { hasText: 'Ajukan Upgrade' }).click()
  await page.waitForTimeout(1200)
  console.log('error identitas generik:', await page.locator('text=Verifikasi identitas gagal').count())
  await page.screenshot({ path: `${OUT}/02-identitas-salah-ditolak.png` })
  // Tanggal lahir benar -> diterima.
  await page.locator('input[type="date"]').first().fill('2024-05-01')
  await page.locator('button', { hasText: 'Ajukan Upgrade' }).click()
  await page.waitForTimeout(2000)
  console.log('status menunggu terlihat:', await page.locator('text=menunggu verifikasi Admin').count())
  await page.evaluate(() => {
    const els = [...document.querySelectorAll('*')].filter((e) => e.textContent?.includes('menunggu verifikasi Admin'))
    els[els.length - 1]?.scrollIntoView({ block: 'center' })
  })
  await page.waitForTimeout(600)
  await page.screenshot({ path: `${OUT}/03-status-upgrade-menunggu.png` })
  // Admin: panel verifikasi upgrade.
  await page.evaluate(() => {
    const state = JSON.parse(localStorage.getItem('laksha-tuah-studio-v1'))
    const admin = (state.users ?? []).find((u) => u.role === 'ADMIN') ?? state.users?.[0]
    state.currentRole = 'ADMIN'
    if (admin) {
      state.currentUser = admin
      state.sessions = [{ id: 'sesi-uji', userId: admin.id, createdAt: new Date().toISOString() }]
    }
    console.log('upgrade tersimpan:', (state.packageUpgrades ?? []).length, 'event aktif:', state.activeEventId)
    localStorage.setItem('laksha-tuah-studio-v1', JSON.stringify(state))
  })
  await page.goto(`${BASE}/#/admin/verifikasi`, { waitUntil: 'domcontentloaded' }).catch(() => {})
  await page.reload({ waitUntil: 'networkidle' }).catch(() => {})
  await page.waitForTimeout(4000)
  console.log('panel upgrade admin:', await page.locator('text=Setujui Upgrade').count())
  await page.evaluate(() => {
    const els = [...document.querySelectorAll('*')].filter((e) => e.textContent?.includes('Sisa ditransfer'))
    els[els.length - 1]?.scrollIntoView({ block: 'center' })
  })
  await page.waitForTimeout(600)
  await page.screenshot({ path: `${OUT}/04-admin-verifikasi-upgrade.png` })
  // Setujui -> kartu keputusan + tombol WA.
  await page.locator('button', { hasText: 'Setujui Upgrade' }).click()
  await page.waitForTimeout(1500)
  console.log('tombol WA kabari:', await page.locator('text=WA Kabari Peserta').count())
  await page.screenshot({ path: `${OUT}/05-admin-upgrade-disetujui-wa.png` })
  await browser.close()
  server.kill()
  console.log('screenshot selesai')
})().catch((e) => { console.error(e); server.kill(); process.exit(1) })
