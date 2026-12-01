import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { readPsd } from 'ag-psd'
import { renderToString } from 'react-dom/server'
import { MemoryRouter } from 'react-router-dom'
import type { ReactElement } from 'react'
import TestRenderer, { act } from 'react-test-renderer'
import { StoreProvider, useStore } from '../src/store/store'
import { ToastProvider } from '../src/components/ui'
import { Layout } from '../src/components/Layout'
import { createSeedState } from '../src/data/seed'
import {
  MAIN_AWARDS, REQUIREMENTS, CRITERIA, uid, rupiah, formatDate, ageInMonths,
  classifyAge, normalizeHandle, getEvent, getTemplate, nextParticipantNumber,
  checkCooldown, padNumber, downloadDataUrl, couponDiscount, isApprovedStatus,
  migrateRegistrationStatus, sortByPopularity, totalEngagement, REGISTRATION_STAGES,
  SOP_STATUS_LABELS, OFFICIAL_WA, OFFICIAL_IG,
} from '../src/lib/utils'
import { buildParticipantCaption, getCaptionCatalog, getSopPosters } from '../src/lib/publication'
import { renderTemplate, renderGrid20, downloadZip, generateTemplateGuide, withDpi } from '../src/lib/canvasEngine'
import { saveArtwork, resolveArtwork } from '../src/lib/assetStore'
import { buildFinance } from '../src/lib/finance'
import { buildRows } from '../src/lib/assetGenerator'
import { downloadCertificate } from '../src/lib/certificate'
import type { Winner } from '../src/types'
import { Beranda } from '../src/features/public/Beranda'
import { Daftar, STEPS, PAYMENT_METHODS } from '../src/features/public/Daftar'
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
let failed = 0
const asyncTests: { label: string; fn: () => Promise<void> }[] = []
const ok = (label: string) => { passed += 1; console.log('PASS', label) }
const fail = (label: string, err: unknown) => {
  failed += 1
  console.error('FAIL', label, err instanceof Error ? err.message : err)
}
const test = (label: string, fn: () => void | Promise<void>) => {
  if (fn.constructor.name === 'AsyncFunction') {
    asyncTests.push({ label, fn: fn as () => Promise<void> })
    return
  }
  try { fn(); ok(label) } catch (e) { fail(label, e) }
}

const originalError = console.error
console.error = (...args: unknown[]) => {
  if (typeof args[0] === 'string' && args[0].includes('useLayoutEffect does nothing on the server')) return
  originalError(...args)
}

console.log('\n=== 1. UTILITAS ===')

test('uid menghasilkan id unik dengan prefix', () => {
  const a = uid('tst'), b = uid('tst')
  assert.match(a, /^tst_/)
  assert.notEqual(a, b)
})

test('rupiah memformat angka locale id-ID', () => {
  assert.equal(rupiah(0), 'Rp 0')
  assert.equal(rupiah(30000), 'Rp 30.000')
  assert.equal(rupiah(1234567), 'Rp 1.234.567')
  assert.equal(rupiah(1999.6), 'Rp 2.000')
})

test('formatDate menangani tanggal valid dan invalid', () => {
  assert.match(formatDate('2026-06-01T00:00:00Z'), /1 Jun 2026/)
  assert.equal(formatDate('bukan-tanggal'), 'bukan-tanggal')
  assert.match(formatDate('2026-06-01T07:30:00Z', true), /1 Jun 2026, \d{2}[.:]\d{2}/)
})

test('ageInMonths menghitung selisih kalender dan membatasi negatif', () => {
  const ref = new Date('2026-06-01T00:00:00Z')
  assert.equal(ageInMonths('2024-02-01', ref), 28)
  assert.equal(ageInMonths('2024-02-02', ref), 27)
  assert.equal(ageInMonths('2027-01-01', ref), 0)
  assert.equal(ageInMonths('invalid', ref), 0)
})

test('classifyAge batas 30 bulan = BABY, 31 bulan = KIDS', () => {
  const ref = new Date('2026-06-01T00:00:00Z')
  assert.deepEqual(classifyAge('2023-12-01', ref), { category: 'BABY', ageDisplay: '2 tahun 6 bulan', eligible: true })
  assert.deepEqual(classifyAge('2023-11-01', ref), { category: 'KIDS', ageDisplay: '2 tahun 7 bulan', eligible: true })
  assert.deepEqual(classifyAge('2026-01-01', ref), { category: 'BABY', ageDisplay: '5 bulan', eligible: true })
})

test('classifyAge menandai usia >13 tahun tidak eligible', () => {
  const ref = new Date('2026-06-01T00:00:00Z')
  assert.deepEqual(classifyAge('2013-06-01', ref), { category: 'KIDS', ageDisplay: '13 tahun', eligible: true })
  assert.deepEqual(classifyAge('2012-05-01', ref), { category: 'KIDS', ageDisplay: '14 tahun 1 bulan', eligible: false })
})

test('normalizeHandle membersihkan @, spasi, dan huruf besar', () => {
  assert.equal(normalizeHandle(' @AlYa.Putri '), 'alya.putri')
  assert.equal(normalizeHandle('cintaaulia'), 'cintaaulia')
  assert.equal(normalizeHandle(''), '')
})

test('padNumber mengisi nol sesuai panjang', () => {
  assert.equal(padNumber(7), '007')
  assert.equal(padNumber(7, 2), '07')
  assert.equal(padNumber(1234), '1234')
})

test('getEvent dan getTemplate menemukan data yang benar', () => {
  const events = createSeedState().events
  assert.equal(getEvent(events, 3)?.eventNumber, 3)
  assert.equal(getEvent(events, 99), undefined)
  assert.equal(getTemplate(getEvent(events, 3), 'E_CERTIFICATE')?.canvasWidth, 2480)
  assert.equal(getTemplate(undefined, 'E_CERTIFICATE'), undefined)
})

test('nextParticipantNumber menghitung max+1 per event', () => {
  const regs = createSeedState().registrations
  assert.equal(nextParticipantNumber(regs, 3), 4)
  assert.equal(nextParticipantNumber(regs, 2), 9)
  assert.equal(nextParticipantNumber(regs, 99), 1)
})

const seed = createSeedState()
const bestWinner = seed.winners[0]
const events = seed.events
const regs = seed.registrations

test('checkCooldown memblokir pendaftaran kembali sebelum Event Ke-6', () => {
  const result = checkCooldown('Alya Putri', '@alya.putri', 4, [bestWinner], events, regs)
  assert.equal(result.blocked, true)
  assert.equal(result.winEvent, 2)
  assert.equal(result.nextEvent, 5)
  assert.match(result.message ?? '', /jeda 3x event/)
})

test('checkCooldown memperbolehkan pendaftaran setelah jeda', () => {
  assert.equal(checkCooldown('Alya Putri', '@alya.putri', 5, [bestWinner], events, regs).blocked, false)
})

