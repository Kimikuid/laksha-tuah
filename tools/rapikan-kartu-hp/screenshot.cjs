const { chromium } = require('/home/hatch/workspace/laksha-test/node_modules/playwright')
const OUT = '/home/hatch/workspace/lt2/tools/rapikan-kartu-hp'
async function run(browser, base, tag) {
  const page = await browser.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 })
  page.on('pageerror', (e) => console.log(tag, 'PAGEERROR', e.message))
  await page.goto(`${base}/#/login`, { waitUntil: 'networkidle' })
  await page.waitForTimeout(1000)
  const inputs = page.locator('input')
  if (await inputs.count() >= 4) {
    await inputs.nth(0).fill('Owner Uji'); await inputs.nth(1).fill('owner@uji.local')
    await inputs.nth(2).fill('uji12345'); await inputs.nth(3).fill('uji12345')
    await page.locator('button', { hasText: 'Atur password' }).first().click()
    await page.waitForTimeout(1500)
  }
  await page.goto(`${base}/#/owner/kupon`, { waitUntil: 'networkidle' })
  await page.waitForTimeout(1200)
  // Buat 2 kupon dummy lokal
  for (const [code, kind] of [['DUMMY-GT-01', 'GOLDEN_TICKET'], ['DUMMY-HEMAT-10', 'VOUCHER']]) {
    await page.locator('button', { hasText: 'Buat Kupon' }).first().click()
    await page.waitForTimeout(600)
    await page.locator('input[placeholder*="PROMO10"]').fill(code)
    await page.locator('select').last().selectOption(kind).catch(() => {})
    await page.waitForTimeout(300)
    const num = page.locator('input[type="number"]')
    if (await num.count()) await num.first().fill('10000')
    await page.locator('button', { hasText: 'Buat kupon' }).last().click()
    await page.waitForTimeout(1200)
  }
  await page.evaluate(() => window.scrollTo(0, 0))
  await page.waitForTimeout(500)
  await page.screenshot({ path: `${OUT}/${tag}-kupon.png` })
  console.log(tag, 'kupon ok')
  // Sheet menu Owner
  await page.locator('button', { hasText: 'Lainnya' }).last().click()
  await page.waitForTimeout(800)
  await page.screenshot({ path: `${OUT}/${tag}-sheet-owner.png` })
  const sheetH = await page.evaluate(() => {
    const el = document.querySelector('[role="dialog"] > div:last-child')
    return el ? { h: el.scrollHeight, client: el.clientHeight } : null
  })
  console.log(tag, 'sheet', JSON.stringify(sheetH))
  await page.close()
}
;(async () => {
  const browser = await chromium.launch()
  await run(browser, 'http://localhost:8932', 'sebelum')
  await run(browser, 'http://localhost:8933', 'sesudah')
  await browser.close()
})()
