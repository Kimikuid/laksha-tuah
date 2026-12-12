// Screenshot progres hapus event dengan GAS palsu (route intercept):
// preview kaya + langkah bertahap lambat, supaya bar progres terlihat.
const { chromium } = require('/home/hatch/workspace/laksha-test/node_modules/playwright')
const { spawn } = require('node:child_process')
const OUT = '/home/hatch/workspace/lt2/tools/hapus-event'
const BASE = 'http://127.0.0.1:8901'
const server = spawn('python3', ['-m', 'http.server', '8901', '--directory', '/tmp/laksha-dist-mock'], { stdio: 'ignore' })
;(async () => {
  await new Promise((r) => setTimeout(r, 1000))
  const browser = await chromium.launch()
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, hasTouch: true })
  const page = await ctx.newPage()
  page.on('pageerror', (e) => console.log('PAGEERROR', e.message))
  let stepCount = 0
  await page.route('**/gas-mock', async (route) => {
    const body = JSON.parse(route.request().postData() || '{}')
    const json = (obj) => route.fulfill({ contentType: 'application/json', body: JSON.stringify(obj) })
    if (body.action === 'getAuthStatus') return json({ ok: true, ownerExists: true, googleClientId: '' })
    if (body.action === 'staffLogin') {
      return json({ ok: true, session: 'mock-session', expiresAt: new Date(Date.now() + 86400000).toISOString(),
        user: { id: 'usr-owner', name: 'Owner Uji', email: 'owner@uji.local', role: 'OWNER', active: true, isPrimaryOwner: true } })
    }
    if (body.action === 'deleteEventPreview') {
      return json({ ok: true, eventId: body.eventId, eventNumber: 1, title: 'Event Ke-1 — TEST Uji Live (dummy)', status: 'ANNOUNCED',
        confirmPhrase: 'HAPUS EVENT 1',
        counts: { registrations: 100, photos: 312, winners: 8, coupons: 1, promos: 1, topics: 100, sharedMessages: 104, summaryTopic: 1, skippedNoMessageId: 2 },
        paidRegistrations: 100, dataRows: 640, telegramWork: 205, jobInProgress: false })
    }
    if (body.action === 'deleteEventStep') {
      stepCount++
      await new Promise((r) => setTimeout(r, 2500))
      if (stepCount < 3) {
        return json({ ok: true, done: false, phase: 'telegram', eventId: body.eventId,
          remaining: 845 - stepCount * 40, telegramRemaining: 205 - stepCount * 40, dataRowsRemaining: 640,
          topicsDeleted: stepCount * 18, messagesDeleted: stepCount * 22, dataRowsDeleted: 0,
          failures: 0, failuresThisStep: 0, rateLimited: false, skippedNoMessageId: 2, lastError: '',
          message: `Membersihkan penyimpanan Telegram… sisa ${205 - stepCount * 40} pekerjaan.` })
      }
      return json({ ok: true, done: true, phase: 'done', eventId: body.eventId, remaining: 0,
        telegramRemaining: 0, dataRowsRemaining: 0, topicsDeleted: 101, messagesDeleted: 104, dataRowsDeleted: 640,
        failures: 0, failuresThisStep: 0, rateLimited: false, skippedNoMessageId: 2, lastError: '',
        message: 'Event Ke-1 beserta data dan penyimpanan Telegram-nya sudah dihapus. 2 foto lama tanpa ID pesan tidak bisa dihapus otomatis — hapus manual di Telegram bila masih ada.' })
    }
    // bootstrap dll: bentuk tidak dikenal -> hidrasi gagal, state seed lokal tetap dipakai.
    return json({ ok: false, error: 'mock: aksi tidak dimock' })
  })
  await page.goto(`${BASE}/#/login`, { waitUntil: 'networkidle' }).catch(() => {})
  await page.waitForTimeout(1200)
  const inputs = page.locator('input')
  console.log('input login:', await inputs.count())
  await inputs.nth(0).fill('owner@uji.local')
  await inputs.nth(1).fill('uji12345')
  await page.locator('button', { hasText: /Masuk|Login/ }).first().click()
  await page.waitForTimeout(2000)
  await page.goto(`${BASE}/#/owner/event`, { waitUntil: 'networkidle' }).catch(() => {})
  await page.waitForTimeout(1500)
  console.log('tombol Hapus Event:', await page.locator('button', { hasText: 'Hapus Event' }).count())
  await page.locator('button', { hasText: 'Hapus Event' }).first().click()
  await page.waitForTimeout(1200)
  console.log('ringkasan 100 pendaftar:', await page.locator('text=100 pendaftar').count())
  await page.screenshot({ path: `${OUT}/01-dialog-hapus-event.png` })
  await page.locator('input[placeholder^="HAPUS EVENT"]').first().fill('HAPUS EVENT 1')
  await page.waitForTimeout(400)
  await page.locator('button', { hasText: 'Hapus Event + Telegram' }).click()
  await page.waitForTimeout(4200)
  console.log('progres terlihat:', await page.locator('text=Membersihkan Telegram').count())
  await page.screenshot({ path: `${OUT}/02-progres-telegram.png` })
  await page.waitForTimeout(6000)
  console.log('selesai:', await page.locator('text=sudah dihapus').count())
  await page.screenshot({ path: `${OUT}/03-sesudah-hapus.png` })
  await browser.close()
  server.kill()
})()