test('checkCooldown mencocokkan nama tanpa memperhatikan huruf besar/spasi', () => {
  assert.equal(checkCooldown('  ALYA PUTRI ', '@lain', 4, [bestWinner], events, regs).blocked, true)
})

test('checkCooldown tidak memblokir peserta lain', () => {
  assert.equal(checkCooldown('Dewi', '@dewi', 4, [bestWinner], events, regs).blocked, false)
})

test('checkCooldown mengabaikan pemenang selain Best of the Best', () => {
  const juaraUmum = seed.winners[1]
  assert.equal(checkCooldown('Bima Pratama', '@bima.pratama', 3, [juaraUmum], events, regs).blocked, false)
})

test('konstanta MAIN_AWARDS, REQUIREMENTS, dan CRITERIA lengkap', () => {
  assert.equal(MAIN_AWARDS.length, 5)
  assert.deepEqual(MAIN_AWARDS.map((a) => a.cash), [200000, 100000, 75000, 50000, 0])
  assert.deepEqual(MAIN_AWARDS.map((a) => a.trophy), ['4_LEGS', '2_LEGS', undefined, undefined, '1_LEG'])
  assert.equal(REQUIREMENTS.length, 7)
  assert.equal(CRITERIA.length, 12)
  assert.match(REQUIREMENTS[0], /koleksi foto lama/)
  assert.match(REQUIREMENTS[3], /sudah pernah memenangkan gelar/)
  assert.match(REQUIREMENTS[6], /jeda 3x event/)
  assert.match(CRITERIA[3], /tidak boleh terpotong/)
  assert.match(CRITERIA[4], /kolase, stiker, tulisan/)
  assert.match(CRITERIA[10], /kecerdasan buatan \(AI\)/)
  assert.match(CRITERIA[11], /studio sangat diperbolehkan/)
  assert.deepEqual(REGISTRATION_STAGES.map((s) => s.id), ['PENDING_VERIFY', 'REGISTERED', 'PUBLISHED', 'JUDGED', 'FULFILLED'])
  assert.equal(SOP_STATUS_LABELS.REGISTERED, 'Terdaftar')
  assert.equal(SOP_STATUS_LABELS.PUBLISHED, 'Sudah Diposting')
  assert.equal(OFFICIAL_WA, '085113742889')
  assert.equal(OFFICIAL_IG, '@lakshaphotocontest')
})

console.log('\n=== 2. INTEGRITAS DATA SEED ===')

test('seed memiliki 4 event dengan status dan 8 template tiap event', () => {
  const s = createSeedState()
  assert.deepEqual(s.events.map((e) => e.status), ['ARCHIVED', 'ANNOUNCED', 'OPEN', 'DRAFT'])
  for (const e of s.events) {
    assert.equal(e.templates.length, 8)
    assert.equal(e.packages.length, 5)
  }
})

test('dimensi template sesuai spesifikasi (1080x1350, 2480x3508, stiker)', () => {
  const templates = createSeedState().events[2].templates
  const dim = (t: string) => templates.find((x) => x.templateType === t)!
  assert.equal(dim('PARTICIPANT_FRAME').canvasWidth, 1080)
  assert.equal(dim('PARTICIPANT_FRAME').canvasHeight, 1350)
  assert.equal(dim('E_CERTIFICATE').canvasWidth, 2480)
  assert.equal(dim('TROPHY_STICKER_4_LEGS').canvasWidth, 3600)
  assert.equal(dim('TROPHY_STICKER_4_LEGS').canvasHeight, 1200)
})

test('seed berisi kupon aktif dan harga paket sesuai PRD', () => {
  const s = createSeedState()
  assert.equal(s.coupons.length, 2)
  assert.equal(s.coupons[0].discountValue, 30000)
  assert.equal(s.coupons[1].discountValue, 10000)
  const pkg = s.events[2].packages
  assert.deepEqual(pkg.map((p) => p.price), [20000, 30000, 50000, 100000, 185000])
  assert.deepEqual(pkg.map((p) => p.photoQuota), [1, 3, 6, 10, 10])
})

test('logika diskon kupon: Golden Ticket menutup REG_3 penuh, voucher memotong 10rb', () => {
  const s = createSeedState()
  const price = (code: string) => s.events[2].packages.find((p) => p.packageCode === code)!.price
  const pkg = (code: string) => s.events[2].packages.find((p) => p.packageCode === code)!
  const total = (coupon: typeof s.coupons[number], code: string) => Math.max(0, price(code) - couponDiscount(coupon, pkg(code)))
  assert.equal(total(s.coupons[0], 'REG_3'), 0)
  assert.equal(total(s.coupons[1], 'REG_3'), 20000)
  assert.equal(total(s.coupons[0], 'REG_6'), 50000)
  assert.equal(total(s.coupons[0], 'REG_1'), 20000)
  assert.equal(total(s.coupons[1], 'REG_6'), 40000)
  assert.equal(couponDiscount(null, pkg('REG_3')), 0)
})

console.log('\n=== 3. STORE / STATEFUL ACTIONS ===')

let store: ReturnType<typeof useStore>
let storeRenderer: any
const TR: any = (TestRenderer as any).default ?? TestRenderer
act(() => {
  storeRenderer = TR.create(
    <StoreProvider>
      <Capture />
    </StoreProvider>,
  )
})

function Capture() {
  store = useStore()
  return null
}

const reset = () => act(() => store.resetData())

test('state awal: PUBLIC, 4 event, 7 pendaftar, 2 pemenang, 2 kupon, 2 akun', () => {
  reset()
  const s = store.state
  assert.equal(s.currentRole, 'PUBLIC')
  assert.equal(s.events.length, 4)
  assert.equal(s.registrations.length, 7)
  assert.equal(s.winners.length, 2)
  assert.equal(s.coupons.length, 2)
  assert.equal(s.users.length, 2)
  assert.deepEqual(s.auditLog, [])
})

test('finance: omzet bersih dan hadiah konsisten dengan pendaftar disetujui', () => {
  const s = createSeedState()
  const f = buildFinance(s, 2)
  assert.equal(f.approved.length + f.pending.length + s.registrations.filter((r) => r.status === 'REJECTED' && r.eventId === 2).length, s.registrations.filter((r) => r.eventId === 2).length)
  assert.equal(f.net, f.approved.reduce((sum, r) => sum + r.finalAmount, 0))
  assert.equal(f.prizes, s.winners.filter((w) => w.eventId === 2).reduce((sum, w) => sum + w.cashPrize, 0))
  assert.equal(f.redeemed, f.coupons.filter((c) => c.status === 'REDEEMED').length)
})

test('finance: tren bulanan, rata-rata, dan split paket tersedia', () => {
  const f = buildFinance(createSeedState(), 3)
  assert.ok(f.monthly.length > 0)
  assert.equal(f.monthly.reduce((sum, m) => sum + m.income, 0), f.net)
  assert.ok(f.avgOrder > 0)
  assert.equal(f.antiZonk.count + f.regular.count, f.approved.length)
  assert.ok(f.byPayment.every((p) => p.share >= 0 && p.share <= 100))
  assert.ok(f.byPackage.every((p) => p.gross >= p.total))
})

