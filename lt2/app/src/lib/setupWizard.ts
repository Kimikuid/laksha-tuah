import type { AppState, ContestEvent, FaqItem } from '../types'
import { designForTemplate } from '../assets/masterPsd'
import { isTestEventTitle } from './utils'
import { resolveHomeConfig } from './homeConfig'
import { wizardTaskUrl } from './deepLink'

/**
 * Logika kelengkapan Wizard Setup Owner (murni, bisa diuji unit).
 *
 * Semua langkah dihitung dari state asli — BUKAN centang manual. Satu
 * pengecualian yang jujur: langkah Beranda memakai "FAQ aktif ≥ 1" karena
 * hero & langkah Cara Ikut selalu punya nilai baku (resolveHomeConfig),
 * jadi tidak ada cara menghitung "Owner sudah meninjau Beranda" dari state.
 * Yang bisa dihitung hanyalah konten yang tidak punya nilai baku: FAQ.
 */

export const SETUP_STEP_IDS = ['akun', 'pembayaran', 'biaya', 'event', 'desain', 'beranda', 'peluncuran'] as const
export type SetupStepId = (typeof SETUP_STEP_IDS)[number]

export interface SetupStepMeta {
  id: SetupStepId
  title: string
  desc: string
  /** Rute editor yang sudah ada untuk langkah ini (dipakai ulang, bukan duplikat form). */
  to: string
  /** Tab yang dibuka tombol umum langkah ini (deep-link), bila halaman tujuan bertab. */
  tab?: string
}

export const SETUP_STEPS: SetupStepMeta[] = [
  { id: 'akun', title: 'Akun & keamanan', desc: 'Kode pemulihan Owner, kata sandi staf, dan Owner cadangan.', to: '/owner/akun', tab: 'keamanan' },
  { id: 'pembayaran', title: 'Pembayaran', desc: 'Metode bayar asli (QRIS / transfer / e-wallet) dan instruksi pembayaran.', to: '/owner/pembayaran' },
  { id: 'biaya', title: 'Katalog hadiah buku modal', desc: 'Seluruh katalog hadiah dengan harga modal per biji — varian piala, Golden Ticket, voucher, piagam — supaya laba benar. Hadiah event dipilih dari katalog ini di menu Hadiah.', to: '/owner/keuangan', tab: 'biaya' },
  { id: 'event', title: 'Event & paket', desc: 'Cek preset default (paket, hadiah, FAQ, template) lalu tema & tanggal event.', to: '/owner/event' },
  { id: 'desain', title: 'Desain per event', desc: 'Tiap event punya desain Frame Peserta yang berbeda.', to: '/owner/template' },
  { id: 'beranda', title: 'Beranda & konten', desc: 'Hero, Cara Ikut, dan FAQ yang tampil ke publik.', to: '/owner/konten', tab: 'faq' },
  { id: 'peluncuran', title: 'Cek akhir', desc: 'Checklist peluncuran dari state asli + cadangan pertama.', to: '/owner/setup' },
]

/** Progres wizard yang disimpan (server AppMeta / localStorage fallback). */
export interface SetupProgress {
  currentStep?: number
  skipped: SetupStepId[]
  bannerDismissed?: boolean
  /** Waktu Owner menekan "Siap diluncurkan" — hanya penanda, bukan aksi. */
  launchReadyAt?: string | null
  updatedAt?: string
}

/** Fakta server yang tidak ada di state hidrasi biasa. */
export interface SetupServerFacts {
  /** Kode pemulihan akun Owner yang sedang masuk sudah ada? null = belum diketahui. */
  hasRecoveryCode: boolean | null
  /**
   * Login dengan Google aktif (Client ID terpasang)? null/undefined =
   * belum diketahui pemanggil. Akun tanpa kata sandi tetap bisa masuk
   * lewat Google bila emailnya sama dengan akun Google-nya, jadi
   * ketiadaan password hanya penghalang keras bila Google DIPASTIKAN
   * tidak aktif — selain itu ia saran (password cadangan), bukan
   * penahan langkah Akun.
   */
  googleLoginActive?: boolean | null
  lastExportAt?: string | null
  lastTelegramBackupAt?: string | null
}

