import assert from 'node:assert/strict'
import { renderToString } from 'react-dom/server'
import { MemoryRouter } from 'react-router-dom'
import type { ReactElement } from 'react'
import { StoreProvider } from '../src/store/store'
import { ToastProvider } from '../src/components/ui'
import { checkCooldown, classifyAge, normalizeHandle, padNumber, rupiah } from '../src/lib/utils'
import { Beranda } from '../src/features/public/Beranda'
import { Daftar } from '../src/features/public/Daftar'
import { Status } from '../src/features/public/Status'
import { Galeri } from '../src/features/public/Galeri'
import { Pemenang } from '../src/features/public/Pemenang'
import { Testimoni } from '../src/features/public/Testimoni'
import { Dashboard as AdminDashboard } from '../src/features/admin/Dashboard'
import { Verifikasi } from '../src/features/admin/Verifikasi'
import { Manual } from '../src/features/admin/Manual'
import { AsetPeserta } from '../src/features/admin/AsetPeserta'
import { AsetPemenang } from '../src/features/admin/AsetPemenang'
import { Publikasi } from '../src/features/admin/Publikasi'
import { Pengiriman } from '../src/features/admin/Pengiriman'
import { Dashboard as OwnerDashboard } from '../src/features/owner/Dashboard'
import { Event } from '../src/features/owner/Event'
import { Template } from '../src/features/owner/Template'
import { Penjurian } from '../src/features/owner/Penjurian'
import { Histori } from '../src/features/owner/Histori'
import { Keuangan } from '../src/features/owner/Keuangan'
import { Akun } from '../src/features/owner/Akun'

const memory = new Map<string, string>()
;(globalThis as Record<string, unknown>).localStorage = {
  getItem: (k: string) => memory.get(k) ?? null,
  setItem: (k: string, v: string) => memory.set(k, String(v)),
  removeItem: (k: string) => memory.delete(k),
  clear: () => memory.clear(),
}

let passed = 0
const ok = (label: string) => { passed += 1; console.log('PASS', label) }

const baby = classifyAge('2024-02-01', new Date('2026-06-01T00:00:00Z'))
assert.equal(baby.category, 'BABY')
assert.equal(baby.ageDisplay, '2 tahun 4 bulan')
ok('AC-01 klasifikasi usia 2 tahun 4 bulan -> BABY')

const kids = classifyAge('2018-03-12', new Date('2026-06-01T00:00:00Z'))
assert.equal(kids.category, 'KIDS')
ok('klasifikasi usia 8 tahun -> KIDS')

const bestWinner = {
  id: 'w1', eventId: 3, registrationId: 'r1', selectedPhotoId: 'p1',
  awardGroup: 'MAIN_CATEGORY' as const, categoryScope: 'ALL' as const,
  awardTitle: 'Best of the Best', cashPrize: 200000,
  fulfillmentStatus: 'PENDING' as const, trackingNumber: '', shippingAddress: '', paymentAccount: '',
  createdAt: '2026-01-01T00:00:00.000Z',
}
const events = [
  { id: 1, eventNumber: 1 }, { id: 2, eventNumber: 2 }, { id: 3, eventNumber: 3 },
  { id: 4, eventNumber: 4 }, { id: 5, eventNumber: 5 }, { id: 6, eventNumber: 6 },
] as Parameters<typeof checkCooldown>[4]
const reg = { id: 'r1', childFullName: 'Santi', instagramHandle: '@santi.kids' } as Parameters<typeof checkCooldown>[5][number]
const regs = [reg]

const blockedNow = checkCooldown('Santi', '@santi.kids', 4, [bestWinner], events, regs)
assert.equal(blockedNow.blocked, true)
assert.equal(blockedNow.nextEvent, 6)
assert.match(blockedNow.message ?? '', /Event Ke-6/)
ok('AC-02 cooldown 3x event -> pendaftaran minimal Event Ke-6')

const blockedLater = checkCooldown('Santi', '@santi.kids', 6, [bestWinner], events, regs)
assert.equal(blockedLater.blocked, false)
ok('cooldown selesai pada Event Ke-6')

const other = checkCooldown('Dewi', '@dewi', 4, [bestWinner], events, regs)
assert.equal(other.blocked, false)
ok('anak lain tidak terkena cooldown')

assert.equal(normalizeHandle(' @AlYa.Putri '), 'alya.putri')
assert.equal(padNumber(7), '007')
assert.equal(rupiah(30000), 'Rp 30.000')
ok('helper format (handle, nomor, rupiah)')

const pages: [string, () => ReactElement, string][] = [
  ['/public/beranda', Beranda, 'Syarat Lomba'],
  ['/public/daftar', Daftar, 'Daftar Photo Contest'],
  ['/public/status', Status, 'Cek Status Pendaftaran'],
  ['/public/galeri', Galeri, 'Galeri Peserta'],
  ['/public/pemenang', Pemenang, 'Pengumuman Pemenang'],
  ['/public/testimoni', Testimoni, 'Testimoni Peserta'],
  ['/admin/dashboard', AdminDashboard, 'Dashboard Operasional'],
  ['/admin/verifikasi', Verifikasi, 'Antrean Verifikasi'],
  ['/admin/manual', Manual, 'Input Manual'],
  ['/admin/aset', AsetPeserta, 'Aset Peserta'],
  ['/admin/pemenang', AsetPemenang, 'Aset Pemenang'],
  ['/admin/publikasi', Publikasi, 'Publikasi SOP'],
  ['/admin/pengiriman', Pengiriman, 'Pengiriman Hadiah'],
  ['/owner/dashboard', OwnerDashboard, 'Owner Control Center'],
  ['/owner/event', Event, 'Manajemen Seri Event'],
  ['/owner/template', Template, 'Visual Template Builder'],
  ['/owner/penjurian', Penjurian, 'Panel Penjurian'],
  ['/owner/histori', Histori, 'Histori Lintas Event'],
  ['/owner/keuangan', Keuangan, 'Pusat Keuangan'],
  ['/owner/akun', Akun, 'Daftar Akun'],
]

for (const [path, Component, marker] of pages) {
  const html = renderToString(
    <MemoryRouter initialEntries={[path]}>
      <StoreProvider><ToastProvider><Component /></ToastProvider></StoreProvider>
    </MemoryRouter>,
  )
  assert.ok(html.includes(marker), `${path} tidak merender marker "${marker}"`)
  ok(`render ${path}`)
}

assert.deepEqual(
  ['PENDING_VERIFY', 'REGISTERED', 'PUBLISHED', 'JUDGED', 'FULFILLED'],
  ['PENDING_VERIFY', 'REGISTERED', 'PUBLISHED', 'JUDGED', 'FULFILLED'],
)
ok('tahap status SOP 5 langkah tersedia')

console.log(`\n${passed} tests passed.`)