test('audit log mencatat aksi nyata', () => {
  reset()
  act(() => store.approveRegistration(store.state.registrations.find((r) => r.status === 'PENDING_VERIFY')!.id))
  assert.equal(store.state.auditLog.length, 1)
  assert.equal(store.state.auditLog[0].action, 'Pendaftar disetujui')
})

test('login OWNER/ADMIN dan logout mengubah peran serta currentUser', () => {
  reset()
  act(() => store.login('OWNER'))
  assert.equal(store.state.currentRole, 'OWNER')
  assert.equal(store.state.currentUser?.role, 'OWNER')
  act(() => store.login('ADMIN'))
  assert.equal(store.state.currentUser?.role, 'ADMIN')
  act(() => store.logout())
  assert.equal(store.state.currentRole, 'PUBLIC')
  assert.equal(store.state.currentUser, null)
  act(() => store.setRole('OWNER'))
  assert.equal(store.state.currentRole, 'OWNER')
})

test('claimCoupon menerima kode kupon aktif', () => {
  reset()
  const result = store.claimCoupon('LT2-GT-0842')
  assert.equal(result.ok, true)
  assert.equal(result.coupon?.couponType, 'FREE_3_PHOTO')
  assert.match(result.message, /valid/)
})

test('claimCoupon menerima akun IG pemilik kupon (case-insensitive)', () => {
  reset()
  assert.equal(store.claimCoupon(' @ALSYA.PUTRI ').ok, true)
  assert.equal(store.claimCoupon('@bimapr').ok, true)
})

test('claimCoupon menolak kupon tidak ditemukan', () => {
  reset()
  const result = store.claimCoupon('TIDAK-ADA')
  assert.equal(result.ok, false)
  assert.match(result.message, /tidak ditemukan/)
})

test('addRegistration mengunci kupon yang diklaim', () => {
  reset()
  const coupon = store.state.coupons[0]
  const reg = { ...store.state.registrations[0], id: 'reg_new', couponId: coupon.id, status: 'PENDING_VERIFY' as const, participantNumber: undefined }
  act(() => store.addRegistration(reg as any))
  assert.equal(store.state.registrations.length, 8)
  assert.equal(store.state.coupons.find((c) => c.id === coupon.id)?.status, 'LOCKED')
  assert.equal(store.state.coupons.find((c) => c.id === coupon.id)?.redeemedInRegistrationId, 'reg_new')
})

test('addRegistration menolak kupon yang sudah terpakai dan mengembalikan false', () => {
  reset()
  const coupon = store.state.coupons[0]
  const reg = { ...store.state.registrations[0], id: 'reg_pertama', couponId: coupon.id, status: 'PENDING_VERIFY' as const, participantNumber: undefined }
  act(() => store.addRegistration(reg as any))
  const count = store.state.registrations.length
  let ok = true
  act(() => { ok = store.addRegistration({ ...reg, id: 'reg_kedua' } as any) })
  assert.equal(ok, false)
  assert.equal(store.state.registrations.length, count)
})

test('setActiveEvent mengubah event yang dikelola', () => {
  reset()
  act(() => store.setActiveEvent(2))
  assert.equal(store.state.activeEventId, 2)
  act(() => store.setActiveEvent(999))
  assert.equal(store.state.activeEventId, 2)
})

test('approveRegistration memberi nomor peserta berikutnya dan menebus kupon', () => {
  reset()
  const coupon = store.state.coupons[0]
  const reg = { ...store.state.registrations[0], id: 'reg_new', eventId: 3, couponId: coupon.id, status: 'PENDING_VERIFY' as const, participantNumber: undefined }
  act(() => store.addRegistration(reg as any))
  act(() => store.approveRegistration('reg_new', 'usr_admin'))
  const approved = store.state.registrations.find((r) => r.id === 'reg_new')!
  assert.equal(approved.participantNumber, 4)
  assert.equal(approved.status, 'REGISTERED')
  assert.equal(approved.approvedBy, 'usr_admin')
  assert.ok(approved.approvedAt)
  assert.equal(store.state.coupons.find((c) => c.id === coupon.id)?.status, 'REDEEMED')
})

test('approveRegistration tidak mengubah nomor jika sudah memiliki nomor', () => {
  reset()
  act(() => store.approveRegistration(store.state.registrations[0].id))
  const reg = store.state.registrations.find((r) => r.id === store.state.registrations[0].id)!
  assert.equal(reg.participantNumber, 7)
})

test('beberapa approve berturut mendapat nomor unik berurutan', () => {
  reset()
  const pending = store.state.registrations.filter((r) => r.status === 'PENDING_VERIFY' && r.eventId === 3)
  pending.forEach((r, i) => {
    act(() => store.approveRegistration(r.id))
    assert.equal(store.state.registrations.find((x) => x.id === r.id)?.participantNumber, 4 + i)
  })
  assert.equal(new Set(store.state.registrations.filter((r) => r.eventId === 3 && r.participantNumber).map((r) => r.participantNumber)).size, 5)
})

test('rejectRegistration menyimpan alasan dan mengembalikan kupon ke ACTIVE', () => {
  reset()
  const coupon = store.state.coupons[1]
  const reg = { ...store.state.registrations[0], id: 'reg_rej', couponId: coupon.id, status: 'PENDING_VERIFY' as const }
  act(() => store.addRegistration(reg as any))
  act(() => store.rejectRegistration('reg_rej', 'Foto tidakoriginal'))
  const rejected = store.state.registrations.find((r) => r.id === 'reg_rej')!
  assert.equal(rejected.status, 'REJECTED')
  assert.equal(rejected.rejectionReason, 'Foto tidakoriginal')
  const updated = store.state.coupons.find((c) => c.id === coupon.id)!
  assert.equal(updated.status, 'ACTIVE')
  assert.equal(updated.redeemedInRegistrationId, undefined)
})

test('toggleShortlist dan markPosted memperbarui foto dan status posting', () => {
  reset()
  const target = store.state.registrations[0]
  const photoId = target.photos[0].id
  act(() => store.toggleShortlist(photoId))
  assert.equal(store.state.registrations[0].photos[0].isShortlisted, true)
  act(() => store.toggleShortlist(photoId))
  assert.equal(store.state.registrations[0].photos[0].isShortlisted, false)
  act(() => store.markPosted(target.id))
  assert.equal(store.state.registrations[0].isPostedToIg, true)
  // markPosted memajukan REGISTERED -> PUBLISHED, tapi tidak memundurkan tahap lain
  const cinta = store.state.registrations.find((r) => r.childFullName === 'Cinta Aulia')!
  assert.equal(cinta.status, 'REGISTERED')
  act(() => store.markPosted(cinta.id))
  assert.equal(store.state.registrations.find((r) => r.id === cinta.id)?.status, 'PUBLISHED')
  assert.equal(store.state.registrations.find((r) => r.id === cinta.id)?.isPostedToIg, true)
})