/** Satu tugas belum beres yang bisa diketuk langsung ke tempatnya. */
export interface SetupTask {
  id: string
  label: string
  /** Tujuan persis: rute + tab + fokus/aksi (deep-link). */
  ke: string
  /** Label tombol tujuan, mis. "Ke Keuangan · tab Biaya". */
  tujuanLabel: string
}

export interface SetupStepStatus {
  id: SetupStepId
  title: string
  done: boolean
  skipped: boolean
  summary: string
  missing: string[]
  /** Tugas belum beres, tiap baris menavigasi langsung ke tempatnya. */
  tasks: SetupTask[]
  /** Baris info tambahan (bukan penghalang) untuk ditampilkan di langkah. */
  detail: string[]
}

export interface SetupStatus {
  event?: ContestEvent
  eventLabel: string
  steps: SetupStepStatus[]
  backupDone: boolean
  backupStale: boolean
  backupDetail: string
  /** Event target sudah OPEN: bahasa wizard = cek kelengkapan, bukan pra-peluncuran. */
  eventOpen: boolean
  doneCount: number
  total: number
  ready: boolean
  /** launchReadyAt terisi DAN semua pemeriksaan masih lolos. */
  launchReady: boolean
  /** launchReadyAt terisi tapi ada pemeriksaan yang mundur sesudahnya. */
  launchStale: boolean
}

export const SETUP_PROGRESS_STORAGE_KEY = 'laksha-setup-progress-v1'

export const defaultSetupProgress = (): SetupProgress => ({
  currentStep: 0,
  skipped: [],
  bannerDismissed: false,
  launchReadyAt: null,
})

/** Bersihkan progres dari server/localStorage — hanya kunci yang dikenal. */
export const normalizeSetupProgress = (raw: unknown): SetupProgress => {
  const base = defaultSetupProgress()
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return base
  const r = raw as Record<string, unknown>
  const skipped = Array.isArray(r.skipped)
    ? [...new Set(r.skipped.filter((s): s is SetupStepId => typeof s === 'string' && (SETUP_STEP_IDS as readonly string[]).includes(s)))]
    : []
  const currentStep = typeof r.currentStep === 'number' && Number.isFinite(r.currentStep)
    ? Math.min(SETUP_STEP_IDS.length - 1, Math.max(0, Math.floor(r.currentStep)))
    : 0
  return {
    currentStep,
    skipped,
    bannerDismissed: r.bannerDismissed === true,
    launchReadyAt: typeof r.launchReadyAt === 'string' && r.launchReadyAt ? r.launchReadyAt : null,
    updatedAt: typeof r.updatedAt === 'string' ? r.updatedAt : undefined,
  }
}

/** Pola yang sama dengan checklist pra-peluncuran Dashboard. */
export const isPlaceholderPaymentInfo = (text: string): boolean =>
  /1234567890|contoh|placeholder/i.test(text)

/**
 * Status kode pemulihan Owner untuk halaman Akun — prioritas:
 * 1. Fakta server (`ownerHasRecoveryCode`, dari aksi `getRecoveryStatus`)
 *    menang bila sudah dimuat (true/false). Inilah yang membuat status
 *    benar di SEMUA browser: kode yang dibuat di HP langsung terlihat ada
 *    di browser lain. Bug live 2026-12-11 09:23: halaman Akun hanya memakai
 *    `codeMade` (kode dibuat DI SESI/BROWSER INI) + hash lokal yang tidak
 *    pernah dikirim server, jadi browser lain salah menampilkan "belum punya".
 * 2. `codeMade` — kode baru saja dibuat di sesi ini. Menutupi jeda antara
 *    pembuatan kode dan refresh fakta server (fakta yang dimuat SEBELUM
 *    kode dibuat masih false yang basi).
 * 3. Hash lokal — mode lokal (hash memang ada di state) atau fallback bila
 *    fakta server belum diketahui (null: belum dimuat / server tak terjangkau).
 */
export const resolveHasRecoveryCode = (serverFact: boolean | null, localHash: boolean, codeMade: boolean): boolean => {
  if (serverFact === true) return true
  if (codeMade) return true
  if (localHash) return true
  return false
}

/**
 * Event yang disiapkan wizard: OPEN non-TEST dulu, lalu DRAFT non-TEST
 * terbaru, lalu event non-TEST terbaru, lalu event apa pun. Event TEST
 * tidak pernah jadi target peluncuran.
 */
