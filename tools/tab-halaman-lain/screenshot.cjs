const { chromium } = require('/home/hatch/workspace/laksha-test/node_modules/playwright')
const OUT = '/home/hatch/workspace/lt2/tools/tab-halaman-lain'
const BASE = 'http://127.0.0.1:5199'
;(async () => {
  const browser = await chromium.launch()
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, hasTouch: true })
  const page = await ctx.newPage()
  page.on('pageerror', (e) => console.log('PAGEERROR', e.message))
  await page.goto(`${BASE}/#/login`, { waitUntil: 'networkidle' })
  await page.waitForTimeout(1000)
  const inputs = page.locator('input')
  if (await inputs.count() >= 4) {
    await inputs.nth(0).fill('Owner Uji'); await inputs.nth(1).fill('owner@uji.local')
    await inputs.nth(2).fill('uji12345'); await inputs.nth(3).fill('uji12345')
    await page.locator('button', { hasText: 'Atur password' }).first().click()
    await page.waitForTimeout(1500)
  }
  await page.goto(`${BASE}/#/owner/laporan-uji`, { waitUntil: 'networkidle' })
  await page.waitForTimeout(1200)
  await page.locator('button', { hasText: 'Buat Event TEST' }).first().click()
  await page.waitForTimeout(1500)
  const seedBtn = page.locator('button', { hasText: 'Isi Data Uji' }).first()
  if (await seedBtn.count()) { await seedBtn.click(); await page.waitForTimeout(2000) }
  const shots = [
    ['/owner/konten', 'Tab Testimoni', '01-konten.png'],
    ['/owner/akun', 'Tab Keamanan', '02-akun.png'],
    ['/owner/keuangan', 'Tab Biaya', '03-keuangan.png'],
    ['/owner/paket', 'Tab Promo', '04-paket.png'],
    ['/admin/pengiriman', 'Tab Label', '05-pengiriman.png'],
  ]
  for (const [route, tab, file] of shots) {
    await page.goto(`${BASE}/#${route}`, { waitUntil: 'networkidle' })
    await page.waitForTimeout(1300)
    const b = page.locator(`button[aria-label="${tab}"]`)
    console.log(route, tab, await b.count())
    if (await b.count()) { await b.first().click(); await page.waitForTimeout(700) }
    await page.evaluate(() => { document.querySelector('main')?.scrollTo(0,0); window.scrollTo(0,0) })
    await page.waitForTimeout(400)
    await page.screenshot({ path: `${OUT}/${file}` })
  }
  await browser.close()
})()