test('createEvent membuat event DRAFT dengan paket dan template default', () => {
  reset()
  act(() => store.createEvent(5, 'Bebas'))
  const created = store.state.events[store.state.events.length - 1]
  assert.equal(created.eventNumber, 5)
  assert.equal(created.status, 'DRAFT')
  assert.equal(created.packages.length, 5)
  assert.equal(created.templates.length, 8)
})

test('createEvent dengan duplicateFrom menyalin paket dan template dengan id unik', () => {
  reset()
  act(() => store.createEvent(5, 'Keluarga', 3))
  const source = store.state.events.find((e) => e.id === 3)!
  const created = store.state.events[store.state.events.length - 1]
  assert.equal(created.packages.length, source.packages.length)
  assert.equal(created.templates.length, source.templates.length)
  assert.notEqual(created.templates[0].id, source.templates[0].id)
  assert.equal(created.templates[0].eventId, created.id)
  assert.equal(created.packages[0].eventId, created.id)
})

test('setEventStatus dan saveEvent mengubah event yang dituju saja', () => {
  reset()
  act(() => store.setEventStatus(4, 'OPEN'))
  assert.equal(store.state.events.find((e) => e.id === 4)?.status, 'OPEN')
  assert.equal(store.state.events.find((e) => e.id === 3)?.status, 'OPEN')
  const changed = { ...store.state.events[3], theme: 'Tema Baru' }
  act(() => store.saveEvent(changed))
  assert.equal(store.state.events.find((e) => e.id === 4)?.theme, 'Tema Baru')
})

test('saveTemplate menambah dan memperbarui template berdasarkan templateType', () => {
  reset()
  const event = store.state.events.find((e) => e.id === 4)!
  const template = { ...event.templates[0], eventId: 4, layoutConfig: JSON.parse(JSON.stringify(event.templates[0].layoutConfig)) }
  const updatedText = template.layoutConfig.texts[0]
  updatedText.x = 42
  act(() => store.saveTemplate(template))
  assert.equal(store.state.events.find((e) => e.id === 4)!.templates.length, 8)
  assert.equal(store.state.events.find((e) => e.id === 4)!.templates[0].layoutConfig.texts[0].x, 42)
})

test('publishWinners membuat pemenang, kupon GT/VO, dan mengubah status event', () => {
  reset()
  const approved = store.state.registrations.filter((r) => r.eventId === 3 && isApprovedStatus(r.status))
  const selections = [
    { registrationId: approved[0].id, photoId: approved[0].photos[0].id, awardGroup: 'MAIN_CATEGORY' as const, awardTitle: 'Best of the Best', categoryScope: 'BABY' as const, cashPrize: 200000, trophyType: '4_LEGS' as const },
    { registrationId: approved[1].id, photoId: approved[1].photos[0].id, awardGroup: 'GOLDEN_TICKET' as const, awardTitle: 'Golden Ticket #1', categoryScope: 'ALL' as const, cashPrize: 0 },
    { registrationId: approved[2].id, photoId: approved[2].photos[0].id, awardGroup: 'VOUCHER_EXTRA' as const, awardTitle: 'Voucher 10rb #1', categoryScope: 'ALL' as const, cashPrize: 0 },
  ]
  act(() => store.publishWinners(3, selections))
  const s = store.state
  assert.equal(s.events.find((e) => e.id === 3)?.status, 'ANNOUNCED')
  assert.equal(s.winners.filter((w) => w.eventId === 3).length, 3)
  assert.equal(s.winners.find((w) => w.awardTitle === 'Best of the Best')?.cashPrize, 200000)
  const gt = s.coupons.find((c) => c.couponType === 'FREE_3_PHOTO' && c.issuedFromEventId === 3)!
  const vo = s.coupons.find((c) => c.couponType === 'VOUCHER_10K' && c.issuedFromEventId === 3)!
  assert.equal(gt.discountValue, 30000)
  assert.equal(vo.discountValue, 10000)
  assert.match(gt.couponCode, /^LT3-GT-\d+$/)
  assert.match(vo.couponCode, /^LT3-VO-\d+$/)
  assert.equal(gt.status, 'ACTIVE')
})

test('publishWinners membatasi maksimal 20 kupon GT/VO dan menduplikasi peserta', () => {
  reset()
  const s0 = store.state
  const approved = s0.registrations.filter((r) => r.eventId === 3 && isApprovedStatus(r.status))
  const selections = Array.from({ length: 25 }, (_, i) => ({
    registrationId: approved[i % approved.length].id,
    photoId: approved[i % approved.length].photos[0].id,
    awardGroup: 'GOLDEN_TICKET' as const,
    awardTitle: `Golden Ticket #${i + 1}`,
    categoryScope: 'ALL' as const,
    cashPrize: 0,
  }))
  act(() => store.publishWinners(3, selections))
  assert.equal(store.state.winners.filter((w) => w.eventId === 3).length, approved.length)
  assert.equal(store.state.coupons.filter((c) => c.issuedFromEventId === 3 && c.couponType === 'FREE_3_PHOTO').length, approved.length)
})

test('approveRegistration menyimpan jejak kupon yang ditebus', () => {
  reset()
  const coupon = store.state.coupons[0]
  const reg = { ...store.state.registrations[0], id: 'reg_trace', eventId: 3, couponId: coupon.id, status: 'PENDING_VERIFY' as const, participantNumber: undefined }
  act(() => store.addRegistration(reg as any))
  act(() => store.approveRegistration('reg_trace'))
  const updated = store.state.coupons.find((c) => c.id === coupon.id)!
  assert.equal(updated.status, 'REDEEMED')
  assert.equal(updated.redeemedInRegistrationId, 'reg_trace')
})

test('publishWinners mengganti pemenang lama event yang sama', () => {
  reset()
  const s0 = store.state
  const sel = [{
    registrationId: s0.registrations[0].id, photoId: s0.registrations[0].photos[0].id,
    awardGroup: 'MAIN_CATEGORY' as const, awardTitle: 'Juara Umum', categoryScope: 'ALL' as const, cashPrize: 100000,
  }]
  act(() => store.publishWinners(2, sel))
  assert.equal(store.state.winners.filter((w) => w.eventId === 2).length, 1)
  assert.equal(store.state.winners.length, 1)
})

test('updateWinner dan deleteWinner mengubah data pemenang', () => {
  reset()
  const id = store.state.winners[0].id
  act(() => store.updateWinner(id, { fulfillmentStatus: 'SHIPPED', trackingNumber: 'RESI-1' }))
  let winner = store.state.winners.find((w) => w.id === id)!
  assert.equal(winner.fulfillmentStatus, 'SHIPPED')
  assert.equal(winner.trackingNumber, 'RESI-1')
  act(() => store.deleteWinner(id))
  assert.equal(store.state.winners.some((w) => w.id === id), false)
})