export const resolveSetupEvent = (state: AppState): ContestEvent | undefined => {
  const live = state.events.filter((e) => !isTestEventTitle(e.title))
  const byNumberDesc = [...live].sort((a, b) => b.eventNumber - a.eventNumber)
  return live.find((e) => e.status === 'OPEN')
    ?? byNumberDesc.find((e) => e.status === 'DRAFT')
    ?? byNumberDesc[0]
    ?? [...state.events].sort((a, b) => b.eventNumber - a.eventNumber)[0]
}

const fmtDate = (iso?: string | null): string => {
  if (!iso) return '-'
  const d = new Date(iso)
  return Number.isNaN(d.getTime()) ? '-' : d.toLocaleDateString('id-ID', { day: 'numeric', month: 'short', year: 'numeric' })
}

export const computeSetupStatus = (
  state: AppState,
  facts: SetupServerFacts,
  progress: SetupProgress,
): SetupStatus => {
  const event = resolveSetupEvent(state)
  const eventLabel = event ? `Event Ke-${event.eventNumber}` : 'Belum ada event'
  const skippedSet = new Set(progress.skipped ?? [])

  // --- 1. Akun & keamanan -----------------------------------------------
  const owners = state.users.filter((u) => u.role === 'OWNER')
  const staffNoPassword = state.users.filter((u) => u.isActive && !u.hasPassword)
  // Akun tanpa kata sandi BUKAN otomatis tidak bisa login: bila login
  // Google aktif, akun itu masuk dengan akun Google beremail sama
  // (itulah keadaan Owner yang dibuat tanpa kata sandi). Password kosong
  // hanya menahan langkah ini bila Google dipastikan TIDAK aktif
  // (googleLoginActive === false) — saat itu akun benar-benar tidak
  // punya jalan masuk. Bila status Google belum diketahui pemanggil,
  // jangan jadikan syarat keras: tampilkan sebagai saran di detail.
  const passwordBlocks = staffNoPassword.length > 0 && facts.googleLoginActive === false
  const akunMissing: string[] = []
  if (facts.hasRecoveryCode !== true) akunMissing.push('Kode pemulihan Owner belum dibuat')
  if (passwordBlocks) akunMissing.push(`Akun tanpa kata sandi dan login Google belum aktif: ${staffNoPassword.map((u) => u.name).join(', ')} — akun ini belum bisa login`)
  const akunTasks: SetupTask[] = [
    ...(facts.hasRecoveryCode !== true ? [{ id: 'kode-pemulihan', label: 'Kode pemulihan Owner belum dibuat', ke: wizardTaskUrl('/owner/akun', 'akun', { tab: 'keamanan', fokus: 'kode-pemulihan' }), tujuanLabel: 'Ke Akun · tab Keamanan' }] : []),
    ...(passwordBlocks ? staffNoPassword.map((u) => ({ id: `password-${u.id}`, label: `Akun tanpa kata sandi: ${u.name} — atur password atau aktifkan login Google`, ke: wizardTaskUrl('/owner/akun', 'akun', { tab: 'staf', fokus: `akun-${u.id}` }), tujuanLabel: 'Ke Akun · tab Staf' })) : []),
  ]
  const akunDetail: string[] = [
    owners.length > 1 ? `${owners.length} akun Owner (utama + cadangan)` : 'Hanya 1 akun Owner — disarankan tambah Owner cadangan',
    `${state.users.filter((u) => u.isActive).length} akun staf aktif`,
    ...(staffNoPassword.length > 0 && !passwordBlocks
      ? [facts.googleLoginActive === true
        ? `Tanpa password tapi bisa login Google: ${staffNoPassword.map((u) => u.name).join(', ')} — password cadangan disarankan, tidak wajib`
        : `Tanpa password: ${staffNoPassword.map((u) => u.name).join(', ')} — bila emailnya akun Google dan login Google aktif, akun ini tetap bisa masuk; password cadangan disarankan`]
      : []),
  ]

  // --- 2. Pembayaran ------------------------------------------------------
  const methods = event ? state.paymentMethods.filter((m) => m.eventId === event.id && m.isActive) : []
  const paymentInfo = event?.paymentInfo ?? ''
  const infoEmpty = paymentInfo.trim().length === 0
  const infoPlaceholder = !infoEmpty && isPlaceholderPaymentInfo(paymentInfo)
  const bayarMissing: string[] = []
  if (methods.length === 0) bayarMissing.push('Belum ada metode pembayaran aktif untuk event ini')
  if (infoEmpty) bayarMissing.push('Instruksi pembayaran masih kosong')
  if (infoPlaceholder) bayarMissing.push('Instruksi pembayaran masih contoh/placeholder — ganti dengan instruksi resmi')
  const bayarTasks: SetupTask[] = [
    ...(methods.length === 0 ? [{ id: 'metode-bayar', label: 'Belum ada metode pembayaran aktif untuk event ini', ke: wizardTaskUrl('/owner/pembayaran', 'pembayaran', { fokus: 'tambah-metode', aksi: 'tambah-metode' }), tujuanLabel: 'Ke Pembayaran · tambah metode' }] : []),
    ...(infoEmpty || infoPlaceholder ? [{ id: 'instruksi-bayar', label: infoEmpty ? 'Instruksi pembayaran masih kosong' : 'Instruksi pembayaran masih contoh/placeholder — ganti dengan instruksi resmi', ke: wizardTaskUrl('/owner/event', 'pembayaran', { fokus: 'instruksi-pembayaran', aksi: 'edit-event' }), tujuanLabel: 'Ke Event · edit instruksi' }] : []),
  ]
  const bayarDetail: string[] = methods.length > 0
    ? methods.map((m) => `${m.label}${m.accountName ? ` · a.n. ${m.accountName}` : ''}`)
    : []

  // --- 3. Harga modal ------------------------------------------------------
  const costItems = event ? state.costItems.filter((c) => c.eventId === event.id) : []
  const zeroCost = costItems.filter((c) => !(c.unitCost > 0))
  const biayaMissing: string[] = []
  if (costItems.length === 0) biayaMissing.push('Belum ada item biaya untuk event ini')
  if (zeroCost.length > 0) biayaMissing.push(`${zeroCost.length} harga modal katalog masih Rp 0: ${zeroCost.slice(0, 3).map((c) => c.name).join(', ')}${zeroCost.length > 3 ? '…' : ''}`)
  const biayaTasks: SetupTask[] = costItems.length === 0
    ? [{ id: 'biaya-kosong', label: 'Belum ada item biaya untuk event ini', ke: wizardTaskUrl('/owner/keuangan', 'biaya', { tab: 'biaya', fokus: 'tambah-biaya', aksi: 'tambah-biaya' }), tujuanLabel: 'Ke Keuangan · tab Biaya' }]
    : zeroCost.map((c) => ({ id: `biaya-${c.id}`, label: `Harga modal katalog masih Rp 0: ${c.name}`, ke: wizardTaskUrl('/owner/keuangan', 'biaya', { tab: 'biaya', fokus: `biaya-${c.id}`, aksi: `edit-biaya-${c.id}` }), tujuanLabel: 'Ke Keuangan · tab Biaya' }))
  const unlinkedPrizes = event ? state.prizes.filter((pr) => pr.eventId === event.id && pr.prizeType !== 'UANG_TUNAI' && !pr.swapTrophyText?.trim()
    && !costItems.some((c) => c.name.trim().toLowerCase() === (pr.trophyText ?? '').trim().toLowerCase()
      || (pr.prizeType === 'GOLDEN_TICKET' && c.category === 'GOLDEN_TICKET')
      || (pr.prizeType === 'VOUCHER' && c.category === 'VOUCHER'))) : []
  if (unlinkedPrizes.length > 0) biayaMissing.push(`${unlinkedPrizes.length} hadiah belum tertaut katalog: ${unlinkedPrizes.slice(0, 3).map((pr) => pr.title).join(', ')}`)
  const biayaDetail: string[] = costItems.length > 0
    ? [`${costItems.length} hadiah di katalog · ${zeroCost.length} belum diisi`]
    : []

  // --- 4. Event & paket ----------------------------------------------------
  const eventMissing: string[] = []
  if (!event) {
    eventMissing.push('Belum ada event sama sekali')
  } else {
    if (!event.title.trim()) eventMissing.push('Judul event kosong')
    if (!event.theme.trim()) eventMissing.push('Tema lomba kosong')
    if (!event.openDate || !event.closeDate || !event.announcementDate) eventMissing.push('Tanggal buka/tutup/pengumuman belum lengkap')
    if (event.openDate && event.closeDate && event.closeDate.slice(0, 10) <= event.openDate.slice(0, 10)) eventMissing.push('Tanggal tutup harus sesudah tanggal buka')
    if (event.closeDate && event.announcementDate && event.announcementDate.slice(0, 10) <= event.closeDate.slice(0, 10)) eventMissing.push('Tanggal pengumuman harus sesudah tanggal tutup')
    const activePackages = event.packages.filter((p) => p.isActive)
    if (activePackages.length === 0) eventMissing.push('Belum ada paket aktif')
    const prizes = state.prizes.filter((p) => p.eventId === event.id)
    if (prizes.length === 0) eventMissing.push('Belum ada hadiah')
    if (event.templates.length === 0) eventMissing.push('Template default belum terpasang (0 dari 15)')
  }
  const eventTasks: SetupTask[] = !event
    ? [{ id: 'buat-event', label: 'Belum ada event sama sekali', ke: wizardTaskUrl('/owner/event', 'event', { fokus: 'buat-event-pertama' }), tujuanLabel: 'Ke Manajemen Event' }]
    : [
        ...(!event.title.trim() || !event.theme.trim() ? [{ id: 'judul-tema', label: !event.title.trim() ? 'Judul event kosong' : 'Tema lomba kosong', ke: wizardTaskUrl('/owner/event', 'event', { fokus: 'edit-event', aksi: 'edit-event' }), tujuanLabel: 'Ke Event · edit event' }] : []),
        ...((!event.openDate || !event.closeDate || !event.announcementDate
          || (event.openDate && event.closeDate && event.closeDate.slice(0, 10) <= event.openDate.slice(0, 10))
          || (event.closeDate && event.announcementDate && event.announcementDate.slice(0, 10) <= event.closeDate.slice(0, 10)))
          ? [{ id: 'tanggal-event', label: 'Tanggal buka/tutup/pengumuman belum berurutan', ke: wizardTaskUrl('/owner/event', 'event', { fokus: 'tanggal-event', aksi: 'edit-event' }), tujuanLabel: 'Ke Event · edit tanggal' }] : []),
        ...(event.packages.filter((p) => p.isActive).length === 0 ? [{ id: 'paket-aktif', label: 'Belum ada paket aktif', ke: wizardTaskUrl('/owner/paket', 'event', { tab: 'paket' }), tujuanLabel: 'Ke Paket · tab Paket' }] : []),
        ...(state.prizes.filter((p) => p.eventId === event.id).length === 0 ? [{ id: 'hadiah', label: 'Belum ada hadiah', ke: wizardTaskUrl('/owner/hadiah', 'event', {}), tujuanLabel: 'Ke Hadiah' }] : []),
        ...(event.templates.length === 0 ? [{ id: 'template-default', label: 'Template default belum terpasang (0 dari 15)', ke: wizardTaskUrl('/owner/template', 'event', { fokus: 'template-designer' }), tujuanLabel: 'Ke Template Designer' }] : []),
      ]
  const eventDetail: string[] = event ? [
    `Tema: ${event.theme || '-'}`,
    `Buka ${fmtDate(event.openDate)} · Tutup ${fmtDate(event.closeDate)} · Umumkan ${fmtDate(event.announcementDate)}`,
    `Preset default: ${event.packages.filter((p) => p.isActive).length} paket aktif · ${state.prizes.filter((p) => p.eventId === event.id).length} hadiah · ${event.templates.length} template · ${state.paymentMethods.filter((m) => m.eventId === event.id && m.isActive).length} pembayaran`,
  ] : []

  // --- 5. Desain per event -------------------------------------------------
  const liveEvents = state.events.filter((e) => !isTestEventTitle(e.title) && e.status !== 'ARCHIVED')
  const designByEvent = new Map<number, string>()
  const desainMissing: string[] = []
  for (const e of liveEvents) {
    const frame = e.templates.find((t) => t.templateType === 'PARTICIPANT_FRAME')
    if (!frame) {
      desainMissing.push(`Event Ke-${e.eventNumber} tidak punya template Frame Peserta`)
      continue
    }
    const design = designForTemplate(frame)
    designByEvent.set(e.id, design?.id ?? 'maroon')
  }
  const byDesign = new Map<string, number[]>()
  for (const [eventId, designId] of designByEvent) {
    const list = byDesign.get(designId) ?? []
    list.push(eventId)
    byDesign.set(designId, list)
  }
  for (const [designId, ids] of byDesign) {
    if (ids.length > 1) {
      const label = designForTemplate({ templateType: 'PARTICIPANT_FRAME', layoutConfig: { designId } })?.name ?? designId
      desainMissing.push(`Desain ${label} dipakai ${ids.length} event (${ids.map((id) => `Ke-${state.events.find((e) => e.id === id)?.eventNumber ?? id}`).join(', ')}) — tiap event harus punya desain berbeda`)
    }
  }
  const desainTasks: SetupTask[] = desainMissing.map((m, i) => ({
    id: `desain-${i}`, label: m,
    ke: wizardTaskUrl('/owner/template', 'desain', { fokus: 'kelola-desain' }),
    tujuanLabel: 'Ke Template Designer · Kelola Desain',
  }))
  const desainDetail: string[] = liveEvents.map((e) => {
    const frame = e.templates.find((t) => t.templateType === 'PARTICIPANT_FRAME')
    const design = frame ? designForTemplate(frame) : undefined
    return `Event Ke-${e.eventNumber}: ${design?.name ?? 'Maroon'}${frame?.layoutConfig?.designId ? '' : ' (default)'}`
  })

  // --- 6. Beranda & konten -------------------------------------------------
  // `faqs` (kanonik) dan `faqItems` (alias lt2) dijaga sinkron di seed &
  // hidrasi, tapi fixture/demo bisa mengisi salah satunya saja (seed memakai
  // event 1, demoState memakai event 3) — gabung keduanya lalu dedupe per
  // id, supaya `??` tidak menutupi salah satunya (pola dedupeFaqItems).
  const faqPool = new Map<string, FaqItem>()
  for (const f of [...(state.faqs ?? []), ...(state.faqItems ?? [])]) {
    if (!faqPool.has(f.id)) faqPool.set(f.id, f)
  }
  const faqs = event ? [...faqPool.values()].filter((f) => f.eventId === event.id && f.isActive !== false) : []
  const homeConfig = event ? (state.homeConfigs ?? []).find((c) => c.eventId === event.id) ?? event.homeConfig : undefined
  const resolved = resolveHomeConfig(homeConfig ?? null)
  const berandaMissing: string[] = []
  if (faqs.length === 0) berandaMissing.push('Belum ada FAQ aktif untuk event ini')
  const berandaTasks: SetupTask[] = faqs.length === 0
    ? [{ id: 'faq', label: 'Belum ada FAQ aktif untuk event ini', ke: wizardTaskUrl('/owner/konten', 'beranda', { tab: 'faq', fokus: 'tambah-faq', aksi: 'tambah-faq' }), tujuanLabel: 'Ke Konten · tab FAQ' }]
    : []
  const berandaDetail: string[] = [
    `Hero: “${resolved.heroTitle}”`,
    `${resolved.steps.length} langkah Cara Ikut · ${faqs.length} FAQ aktif (default 5)`,
  ]

  // --- Backup (bagian dari Cek akhir) --------------------------------------
  const backupAt = [facts.lastTelegramBackupAt, facts.lastExportAt].filter(Boolean).sort().pop() ?? null
  const backupAgeDays = backupAt ? (Date.now() - new Date(backupAt).getTime()) / 86400000 : Infinity
  const backupStale = !!backupAt && backupAgeDays > 3
  const backupDone = !!backupAt && !backupStale
  // Satu sumber: detail menyebut cadangan TERBARU yang sama dengan
  // tanggal penilai basi di atas (dulu Telegram selalu didahulukan
  // walau unduhan lebih baru, tanggal tampil beda dari tanggal nilai).
  const backupDetail = !backupAt
    ? 'Belum ada cadangan — unduh cadangan penuh atau kirim ke Telegram'
    : backupAt === facts.lastTelegramBackupAt
      ? `Cadangan Telegram terakhir ${fmtDate(backupAt)}`
      : `Cadangan penuh terakhir diunduh ${fmtDate(backupAt)}`
  const backupDetailFull = backupStale ? `${backupDetail} — sudah lebih dari 3 hari, buat cadangan baru` : backupDetail

  /** Dilewati ≠ beres: langkah yang dilewati tercatat (`skipped`) tapi
   *  `done`-nya false sampai benar-benar terpenuhi — gate peluncuran tetap
   *  jujur. Ringkasan menyebut "dilewati" supaya Owner tahu kenapa langkah
   *  itu belum hijau padahal datanya mungkin sudah ada. */
  const buildStep = (
    id: SetupStepId,
    title: string,
    missing: string[],
    doneSummary: string,
    detail: string[],
    tasks: SetupTask[] = [],
  ): SetupStepStatus => {
    const skipped = skippedSet.has(id)
    const effectiveMissing = skipped && missing.length === 0
      ? ['Langkah ini dilewati — selesaikan untuk meluncurkan']
      : missing
    return {
      id, title,
      done: missing.length === 0 && !skipped,
      skipped,
      summary: skipped ? 'Dilewati — selesaikan langkah ini untuk meluncurkan' : (missing.length === 0 ? doneSummary : missing[0]),
      missing: effectiveMissing,
      tasks: skipped && missing.length === 0 ? [] : tasks,
      detail,
    }
  }

  const steps: SetupStepStatus[] = [
    buildStep('akun', SETUP_STEPS[0].title, akunMissing, staffNoPassword.length > 0 ? 'Kode pemulihan ada · akun tanpa kata sandi bisa login Google' : 'Kode pemulihan ada · semua akun staf punya kata sandi', akunDetail, akunTasks),
    buildStep('pembayaran', SETUP_STEPS[1].title, bayarMissing, `${methods.length} metode aktif · instruksi resmi`, bayarDetail, bayarTasks),
    buildStep('biaya', SETUP_STEPS[2].title, biayaMissing, `${costItems.length} item biaya terisi harganya`, biayaDetail, biayaTasks),
    buildStep('event', SETUP_STEPS[3].title, eventMissing, `${eventLabel} · ${event?.theme ?? ''} · tanggal berurutan`, eventDetail, eventTasks),
    buildStep('desain', SETUP_STEPS[4].title, desainMissing, 'Tiap event aktif punya desain berbeda', desainDetail, desainTasks),
    buildStep('beranda', SETUP_STEPS[5].title, berandaMissing, `${faqs.length} FAQ aktif · konten Beranda terisi`, berandaDetail, berandaTasks),
  ]
  const eventOpen = event?.status === 'OPEN'
  const checksDone = steps.filter((s) => s.done).length
  const peluncuranMissing: string[] = [
    ...steps.filter((s) => !s.done).map((s) => `${s.title}: ${s.missing[0] ?? 'belum beres'}`),
    ...(backupDone ? [] : [backupStale ? 'Cadangan sudah basi (>3 hari)' : 'Cadangan pertama belum ada']),
  ]
  steps.push({
    id: 'peluncuran', title: SETUP_STEPS[6].title,
    done: checksDone === 6 && backupDone, skipped: skippedSet.has('peluncuran'),
    summary: checksDone === 6 && backupDone ? (eventOpen ? 'Semua pemeriksaan lolos — kelengkapan beres' : 'Semua pemeriksaan lolos — siap diluncurkan') : peluncuranMissing[0] ?? 'Belum siap',
    missing: peluncuranMissing,
    tasks: [
      ...steps.filter((s) => !s.done).flatMap((s) => s.tasks.slice(0, 1)),
      ...(backupDone ? [] : [{ id: 'cadangan', label: backupStale ? 'Cadangan terakhir sudah basi — buat cadangan baru' : 'Cadangan pertama belum ada', ke: '/owner/setup?langkah=peluncuran', tujuanLabel: 'Di langkah ini · unduh cadangan' }]),
    ],
    detail: [backupDetailFull],
  })

  const doneCount = steps.filter((s) => s.done).length
  const ready = doneCount === SETUP_STEP_IDS.length
  return {
    event, eventLabel, steps, backupDone, backupStale, backupDetail: backupDetailFull, eventOpen,
    doneCount, total: SETUP_STEP_IDS.length, ready,
    launchReady: ready && !!progress.launchReadyAt,
    launchStale: !ready && !!progress.launchReadyAt,
  }
}