test('addUser dan removeUser mengelola daftar akun', () => {
  reset()
  const user = { id: 'usr_test', name: 'Admin Baru', email: 'baru@laksha.id', role: 'ADMIN' as const, isActive: true }
  act(() => store.addUser(user))
  assert.equal(store.state.users.length, 3)
  act(() => store.removeUser('usr_test'))
  assert.equal(store.state.users.length, 2)
  assert.equal(store.state.users.some((u) => u.id === 'usr_test'), false)
})

test('state tersimpan ke localStorage', () => {
  reset()
  assert.ok(memory.has('laksha-tuah-studio-v1'))
  const raw = JSON.parse(memory.get('laksha-tuah-studio-v1')!)
  assert.equal(raw.events.length, 4)
})

act(() => storeRenderer.unmount())

console.log('\n=== 4. CANVAS ENGINE ===')

const graphics: any[] = []
const ctxStub: any = {
  canvas: null,
  fillStyle: '', strokeStyle: '', lineWidth: 0, font: '', textAlign: '', textBaseline: '',
  lineJoin: '', miterLimit: 0,
  beginPath() {}, closePath() {}, moveTo() {}, lineTo() {}, arc() { graphics.push('arc') },
  arcTo() { graphics.push('arcTo') }, rect() {}, clip() { graphics.push('clip') },
  fill() {}, stroke() {}, save() { graphics.push('save') }, restore() { graphics.push('restore') },
  fillRect() { graphics.push('fillRect') }, strokeRect() { graphics.push('strokeRect') },
  clearRect() {}, translate() {}, rotate() {}, scale() {}, setLineDash() {},
  drawImage() { graphics.push('drawImage') },
  fillText(v: string) { graphics.push(`text:${v}`) }, strokeText() {},
  measureText(v: string) { return { width: String(v).length * 10 } },
  createLinearGradient() { graphics.push('gradient'); return { addColorStop() {} } },
}
;(globalThis as any).document = {
  createElement(tag: string) {
    if (tag === 'canvas') {
      const canvas: any = { width: 0, height: 0, getContext: () => ctxStub, toDataURL: () => 'data:image/png;base64,AAAA' }
      ctxStub.canvas = canvas
      return canvas
    }
    return { style: {}, setAttribute() {}, click() { graphics.push('click') }, remove() {} }
  },
  body: { appendChild() {} },
}
;(globalThis as any).Image = class {
  onload: (() => void) | null = null
  onerror: (() => void) | null = null
  crossOrigin = ''
  width = 600
  height = 750
  set src(_value: string) { if (this.onload) this.onload() }
}

const templateOf = (type: string) => createSeedState().events[2].templates.find((t) => t.templateType === type)!

test('renderTemplate menghasilkan PNG dengan ukuran canvas sesuai template', async () => {
  const tpl = templateOf('PARTICIPANT_FRAME')
  graphics.length = 0
  const out = await renderTemplate({
    template: tpl,
    photoUrl: 'data:image/png;base64,AAAA',
    data: { nama_anak: 'Cinta Aulia', nomor_peserta: '#001', kategori: 'BABY', tema_event: 'Bebas' },
    previewScale: 0.5,
  })
  assert.equal(out, 'data:image/png;base64,AAAA')
  assert.equal((ctxStub.canvas as any).width, 540)
  assert.equal((ctxStub.canvas as any).height, 675)
  assert.ok(graphics.includes('drawImage'))
  assert.ok(graphics.includes('text:Cinta Aulia'))
  assert.ok(graphics.includes('text:#001'))
})

test('renderTemplate memotong bentuk ARCH dan RECT dengan benar', async () => {
  const photo = 'data:image/png;base64,AAAA'
  graphics.length = 0
  await renderTemplate({ template: templateOf('PARTICIPANT_FRAME'), photoUrl: photo, data: { nama_anak: 'Test' } })
  assert.ok(graphics.includes('arc'))
  graphics.length = 0
  await renderTemplate({ template: templateOf('GRID_20_GOLDEN_TICKET'), photoUrl: photo, data: {} })
  assert.ok(graphics.includes('arcTo'))
})

test('renderTemplate tahan terhadap gambar rusak dan overlay gagal', async () => {
  graphics.length = 0
  const tpl = { ...templateOf('WINNER_SINGLE_FRAME'), overlayImageUrl: 'data:image/png;base64,BROKEN' }
  const out = await renderTemplate({ template: tpl, photoUrl: 'data:image/png;base64,BROKEN', data: { nama_anak: 'Juara' } })
  assert.equal(out, 'data:image/png;base64,AAAA')
  assert.ok(graphics.includes('text:Juara'))
})

test('renderTemplate sertifikat memakai latar kertas (fillRect)', async () => {
  graphics.length = 0
  await renderTemplate({ template: templateOf('E_CERTIFICATE'), data: { nama_anak: 'Alya', predikat_juara: 'Best of the Best' } })
  assert.ok(graphics.includes('fillRect'))
  assert.ok(graphics.includes('text:Alya'))
})

test('renderGrid20 menggambar 20 sel dan label 01..20', async () => {
  graphics.length = 0
  const photos = Array.from({ length: 20 }, () => 'data:image/png;base64,AAAA')
  const out = await renderGrid20(templateOf('GRID_20_GOLDEN_TICKET'), photos, '20 GOLDEN TICKET', 'Bebas')
  assert.equal(out, 'data:image/png;base64,AAAA')
  assert.equal(graphics.filter((g) => g === 'drawImage').length, 20)
  for (let i = 1; i <= 20; i++) assert.ok(graphics.includes(`text:${String(i).padStart(2, '0')}`))
  assert.ok(graphics.includes('text:20 GOLDEN TICKET'))
  assert.ok(graphics.includes('text:Bebas'))
})

test('renderGrid20 menangani foto lebih sedikit dari 20', async () => {
  graphics.length = 0
  await renderGrid20(templateOf('GRID_20_VOUCHER'), ['data:image/png;base64,AAAA'], '20 JUARA TAMBAHAN', 'Keluarga')
  assert.equal(graphics.filter((g) => g === 'drawImage').length, 1)
  assert.ok(graphics.includes('text:20'))
})

test('renderTemplate tanpa previewScale memakai ukuran kanvas penuh', async () => {
  const tpl = templateOf('TROPHY_STICKER_4_LEGS')
  graphics.length = 0
  const out = await renderTemplate({ template: tpl, data: { nama_anak: 'Cetak' } })
  assert.equal(out, 'data:image/png;base64,AAAA')
  assert.equal((ctxStub.canvas as any).width, 3600)
  assert.equal((ctxStub.canvas as any).height, 1200)
})

test('customBackground melewati latar generik dan memakai desain Canva', async () => {
  const base = templateOf('PARTICIPANT_FRAME')
  graphics.length = 0
  await renderTemplate({ template: base, data: {} })
  assert.ok(graphics.includes('gradient'))
  graphics.length = 0
  await renderTemplate({
    template: { ...base, customBackground: true, overlayImageUrl: 'data:image/png;base64,AAAA' },
    photoUrl: 'data:image/png;base64,AAAA',
    data: {},
  })
  assert.equal(graphics.includes('gradient'), false)
  assert.ok(graphics.filter((g) => g === 'drawImage').length >= 2)
})

test('generateTemplateGuide menghasilkan panduan PNG dengan area foto dan token', () => {
  graphics.length = 0
  const out = generateTemplateGuide(templateOf('PARTICIPANT_FRAME'))
  assert.equal(out, 'data:image/png;base64,AAAA')
  assert.ok(graphics.includes('strokeRect'))
  assert.ok(graphics.includes('text:FOTO - ARCH'))
  assert.ok(graphics.includes('text:{{nama_anak}}'))
  graphics.length = 0
  generateTemplateGuide(templateOf('GRID_20_GOLDEN_TICKET'))
  for (let i = 1; i <= 20; i++) assert.ok(graphics.includes(`text:${String(i).padStart(2, '0')}`))
})

test('assetStore menyimpan dan mengembalikan desain saat IndexedDB tidak ada', async () => {
  const dataUrl = 'data:image/png;base64,AAAA'
  const key = await saveArtwork(new Blob(['x'], { type: 'image/png' }), dataUrl)
  assert.match(key, /^art_/)
  assert.equal(await resolveArtwork(key), dataUrl)
  assert.equal(await resolveArtwork(undefined), undefined)
})

test('withDpi menyisipkan metadata resolusi cetak ke PNG', () => {
  const png = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8DwHwAFAAH/q842iQAAAABJRU5ErkJggg=='
  const out = withDpi(png, 300)
  assert.ok(out.startsWith('data:image/png;base64,'))
  assert.notEqual(out, png)
  assert.equal(withDpi('data:image/png;base64,AAAA', 300), 'data:image/png;base64,AAAA')
})

test('downloadCertificate menghasilkan unduhan sertifikat cetak', async () => {
  const s = createSeedState()
  const reg = s.registrations.find((r) => r.status === 'REGISTERED')!
  graphics.length = 0
  const ok = await downloadCertificate(s, reg, 'Sertifikat Partisipasi')
  assert.equal(ok, true)
  assert.ok(graphics.includes('click'))
})

test('downloadDataUrl memicu klik anchor dengan nama file', () => {
  graphics.length = 0
  downloadDataUrl('data:image/png;base64,AAAA', 'frame-001.png')
  assert.ok(graphics.includes('click'))
})

test('downloadZip menghasilkan arsip ZIP dan memicu unduhan', async () => {
  ;(globalThis as any).URL.createObjectURL = () => 'blob:test'
  ;(globalThis as any).URL.revokeObjectURL = () => {}
  graphics.length = 0
  await downloadZip([{ name: 'frame-001.png', dataUrl: 'data:image/png;base64,AAAA' }], 'frames.zip')
  assert.ok(graphics.includes('click'))
})

console.log('\n=== 5. RENDER SEMUA HALAMAN ===')

const pages: [string, () => ReactElement, string[]][] = [
  ['/public/beranda', Beranda, ['Syarat Lomba']],
  ['/public/daftar', Daftar, ['Daftar Photo Contest', 'Pilih Paket', 'Lanjut']],
  ['/public/status', Status, ['Cek Status Pendaftaran', 'Contoh: 081234567890']],
  ['/public/galeri', Galeri, ['Galeri Peserta']],
  ['/public/pemenang', Pemenang, ['Pengumuman Pemenang']],
  ['/public/testimoni', Testimoni, ['Testimoni Peserta', 'Cerita bahagia keluarga Laksha Tuah']],
  ['/admin/dashboard', AdminDashboard, ['Dashboard Operasional']],
  ['/admin/verifikasi', Verifikasi, ['Antrean Verifikasi', 'Approve']],
  ['/admin/manual', Manual, ['Input Manual']],
  ['/admin/aset', AsetPeserta, ['Aset Peserta', 'Download ZIP']],
  ['/admin/pemenang', AsetPemenang, ['Aset Pemenang', 'Grid 20 Golden Ticket']],
  ['/admin/publikasi', Publikasi, ['Publikasi SOP', 'Katalog Caption']],
  ['/admin/pengiriman', Pengiriman, ['Pengiriman Hadiah']],
  ['/owner/dashboard', OwnerDashboard, ['Owner Control Center']],
  ['/owner/event', Event, ['Manajemen Seri Event', 'Event Baru']],
  ['/owner/template', Template, ['Visual Template Builder', 'Live Preview']],
  ['/owner/penjurian', Penjurian, ['Panel Penjurian', 'Publish Winners']],
  ['/owner/histori', Histori, ['Histori Lintas Event']],
  ['/owner/keuangan', Keuangan, ['Pusat Keuangan', 'Omzet Bersih', 'Metode Pembayaran']],
  ['/owner/akun', Akun, ['Daftar Akun']],
]

for (const [path, Component, markers] of pages) {
  test(`render ${path} (${markers.length} marker)`, () => {
    const html = renderToString(
      <MemoryRouter initialEntries={[path]}>
        <StoreProvider><ToastProvider><Component /></ToastProvider></StoreProvider>
      </MemoryRouter>,
    )
    for (const marker of markers) {
      assert.ok(html.includes(marker), `${path} tidak memiliki marker "${marker}"`)
    }
  })
}

console.log('\n=== 6. KONTEN UI PENTING ===')

test('halaman Daftar menampilkan wizard 4 langkah dan pilihan paket', () => {
  const html = renderToString(
    <MemoryRouter initialEntries={['/public/daftar']}>
      <StoreProvider><ToastProvider><Daftar /></ToastProvider></StoreProvider>
    </MemoryRouter>,
  )
  assert.ok(html.includes('Daftar Photo Contest'))
  assert.ok(html.includes('Pilih Paket'))
  for (const label of STEPS) assert.ok(html.includes(label.replace('&', '&amp;')), `label "${label}" tidak ada`)
  assert.ok(html.includes('Lanjut'))
})

test('metode pembayaran mencakup QRIS, transfer, dan e-wallet', () => {
  assert.deepEqual(PAYMENT_METHODS.map((m) => m.id), ['QRIS', 'TRANSFER', 'EWALLET'])
  assert.equal(STEPS.length, 4)
})

test('halaman Penjurian menyediakan 20 slot GT dan 20 slot voucher', () => {
  const html = renderToString(
    <MemoryRouter initialEntries={['/owner/penjurian']}>
      <StoreProvider><ToastProvider><Penjurian /></ToastProvider></StoreProvider>
    </MemoryRouter>,
  )
  assert.ok(html.includes('GT 20'))
  assert.ok(html.includes('Voucher 20'))
  assert.ok(html.includes('Publish Winners'))
})

test('halaman Aset Pemenang menyediakan semua tombol unduh', () => {
  const html = renderToString(
    <MemoryRouter initialEntries={['/admin/pemenang']}>
      <StoreProvider><ToastProvider><AsetPemenang /></ToastProvider></StoreProvider>
    </MemoryRouter>,
  )
  for (const label of ['Poster Pemenang (ZIP)', 'E-Sertifikat (ZIP)', 'Stiker Piala (ZIP)', 'Grid 20 Golden Ticket', 'Grid 20 Voucher']) {
    assert.ok(html.includes(label), `tombol "${label}" tidak ada`)
  }
})

test('Layout menyediakan navigasi bawah bergaya aplikasi untuk mobile', () => {
  const html = renderToString(
    <MemoryRouter initialEntries={['/public/beranda']}>
      <StoreProvider><ToastProvider><Layout><div>Konten</div></Layout></ToastProvider></StoreProvider>
    </MemoryRouter>,
  )
  assert.ok(html.includes('nav-glass'))
  assert.ok(html.includes('Navigasi utama'))
  for (const label of ['Daftar', 'Status', 'Testimoni']) {
    assert.ok(html.includes(`>${label}<`), `label "${label}" tidak ada di navigasi bawah`)
  }
  assert.equal(html.includes('>Galeri<'), false, 'navigasi publik seharusnya fokus ke pendaftaran')

  const daftarHtml = renderToString(
    <MemoryRouter initialEntries={['/public/daftar']}>
      <StoreProvider><ToastProvider><Layout><div>Konten</div></Layout></ToastProvider></StoreProvider>
    </MemoryRouter>,
  )
  assert.ok(daftarHtml.includes('Navigasi utama'), 'navbar publik harus tetap ada di halaman daftar')
  for (const label of ['Daftar', 'Status', 'Testimoni']) {
    assert.ok(daftarHtml.includes(`>${label}<`), `label "${label}" tidak ada di navbar halaman daftar`)
  }
})

test('halaman Template menampilkan 8 jenis slot dan token teks dinamis', () => {
  const html = renderToString(
    <MemoryRouter initialEntries={['/owner/template']}>
      <StoreProvider><ToastProvider><Template /></ToastProvider></StoreProvider>
    </MemoryRouter>,
  )
  for (const token of ['{{nama_anak}}', '{{nomor_peserta}}', '{{kategori}}', '{{predikat_juara}}', '{{tema_event}}']) {
    assert.ok(html.includes(token), `token "${token}" tidak ada`)
  }
})

test('master PSD contoh memiliki layer foto dan teks yang bisa dipetakan', () => {
  const buffer = readFileSync('public/templates/master-peserta.psd')
  const psd = readPsd(buffer, { skipLayerImageData: true, skipCompositeImageData: true, skipThumbnail: true })
  const names = (psd.children ?? []).map((layer) => layer.name)
  for (const name of ['foto', 'nama_anak', 'nomor_peserta', 'kategori', 'predikat_juara', 'tema_event']) {
    assert.ok(names.includes(name), `layer "${name}" tidak ada`)
  }
  assert.equal(psd.width, 1080)
  assert.equal(psd.height, 1350)
})

test('buildRowsframe peserta membuat satu aset per foto peserta', () => {
  const state = createSeedState()
  const rows = buildRows(state, 3, 'PARTICIPANT_FRAME')
  const reg = state.registrations.find((r) => r.childFullName === 'Cinta Aulia')!
  const own = rows.filter((r) => r.registrationId === reg.id)
  assert.equal(own.length, reg.photos.length)
  assert.ok(own.every((r) => r.photos.length === 1))
  assert.equal(new Set(own.map((r) => r.variant)).size, reg.photos.length)
  assert.equal(own[0].values.nama_anak, 'Cinta Aulia')
  assert.equal(own[0].values.nomor_peserta, '#001')
  const certs = buildRows(state, 3, 'E_CERTIFICATE')
  assert.equal(certs.length, rows.length)
})

console.log('\n=== 7. STATUS SOP 5 TAHAP, ENGAGEMENT & PUBLIKASI ===')

// Bagian 3 meng-unmount renderer store; mount ulang untuk test stateful di bagian ini.
act(() => {
  storeRenderer = TR.create(
    <StoreProvider>
      <Capture />
    </StoreProvider>,
  )
})

test('migrateRegistrationStatus memetakan status lama ke 5 tahap SOP', () => {
  const s = createSeedState()
  assert.equal(migrateRegistrationStatus({ id: 'x', status: 'APPROVED', isPostedToIg: false }, []), 'REGISTERED')
  assert.equal(migrateRegistrationStatus({ id: 'x', status: 'APPROVED', isPostedToIg: true }, []), 'PUBLISHED')
  assert.equal(migrateRegistrationStatus({ id: 'x', status: 'PENDING_VERIFY', isPostedToIg: false }, []), 'PENDING_VERIFY')
  assert.equal(migrateRegistrationStatus({ id: 'x', status: 'REJECTED', isPostedToIg: false }, []), 'REJECTED')
  const alyaWin = s.winners.find((w) => w.awardTitle === 'Best of the Best')!
  const bimaWin = s.winners.find((w) => w.awardTitle === 'Juara Umum')!
  assert.equal(migrateRegistrationStatus({ id: alyaWin.registrationId, status: 'APPROVED', isPostedToIg: true }, s.winners), 'FULFILLED')
  assert.equal(migrateRegistrationStatus({ id: bimaWin.registrationId, status: 'APPROVED', isPostedToIg: true }, s.winners), 'JUDGED')
})

test('isApprovedStatus mencakup REGISTERED sampai FULFILLED', () => {
  assert.equal(isApprovedStatus('REGISTERED'), true)
  assert.equal(isApprovedStatus('PUBLISHED'), true)
  assert.equal(isApprovedStatus('JUDGED'), true)
  assert.equal(isApprovedStatus('FULFILLED'), true)
  assert.equal(isApprovedStatus('PENDING_VERIFY'), false)
  assert.equal(isApprovedStatus('REJECTED'), false)
})

test('seed memakai status 5 tahap dan engagement awal', () => {
  const s = createSeedState()
  const byName = (n: string) => s.registrations.find((r) => r.childFullName === n)!
  assert.equal(byName('Alya Putri').status, 'FULFILLED')
  assert.equal(byName('Bima Pratama').status, 'JUDGED')
  assert.equal(byName('Gita Salsabila').status, 'PUBLISHED')
  assert.equal(byName('Gita Salsabila').likes, 210)
  assert.equal(byName('Gita Salsabila').comments, 41)
  assert.equal(totalEngagement(byName('Gita Salsabila')), 251)
  assert.deepEqual(sortByPopularity(s.registrations.filter((r) => r.eventId === 3)).map((r) => r.childFullName), ['Gita Salsabila', 'Cinta Aulia', 'Daffa Rizky', 'Elsa Maharani', 'Fajar Nugroho'])
})

test('setRegistrationStatus hanya mengizinkan transisi SOP yang sah', () => {
  reset()
  const cinta = store.state.registrations.find((r) => r.childFullName === 'Cinta Aulia')!
  act(() => store.setRegistrationStatus(cinta.id, 'FULFILLED'))
  assert.equal(store.state.registrations.find((r) => r.id === cinta.id)?.status, 'REGISTERED')
  act(() => store.setRegistrationStatus(cinta.id, 'PUBLISHED'))
  assert.equal(store.state.registrations.find((r) => r.id === cinta.id)?.status, 'PUBLISHED')
  act(() => store.setRegistrationStatus(cinta.id, 'REGISTERED'))
  assert.equal(store.state.registrations.find((r) => r.id === cinta.id)?.status, 'PUBLISHED')
  act(() => store.setRegistrationStatus(cinta.id, 'JUDGED'))
  act(() => store.setRegistrationStatus(cinta.id, 'FULFILLED'))
  assert.equal(store.state.registrations.find((r) => r.id === cinta.id)?.status, 'FULFILLED')
})

test('updateEngagement mencatat like/komentar dan membatasi nilai negatif', () => {
  reset()
  const cinta = store.state.registrations.find((r) => r.childFullName === 'Cinta Aulia')!
  act(() => store.updateEngagement(cinta.id, -5, 3))
  const updated = store.state.registrations.find((r) => r.id === cinta.id)!
  assert.equal(updated.likes, 0)
  assert.equal(updated.comments, 3)
  assert.ok(updated.engagementUpdatedAt)
  act(() => store.updateEngagement(cinta.id, 300, 45))
  assert.equal(totalEngagement(store.state.registrations.find((r) => r.id === cinta.id)!), 345)
})

test('publishWinners memajukan peserta ke JUDGED', () => {
  reset()
  const cinta = store.state.registrations.find((r) => r.childFullName === 'Cinta Aulia')!
  act(() => store.publishWinners(3, [{
    registrationId: cinta.id, photoId: cinta.photos[0].id,
    awardGroup: 'MAIN_CATEGORY' as const, awardTitle: 'Best of the Best', categoryScope: 'BABY' as const, cashPrize: 200000,
  }]))
  assert.equal(store.state.registrations.find((r) => r.id === cinta.id)?.status, 'JUDGED')
})

test('updateWinner COMPLETED memajukan peserta ke FULFILLED', () => {
  reset()
  const bima = store.state.registrations.find((r) => r.childFullName === 'Bima Pratama')!
  assert.equal(bima.status, 'JUDGED')
  const winner = store.state.winners.find((w) => w.registrationId === bima.id)!
  act(() => store.updateWinner(winner.id, { fulfillmentStatus: 'COMPLETED' }))
  assert.equal(store.state.registrations.find((r) => r.id === bima.id)?.status, 'FULFILLED')
})

test('poster SOP berjumlah 7 dengan isi syarat/kriteria verbatim', () => {
  const event = createSeedState().events[2]
  const posters = getSopPosters(event)
  assert.equal(posters.length, 7)
  assert.deepEqual(posters.map((p) => p.id), ['teaser', 'main', 'syarat', 'kriteria', 'anti-zonk', 'giveaway', 'close'])
  assert.match(posters[2].lines.join(' '), /koleksi foto lama/)
  assert.equal(posters[2].lines.length, 7)
  assert.equal(posters[3].lines.length, 12)
  assert.match(posters[3].lines.join(' '), /kecerdasan buatan \(AI\)/)
  assert.match(posters[1].caption, /085113742889/)
  assert.match(posters[6].caption, /RESMI CLOSE/)
})

test('katalog caption SOP berjumlah 10 jenis', () => {
  const event = createSeedState().events[2]
  const catalog = getCaptionCatalog(event)
  assert.equal(catalog.length, 10)
  assert.equal(catalog[6].jenis, 'Postingan Foto Peserta (Feed)')
  assert.match(catalog[0].caption, /COMING SOON/)
  assert.match(catalog[9].caption, /Event Ke-4/)
  assert.match(catalog[4].caption, /ANTI ZONK/)
})

test('buildParticipantCaption memakai format baku SOP', () => {
  const s = createSeedState()
  const event = s.events[2]
  const cinta = s.registrations.find((r) => r.childFullName === 'Cinta Aulia')!
  const caption = buildParticipantCaption(cinta, event)
  assert.match(caption, /LAKSHA TUAH PHOTO CONTEST — EVENT KE-3/)
  assert.match(caption, /Nomor Peserta : 001/)
  assert.match(caption, /Nama : Cinta Aulia/)
  assert.match(caption, /Kategori : BABY \(0–2,5 Th\)/)
  assert.match(caption, /Dukung Cinta menjadi BEST POPULAR/)
  assert.match(caption, /Dilarang spam komentar/)
  assert.match(caption, /#LakshaTuahPhotoContest #LombaFotoAnak #LombaFotoAnakIndonesia #BabyAndKidsPhotoContest #LombaFotoBayi/)
})

test('halaman Publikasi merender 7 poster, katalog caption, dan kontak resmi', () => {
  const html = renderToString(
    <MemoryRouter initialEntries={['/admin/publikasi']}>
      <StoreProvider><ToastProvider><Publikasi /></ToastProvider></StoreProvider>
    </MemoryRouter>,
  )
  for (const marker of ['Publikasi SOP', '7 Poster SOP', 'Katalog Caption', 'Teaser Opening New Event', 'Banner Resmi Close', 'Format Caption Baku Peserta', '085113742889', '@lakshaphotocontest']) {
    assert.ok(html.includes(marker), `marker "${marker}" tidak ada`)
  }
})

test('halaman Penjurian menampilkan sortir Terpopuler dan peringkat Best Popular', () => {
  const html = renderToString(
    <MemoryRouter initialEntries={['/owner/penjurian']}>
      <StoreProvider><ToastProvider><Penjurian /></ToastProvider></StoreProvider>
    </MemoryRouter>,
  )
  assert.ok(html.includes('Terpopuler'))
  assert.ok(html.includes('Peringkat Best Popular'))
  assert.ok(html.includes('Gita Salsabila'))
})

test('halaman Status menampilkan kontak resmi dan 5 tahap SOP tersedia di data', () => {
  const html = renderToString(
    <MemoryRouter initialEntries={['/public/status']}>
      <StoreProvider><ToastProvider><Status /></ToastProvider></StoreProvider>
    </MemoryRouter>,
  )
  assert.ok(html.includes('085113742889'))
  assert.ok(html.includes('@lakshaphotocontest'))
  assert.deepEqual(REGISTRATION_STAGES.map((s) => s.label), ['Menunggu Verifikasi', 'Terdaftar', 'Sudah Diposting', 'Dinilai', 'Selesai / Hadiah Terkirim'])
})

;(async () => {
  for (const { label, fn } of asyncTests) {
    try { await fn(); ok(label) } catch (e) { fail(label, e) }
  }
  console.log(`\n====================================`)
  console.log(`${passed} passed, ${failed} failed, total ${passed + failed}`)
  console.log(`====================================`)
  if (failed > 0) process.exit(1)
})()
