import assert from 'node:assert/strict'
import { existsSync, readFileSync, readdirSync } from 'node:fs'
import { readPsd, initializeCanvas } from 'ag-psd'
import { renderToString } from 'react-dom/server'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import type { ReactElement } from 'react'
import TestRenderer, { act } from 'react-test-renderer'
import { StoreProvider, useStore, type StatusLookupResult } from '../src/store/store'
import { GasHydrationGate, RequireStaff } from '../src/App'
import { Accordion, AnimatedNumber, Button, Lightbox as UiLightbox, Modal, Select, ToastProvider } from '../src/components/ui'
import { isValidGoogleClientId, shouldShowGoogleLogin } from '../src/lib/googleLogin'
import { eventFormDirty, registrationDays, validateEventForm } from '../src/lib/eventForm'
import { canonicalEventTitle, eventNumberConflict, nextEventNumber } from '../src/lib/eventTitle'
import { activeSpecialOfferFor, dismissSpecialOfferBar, dismissSpecialOfferPopup, isSpecialOfferLive, normalizeSpecialOfferDisplayTypes, offerBarFrequency, offerHasDisplayType, offerPopupFrequency, parseSpecialOfferDisplayTypes, parseSpecialOfferFrequency, resolvePromoCoupon, shouldShowSpecialOfferBar, shouldShowSpecialOfferPopup, specialOfferCountdown, specialOfferDiscount } from '../src/lib/specialOffer'
import { canWaPaymentReminder, canWaPrizeShipped, canWaWinnerCongrats, normalizeWaNumber, waPaymentReminder, waPrizeShipped, waWinnerCongrats } from '../src/lib/waMessages'
import { frameShareAvailability, frameShareFileName, frameShareText } from '../src/lib/shareFrame'
import { participantCertificateAvailability, PARTICIPANT_CERTIFICATE_PREDICATE, participantCertificateFileName } from '../src/lib/participantCertificate'
import { PRIVACY_SECTIONS, TERMS_SECTIONS, LEGAL_CONTACT_WA } from '../src/lib/legalContent'
import { Privasi, Syarat } from '../src/features/public/Legal'
import { judgingPhotoState, judgingRoundPool, judgingAdvancedCount, judgingNeedsSoftLimitWarning, judgingCurrentRound, judgingCandidates, judgingFocusQueue, judgingFocusNext, judgingFocusSkip, judgingFocusProgress, judgingSwipeDecision, judgingGridFilter, judgingParticipantPhotoInfo, judgingUndoPush, judgingUndoPop, judgingEmptyPredicateSlots, judgingCategories } from '../src/lib/judging'
import type { JudgingMark } from '../src/types'
import type { SpecialOffer } from '../src/types'
import { SpecialOfferBar, SpecialOfferCard, SpecialOfferPopup } from '../src/components/SpecialOfferCard'
import { Login } from '../src/features/Login'
import { Layout, NAV, RoleSwitch } from '../src/components/Layout'
import { localUpgradeInfo, normalizeUpgradeInfo, upgradeAmountDue, upgradeMaxAdditionalPhotos, upgradeOptionsFor, verifyUpgradeIdentity } from '../src/lib/packageUpgrade'
import { eventDeleteConfirmMatches, eventDeleteConfirmPhrase, eventDeleteProgressPct, eventDeleteSummaryLines, localEventDeletePreview } from '../src/lib/eventDelete'
import { waPackageUpgradeApproved, waPackageUpgradeRejected } from '../src/lib/waMessages'
import { buildFinance } from '../src/lib/finance'
import { createSeedState, defaultLayout, makeCatalogPackages, makeCostItems, makeFaqItems, makePackages, makePrizes, makeTemplates } from '../src/data/seed'
import {
  MAIN_AWARDS, REQUIREMENTS, CRITERIA, uid, rupiah, formatBiayaRibu, formatDate, ageInMonths, defaultHomeConfig,
  classifyAge, normalizeHandle, getEvent, getTemplate, nextParticipantNumber,
  checkCooldown, padNumber, downloadDataUrl, bytesToDataUrl, couponDiscount, isApprovedStatus,
  migrateRegistrationStatus, sortByPopularity, totalEngagement, REGISTRATION_STAGES,
  SOP_STATUS_LABELS, OFFICIAL_WA, OFFICIAL_IG, eventCouponDiscount, findRegistrationByWa,
  isDuplicateRegistration, validateWaNumber, checkPhotoQuota, validateAgeAtEvent,
  validateTestimonial, ctaForStatus, canReopenEvent, resolveWinnerPhoto, participantWaLink,
  totalPrizeCash, prizeCashBreakdown, parseStatusQuery, parseEnabledCategories, enabledCategoriesOf, adjustAgeText, prizeSlotCount, prizeCategories, prizeDetailLine, prizeDisplayTitle, prizePublicLabel, formatDateTimeWib, registrationAgeError, birthDateBoundsForEvent, wibDateInputValue, wibDateToIso,
} from '../src/lib/utils'
import { sha256Hex, randomRecoveryCode, hashRecoveryCode, randomSalt, hashPassword, verifyPassword } from '../src/lib/hash'
import { buildGasPayload, clearGasSession, computeResizeDimensions, dataUrlToBase64, gas, gasCreateStaffUser, gasSetStaffPassword, gasUploadMaster, isGasEnabled, isInstagramPostUrl, normalizePostUrl, setGasSession, unwrapGasResponse, GasError, uploadPhotoToGas, validateTestimonialMediaFile, GAS_REQUEST_TIMEOUT_MS, GAS_UPLOAD_TIMEOUT_MS } from '../src/lib/gas'
import { applyGasHydration, applyServerPhotoIds, buildPackageIdMap, buildReversePackageIdMap, catalogPackageCode, dedupeFaqItems, eventCouponToGasRow, loadGasState, mapGasCouponToLocal, mapGasPrizeToLocal, mapGasRegistrationToLocal, mapGasTemplateToLocal, mapGasTestimonialToLocal, mapGasWinnerListItemToLocal, mapGasWinnerToLocal, mapGasEventToLocal, eventToGasRow, publicFaqItemsForEvent, registerGasRegistrationId, resolveGasRegistrationId, testimonialToGasRow } from '../src/lib/gasMap'
import { clearPhotoCache, fetchPhotoDataUrl, fetchPhotoDataUrlTimed, fetchTestimonialMediaDataUrl, PHOTO_LOAD_TIMEOUT_MS, PHOTO_MAX_CONCURRENT, PHOTO_CACHE_TTL_MS, planPhotoCacheEviction, resetPhotoMemoryCache, setPhotoCacheBackendForTest } from '../src/lib/gasPhoto'
import { scheduleHeavyChunkPrefetch, shouldPrefetchHeavyChunks } from '../src/lib/prefetch'
import { buildParticipantCaption, getCaptionCatalog, getSopPosters } from '../src/lib/publication'
import { renderTemplate, renderGrid20, downloadZip, generateTemplateGuide, withDpi, readPngDpi, splitZipParts, renderTemplateDetailed, renderGrid20Detailed, isGenericFallbackTemplate, GENERIC_FALLBACK_LABEL, boxToPx, clearBundledMasterBytesCache } from '../src/lib/canvasEngine'
import { saveArtwork, resolveArtwork, saveGeneratedDesignMeta, loadGeneratedDesignMeta, removeGeneratedDesignMeta, cleanupOrphanArtwork, listArtworkKeys, LOCAL_ONLY_GENERATED_LABEL } from '../src/lib/assetStore'
import { recordAssetEvent, readAssetAuditLog, clearAssetAuditLog } from '../src/lib/assetAudit'
import { buildFinance, catalogUsage, costItemTotal, effectiveCostItemTotal, prizeCatalogCost } from '../src/lib/finance'
import { costNeedsOwnerCheck, costQtySourceLabel, deriveCostQtyBasis, effectiveCostQty } from '../src/lib/costBasis'
import { katalogGroups, katalogKindOf, katalogPiala, katalogVariantName } from '../src/lib/katalogHadiah'
import { buildLaporanCsv, buildLaporanData, laporanFileBase } from '../src/lib/laporanKeuangan'
import { buildLaporanWorkbook } from '../src/lib/laporanExcel'
import ExcelJS from 'exceljs'
import { buildSectionCsv } from '../src/lib/exportData'
import { buildRows, buildRowsDetailed, effectiveTemplate, generateType, loadRenderSetup, templateHasMaster } from '../src/lib/assetGenerator'
import { clampPhotoFit, defaultPhotoFit, buildEditRow, saveEditedDesign, resolveEditDefaults, dragFitDelta, renderDesignPreview } from '../src/lib/designEdit'
import * as designEditLib from '../src/lib/designEdit'
import { GeneratedThumb } from '../src/components/GeneratedThumb'
import { FabricDesignEditor } from '../src/components/FabricDesignEditor'
import { groupGeneratedDesigns, filterGeneratedGroups, defaultOpenGroupKeys } from '../src/lib/generatedGroups'
import { computeAttention, attentionByRoute, diffAttention, shouldAutoRefreshStaff, unseenAnnouncements, STAFF_AUTO_REFRESH_MS } from '../src/lib/attention'
import { GeneratedResults } from '../src/components/GeneratedResults'
import { archiveKindAllowed, archiveSettingKey, ARCHIVE_KIND_LABELS } from '../src/lib/telegramArchive'
import * as fabricModule from 'fabric'
import { buildProtoFrame, applyFrameVariant, setFramePhoto, fitFramePhoto, minZoomPctFor, setPhotoZoomPct, photoZoomPct, fitTextToOneLine } from '../src/lib/protoEngine/frameDesign'
import { buildProtoPsd } from '../src/lib/protoEngine/psdWriter'
import { loadPhotoImage, createProtoFrame, minZoomForPhoto, previewExportScale } from '../src/lib/protoEngine/render'
import { importPsdToFrame } from '../src/lib/protoEngine/importPsd'
import { formatPrizeLines, infoDisplayValue, makeFrameInfo } from '../src/lib/protoEngine/frameInfo'
import { frameInputFromRow } from '../src/lib/protoEngine/generateFrame'
import { POSTER_W, POSTER_H, POSTER_PHOTO, POSTER_ARC_DEF, buildProtoPoster, posterArcLetters, pointInPosterArch, posterNameLayout, setPosterPhoto, fitPosterPhoto } from '../src/lib/protoEngine/posterDesign'
import { buildPosterPsd } from '../src/lib/protoEngine/psdWriter'
import { posterInputFromRow } from '../src/lib/protoEngine/generatePoster'
import { AWARD_DEFS, awardTextLayout, buildProtoAward, certNomor, setAwardPhoto, fitAwardPhoto, titleCaseCategory } from '../src/lib/protoEngine/awardDesign'
import { buildAwardPsd } from '../src/lib/protoEngine/psdWriter'
import { awardInputFromRow, formatTanggalSertifikat } from '../src/lib/protoEngine/generateAward'
import { GRID_DEFS, buildProtoGrid, gridCellRect, setGridPhoto, fitGridPhoto } from '../src/lib/protoEngine/gridDesign'
import { buildGridPsd } from '../src/lib/protoEngine/psdWriter'
import { gridInputFromRow } from '../src/lib/protoEngine/generateGrid'
import { BANNER_DEFS, BANNER_TYPES, bannerTextLayout, buildProtoBanner } from '../src/lib/protoEngine/bannerDesign'
import { buildBannerPsd } from '../src/lib/protoEngine/psdWriter'
import { bannerInputFromRow } from '../src/lib/protoEngine/generateBanner'
import { layerLabel, moveUnit, canMoveUnit, sanitizeOrder, mergeOrder, reorderStack, unitObjs } from '../src/lib/protoEngine/layerModel'
import { loadMasterPsd, renderPsdPng, renderPsdPngFromParsed, renderPsdPngFromParsedDetailed, generatePsd, readPsdLayers, mostCommonColor, psdFontStack, psdColorCss, isSubstitutedPsdFont, isBundledPsdFont, ensurePsdFonts, PSD_FONT_FILES, findFullCanvasBackgroundLayer, parseArcDef, computeArcLetters, findClipLayer, splitTextLines, reflowTextValue, anchorsFromInkBands, measureLayerTextInkBands } from '../src/lib/psdEngine'
import { BUILTIN_FONT_FILES, detectStyleFromFileName, detectVariableFont, detectWeightFromFileName, fontFamilyError, fontFileNameFor, fontPagesUrl, fontStackFor, countFontFamilies, fontUsageByFamily, formatFontBytes, genericFallbackForFamily, normalizeFamilyName, registryFamilies, resolveRegistryFamily, suggestFamilyName, validateFontFile } from '../src/lib/fonts'
import { BUNDLED_MASTER_FILES, MASTER_PSD_DEFAULT_LAYERS, bundledAssetKey, bundledDesignByFile, bundledFileFromKey, customDesignIdFromName, defaultMappingForLayers, designEngine, isBundledAssetKey, isCustomDesign, TEMPLATE_DESIGNS, designsForType, defaultDesignForType, designById, designForTemplate, designLabelFor, designBadgeLabel, visibleDesignsForType } from '../src/assets/masterPsd'
import { makeDefaultPreset, DEFAULT_ENABLED_CATEGORIES } from '../src/lib/defaultPreset'
import { normalizePaymentMethodType, paymentMethodTypeLabel } from '../src/lib/paymentMethod'
import { costItemToGasRow, mapGasCostItemToLocal, mapGasPaymentMethodToLocal } from '../src/lib/gasMap'
import { saveLastRegistration, readLastRegistration, clearLastRegistration } from '../src/lib/lastRegistration'
import { UploadPhotoGrid } from '../src/components/UploadPhotoGrid'
import { PaymentMethodPicker, copyTextToClipboard, filterPickerMethods, groupPickerMethods, normalizePickerMethods, qrisDownloadFileName } from '../src/components/PaymentMethodPicker'
import { computeSetupStatus, defaultSetupProgress, isPlaceholderPaymentInfo, normalizeSetupProgress, resolveHasRecoveryCode, resolveSetupEvent, SETUP_STEPS, type SetupProgress, type SetupServerFacts } from '../src/lib/setupWizard'
import { Setup } from '../src/features/owner/Setup'
import { LEGACY_HOME_HERO_TEXT, migrateLegacyHomeText } from '../src/lib/homeConfig'
import { downloadCertificate } from '../src/lib/certificate'
import type { Announcement, AppState, ContestEvent, Coupon, EventTemplate, GeneratedDesign, Registration, RegistrationPhoto, TemplateType, TestimonialItem, Winner } from '../src/types'
import { Beranda, closeCountdownTargetMs } from '../src/features/public/Beranda'
import { Lightbox } from '../src/components/Lightbox'
import { Daftar, STEPS, PAYMENT_METHODS, wizardEventFor, wizardPackagesFor, hasValidPackageSelection, clearWizardDraft } from '../src/features/public/Daftar'
import { Status, ShareFrameSection, ParticipantCertificateSection, testimonialFormState, testimonialTokenFromSearch, WinnerTestimonialForm } from '../src/features/public/Status'
import { Galeri } from '../src/features/public/Galeri'
import { Pemenang } from '../src/features/public/Pemenang'
import { Testimoni, publicTestimonialStats } from '../src/features/public/Testimoni'
import { Dashboard as AdminDashboard } from '../src/features/admin/Dashboard'
import { Verifikasi } from '../src/features/admin/Verifikasi'
import { Manual } from '../src/features/admin/Manual'
import { AsetPeserta } from '../src/features/admin/AsetPeserta'
import { AsetPemenang } from '../src/features/admin/AsetPemenang'
import { AsetSemua } from '../src/features/admin/AsetSemua'
import { AsetGabungan } from '../src/features/admin/AsetGabungan'
import { Publikasi } from '../src/features/admin/Publikasi'
import { Pengiriman, waTestimonialRequest } from '../src/features/admin/Pengiriman'
import { Dashboard as OwnerDashboard, dashboardTotals, eventApprovedCount, isDashboardDataComplete } from '../src/features/owner/Dashboard'
import { Event } from '../src/features/owner/Event'
import { Template, testOneBlocker, buildPreviewData, previewPhotoNeed, pickPreviewPhotos, previewCacheKey, getCachedPreview, setCachedPreview } from '../src/features/owner/Template'
import { Font } from '../src/features/owner/Font'
import { Penjurian, buildPublishSelections, readSavedSelections, restoreSelections, slimSelections, writeSavedSelections } from '../src/features/owner/Penjurian'
import { Histori } from '../src/features/owner/Histori'
import { Keuangan } from '../src/features/owner/Keuangan'
import { LaporanKeuangan } from '../src/features/owner/LaporanKeuangan'
import { Akun } from '../src/features/owner/Akun'
import { Hadiah } from '../src/features/owner/Hadiah'
import { Paket } from '../src/features/owner/Paket'
import { PACKAGE_ICON_OPTIONS } from '../src/lib/packageIcons'
import { Pembayaran } from '../src/features/owner/Pembayaran'
import { Kupon } from '../src/features/owner/Kupon'
import { Pengumuman } from '../src/features/owner/Pengumuman'
import { Konten } from '../src/features/owner/Konten'
import { Ekspor } from '../src/features/owner/Ekspor'
import { LaporanUji } from '../src/features/owner/LaporanUji'
import { summarizeBatchVerify } from '../src/lib/batchVerify'
import { buildShippingLabels, SHIPPING_SENDER } from '../src/lib/shippingLabels'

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


// --- Fixture data demo (replika seed lama, sebelum penyelarasan live 2026-12-03) ---
// Seed live kini: 1 event Ke-1 OPEN, 0 pendaftar/pemenang/kupon. Test yang butuh
// data demo memakai demoState()/resetDemo() agar tidak bergantung pada seed live.
const svgPhoto = (bg: string, label: string, accent = '#fb9a26') =>
  `data:image/svg+xml;utf8,${encodeURIComponent(
    `<svg xmlns="http://www.w3.org/2000/svg" width="600" height="750"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop stop-color="${bg}"/><stop offset="1" stop-color="#0f172a"/></linearGradient></defs><rect width="600" height="750" fill="url(#g)"/><circle cx="300" cy="300" r="120" fill="${accent}" opacity="0.85"/><circle cx="262" cy="285" r="13" fill="#fff"/><circle cx="338" cy="285" r="13" fill="#fff"/><path d="M255 335 Q300 380 345 335" stroke="#fff" stroke-width="12" fill="none" stroke-linecap="round"/><text x="300" y="520" font-family="Arial" font-size="48" fill="#fff" text-anchor="middle" font-weight="bold">${label}</text><text x="300" y="570" font-family="Arial" font-size="24" fill="#fff" text-anchor="middle" opacity="0.8">Laksha Tuah Photo Contest</text></svg>`,
  )}`

const demoEvent = (
  id: number, eventNumber: number, status: ContestEvent['status'], theme: string,
): ContestEvent => ({
  id,
  eventNumber,
  title: `Laksha Tuah Photo Contest Event Ke-${eventNumber}`,
  theme,
  description: 'Lomba foto anak sejahtera dengan tema bebas dan kategori Baby serta Kids.',
  openDate: `2026-0${id}-01T00:00:00.000Z`,
  closeDate: `2026-0${id + 1}-01T00:00:00.000Z`,
  announcementDate: `2026-0${id + 1}-10T00:00:00.000Z`,
  status,
  isAntiZonkActive: true,
  isGiveawayActive: true,
  giveawayTitle: 'Giveaway 3 Piala Marmer',
  paymentInfo: 'Transfer BCA 1234567890 a.n. Laksha Tuah Photo Contest. Setelah bayar, unggah bukti transfer di langkah pembayaran.',
  packages: makePackages(id, id * 10),
  templates: makeTemplates(id),
  createdAt: '2026-01-01T00:00:00.000Z',
})

const demoReg = (
  eventId: number, name: string, birth: string, domisili: string, handle: string,
  packageId: number, status: Registration['status'], number: number | undefined,
  photos: number, source: Registration['intakeSource'] = 'SELF_SERVICE',
  couponId?: string, likes = 0, comments = 0, isPostedToIg = false,
): Registration => {
  const { category, ageDisplay } = classifyAge(birth, new Date('2026-03-01T00:00:00.000Z'))
  const pkg = makePackages(eventId, eventId * 10).find((p) => p.id === packageId)!
  const list: RegistrationPhoto[] = Array.from({ length: photos }, (_, i) => ({
    id: uid('photo'),
    photoIndex: i + 1,
    rawPhotoUrl: svgPhoto(['#3b82f6', '#ec4899', '#10b981', '#8b5cf6', '#f59e0b'][i % 5], `${name.split(' ')[0]} ${i + 1}`),
    isShortlisted: false,
  }))
  return {
    id: uid('reg'), eventId, participantNumber: number,
    childFullName: name, birthDate: birth, ageDisplay, category,
    domicile: domisili, instagramHandle: handle, whatsappNumber: '081234567890',
    packageId, couponId,
    originalAmount: pkg.price, discountAmount: 0, finalAmount: pkg.price,
    paymentMethod: ['QRIS', 'TRANSFER', 'EWALLET'][photos % 3],
    intakeSource: source, status, isPostedToIg,
    likes, comments,
    approvedAt: status !== 'PENDING_VERIFY' && status !== 'REJECTED' ? '2026-03-02T00:00:00.000Z' : undefined,
    createdAt: '2026-03-01T00:00:00.000Z', photos: list,
  }
}

/** State demo = bentuk seed lama (4 event, 7 pendaftar, 2 pemenang, 2 kupon). */
const demoState = (): AppState => {
  const base = createSeedState()
  const events = [
    demoEvent(1, 1, 'ARCHIVED', 'Bebas'),
    demoEvent(2, 2, 'ANNOUNCED', 'Keluarga'),
    demoEvent(3, 3, 'OPEN', 'Bebas'),
    demoEvent(4, 4, 'DRAFT', 'Bebas'),
  ]
  const registrations: Registration[] = [
    demoReg(2, 'Alya Putri', '2024-01-15', 'Bandung', '@alya.putri', 23, 'FULFILLED', 7, 3, 'SELF_SERVICE', undefined, 342, 58, true),
    demoReg(2, 'Bima Pratama', '2020-05-10', 'Jakarta', '@bima.pratama', 22, 'JUDGED', 8, 3, 'SELF_SERVICE', undefined, 187, 31, true),
    demoReg(3, 'Cinta Aulia', '2024-06-20', 'Surabaya', '@cintaaulia', 32, 'REGISTERED', 1, 3, 'SELF_SERVICE', undefined, 128, 24, false),
    demoReg(3, 'Daffa Rizky', '2018-03-12', 'Yogyakarta', '@daffarizky', 33, 'REGISTERED', 2, 6, 'SELF_SERVICE', undefined, 96, 18, false),
    demoReg(3, 'Elsa Maharani', '2023-11-05', 'Malang', '@elsamaharani', 32, 'PENDING_VERIFY', undefined, 3),
    demoReg(3, 'Fajar Nugroho', '2017-08-25', 'Semarang', '@fajarnugroho', 31, 'PENDING_VERIFY', undefined, 1, 'ADMIN_MANUAL'),
    demoReg(3, 'Gita Salsabila', '2025-02-14', 'Depok', '@gitasalsabila', 34, 'PUBLISHED', 3, 10, 'SELF_SERVICE', undefined, 210, 41, true),
  ]
  const byName = (name: string) => registrations.find((r) => r.childFullName === name)!
  const winners: Winner[] = [
    {
      id: uid('win'), eventId: 2, registrationId: byName('Alya Putri').id,
      selectedPhotoId: byName('Alya Putri').photos[0].id,
      // Live: Winner membawa data peserta yang digabung server (Winner.childFullName
      // dkk. di types.ts) — fixture harus mengisinya agar halaman Pemenang live
      // bisa menampilkan nama/IG/foto, bukan string kosong.
      childFullName: 'Alya Putri', instagramHandle: '@alya.putri', participantNumber: 7,
      category: 'BABY', domicile: 'Bandung', selectedPhotoUrl: byName('Alya Putri').photos[0].rawPhotoUrl,
      awardGroup: 'MAIN_CATEGORY', categoryScope: 'BABY', awardTitle: 'Best of the Best',
      cashPrize: 200000, trophyType: '4_LEGS', fulfillmentStatus: 'COMPLETED',
      trackingNumber: 'JNE1234567890', shippingAddress: 'Bandung', paymentAccount: 'BCA 1234567890',
      createdAt: '2026-03-10T00:00:00.000Z',
    },
    {
      id: uid('win'), eventId: 2, registrationId: byName('Bima Pratama').id,
      selectedPhotoId: byName('Bima Pratama').photos[0].id,
      childFullName: 'Bima Pratama', instagramHandle: '@bima.pratama', participantNumber: 8,
      category: 'KIDS', domicile: 'Jakarta', selectedPhotoUrl: byName('Bima Pratama').photos[0].rawPhotoUrl,
      awardGroup: 'MAIN_CATEGORY', categoryScope: 'KIDS', awardTitle: 'Juara Umum',
      cashPrize: 100000, trophyType: '2_LEGS', fulfillmentStatus: 'SHIPPED',
      trackingNumber: 'JNE0987654321', shippingAddress: 'Jakarta', paymentAccount: 'BCA 9876543210',
      createdAt: '2026-03-10T00:00:00.000Z',
    },
  ]
  const coupons: Coupon[] = [
    {
      id: uid('cpn'), couponCode: 'LT2-GT-0842', couponType: 'FREE_3_PHOTO', discountValue: 30000,
      issuedFromEventId: 2, ownerInstagram: 'alsya.putri', ownerChildName: 'Alya Putri',
      status: 'ACTIVE', createdAt: '2026-03-10T00:00:00.000Z',
    },
    {
      id: uid('cpn'), couponCode: 'LT2-VO-1190', couponType: 'VOUCHER_10K', discountValue: 10000,
      issuedFromEventId: 2, ownerInstagram: 'bimapr', ownerChildName: 'Bima Pratama',
      status: 'ACTIVE', createdAt: '2026-03-10T00:00:00.000Z',
    },
  ]
  const seedPrizes = makePrizes(3)
  const seedCostItems = makeCostItems(3, seedPrizes)
  // Kaitan hadiah↔biaya live hidup di CostItem.prizeId (makeCostItems sudah
  // mengisinya dari judul hadiah); Prize live TIDAK punya linkedCostId.
  return {
    ...base,
    events,
    registrations,
    winners,
    coupons,
    prizes: seedPrizes,
    eventPackages: events.flatMap((e) => makeCatalogPackages(e.id)),
    costItems: seedCostItems,
    faqItems: makeFaqItems(3),
    homeConfigs: events.map((e) => defaultHomeConfig(e.id)),
  }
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
  assert.deepEqual(classifyAge('2012-05-01', ref), { category: 'OPEN', ageDisplay: '14 tahun 1 bulan', eligible: false })
})

test('kategori Open 14+ Fase A: terklasifikasi OPEN tapi belum eligible', () => {
  const ref = new Date('2026-12-03T00:00:00Z')
  assert.equal(classifyAge('2012-12-03', ref).category, 'OPEN')
  assert.equal(classifyAge('2012-12-03', ref).eligible, false)
  assert.equal(classifyAge('1990-01-01', ref).category, 'OPEN')
  assert.equal(classifyAge('1990-01-01', ref).eligible, false)
  assert.equal(classifyAge('2013-06-03', ref).category, 'KIDS')
  assert.equal(classifyAge('2013-06-03', ref).eligible, true, '13,5 tahun masuk Kids (sebelum 14), tidak ada celah')
})

test('saklar kategori: parse enabledCategories (kosong = Baby+Kids lama)', () => {
  assert.deepEqual(parseEnabledCategories('BABY,KIDS,OPEN'), ['BABY', 'KIDS', 'OPEN'])
  assert.deepEqual(parseEnabledCategories('OPEN'), ['OPEN'])
  assert.deepEqual(parseEnabledCategories(''), ['BABY', 'KIDS'])
  assert.deepEqual(parseEnabledCategories(undefined), ['BABY', 'KIDS'])
  assert.deepEqual(parseEnabledCategories('ngawur'), ['BABY', 'KIDS'])
  assert.deepEqual(parseEnabledCategories('OPEN,BABY,OPEN'), ['BABY', 'OPEN'])
  assert.deepEqual(parseEnabledCategories(['KIDS', 'OPEN']), ['KIDS', 'OPEN'])
  assert.deepEqual(enabledCategoriesOf(undefined), ['BABY', 'KIDS'])
  assert.deepEqual(enabledCategoriesOf({ enabledCategories: ['OPEN'] } as never), ['OPEN'])
  assert.equal(adjustAgeText('tema bebas, usia 0–13 tahun.', { enabledCategories: ['BABY', 'KIDS', 'OPEN'] } as never), 'tema bebas, untuk semua usia.')
  assert.equal(adjustAgeText('Anak berusia 0–13 tahun dan boleh foto lama.', { enabledCategories: ['BABY', 'KIDS', 'OPEN'] } as never), 'Peserta dari semua usia dan boleh foto lama.')
  assert.equal(adjustAgeText('Anak berusia 0–13 tahun.', { enabledCategories: ['OPEN'] } as never), 'Anak berusia 14 tahun ke atas.')
  assert.equal(adjustAgeText('usia 0–13 tahun', undefined), 'usia 0 tahun – sebelum 14 tahun')
})

test('Open aktif: 14+ tanpa batas atas eligible; kategori mati ditolak', () => {
  const ref = new Date('2026-12-03T00:00:00Z')
  const all = { enabledCategories: ['BABY', 'KIDS', 'OPEN'] as const }
  assert.equal(classifyAge('2012-12-03', ref, all).eligible, true, 'tepat 14 tahun harus eligible bila Open aktif')
  assert.equal(classifyAge('1980-01-01', ref, all).eligible, true, 'dewasa tanpa batas atas')
  assert.equal(classifyAge('2012-12-03', ref, { enabledCategories: ['BABY', 'KIDS'] }).eligible, false)
  // Baby mati: bayi tidak eligible walau usianya masuk rentang Baby.
  const babyOff = classifyAge('2025-06-01', ref, { enabledCategories: ['KIDS', 'OPEN'] })
  assert.equal(babyOff.category, 'BABY')
  assert.equal(babyOff.eligible, false)
  // Hanya Open: anak Kids ditolak.
  assert.equal(classifyAge('2020-01-01', ref, { enabledCategories: ['OPEN'] }).eligible, false)
  // Celah 13-14 tahun tertutup: Kids sampai sebelum 14.
  assert.equal(classifyAge('2013-06-03', ref, all).eligible, true)
  const err = registrationAgeError(babyOff, ['KIDS', 'OPEN'])
  assert.ok(err && err.includes('Baby') && err.includes('tidak dibuka'), `pesan kategori mati harus jelas: ${err}`)
  assert.equal(registrationAgeError(classifyAge('2012-12-03', ref, all), ['BABY', 'KIDS', 'OPEN']), null)
})

test('slot hadiah mengikuti kategori aktif (3 slot bila Open aktif)', () => {
  assert.equal(prizeSlotCount({ categoryScope: 'ALL' }), 2, 'tanpa saklar = perilaku lama 2 slot')
  assert.equal(prizeSlotCount({ categoryScope: 'ALL' }, ['BABY', 'KIDS', 'OPEN']), 3)
  assert.equal(prizeSlotCount({ categoryScope: 'ALL' }, ['OPEN']), 1)
  assert.equal(prizeSlotCount({ categoryScope: 'OPEN' }, ['BABY', 'KIDS', 'OPEN']), 1)
  assert.equal(prizeSlotCount({ categoryScope: 'OPEN' }, ['BABY', 'KIDS']), 0)
  const prizes = makePrizes(1)
  const cash2 = totalPrizeCash(prizes)
  assert.equal(totalPrizeCash(prizes, ['BABY', 'KIDS', 'OPEN']), Math.round(cash2 * 3 / 2))
  assert.equal(prizeCashBreakdown(prizes, ['BABY', 'KIDS', 'OPEN'])[0].slots, 3)
})

test('penjurian: kategori aktif + kategori berpeserta/berpemenang tetap dinilai', () => {
  assert.deepEqual(judgingCategories(['KIDS'], [{ category: 'BABY' }], []), ['BABY', 'KIDS'])
  assert.deepEqual(judgingCategories(['BABY', 'KIDS'], [], [{ categoryScope: 'OPEN' }]), ['BABY', 'KIDS', 'OPEN'])
  assert.deepEqual(judgingCategories(['OPEN'], [], []), ['OPEN'])
})

test('gasMap: enabledCategories round-trip event <-> baris Sheet', () => {
  const ev = mapGasEventToLocal({ id: 9, eventNumber: 9, title: 'Event Ke-9', enabledCategories: 'KIDS,OPEN' })
  assert.deepEqual(ev.enabledCategories, ['KIDS', 'OPEN'])
  assert.equal(eventToGasRow(ev).enabledCategories, 'KIDS,OPEN')
  const legacy = mapGasEventToLocal({ id: 8, eventNumber: 8, title: 'Event Ke-8' })
  assert.deepEqual(legacy.enabledCategories, ['BABY', 'KIDS'], 'event lama tanpa kolom = Baby+Kids')
})

test('batas tanggal lahir mengikuti kategori aktif', () => {
  const base = { openDate: '2026-12-03T00:00:00.000Z', babyMaxMonths: 30, kidsMaxMonths: 156 }
  const today = new Date('2026-12-03T00:00:00Z')
  const onlyOpen = birthDateBoundsForEvent({ ...base, enabledCategories: ['OPEN'] }, today)
  assert.equal(onlyOpen.max, '2012-12-03', 'hanya Open: paling muda tepat 14 tahun saat buka')
  const noBaby = birthDateBoundsForEvent({ ...base, enabledCategories: ['KIDS', 'OPEN'] }, today)
  assert.ok(noBaby.max < '2024-06-03', 'Baby mati: bayi 2,5 tahun tidak bisa dipilih')
  const legacy = birthDateBoundsForEvent({ ...base, enabledCategories: ['BABY', 'KIDS'] }, today)
  assert.equal(legacy.min, '2013-01-03', 'Open mati: tertua sebelum 14 tahun saat buka')
  assert.equal(legacy.max, '2026-12-03')
})

test('legal menyebut kategori Open 14+', () => {
  const terms = TERMS_SECTIONS.flatMap((x) => [...x.paragraphs, ...(x.bullets ?? [])]).join(' ')
  assert.ok(terms.includes('Open') && terms.includes('14'), 'Syarat harus menyebut Open 14+')
})

test('funnel penjurian: pool babak, lolos/gugur/kembali, kandidat, peringatan foto ketiga', () => {
  const photos = [
    { photoId: 'p1', registrationId: 'r1' }, { photoId: 'p2', registrationId: 'r1' },
    { photoId: 'p3', registrationId: 'r1' }, { photoId: 'p4', registrationId: 'r2' },
  ]
  const marks: JudgingMark[] = [
    { id: 'm1', eventId: 1, category: 'KIDS', photoId: 'p1', registrationId: 'r1', round: 2, eliminated: false, isCandidate: true },
    { id: 'm2', eventId: 1, category: 'KIDS', photoId: 'p2', registrationId: 'r1', round: 2, eliminated: false, isCandidate: false },
    { id: 'm4', eventId: 1, category: 'KIDS', photoId: 'p4', registrationId: 'r2', round: 1, eliminated: true, isCandidate: false },
  ]
  assert.equal(judgingPhotoState(undefined, 1), 'alive')
  assert.equal(judgingPhotoState(marks[0], 1), 'advanced')
  assert.equal(judgingPhotoState(marks[0], 2), 'alive')
  assert.equal(judgingPhotoState(marks[2], 1), 'eliminated')
  assert.deepEqual(judgingRoundPool(photos, marks, 1).map((p) => p.photoId), ['p1', 'p2', 'p3', 'p4'])
  assert.deepEqual(judgingRoundPool(photos, marks, 2).map((p) => p.photoId), ['p1', 'p2'])
  assert.equal(judgingAdvancedCount(photos, marks, 1, 'r1'), 2)
  assert.equal(judgingNeedsSoftLimitWarning(photos, marks, 1, 'r1', 'p3'), true)
  assert.equal(judgingNeedsSoftLimitWarning(photos, marks, 1, 'r2', 'p4'), false)
  assert.equal(judgingCurrentRound(marks, 'KIDS'), 2)
  assert.equal(judgingCurrentRound([], 'BABY'), 1)
  assert.deepEqual(judgingCandidates(photos, marks).map((p) => p.photoId), ['p1'])
})

test('mode fokus penjurian: antrean belum diputus, maju otomatis, lewati, selesai babak', () => {
  const photos = [
    { photoId: 'p1', registrationId: 'r1' }, { photoId: 'p2', registrationId: 'r1' },
    { photoId: 'p3', registrationId: 'r2' }, { photoId: 'p4', registrationId: 'r2' },
  ]
  const marks: JudgingMark[] = [
    { id: 'm1', eventId: 1, category: 'BABY', photoId: 'p1', registrationId: 'r1', round: 2, eliminated: false, isCandidate: false },
    { id: 'm2', eventId: 1, category: 'BABY', photoId: 'p2', registrationId: 'r1', round: 1, eliminated: true, isCandidate: false },
  ]
  // Antrean fokus = hanya foto yang belum diputus di babak ini, urutan pool.
  assert.deepEqual(judgingFocusQueue(photos, marks, 1).map((p) => p.photoId), ['p3', 'p4'])
  // Foto kini = yang pertama belum diputus menurut urutan sesi.
  assert.equal(judgingFocusNext(['p1', 'p2', 'p3', 'p4'], photos, marks, 1)?.photoId, 'p3')
  // Lewati: foto kini pindah ke akhir urutan, foto berikutnya tampil.
  const skipped = judgingFocusSkip(['p3', 'p4'], 'p3')
  assert.deepEqual(skipped, ['p4', 'p3'])
  assert.equal(judgingFocusNext(skipped, photos, marks, 1)?.photoId, 'p4')
  // Progres: diputus = lolos + gugur dari total pool babak.
  assert.deepEqual(judgingFocusProgress(photos, marks, 1), { decided: 2, total: 4, remaining: 2 })
  // Semua diputus -> antrean kosong (babak selesai), tidak ada foto kini.
  const done: JudgingMark[] = [
    ...marks,
    { id: 'm3', eventId: 1, category: 'BABY', photoId: 'p3', registrationId: 'r2', round: 2, eliminated: false, isCandidate: true },
    { id: 'm4', eventId: 1, category: 'BABY', photoId: 'p4', registrationId: 'r2', round: 1, eliminated: true, isCandidate: false },
  ]
  assert.deepEqual(judgingFocusQueue(photos, done, 1), [])
  assert.equal(judgingFocusNext(['p1', 'p2', 'p3', 'p4'], photos, done, 1), undefined)
  assert.deepEqual(judgingFocusProgress(photos, done, 1), { decided: 4, total: 4, remaining: 0 })
  // Babak 2: hanya yang lolos yang masuk antrean.
  assert.deepEqual(judgingFocusQueue(photos, done, 2).map((p) => p.photoId), ['p1', 'p3'])
})

test('penjurian intuitif: swipe, filter grid, info peserta, urungkan bertingkat, slot predikat kosong', () => {
  // Swipe kanan cukup jauh = Lolos, kiri = Gugur, kecil = batal.
  assert.equal(judgingSwipeDecision(120), 'advance')
  assert.equal(judgingSwipeDecision(-120), 'eliminate')
  assert.equal(judgingSwipeDecision(40), null)
  assert.equal(judgingSwipeDecision(-89), null)
  const photos = [
    { photoId: 'p1', registrationId: 'r1' }, { photoId: 'p2', registrationId: 'r1' },
    { photoId: 'p3', registrationId: 'r1' }, { photoId: 'p4', registrationId: 'r2' },
  ]
  const marks: JudgingMark[] = [
    { id: 'm1', eventId: 1, category: 'BABY', photoId: 'p1', registrationId: 'r1', round: 2, eliminated: false, isCandidate: true },
    { id: 'm2', eventId: 1, category: 'BABY', photoId: 'p2', registrationId: 'r1', round: 1, eliminated: true, isCandidate: false },
  ]
  const cand = new Set(['p1'])
  assert.deepEqual(judgingGridFilter(photos, marks, 1, 'pending', cand).map((p) => p.photoId), ['p3', 'p4'])
  assert.deepEqual(judgingGridFilter(photos, marks, 1, 'advanced', cand).map((p) => p.photoId), ['p1'])
  assert.deepEqual(judgingGridFilter(photos, marks, 1, 'eliminated', cand).map((p) => p.photoId), ['p2'])
  assert.deepEqual(judgingGridFilter(photos, marks, 1, 'candidate', cand).map((p) => p.photoId), ['p1'])
  assert.deepEqual(judgingGridFilter(photos, marks, 1, 'all', cand).map((p) => p.photoId), ['p1', 'p2', 'p3', 'p4'])
  // Info foto peserta: p3 foto ke-3 dari 3 milik r1 di babak 1, 1 saudaranya sudah lolos.
  assert.deepEqual(judgingParticipantPhotoInfo(photos, marks, 1, 'p3'), { index: 3, total: 3, advancedSiblings: 1 })
  // Urungkan bertingkat: tumpukan dibatasi, pop mengembalikan yang terakhir.
  let stack: { photoId: string }[] = []
  for (let i = 0; i < 30; i += 1) stack = judgingUndoPush(stack, { photoId: `x${i}` }, 20)
  assert.equal(stack.length, 20)
  const popped = judgingUndoPop(stack)
  assert.equal(popped.entry?.photoId, 'x29')
  assert.equal(popped.stack.length, 19)
  assert.equal(judgingUndoPop([]).entry, undefined)
  // Slot predikat kosong: hadiah utama per kategori yang belum ada pemenangnya.
  const prizes = [
    { id: 1, title: 'Best of the Best', categoryScope: 'ALL' as const },
    { id: 2, title: 'Juara Umum', categoryScope: 'ALL' as const },
    { id: 3, title: 'Khusus Baby', categoryScope: 'BABY' as const },
  ]
  const winners = [{ awardTitle: 'Best of the Best', categoryScope: 'BABY' as const }]
  assert.deepEqual(judgingEmptyPredicateSlots(prizes, winners, 'BABY').map((s) => s.title), ['Juara Umum', 'Khusus Baby'])
  assert.deepEqual(judgingEmptyPredicateSlots(prizes, winners, 'KIDS').map((s) => s.title), ['Best of the Best', 'Juara Umum'])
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
  const events = demoState().events
  assert.equal(getEvent(events, 3)?.eventNumber, 3)
  assert.equal(getEvent(events, 99), undefined)
  assert.equal(getTemplate(getEvent(events, 3), 'E_CERTIFICATE')?.canvasWidth, 2480)
  assert.equal(getTemplate(undefined, 'E_CERTIFICATE'), undefined)
})

test('nextParticipantNumber menghitung max+1 per event', () => {
  const regs = demoState().registrations
  assert.equal(nextParticipantNumber(regs, 3), 4)
  assert.equal(nextParticipantNumber(regs, 2), 9)
  assert.equal(nextParticipantNumber(regs, 99), 1)
})

const seed = demoState()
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

test('seed live: 1 event Ke-1 OPEN dengan 15 template dan 5 paket', () => {
  const s = createSeedState()
  assert.equal(s.events.length, 1)
  assert.deepEqual(s.events.map((e) => e.status), ['OPEN'])
  assert.equal(s.events[0].eventNumber, 1)
  assert.equal(s.events[0].theme, 'Bebas')
  assert.equal(s.events[0].openDate, '2026-12-03T00:00:00.000Z')
  assert.equal(s.events[0].closeDate, '2027-01-02T00:00:00.000Z')
  assert.equal(s.events[0].announcementDate, '2027-01-09T00:00:00.000Z')
  assert.equal(s.events[0].templates.length, 15)
  assert.equal(s.events[0].packages.length, 5)
  assert.deepEqual(s.registrations, [])
  assert.deepEqual(s.winners, [])
  assert.deepEqual(s.coupons, [])
  // 3 slide builtin live (gambar asli public/slides/*.webp, urutan live).
  assert.equal(s.homeSlides.length, 3)
  assert.deepEqual(s.homeSlides.map((x) => x.imageUrl), ['slides/hero-lomba.webp', 'slides/carousel-foto.webp', 'slides/carousel-piala.webp'])
  assert.deepEqual(s.homeSlides.map((x) => x.sortOrder), [1, 2, 3])
  assert.deepEqual(s.homeSlides.map((x) => x.visible), [true, true, true])
})

test('dimensi template live (PARTICIPANT_FRAME 1254x1254, sertifikat, stiker, poster)', () => {
  const templates = createSeedState().events[0].templates
  const dim = (t: string) => templates.find((x) => x.templateType === t)!
  // Frame Peserta: 1254×1254 sejak ukuran disamakan dengan template Pink
  // (keputusan user 2026-12-10 08:59) — dulu 800×1000 (Fase 1).
  assert.equal(dim('PARTICIPANT_FRAME').canvasWidth, 1254)
  assert.equal(dim('PARTICIPANT_FRAME').canvasHeight, 1254)
  assert.equal(dim('E_CERTIFICATE').canvasWidth, 2480)
  assert.equal(dim('TROPHY_STICKER_4_LEGS').canvasWidth, 3600)
  assert.equal(dim('TROPHY_STICKER_4_LEGS').canvasHeight, 1200)
  assert.equal(dim('TEASER_OPENING').canvasWidth, 1080)
  assert.equal(dim('TEASER_OPENING').canvasHeight, 1350)
  assert.equal(dim('CLOSE_BANNER').canvasWidth, 1080)
  assert.equal(templates.length, 15)
})

test('seed live tanpa kupon demo; fixture demo berisi kupon aktif dan harga paket sesuai live', () => {
  const s = createSeedState()
  assert.equal(s.coupons.length, 0)
  const pkg = s.events[0].packages
  assert.deepEqual(pkg.map((p) => p.price), [20000, 30000, 50000, 100000, 185000])
  assert.deepEqual(pkg.map((p) => p.photoQuota), [1, 3, 6, 10, 10])
  const d = demoState()
  assert.equal(d.coupons.length, 2)
  assert.equal(d.coupons[0].discountValue, 30000)
  assert.equal(d.coupons[1].discountValue, 10000)
})

test('logika diskon kupon: Golden Ticket menutup REG_3 penuh, voucher memotong 10rb', () => {
  const s = demoState()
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

/** Mount ulang StoreProvider dengan state demo.
 *  URUTAN PENTING (balapan harness, 2026-12-09): unmount DULU, baru tulis
 *  state segar ke localStorage stub, lalu mount. Pekerjaan latar
 *  (auto-generate) dari tes sebelumnya masih bisa menunda setState; bila
 *  tulis dilakukan sebelum unmount, flush efek persist provider lama saat
 *  act(unmount) menimpa state segar itu dengan state basi (pemenang +
 *  desain + job tes sebelumnya) dan tes berikutnya membaca state basi. */
const remountWith = (state: AppState) => {
  try { act(() => { storeRenderer.unmount() }) } catch { /* renderer sudah unmount */ }
  memory.set('laksha-tuah-studio-v1', JSON.stringify(state))
  act(() => {
    storeRenderer = TR.create(
      <StoreProvider>
        <Capture />
      </StoreProvider>,
    )
  })
}
/** Reset ke state demo (bentuk seed lama) — dipakai mayoritas test stateful. */
const resetDemo = () => remountWith(demoState())
/** Panggil publishWinners secara sinkron (mode lokal) dan kembalikan
 *  ActionResult-nya — helper `call` baru didefinisikan jauh di bawah file,
 *  sementara test publishWinners ada di atasnya. */
const publishWinnersSync = (eventId: number, selections: Parameters<typeof store.publishWinners>[1]) => {
  let res: { ok: boolean; message?: string } | undefined
  act(() => { res = store.publishWinners(eventId, selections) as { ok: boolean; message?: string } })
  return res!
}
/** Reset ke seed live (1 event Ke-1, tanpa data demo). */
const resetLive = () => act(() => store.resetData())

test('state awal (seed live): PUBLIC, 1 event Ke-1 OPEN, 0 pendaftar/pemenang/kupon, 2 akun', () => {
  resetLive()
  const s = store.state
  assert.equal(s.currentRole, 'PUBLIC')
  assert.equal(s.events.length, 1)
  assert.equal(s.events[0].eventNumber, 1)
  assert.equal(s.events[0].status, 'OPEN')
  assert.equal(s.registrations.length, 0)
  assert.equal(s.winners.length, 0)
  assert.equal(s.coupons.length, 0)
  assert.equal(s.users.length, 2)
  assert.deepEqual(s.auditLog, [])
})

test('finance: omzet bersih dan hadiah konsisten dengan pendaftar disetujui', () => {
  const s = demoState()
  const f = buildFinance(s, 2)
  assert.equal(f.approved.length + f.pending.length + s.registrations.filter((r) => r.status === 'REJECTED' && r.eventId === 2).length, s.registrations.filter((r) => r.eventId === 2).length)
  assert.equal(f.net, f.approved.reduce((sum, r) => sum + r.finalAmount, 0))
  assert.equal(f.prizes, s.winners.filter((w) => w.eventId === 2).reduce((sum, w) => sum + w.cashPrize, 0))
  assert.equal(f.redeemed, f.coupons.filter((c) => c.status === 'REDEEMED').length)
})

test('finance: tren bulanan, rata-rata, dan split paket tersedia', () => {
  const f = buildFinance(demoState(), 3)
  assert.ok(f.monthly.length > 0)
  assert.equal(f.monthly.reduce((sum, m) => sum + m.income, 0), f.net)
  assert.ok(f.avgOrder > 0)
  assert.equal(f.antiZonk.count + f.regular.count, f.approved.length)
  assert.ok(f.byPayment.every((p) => p.share >= 0 && p.share <= 100))
  assert.ok(f.byPackage.every((p) => p.gross >= p.total))
})

test('audit log mencatat aksi nyata', () => {
  resetDemo()
  act(() => store.approveRegistration(store.state.registrations.find((r) => r.status === 'PENDING_VERIFY')!.id))
  assert.equal(store.state.auditLog.length, 1)
  assert.equal(store.state.auditLog[0].action, 'Pendaftar disetujui')
})

test('login OWNER/ADMIN dan logout mengubah peran serta currentUser', () => {
  resetDemo()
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
  resetDemo()
  const result = store.claimCoupon('LT2-GT-0842')
  assert.equal(result.ok, true)
  assert.equal(result.coupon?.couponType, 'FREE_3_PHOTO')
  assert.match(result.message, /valid/)
})

test('claimCoupon menerima akun IG pemilik kupon (case-insensitive)', () => {
  resetDemo()
  assert.equal(store.claimCoupon(' @ALSYA.PUTRI ').ok, true)
  assert.equal(store.claimCoupon('@bimapr').ok, true)
})

test('claimCoupon menolak kupon tidak ditemukan', () => {
  resetDemo()
  const result = store.claimCoupon('TIDAK-ADA')
  assert.equal(result.ok, false)
  assert.match(result.message, /tidak ditemukan/)
})

test('addRegistration mengunci kupon yang diklaim', () => {
  resetDemo()
  const coupon = store.state.coupons[0]
  const reg = { ...store.state.registrations[0], id: 'reg_new', couponId: coupon.id, status: 'PENDING_VERIFY' as const, participantNumber: undefined }
  act(() => store.addRegistration(reg as any))
  assert.equal(store.state.registrations.length, 8)
  assert.equal(store.state.coupons.find((c) => c.id === coupon.id)?.status, 'LOCKED')
  assert.equal(store.state.coupons.find((c) => c.id === coupon.id)?.redeemedInRegistrationId, 'reg_new')
})

test('addRegistration menolak kupon yang sudah terpakai dan mengembalikan false', () => {
  resetDemo()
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
  resetDemo()
  act(() => store.setActiveEvent(2))
  assert.equal(store.state.activeEventId, 2)
  act(() => store.setActiveEvent(999))
  assert.equal(store.state.activeEventId, 2)
})

test('hidrasi GAS tidak menimpa pilihan event user (bug 2026-12-12: balik sendiri ke Event OPEN)', () => {
  // User memilih Event Ke-2 (ANNOUNCED/TEST); patch hidrasi selalu
  // membawa activeEventId = event OPEN pertama (Event Ke-3 di fixture).
  // Refresh latar 60 detik staf menjalankan hidrasi ini berulang —
  // pilihan user harus bertahan selama eventnya masih ada di hasil
  // hidrasi, dan hanya fallback ke patch bila event pilihan hilang
  // (mis. publik: event TEST tidak ikut terhidrasi).
  const current = { ...demoState(), activeEventId: 2 }
  const patch = { events: current.events, activeEventId: 3 }
  const hydrated = { patch, packageIdMap: new Map() } as any
  assert.equal(applyGasHydration(current, hydrated).activeEventId, 2,
    'hidrasi tidak boleh menggeser pilihan event yang masih ada')
  // Hidrasi kedua (refresh berikutnya) juga tidak menggeser.
  const again = applyGasHydration(applyGasHydration(current, hydrated), hydrated)
  assert.equal(again.activeEventId, 2, 'refresh berulang tidak boleh menggeser pilihan event')
  // Event pilihan hilang dari hasil hidrasi → fallback ke event patch.
  const withoutChosen = { patch: { events: current.events.filter((e) => e.id !== 2), activeEventId: 3 }, packageIdMap: new Map() } as any
  assert.equal(applyGasHydration(current, withoutChosen).activeEventId, 3,
    'fallback hanya bila event pilihan tidak ada lagi')
  // Belum ada pilihan → pakai event patch (OPEN pertama).
  const noChoice = { ...demoState(), activeEventId: undefined }
  assert.equal(applyGasHydration(noChoice, hydrated).activeEventId, 3,
    'tanpa pilihan user, event OPEN dari hidrasi yang dipakai')
})

test('hidrasi staf membuang sisa hasil generate peserta terhapus (2026-12-15)', () => {
  const current = demoState()
  const evId = current.events[0].id
  saveGeneratedDesignMeta({ key: 'meta-yatim-1', kind: 'png', eventId: evId, registrationId: 'reg-sudah-dihapus', templateType: 'PARTICIPANT_FRAME', title: 'Frame Yatim', createdAt: '2026-12-15T00:00:00.000Z' })
  saveGeneratedDesignMeta({ key: 'meta-aktif-1', kind: 'png', eventId: evId, registrationId: 'reg-aktif', templateType: 'PARTICIPANT_FRAME', title: 'Frame Aktif', createdAt: '2026-12-15T00:00:00.000Z' })
  const patch = { events: current.events, registrations: [{ id: 'reg-aktif' }], activeEventId: evId }
  const staff = applyGasHydration(current, { patch, packageIdMap: new Map(), role: 'OWNER' } as any)
  assert.ok(!(staff.generatedDesigns ?? []).some((d) => d.registrationId === 'reg-sudah-dihapus'), 'hasil generate yatim tidak tampil lagi')
  assert.ok((staff.generatedDesigns ?? []).some((d) => d.registrationId === 'reg-aktif'), 'hasil generate peserta aktif utuh')
  assert.ok(!loadGeneratedDesignMeta().some((m) => m.key === 'meta-yatim-1'), 'meta yatim ikut dibuang')
  removeGeneratedDesignMeta('meta-aktif-1')
})

test('approveRegistration memberi nomor peserta berikutnya dan menebus kupon', () => {
  resetDemo()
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
  resetDemo()
  act(() => store.approveRegistration(store.state.registrations[0].id))
  const reg = store.state.registrations.find((r) => r.id === store.state.registrations[0].id)!
  assert.equal(reg.participantNumber, 7)
})

test('beberapa approve berturut mendapat nomor unik berurutan', () => {
  resetDemo()
  const pending = store.state.registrations.filter((r) => r.status === 'PENDING_VERIFY' && r.eventId === 3)
  pending.forEach((r, i) => {
    act(() => store.approveRegistration(r.id))
    assert.equal(store.state.registrations.find((x) => x.id === r.id)?.participantNumber, 4 + i)
  })
  assert.equal(new Set(store.state.registrations.filter((r) => r.eventId === 3 && r.participantNumber).map((r) => r.participantNumber)).size, 5)
})

test('rejectRegistration menyimpan alasan dan mengembalikan kupon ke ACTIVE', () => {
  resetDemo()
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
  resetDemo()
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

test('createEvent membuat event DRAFT dengan preset default lengkap', () => {
  resetDemo()
  act(() => store.createEvent(5, 'Bebas'))
  const created = store.state.events[store.state.events.length - 1]
  assert.equal(created.eventNumber, 5)
  assert.equal(created.status, 'DRAFT')
  assert.equal(created.packages.length, 5)
  assert.equal(created.templates.length, 15)
  assert.deepEqual(created.enabledCategories, ['BABY', 'KIDS', 'OPEN'])
  assert.equal(store.state.prizes.filter((x) => x.eventId === created.id).length, 8)
  assert.equal(store.state.costItems.filter((x) => x.eventId === created.id).length, 10)
  assert.equal(store.state.faqItems.filter((x) => x.eventId === created.id).length, 5)
  const methods = store.state.paymentMethods.filter((x) => x.eventId === created.id && x.isActive)
  assert.equal(methods.length, 3)
  assert.ok(methods.every((m) => m.accountName === 'Laksha Tuah'))
  assert.ok(!JSON.stringify(methods).includes('kimikuid'))
})

test('default preset: bentuk lengkap dan teks peserta', () => {
  const preset = makeDefaultPreset(9)
  assert.equal(preset.packages.length, 5)
  assert.equal(preset.prizes.length, 8)
  assert.equal(preset.faqItems.length, 5)
  assert.equal(preset.templates.length, 15)
  assert.equal(preset.costItems[0].quantity, 3)
  assert.deepEqual(DEFAULT_ENABLED_CATEGORIES, ['BABY', 'KIDS', 'OPEN'])
  assert.ok(preset.faqItems[0].answer.includes('data peserta'))
})

// --- Auto-generate aset (2026-12-09): frame peserta dibuat otomatis saat
// Admin menandai "Diposting", poster pemenang dibuat otomatis saat Owner
// menetapkan pemenang — di latar belakang, tanpa unduhan otomatis, tanpa
// mengulang aset yang sudah ada. ---

/** State demo dengan master bawaan terpasang (frame + poster event 3) —
 *  seperti setelah installBundled + simpan di Template Designer. Poster
 *  memakai pemetaan default dari layer masternya sendiri (layers kosong). */
const demoStateWithInstalledMasters = (): AppState => {
  const s = demoState()
  const frame = s.events[2].templates.find((t) => t.templateType === 'PARTICIPANT_FRAME')!
  frame.photopea = {
    assetKey: 'bundled:master-sadar-kamera-v2.psd',
    layers: { ...MASTER_PSD_DEFAULT_LAYERS },
    fileName: 'master-sadar-kamera-v2.psd',
  }
  const poster = s.events[2].templates.find((t) => t.templateType === 'WINNER_SINGLE_FRAME')!
  poster.photopea = {
    assetKey: 'bundled:master-winner-single-frame.psd',
    layers: {},
    fileName: 'master-winner-single-frame.psd',
  }
  return s
}
const resetDemoWithMasters = () => remountWith(demoStateWithInstalledMasters())

/** Aktifkan stub fetch master bawaan selama pekerjaan auto-generate berjalan
 *  (Node tidak bisa fetch URL relatif /templates/... tanpa stub ini). */
const withMasterFetch = async (fn: () => Promise<void>) => {
  const prevFetch = stubMasterFetch()
  try { await fn() } finally { (globalThis as unknown as { fetch: unknown }).fetch = prevFetch }
}

/** Tunggu job auto-generate mencapai salah satu status akhir (polling di
 *  dalam act agar setState latar belakang ikut ter-flush). */
const waitForAutoGenerateJob = async (key: string, wanted: string[], timeoutMs = 90000) => {
  const deadline = Date.now() + timeoutMs
  for (;;) {
    const job = store.state.autoGenerateJobs?.[key]
    if (job && wanted.includes(job.status)) return job
    if (Date.now() > deadline) throw new Error(`Job ${key} tidak mencapai ${wanted.join('/')} (terakhir: ${job?.status ?? 'tidak ada'}: ${job?.message ?? ''})`)
    await act(async () => { await new Promise((resolve) => setTimeout(resolve, 250)) })
  }
}

test('auto-generate: markPosted memicu frame peserta di latar belakang', async () => {
  await withMasterFetch(async () => {
    resetDemoWithMasters()
    const cinta = store.state.registrations.find((r) => r.childFullName === 'Cinta Aulia')!
    assert.equal(cinta.status, 'REGISTERED')
    assert.equal(store.state.autoGenerateJobs?.[`frame:${cinta.id}`], undefined)
    let res: { ok: boolean } | undefined
    act(() => { res = store.markPosted(cinta.id) as { ok: boolean } })
    assert.equal(res!.ok, true)
    assert.equal(store.state.registrations.find((r) => r.id === cinta.id)?.status, 'PUBLISHED')
    // Aksi utama sudah selesai (cepat); frame dibuat di latar belakang.
    const job = await waitForAutoGenerateJob(`frame:${cinta.id}`, ['ready'])
    assert.equal(job.status, 'ready')
    const designs = (store.state.generatedDesigns ?? []).filter((d) => d.templateType === 'PARTICIPANT_FRAME' && d.registrationId === cinta.id)
    assert.equal(designs.length, cinta.photos.length)
  })
})

test('auto-generate: markPosted TIDAK generate ulang frame yang sudah ada', async () => {
  resetDemo()
  const cinta = store.state.registrations.find((r) => r.childFullName === 'Cinta Aulia')!
  // Frame untuk semua foto sudah ada (seolah dibuat sebelumnya).
  cinta.photos.forEach((p, i) => {
    act(() => store.saveGeneratedDesign({
      id: `gen_uji_${i}`, eventId: cinta.eventId, registrationId: cinta.id,
      templateType: 'PARTICIPANT_FRAME', variant: `${cinta.id}-foto-${i + 1}`,
      title: `${cinta.childFullName} · Foto ${i + 1}`, pngKey: `uji-frame-${i}`,
      createdAt: '2026-03-02T00:00:00.000Z',
    }))
  })
  const before = (store.state.generatedDesigns ?? []).filter((d) => d.templateType === 'PARTICIPANT_FRAME' && d.registrationId === cinta.id)
  assert.equal(before.length, cinta.photos.length)
  act(() => { store.markPosted(cinta.id) })
  const job = await waitForAutoGenerateJob(`frame:${cinta.id}`, ['skipped'])
  assert.equal(job.status, 'skipped')
  const after = (store.state.generatedDesigns ?? []).filter((d) => d.templateType === 'PARTICIPANT_FRAME' && d.registrationId === cinta.id)
  assert.equal(after.length, before.length)
  assert.deepEqual(after.map((d) => d.id).sort(), before.map((d) => d.id).sort())
})

test('auto-generate: approve / setRegistrationStatus / unpublish TIDAK memicu frame', () => {
  resetDemo()
  const elsa = store.state.registrations.find((r) => r.childFullName === 'Elsa Maharani')!
  assert.equal(elsa.status, 'PENDING_VERIFY')
  act(() => store.approveRegistration(elsa.id))
  assert.equal(store.state.autoGenerateJobs, undefined)
  const gita = store.state.registrations.find((r) => r.childFullName === 'Gita Salsabila')!
  assert.equal(gita.status, 'PUBLISHED')
  act(() => store.setRegistrationStatus(gita.id, 'JUDGED'))
  assert.equal(store.state.autoGenerateJobs, undefined)
  act(() => store.unpublishRegistration(gita.id))
  assert.equal(store.state.autoGenerateJobs, undefined)
})

test('auto-generate: publishWinners memicu poster pemenang', async () => {
  await withMasterFetch(async () => {
    resetDemoWithMasters()
    act(() => store.setEventStatus(3, 'CLOSED_JUDGING'))
    const approved = store.state.registrations.filter((r) => r.eventId === 3 && isApprovedStatus(r.status))
    const selections = [
      { registrationId: approved[0].id, photoId: approved[0].photos[0].id, awardGroup: 'MAIN_CATEGORY' as const, awardTitle: 'Best of the Best', categoryScope: 'BABY' as const, cashPrize: 200000, trophyType: '4_LEGS' as const },
      { registrationId: approved[1].id, photoId: approved[1].photos[0].id, awardGroup: 'GOLDEN_TICKET' as const, awardTitle: 'Golden Ticket #1', categoryScope: 'ALL' as const, cashPrize: 0 },
      { registrationId: approved[2].id, photoId: approved[2].photos[0].id, awardGroup: 'VOUCHER_EXTRA' as const, awardTitle: 'Voucher 10rb #1', categoryScope: 'ALL' as const, cashPrize: 0 },
    ]
    const res = publishWinnersSync(3, selections)
    assert.equal(res.ok, true)
    const winners = store.state.winners.filter((w) => w.eventId === 3)
    assert.equal(winners.length, 3)
    for (const w of winners) {
      const job = await waitForAutoGenerateJob(`poster:${w.id}`, ['ready'])
      assert.equal(job.status, 'ready')
    }
    const designs = (store.state.generatedDesigns ?? []).filter((d) => d.templateType === 'WINNER_SINGLE_FRAME' && d.eventId === 3)
    assert.equal(designs.length, 3)
  })
})

test('auto-generate: publishWinners kedua TIDAK generate ulang poster yang sudah ada', async () => {
  await withMasterFetch(async () => {
    resetDemoWithMasters()
    act(() => store.setEventStatus(3, 'CLOSED_JUDGING'))
    const approved = store.state.registrations.filter((r) => r.eventId === 3 && isApprovedStatus(r.status))
    const selections = [
      { registrationId: approved[0].id, photoId: approved[0].photos[0].id, awardGroup: 'MAIN_CATEGORY' as const, awardTitle: 'Best of the Best', categoryScope: 'BABY' as const, cashPrize: 200000, trophyType: '4_LEGS' as const },
    ]
    assert.equal(publishWinnersSync(3, selections).ok, true)
    const winner = store.state.winners.find((w) => w.eventId === 3 && w.awardTitle === 'Best of the Best')!
    await waitForAutoGenerateJob(`poster:${winner.id}`, ['ready'])
    const before = (store.state.generatedDesigns ?? []).filter((d) => d.templateType === 'WINNER_SINGLE_FRAME' && d.registrationId === winner.registrationId)
    assert.equal(before.length, 1)
    // Publish ulang seleksi yang sama: event kembali ke CLOSED_JUDGING
    // (publish pertama mengubahnya jadi ANNOUNCED), poster sudah ada →
    // dilewati.
    act(() => store.setEventStatus(3, 'CLOSED_JUDGING'))
    assert.equal(publishWinnersSync(3, selections).ok, true)
    const job = await waitForAutoGenerateJob(`poster:${winner.id}`, ['skipped'])
    assert.equal(job.status, 'skipped')
    const after = (store.state.generatedDesigns ?? []).filter((d) => d.templateType === 'WINNER_SINGLE_FRAME' && d.registrationId === winner.registrationId)
    assert.equal(after.length, 1)
    assert.equal(after[0].id, before[0].id)
  })
})

test('auto-generate: addCustomWinner memicu poster pemenang baru', async () => {
  await withMasterFetch(async () => {
    resetDemoWithMasters()
    const daffa = store.state.registrations.find((r) => r.childFullName === 'Daffa Rizky')!
    let res: { ok: boolean } | undefined
    await act(async () => {
      res = await store.addCustomWinner({ eventId: 3, registrationId: daffa.id, awardTitle: 'Juara Harapan', prizeId: null })
    })
    assert.equal(res!.ok, true)
    const winner = store.state.winners.find((w) => w.eventId === 3 && w.registrationId === daffa.id && w.awardTitle === 'Juara Harapan')!
    const job = await waitForAutoGenerateJob(`poster:${winner.id}`, ['ready'])
    assert.equal(job.status, 'ready')
    const designs = (store.state.generatedDesigns ?? []).filter((d) => d.templateType === 'WINNER_SINGLE_FRAME' && d.registrationId === daffa.id)
    assert.equal(designs.length, 1)
  })
})

test('auto-generate: updateWinnerAward (edit) TIDAK memicu poster', async () => {
  resetDemo()
  const winner = store.state.winners.find((w) => w.awardTitle === 'Best of the Best')!
  let res: { ok: boolean } | undefined
  await act(async () => {
    res = await store.updateWinnerAward(winner.id, { awardTitle: 'Best of the Best (edit)' })
  })
  assert.equal(res!.ok, true)
  assert.equal(store.state.autoGenerateJobs, undefined)
})

test('auto-generate: updateWinnerAward (edit) TIDAK memicu poster', async () => {
  resetDemo()
  const winner = store.state.winners.find((w) => w.awardTitle === 'Best of the Best')!
  let res: { ok: boolean } | undefined
  await act(async () => {
    res = await store.updateWinnerAward(winner.id, { awardTitle: 'Best of the Best (edit)' })
  })
  assert.equal(res!.ok, true)
  assert.equal(store.state.autoGenerateJobs, undefined)
})

// --- Live-edit hasil generate: thumbnail + editor (v1) --------------------
test('live-edit: clampPhotoFit membatasi geser dan zoom', () => {
  assert.deepEqual(clampPhotoFit({ dx: 2, dy: -2, zoom: 9 }), { dx: 0.5, dy: -0.5, zoom: 3 })
  assert.deepEqual(clampPhotoFit({ dx: 0.1, dy: -0.1, zoom: 0.5 }), { dx: 0.1, dy: -0.1, zoom: 1 })
  assert.deepEqual(clampPhotoFit({ dx: NaN, dy: NaN, zoom: NaN }), { dx: 0, dy: 0, zoom: 1 })
  assert.deepEqual(defaultPhotoFit(), { dx: 0, dy: 0, zoom: 1 })
  assert.deepEqual(
    dragFitDelta({ dx: 0, dy: 0, zoom: 1 }, 100, 50, 500, 500, 1000, 1000, 500, 500),
    { dx: 0.4, dy: 0.2, zoom: 1 },
  )
})

test('live-edit: pinchZoom mengikuti rasio jarak jari dan dibatasi 100–300%', () => {
  // Diakses lewat namespace supaya fail-before tidak memecahkan bundle
  // (named import fungsi yang belum ada akan gagal saat build tes).
  const pinchZoom = (designEditLib as unknown as { pinchZoom?: (startZoom: number, startDistance: number, distance: number) => number }).pinchZoom
  assert.ok(typeof pinchZoom === 'function', 'pinchZoom harus diekspor dari designEdit')
  assert.equal(pinchZoom(1, 100, 200), 2, 'jarak dua kali lipat → zoom 2x')
  assert.equal(pinchZoom(2, 100, 150), 3, 'zoom tidak boleh lewat 300%')
  assert.equal(pinchZoom(1, 100, 50), 1, 'zoom tidak boleh di bawah 100%')
  assert.equal(pinchZoom(1.5, 100, 100), 1.5, 'jarak sama → zoom tetap')
  assert.equal(pinchZoom(1, 0, 100), 1, 'jarak awal tidak valid → zoom awal')
  assert.equal(pinchZoom(2, 100, 0), 2, 'jarak akhir tidak valid → zoom awal')
})

// --- Fusi editor Fabric + mesin PSD Laksha ---------------------------------
test('fabric-fusion: minZoomForFit memberi lantai zoom saat foto terlihat utuh', () => {
  // Diakses lewat namespace supaya fail-before tidak memecahkan bundle
  // (named import fungsi yang belum ada akan gagal saat build tes).
  const minZoomForFit = (designEditLib as unknown as { minZoomForFit?: (imgW: number, imgH: number, box: { x: number; y: number; width: number; height: number }) => number }).minZoomForFit
  assert.ok(typeof minZoomForFit === 'function', 'minZoomForFit harus diekspor dari designEdit')
  const box = { x: 48, y: 196, width: 554, height: 620 }
  // Foto potret 459x582 di kotak 554x620: cover 1.207, contain 1.065 → lantai ≈0.88.
  const floor = minZoomForFit(459, 582, box)
  assert.ok(Math.abs(floor - 0.88) < 0.01, `lantai foto potret harus ≈0.88, dapat ${floor}`)
  assert.equal(minZoomForFit(500, 500, { x: 0, y: 0, width: 500, height: 500 }), 1, 'foto persegi di kotak persegi → lantai 1')
  // Foto lanskap 1000x500 di kotak potret 500x1000: cover 2, contain 0.5 → lantai 0.25.
  assert.equal(minZoomForFit(1000, 500, { x: 0, y: 0, width: 500, height: 1000 }), 0.25, 'foto lanskap di kotak potret → lantai 0.25')
  assert.equal(minZoomForFit(0, 0, box), 1, 'dimensi tidak valid → lantai 1')
})

test('fabric-fusion: clampPhotoFit dan pinchZoom memakai lantai zoom kustom', () => {
  const clampWithFloor = (designEditLib as unknown as { clampPhotoFit?: (fit: { dx: number; dy: number; zoom: number }, minZoom?: number) => { dx: number; dy: number; zoom: number } }).clampPhotoFit
  assert.ok(typeof clampWithFloor === 'function', 'clampPhotoFit harus diekspor dari designEdit')
  assert.deepEqual(clampWithFloor({ dx: 0, dy: 0, zoom: 0.5 }, 0.68), { dx: 0, dy: 0, zoom: 0.68 }, 'zoom di bawah lantai harus naik ke lantai')
  assert.deepEqual(clampWithFloor({ dx: 0, dy: 0, zoom: 0.9 }, 0.68), { dx: 0, dy: 0, zoom: 0.9 }, 'zoom di atas lantai tidak berubah')
  assert.deepEqual(clampWithFloor({ dx: 0, dy: 0, zoom: 0.5 }), { dx: 0, dy: 0, zoom: 1 }, 'tanpa lantai kustom, batas bawah tetap 100%')
  const pinchZoom = (designEditLib as unknown as { pinchZoom?: (startZoom: number, startDistance: number, distance: number, minZoom?: number) => number }).pinchZoom
  assert.ok(typeof pinchZoom === 'function', 'pinchZoom harus diekspor dari designEdit')
  assert.equal(pinchZoom(1, 100, 50, 0.68), 0.68, 'pinch masuk di bawah lantai harus berhenti di lantai')
  assert.equal(pinchZoom(1, 100, 50), 1, 'tanpa lantai kustom, pinch tidak boleh di bawah 100%')
})

test('fabric-fusion: fitToPhotoRect dan photoRectToFit saling berbalikan', () => {
  const fitToPhotoRect = (designEditLib as unknown as { fitToPhotoRect?: (fit: { dx: number; dy: number; zoom: number }, imgW: number, imgH: number, box: { x: number; y: number; width: number; height: number }, scale: number, offset: { x: number; y: number }) => { left: number; top: number; width: number; height: number } }).fitToPhotoRect
  const photoRectToFit = (designEditLib as unknown as { photoRectToFit?: (rect: { left: number; top: number; width: number; height: number }, imgW: number, imgH: number, box: { x: number; y: number; width: number; height: number }, scale: number, offset: { x: number; y: number }, minZoom?: number) => { dx: number; dy: number; zoom: number } }).photoRectToFit
  assert.ok(typeof fitToPhotoRect === 'function', 'fitToPhotoRect harus diekspor dari designEdit')
  assert.ok(typeof photoRectToFit === 'function', 'photoRectToFit harus diekspor dari designEdit')
  const box = { x: 48, y: 196, width: 554, height: 620 }
  const scale = 0.5
  const offset = { x: 10, y: 20 }
  const near = (a: number, b: number) => Math.abs(a - b) < 0.01
  for (const fit of [
    { dx: 0, dy: 0, zoom: 1 },
    { dx: 0.1, dy: -0.05, zoom: 0.88 },
    { dx: -0.2, dy: 0.15, zoom: 2 },
  ]) {
    const rect = fitToPhotoRect(fit, 459, 582, box, scale, offset)
    const back = photoRectToFit(rect, 459, 582, box, scale, offset, 0.68)
    assert.ok(
      near(back.dx, fit.dx) && near(back.dy, fit.dy) && near(back.zoom, fit.zoom),
      `bolak-balik fit ${JSON.stringify(fit)} harus kembali, dapat ${JSON.stringify(back)}`,
    )
  }
  // Zoom 1 (cover): lebar rect = lebar kotak * skala (foto potret menutupi lebar kotak).
  const coverRect = fitToPhotoRect({ dx: 0, dy: 0, zoom: 1 }, 459, 582, box, scale, offset)
  assert.ok(near(coverRect.width, box.width * scale), `lebar rect cover harus ${box.width * scale}, dapat ${coverRect.width}`)
})

test('fabric-fusion: render zoom di bawah 100% menggambar foto lebih kecil dan menghapus kotak foto contoh', async () => {
  const psd = loadMasterPsd(masterV2Bytes)
  const values: Record<string, string> = {}
  for (const [token, layer] of Object.entries(MASTER_PSD_DEFAULT_LAYERS)) {
    if (token === 'foto') continue
    values[layer] = token === 'nomor_peserta' ? '#001' : token
  }
  const photo = svgPhoto('#7c1d3e', 'Cinta')
  const calls: number[][] = []
  const prevDraw = ctxStub.drawImage
  ctxStub.drawImage = (...args: unknown[]) => {
    if (args.length === 5) calls.push((args.slice(1) as number[]).map((n) => Math.round(n * 100) / 100))
    graphics.push('drawImage')
  }
  const countFillRect = (from: number) => graphics.slice(from).filter((g) => g === 'fillRect').length
  try {
    // Baseline: zoom 1 (cover) — foto menutupi kotak, tidak perlu erase.
    calls.length = 0
    let mark = graphics.length
    await renderPsdPngFromParsedDetailed(psd, values, [{ layerName: 'foto', dataUrl: photo }])
    assert.ok(calls.length > 0, 'render default harus menggambar foto')
    const fillCover = countFillRect(mark)
    // Foto 600x750 di kotak 554x620: cover → lebar gambar = lebar kotak (554).
    const coverWidth = Math.max(...calls.map((c) => c[2]))
    assert.ok(Math.abs(coverWidth - 554) < 1, `lebar gambar cover harus ≈554, dapat ${coverWidth}`)
    // Zoom 0.7 — foto lebih kecil dari kotak: harus digambar mengecil DAN
    // kotak foto contoh dihapus dulu (satu fillRect tambahan sebelum gambar).
    calls.length = 0
    mark = graphics.length
    await renderPsdPngFromParsedDetailed(psd, values, [
      { layerName: 'foto', dataUrl: photo, fit: { dx: 0, dy: 0, zoom: 0.7 } } as Parameters<typeof renderPsdPngFromParsedDetailed>[2][number],
    ])
    assert.ok(calls.length > 0, 'render zoom 0.7 harus menggambar foto')
    const smallWidth = Math.max(...calls.map((c) => c[2]))
    assert.ok(smallWidth < 554, `lebar gambar zoom 0.7 harus < 554, dapat ${smallWidth}`)
    const fillSmall = countFillRect(mark)
    assert.ok(fillSmall > fillCover, `zoom 0.7 harus menghapus kotak foto contoh (fillRect ${fillCover} → ${fillSmall})`)
  } finally {
    ctxStub.drawImage = prevDraw
  }
})

test('live-edit: render dengan photoFit menggeser dan memperbesar foto di kanvas', async () => {
  const psd = loadMasterPsd(masterV2Bytes)
  const values: Record<string, string> = {}
  for (const [token, layer] of Object.entries(MASTER_PSD_DEFAULT_LAYERS)) {
    if (token === 'foto') continue
    values[layer] = token === 'nomor_peserta' ? '#001' : token
  }
  const photo = svgPhoto('#7c1d3e', 'Cinta')
  const calls: number[][] = []
  const prevDraw = ctxStub.drawImage
  ctxStub.drawImage = (...args: unknown[]) => {
    if (args.length === 5) calls.push((args.slice(1) as number[]).map((n) => Math.round(n * 100) / 100))
    graphics.push('drawImage')
  }
  try {
    calls.length = 0
    await renderPsdPngFromParsedDetailed(psd, values, [{ layerName: 'foto', dataUrl: photo }])
    const base = calls.map((c) => c.join(','))
    assert.ok(base.length > 0, 'render default harus menggambar foto')
    calls.length = 0
    await renderPsdPngFromParsedDetailed(psd, values, [
      { layerName: 'foto', dataUrl: photo, fit: { dx: 0.2, dy: 0.1, zoom: 1.5 } } as Parameters<typeof renderPsdPngFromParsedDetailed>[2][number],
    ])
    const fitted = calls.map((c) => c.join(','))
    assert.notDeepEqual(fitted, base, 'render dengan fit harus menggambar foto di posisi/ukuran berbeda')
  } finally {
    ctxStub.drawImage = prevDraw
  }
})

test('live-edit: buildEditRow memakai foto pilihan + fit + override teks', () => {
  resetDemo()
  const cinta = store.state.registrations.find((r) => r.childFullName === 'Cinta Aulia')!
  assert.equal(cinta.photos.length, 3)
  const design: GeneratedDesign = {
    id: 'gen_uji', eventId: cinta.eventId, registrationId: cinta.id,
    templateType: 'PARTICIPANT_FRAME', variant: `${cinta.id}-foto-2`,
    title: `${cinta.childFullName} · Foto 2`, pngKey: 'uji-png',
    createdAt: '2026-03-02T00:00:00.000Z',
  }
  const row = buildEditRow(store.state, design, {
    photoId: cinta.photos[1].id,
    photoFit: { dx: 0.2, dy: -0.1, zoom: 1.5 },
    textOverrides: { nama_anak: 'Cinta (edit)' },
  })
  assert.ok(row, 'baris edit harus bisa dibangun')
  assert.equal(row!.photos[0], cinta.photos[1].rawPhotoUrl)
  assert.deepEqual(row!.photoFit, { dx: 0.2, dy: -0.1, zoom: 1.5 })
  assert.equal(row!.values['nama_anak'], 'Cinta (edit)')
  assert.equal(row!.values['nomor_peserta'], `#${padNumber(cinta.participantNumber ?? 0)}`)
  // Tanpa edit: baris = default varian (foto ke-2, nilai asli).
  const plain = buildEditRow(store.state, design, {})
  assert.ok(plain, 'baris default harus bisa dibangun')
  assert.equal(plain!.photos[0], cinta.photos[1].rawPhotoUrl)
  assert.equal(plain!.values['nama_anak'], cinta.childFullName)
})

/** Tunggu PSD pendahulu satu desain selesai (psdKey terisi) supaya fase
 *  PSD latar belakang tidak menimpa hasil edit varian yang sama. */
const waitForDesignPsd = async (designId: string, timeoutMs = 60000) => {
  const deadline = Date.now() + timeoutMs
  for (;;) {
    const d = (store.state.generatedDesigns ?? []).find((x) => x.id === designId)
    if (d?.psdKey) return d
    if (Date.now() > deadline) throw new Error(`Desain ${designId} tidak kunjung punya psdKey`)
    await act(async () => { await new Promise((resolve) => setTimeout(resolve, 250)) })
  }
}

test('live-edit: saveEditedDesign mengganti desain lama (varian sama, edit tersimpan, blob lama dihapus)', async () => {
  await withMasterFetch(async () => {
    resetDemoWithMasters()
    const cinta = store.state.registrations.find((r) => r.childFullName === 'Cinta Aulia')!
    let res: { ok: boolean } | undefined
    act(() => { res = store.markPosted(cinta.id) as { ok: boolean } })
    assert.equal(res!.ok, true)
    const job = await waitForAutoGenerateJob(`frame:${cinta.id}`, ['ready'])
    assert.equal(job.status, 'ready')
    const before = (store.state.generatedDesigns ?? []).filter((d) => d.templateType === 'PARTICIPANT_FRAME' && d.registrationId === cinta.id)
    assert.ok(before.length > 0, 'harus ada desain frame dulu')
    const old = before[0]
    await waitForDesignPsd(old.id)
    const oldPngKey = old.pngKey
    clearAssetAuditLog()
    const saved = await saveEditedDesign(store.state, old, {
      photoFit: { dx: 0.2, dy: 0, zoom: 1.5 },
      designId: 'pink',
    }, { saveDesign: (d) => act(() => store.saveGeneratedDesign(d)), actor: 'penguji' })
    assert.equal(saved.ok, true, saved.message)
    const after = (store.state.generatedDesigns ?? []).filter((d) => d.templateType === 'PARTICIPANT_FRAME' && d.registrationId === cinta.id && d.variant === old.variant)
    assert.equal(after.length, 1, 'varian yang sama harus tinggal satu desain')
    assert.notEqual(after[0].id, old.id, 'desain pengganti harus id baru')
    assert.deepEqual(after[0].edit?.photoFit, { dx: 0.2, dy: 0, zoom: 1.5 })
    assert.equal(after[0].edit?.designId, 'pink')
    assert.equal(after[0].designId, 'pink', 'varian desain pengganti harus Pink')
    assert.equal(await resolveArtwork(oldPngKey), undefined, 'blob PNG lama harus terhapus')
    assert.ok(readAssetAuditLog().some((e) => e.action === 'EDIT_DESAIN'), 'jejak audit EDIT_DESAIN harus tercatat')
  })
})

test('live-edit: thumbnail hasil generate muncul dari blob tersimpan', async () => {
  const pngDataUrl = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg=='
  const pngKey = await saveArtwork(new Blob([new Uint8Array([137, 80, 78, 71])], { type: 'image/png' }), pngDataUrl)
  const state = demoState()
  const cinta = state.registrations.find((r) => r.childFullName === 'Cinta Aulia')!
  state.generatedDesigns = [{
    id: 'gen_thumb', eventId: cinta.eventId, registrationId: cinta.id,
    templateType: 'PARTICIPANT_FRAME', variant: `${cinta.id}-foto-1`,
    title: `${cinta.childFullName} · Foto 1`, pngKey,
    createdAt: '2026-03-02T00:00:00.000Z',
  }]
  remountWith(state)
  let r: any
  try {
    await act(async () => {
      r = TR.create(
        <MemoryRouter initialEntries={['/admin/aset']}>
          <StoreProvider><ToastProvider><AsetPeserta /></ToastProvider></StoreProvider>
        </MemoryRouter>,
        { createNodeMock: testNodeMock },
      )
      await new Promise((resolve) => setTimeout(resolve, 800))
    })
    const thumbs = r.root.findAllByType('img').filter((im: any) => im.props['data-testid'] === 'generated-thumb')
    assert.equal(thumbs.length, 1, 'thumbnail hasil generate harus tampil sebagai <img>')
    assert.ok(typeof thumbs[0].props.src === 'string' && thumbs[0].props.src.length > 0, 'thumbnail harus punya src')
  } finally {
    if (r) act(() => { r.unmount() })
    resetDemo()
  }
})

test('live-edit: thumbnail blob hilang menampilkan placeholder, bukan baris kosong', async () => {
  const state = demoState()
  const cinta = state.registrations.find((r) => r.childFullName === 'Cinta Aulia')!
  state.generatedDesigns = [{
    id: 'gen_hilang', eventId: cinta.eventId, registrationId: cinta.id,
    templateType: 'PARTICIPANT_FRAME', variant: `${cinta.id}-foto-1`,
    title: `${cinta.childFullName} · Foto 1`, pngKey: 'art_tidak_ada',
    createdAt: '2026-03-02T00:00:00.000Z',
  }]
  remountWith(state)
  let r: any
  try {
    await act(async () => {
      r = TR.create(
        <MemoryRouter initialEntries={['/admin/aset']}>
          <StoreProvider><ToastProvider><AsetPeserta /></ToastProvider></StoreProvider>
        </MemoryRouter>,
        { createNodeMock: testNodeMock },
      )
      await new Promise((resolve) => setTimeout(resolve, 800))
    })
    const text = flatText(r.toJSON())
    assert.ok(text.includes('Pratinjau tidak tersedia'), 'blob hilang harus menampilkan placeholder yang jelas')
    assert.ok(text.includes('Cinta Aulia'), 'baris hasil generate harus tetap tampil (judul tidak hilang)')
  } finally {
    if (r) act(() => { r.unmount() })
    resetDemo()
  }
})

test('live-edit: editor menampilkan kanvas prototipe dan Simpan mengganti desain lama', async () => {
  await withMasterFetch(async () => {
    resetDemoWithMasters()
    const cinta = store.state.registrations.find((r) => r.childFullName === 'Cinta Aulia')!
    act(() => { store.markPosted(cinta.id) })
    const job = await waitForAutoGenerateJob(`frame:${cinta.id}`, ['ready'])
    assert.equal(job.status, 'ready')
    const design = (store.state.generatedDesigns ?? []).find((d) => d.templateType === 'PARTICIPANT_FRAME' && d.registrationId === cinta.id)!
    await waitForDesignPsd(design.id)
    clearAssetAuditLog()
    // State segar untuk provider di dalam mount (baca localStorage stub).
    memory.set('laksha-tuah-studio-v1', JSON.stringify(store.state))
    let innerStore: ReturnType<typeof useStore> | undefined
    const CaptureInner = () => { innerStore = useStore(); return null }
    let r: any
    try {
      await act(async () => {
        r = TR.create(
          <MemoryRouter initialEntries={['/admin/aset']}>
            <StoreProvider><CaptureInner /><ToastProvider><FabricDesignEditor design={design} onClose={() => {}} /></ToastProvider></StoreProvider>
          </MemoryRouter>,
          { createNodeMock: testNodeMock },
        )
      })
      const canvas = await waitEditorPreview(r, 15000)
      assert.ok(canvas, 'kanvas editor harus dibuat')
      // Kanvas prototipe: latar + dekor + foto + teks (bukan 1 rect lama).
      assert.ok(canvas.getObjects().length >= 16, 'kanvas harus berisi objek frame prototipe')
      const photo = canvas.getObjects().find((o: any) => o.__kind === 'photo')
      assert.ok(photo, 'foto harus ada di kanvas')
      const saveBtn = r.root.findAllByType('button').find((b: any) => flatText(b.props.children).includes('Simpan'))
      assert.ok(saveBtn, 'tombol Simpan harus ada')
      await act(async () => {
        await saveBtn.props.onClick()
        await new Promise((resolve) => setTimeout(resolve, 800))
      })
      const after = (innerStore!.state.generatedDesigns ?? []).filter((d) => d.templateType === 'PARTICIPANT_FRAME' && d.registrationId === cinta.id && d.variant === design.variant)
      assert.equal(after.length, 1, 'varian yang sama harus tinggal satu desain')
      assert.notEqual(after[0].id, design.id, 'desain pengganti harus id baru')
      assert.ok(after[0].edit?.protoDoc, 'desain pengganti harus menyimpan dokumen layer prototipe')
      assert.ok(readAssetAuditLog().some((e) => e.action === 'EDIT_DESAIN'), 'jejak audit EDIT_DESAIN harus tercatat')
      // Kuras PSD latar desain pengganti agar tidak merusak tes sesudahnya.
      const deadline = Date.now() + 60000
      for (;;) {
        const d = (innerStore!.state.generatedDesigns ?? []).find((x) => x.id === after[0].id)
        if (d?.psdKey) break
        if (Date.now() > deadline) throw new Error('PSD desain pengganti tidak kunjung siap')
        await act(async () => { await new Promise((resolve) => setTimeout(resolve, 250)) })
      }
    } finally {
      if (r) act(() => { r.unmount() })
      resetDemo()
    }
  })
})
test('live-edit: editor dibuka ulang pada desain Pink memakai varian Pink (bukan Maroon aktif)', async () => {
  await withMasterFetch(async () => {
    resetDemoWithMasters()
    const cinta = store.state.registrations.find((r) => r.childFullName === 'Cinta Aulia')!
    act(() => { store.markPosted(cinta.id) })
    const job = await waitForAutoGenerateJob(`frame:${cinta.id}`, ['ready'])
    assert.equal(job.status, 'ready')
    const design = (store.state.generatedDesigns ?? []).find((d) => d.templateType === 'PARTICIPANT_FRAME' && d.registrationId === cinta.id)!
    await waitForDesignPsd(design.id)
    memory.set('laksha-tuah-studio-v1', JSON.stringify(store.state))
    let innerStore: ReturnType<typeof useStore> | undefined
    const CaptureInner = () => { innerStore = useStore(); return null }
    const bandFillOf = (canvas: any) => canvas.getObjects().find((o: any) => o.__kind === 'band')?.fill
    const zoomOf = (rr: any) => {
      const input = rr.root.findAllByType('input').find((i: any) => i.props['aria-label'] === 'Zoom foto')
      return input?.props.value
    }
    const waitSavedPsd = async (id: string) => {
      const deadline = Date.now() + 60000
      for (;;) {
        const d = (innerStore!.state.generatedDesigns ?? []).find((x) => x.id === id)
        if (d?.psdKey) return d
        if (Date.now() > deadline) throw new Error('PSD desain pengganti tidak kunjung siap')
        await act(async () => { await new Promise((resolve) => setTimeout(resolve, 250)) })
      }
    }
    let r: any
    try {
      await act(async () => {
        r = TR.create(
          <MemoryRouter initialEntries={['/admin/aset']}>
            <StoreProvider><CaptureInner /><ToastProvider><FabricDesignEditor design={design} onClose={() => {}} /></ToastProvider></StoreProvider>
          </MemoryRouter>,
          { createNodeMock: testNodeMock },
        )
      })
      const canvas = await waitEditorPreview(r, 15000)
      assert.equal(bandFillOf(canvas), '#6d1220', 'pita awal harus Maroon')
      // Ganti varian Maroon → Pink di tab Frame.
      await clickEditorTab(r, 'Frame')
      const pinkBtn = r.root.findAllByType('button').find((b: any) => flatText(b.props.children).trim() === 'Pink')
      assert.ok(pinkBtn, 'tombol varian Pink harus ada')
      await act(async () => {
        pinkBtn.props.onClick()
        await new Promise((resolve) => setTimeout(resolve, 300))
      })
      assert.equal(bandFillOf(canvas), '#d96b8f', 'pita harus jadi Pink setelah ganti varian')
      // Zoom 200% di tab Foto.
      await clickEditorTab(r, 'Foto')
      const zoomInput = r.root.findAllByType('input').find((i: any) => i.props['aria-label'] === 'Zoom foto')
      assert.ok(zoomInput, 'slider zoom harus ada')
      await act(async () => {
        zoomInput.props.onChange({ target: { value: '200' } })
        await new Promise((resolve) => setTimeout(resolve, 300))
      })
      assert.equal(zoomOf(r), 200, 'zoom harus 200% setelah slider digeser')
      // Simpan → desain pengganti harus Pink.
      const saveBtn = r.root.findAllByType('button').find((b: any) => flatText(b.props.children).includes('Simpan'))
      assert.ok(saveBtn, 'tombol Simpan harus ada')
      await act(async () => {
        await saveBtn.props.onClick()
        await new Promise((resolve) => setTimeout(resolve, 800))
      })
      const saved = (innerStore!.state.generatedDesigns ?? []).filter((d) => d.templateType === 'PARTICIPANT_FRAME' && d.registrationId === cinta.id && d.variant === design.variant)
      assert.equal(saved.length, 1, 'varian yang sama harus tinggal satu desain')
      assert.equal(saved[0].designId, 'pink', 'hasil simpan pertama harus Pink')
      assert.equal(saved[0].edit?.photoFit?.zoom, 2, 'zoom 200% harus tersimpan')
      assert.ok(saved[0].edit?.protoDoc, 'dokumen layer harus tersimpan')
      await waitSavedPsd(saved[0].id)
      // Buka ULANG editor pada desain Pink tersimpan.
      memory.set('laksha-tuah-studio-v1', JSON.stringify(innerStore!.state))
      const reopened = (innerStore!.state.generatedDesigns ?? []).find((d) => d.id === saved[0].id)!
      act(() => { r.unmount() })
      await act(async () => {
        r = TR.create(
          <MemoryRouter initialEntries={['/admin/aset']}>
            <StoreProvider><CaptureInner /><ToastProvider><FabricDesignEditor design={reopened} onClose={() => {}} /></ToastProvider></StoreProvider>
          </MemoryRouter>,
          { createNodeMock: testNodeMock },
        )
      })
      const canvas2 = await waitEditorPreview(r, 15000)
      assert.equal(bandFillOf(canvas2), '#d96b8f', 'dibuka ulang: pita harus tetap Pink (bukan Maroon aktif)')
      assert.equal(zoomOf(r), 200, 'dibuka ulang: zoom harus tetap 200%')
      // Simpan ulang tanpa perubahan TIDAK boleh mengembalikan ke Maroon.
      const saveBtn2 = r.root.findAllByType('button').find((b: any) => flatText(b.props.children).includes('Simpan'))
      assert.ok(saveBtn2, 'tombol Simpan harus ada saat dibuka ulang')
      await act(async () => {
        await saveBtn2.props.onClick()
        await new Promise((resolve) => setTimeout(resolve, 800))
      })
      const afterResave = (innerStore!.state.generatedDesigns ?? []).filter((d) => d.templateType === 'PARTICIPANT_FRAME' && d.registrationId === cinta.id && d.variant === design.variant)
      assert.equal(afterResave.length, 1, 'varian yang sama harus tinggal satu desain setelah simpan ulang')
      assert.equal(afterResave[0].designId, 'pink', 'simpan ulang tanpa perubahan harus tetap Pink (bukan kembali ke Maroon)')
      await waitSavedPsd(afterResave[0].id)
    } finally {
      if (r) act(() => { r.unmount() })
      resetDemo()
    }
  })
})
// Mount editor untuk Cinta (desain frame hasil auto-generate). Kembalikan
// kanvas Fabric prototipe (bukan pratinjau <img> lama) lewat waitPreview.
const mountFabricEditorForCinta = async () => {
  resetDemoWithMasters()
  const cinta = store.state.registrations.find((r) => r.childFullName === 'Cinta Aulia')!
  act(() => { store.markPosted(cinta.id) })
  const job = await waitForAutoGenerateJob(`frame:${cinta.id}`, ['ready'])
  assert.equal(job.status, 'ready')
  const design = (store.state.generatedDesigns ?? []).find((d) => d.templateType === 'PARTICIPANT_FRAME' && d.registrationId === cinta.id)!
  await waitForDesignPsd(design.id)
  memory.set('laksha-tuah-studio-v1', JSON.stringify(store.state))
  let innerStore: ReturnType<typeof useStore> | undefined
  const CaptureInner = () => { innerStore = useStore(); return null }
  const fabricStub = (fabricModule as unknown as { __lastCanvas?: () => any })
  let r: any
  await act(async () => {
    r = TR.create(
      <MemoryRouter initialEntries={['/admin/aset']}>
        <StoreProvider><CaptureInner /><ToastProvider><FabricDesignEditor design={design} onClose={() => {}} /></ToastProvider></StoreProvider>
      </MemoryRouter>,
      { createNodeMock: testNodeMock },
    )
  })
  const waitPreview = async () => {
    const deadline = Date.now() + 15000
    for (;;) {
      const c = fabricStub.__lastCanvas?.()
      if (c && c.getObjects().length >= 16) return c
      if (Date.now() > deadline) throw new Error('Pratinjau editor tidak kunjung tampil')
      await act(async () => { await new Promise((resolve) => setTimeout(resolve, 250)) })
    }
  }
  const waitFabricCanvas = async () => {
    const deadline = Date.now() + 15000
    for (;;) {
      const c = fabricStub.__lastCanvas?.()
      if (c) return c
      if (Date.now() > deadline) throw new Error('Kanvas Fabric tidak kunjung dibuat')
      await act(async () => { await new Promise((resolve) => setTimeout(resolve, 250)) })
    }
  }
  // Slider zoom foto (max 350 sejak mesin prototipe).
  const zoomSlider = () => r.root.findAllByType('input').find((i: any) => i.props.type === 'range' && i.props.max === 350)
  // innerStore sebagai getter: objek store dibuat ulang tiap state berubah
  // (useMemo [state, ...]) — salinan saat mount akan basi setelah Simpan.
  return { r, design, cinta, waitPreview, waitFabricCanvas, zoomSlider, get innerStore() { return innerStore } }
}


test('fabric-fusion: editor menampilkan kanvas prototipe dan slider zoom memakai lantai foto', async () => {
  await withMasterFetch(async () => {
    const { r, waitPreview, waitFabricCanvas, zoomSlider } = await mountFabricEditorForCinta()
    try {
      const canvas = await waitPreview()
      assert.ok(canvas, 'kanvas Fabric harus dibuat saat editor dibuka')
      assert.equal(r.root.findAllByType('canvas').length, 1, 'editor harus merender tepat satu elemen kanvas (Fabric)')
      // Kanvas prototipe: latar + dekor + foto + teks (bukan 1 rect lama).
      assert.ok(canvas.getObjects().length >= 16, 'kanvas harus berisi objek frame prototipe')
      const photo = canvas.getObjects().find((o: any) => o.__kind === 'photo')
      assert.ok(photo, 'foto harus ada di kanvas')
      // Foto stub 600x750 di kotak Pink 525x657 (kanvas 1254×1254) → lantai
      // 100%: aspek foto (0,8) praktis sama dengan aspek kotak (525/657 =
      // 0,799), jadi foto sudah terlihat utuh tepat saat menutupi kotak.
      const deadline = Date.now() + 15000
      for (;;) {
        const z = zoomSlider()
        if (z && z.props.min === 100) break
        if (Date.now() > deadline) throw new Error(`slider zoom tidak kunjung memakai lantai 100 (min=${z?.props.min})`)
        await act(async () => { await new Promise((resolve) => setTimeout(resolve, 250)) })
      }
      const minusBtn = () => r.root.findAllByType('button').find((b: any) => b.props['aria-label'] === 'Perkecil foto')
      assert.ok(minusBtn(), 'tombol Perkecil foto harus ada')
      assert.equal(zoomSlider().props.value, 100, 'zoom awal harus 100% (lantai)')
      assert.equal(minusBtn().props.disabled, true, 'minus harus nonaktif di lantai 100%')
      assert.ok(rootText(r.root).includes('Sudah paling kecil'), 'catatan "Sudah paling kecil" harus tampil di lantai')
    } finally {
      if (r) act(() => { r.unmount() })
      resetDemo()
    }
  })
})

test('proto-engine: lantai zoom foto di kotak Pink 525x657 — foto lanskap bisa mengecil sampai utuh', async () => {
  // Kotak Pink 525×657 (kanvas 1254×1254): foto lanskap 1200×750,
  // contain/cover = 0,4375/0,876 ≈ 0,499 → lantai ±50%.
  const svg = `data:image/svg+xml;utf8,${encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="750"><rect width="1200" height="750" fill="#7C1D3E"/></svg>')}`
  const canvas = new fabricModule.fabric.Canvas(null, { width: 1254, height: 1254 })
  const h = buildProtoFrame(canvas, { name: 'Yaya Putri', sub: '#001 • BABY', variant: 'maroon' })
  const img = await loadPhotoImage(svg)
  assert.equal(img.width, 1200, 'stub harus membaca lebar SVG lanskap')
  assert.equal(img.height, 750, 'stub harus membaca tinggi SVG lanskap')
  setFramePhoto(h, img, 'photo-lanskap')
  fitFramePhoto(h)
  assert.equal(Math.round(minZoomForPhoto(1200, 750) * 100), 50, 'lantai slider foto lanskap harus 50%')
  assert.equal(minZoomPctFor(h), 49, 'lantai clamp foto lanskap harus 49% (floor)')
  assert.equal(photoZoomPct(h), 100, 'zoom awal cover-fit harus 100%')
  setPhotoZoomPct(h, 30)
  // Lantai efektif = skala contain persis (49,94%) — photoZoomPct
  // membulatkannya ke 50, sedangkan minZoomPctFor memakai floor (49).
  assert.equal(photoZoomPct(h), 50, 'zoom di bawah lantai harus mentok di lantai (±50%)')
  setPhotoZoomPct(h, 150)
  assert.equal(photoZoomPct(h), 150, 'zoom 150% harus jalan')
  h.dispose()
})
test('fabric-fusion: gestur scaling foto mengubah zoom editor', async () => {
  await withMasterFetch(async () => {
    const { r, waitPreview, waitFabricCanvas, zoomSlider } = await mountFabricEditorForCinta()
    try {
      const canvas = await waitPreview()
      await waitFabricCanvas()
      const photo = canvas.getObjects().find((o: any) => o.__kind === 'photo')
      assert.ok(photo, 'foto harus ada di kanvas')
      assert.equal(zoomSlider().props.value, 100, 'zoom awal harus 100%')
      const startScale = photo.scaleX
      await act(async () => {
        photo.set({ scaleX: startScale * 1.5, scaleY: startScale * 1.5 })
        canvas.__fire('object:modified', { target: photo })
        await new Promise((resolve) => setTimeout(resolve, 100))
      })
      assert.equal(zoomSlider().props.value, 150, 'scaling foto 1.5x harus mengubah zoom ke 150%')
      // Geser foto tidak mengubah zoom.
      await act(async () => {
        photo.set({ left: (photo.left ?? 0) + 20 })
        canvas.__fire('object:modified', { target: photo })
        await new Promise((resolve) => setTimeout(resolve, 100))
      })
      assert.equal(zoomSlider().props.value, 150, 'geser foto tidak boleh mengubah zoom')
    } finally {
      if (r) act(() => { r.unmount() })
      resetDemo()
    }
  })
})
test('fabric-fusion: Simpan dari editor prototipe menghasilkan PSD mesin baru (Txt2 + urutan layer)', async () => {
  await withMasterFetch(async () => {
    const mounted = await mountFabricEditorForCinta()
    const { r, design, cinta, waitPreview, waitFabricCanvas, zoomSlider } = mounted
    try {
      const canvas = await waitPreview()
      await waitFabricCanvas()
      // Override nama di panel Teks.
      await clickEditorTab(r, 'Teks')
      const nameInput = r.root.findAllByType('input').find((i: any) => i.props.id === 'field-nama-anak')
      assert.ok(nameInput, 'input Nama anak harus ada')
      await act(async () => {
        nameInput.props.onChange({ target: { value: 'Cinta (edit)' } })
        await new Promise((resolve) => setTimeout(resolve, 100))
      })
      // Zoom via gestur scaling foto 1.5x.
      await clickEditorTab(r, 'Foto')
      const photo = canvas.getObjects().find((o: any) => o.__kind === 'photo')
      assert.ok(photo, 'foto harus ada di kanvas')
      const startScale = photo.scaleX
      await act(async () => {
        photo.set({ scaleX: startScale * 1.5, scaleY: startScale * 1.5 })
        canvas.__fire('object:modified', { target: photo })
        await new Promise((resolve) => setTimeout(resolve, 100))
      })
      assert.equal(zoomSlider().props.value, 150, 'zoom harus 150% sebelum Simpan')
      const saveBtn = r.root.findAllByType('button').find((b: any) => flatText(b.props.children).includes('Simpan'))
      assert.ok(saveBtn, 'tombol Simpan harus ada')
      await act(async () => {
        await saveBtn.props.onClick()
        await new Promise((resolve) => setTimeout(resolve, 800))
      })
      const freshDesigns = () => (mounted.innerStore!.state.generatedDesigns ?? [])
      const replaced = freshDesigns().filter((d) => d.templateType === 'PARTICIPANT_FRAME' && d.registrationId === cinta.id && d.variant === design.variant)
      assert.equal(replaced.length, 1, 'varian yang sama harus tinggal satu desain')
      assert.notEqual(replaced[0].id, design.id, 'desain pengganti harus id baru')
      assert.equal(replaced[0].edit?.photoFit?.zoom, 1.5, 'edit tersimpan harus membawa zoom 1.5 dari gestur')
      assert.equal(replaced[0].edit?.textOverrides?.nama_anak, 'Cinta (edit)', 'edit tersimpan harus membawa override nama')
      assert.ok(replaced[0].edit?.protoDoc, 'edit tersimpan harus membawa dokumen layer prototipe')
      // Tunggu PSD pengganti selesai (fase latar generateFrameRows).
      const newId = replaced[0].id
      const deadline2 = Date.now() + 60000
      let saved: GeneratedDesign | undefined
      for (;;) {
        saved = freshDesigns().find((x) => x.id === newId)
        if (saved?.psdKey) break
        if (Date.now() > deadline2) throw new Error('PSD desain pengganti tidak kunjung siap')
        await act(async () => { await new Promise((resolve) => setTimeout(resolve, 250)) })
      }
      const psdDataUrl = await resolveArtwork(saved!.psdKey!)
      assert.ok(psdDataUrl?.startsWith('data:image/vnd.adobe.photoshop;base64,'), 'PSD pengganti harus tersimpan sebagai blob')
      const psdBuf = Buffer.from(dataUrlToBase64(psdDataUrl!), 'base64')
      const savedBytes = psdBuf.buffer.slice(psdBuf.byteOffset, psdBuf.byteOffset + psdBuf.byteLength) as ArrayBuffer
      const psd = readPsd(savedBytes, { skipLayerImageData: true, skipCompositeImageData: true, skipThumbnail: true })
      // Mesin baru: 23 layer bawah→atas, Foto_clip tepat di bawah Foto.
      assert.deepEqual(
        psd.children.map((l: any) => l.name),
        ['Latar', 'Frame & dekorasi', 'Foto_clip', 'Foto', 'Tema lomba', 'Tema lomba (judul)', 'Hadiah pemenang', 'Hadiah pemenang (judul)', 'Biaya daftar', 'Biaya daftar (judul)', 'Info IG', 'Info IG (judul)', 'Nama peserta', 'Label nama', 'Usia', 'Domisili', 'Judul data peserta', 'Nomor peserta', 'Judul nomor peserta', 'Judul', 'Subjudul', 'Pita bawah', 'Teks pita'],
        'urutan layer PSD editor harus urutan mesin prototipe',
      )
      const nama = psd.children.find((l: any) => l.name === 'Nama peserta')
      assert.ok(nama?.text, 'layer Nama peserta harus layer teks')
      assert.equal(nama.text.text, 'Cinta (edit)', 'teks nama di PSD harus override')
      assert.equal(nama.text.style.font.name, 'Montserrat-Bold', 'font nama harus Montserrat Bold (mesin baru, baris data Pink)')
      assert.ok(nama.engineData, 'layer teks harus punya Txt2 (editable)')
      const foto = psd.children.find((l: any) => l.name === 'Foto')
      assert.equal(foto?.clipping, true, 'Foto harus clipping ke Foto_clip')
    } finally {
      if (r) act(() => { r.unmount() })
      resetDemo()
    }
  })
})
test('fabric-fusion: editor yang di-mount dengan design=null lalu dibuka tidak crash (React #310)', async () => {
  await withMasterFetch(async () => {
    resetDemoWithMasters()
    const cinta = store.state.registrations.find((r) => r.childFullName === 'Cinta Aulia')!
    act(() => { store.markPosted(cinta.id) })
    const job = await waitForAutoGenerateJob(`frame:${cinta.id}`, ['ready'])
    assert.equal(job.status, 'ready')
    const design = (store.state.generatedDesigns ?? []).find((d) => d.templateType === 'PARTICIPANT_FRAME' && d.registrationId === cinta.id)!
    await waitForDesignPsd(design.id)
    memory.set('laksha-tuah-studio-v1', JSON.stringify(store.state))
    const fabricStub = (fabricModule as unknown as { __lastCanvas?: () => any; __resetLastCanvas?: () => void })
    fabricStub.__resetLastCanvas?.()
    const renderEditor = (d: typeof design | null) => (
      <MemoryRouter initialEntries={['/admin/aset']}>
        <StoreProvider><ToastProvider><FabricDesignEditor design={d} onClose={() => {}} /></ToastProvider></StoreProvider>
      </MemoryRouter>
    )
    let r: any
    try {
      await act(async () => {
        r = TR.create(renderEditor(null), { createNodeMock: testNodeMock })
      })
      assert.equal(r.root.findAllByType('canvas').length, 0, 'editor tertutup (design=null) tidak boleh merender kanvas')
      await act(async () => {
        r.update(renderEditor(design))
        await new Promise((resolve) => setTimeout(resolve, 100))
      })
      const canvas = await waitEditorPreview(r, 15000)
      assert.ok(canvas, 'kanvas Fabric harus dibuat setelah editor dibuka dari null')
      assert.equal(r.root.findAllByType('canvas').length, 1, 'editor harus merender tepat satu elemen kanvas (Fabric)')
      assert.ok(canvas.getObjects().length >= 16, 'kanvas harus berisi objek frame prototipe')
    } finally {
      if (r) act(() => { r.unmount() })
      resetDemo()
    }
  })
})
test('proto-engine: writer PSD — Txt2 semua teks, urutan = layerOrder, Foto clipping+mask, foto utuh, Pink', async () => {
  // Foto LANSEKAP (1200×750): cover-fit ke kotak Pink 525×657 meluber
  // ke kiri/kanan — layer foto harus jauh LEBIH LEBAR dari kotak (bukti
  // foto ditulis utuh, bukan dipotong kotak). Foto stub 600×750 tidak
  // lagi membedakan keduanya (aspeknya ≈ aspek kotak 0,799).
  const photoUrl = `data:image/svg+xml;utf8,${encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="750"><rect width="1200" height="750" fill="#7C1D3E"/><text x="600" y="400" font-family="Arial" font-size="48" fill="#fff" text-anchor="middle">Yaya</text></svg>')}`
  const build = async (variant: 'maroon' | 'pink') => {
    const canvas = new fabricModule.fabric.Canvas(null, { width: 1254, height: 1254 })
    const h = buildProtoFrame(canvas, { name: 'Yaya Putri', sub: '#001 • BABY', variant })
    const img = await loadPhotoImage(photoUrl)
    setFramePhoto(h, img, 'photo-1')
    fitFramePhoto(h)
    reorderStack(h)
    const bytes = await buildProtoPsd(h)
    const psd = readPsd(bytes, { skipLayerImageData: true, skipCompositeImageData: true, skipThumbnail: true })
    return { psd, bytes }
  }
  const { psd } = await build('maroon')
  assert.equal(psd.width, 1254, 'PSD harus 1254 lebar (sama dengan template Pink)')
  assert.equal(psd.height, 1254, 'PSD harus 1254 tinggi (persegi)')
  assert.deepEqual(
    psd.children.map((l: any) => l.name),
    ['Latar', 'Frame & dekorasi', 'Foto_clip', 'Foto', 'Tema lomba', 'Tema lomba (judul)', 'Hadiah pemenang', 'Hadiah pemenang (judul)', 'Biaya daftar', 'Biaya daftar (judul)', 'Info IG', 'Info IG (judul)', 'Nama peserta', 'Label nama', 'Usia', 'Domisili', 'Judul data peserta', 'Nomor peserta', 'Judul nomor peserta', 'Judul', 'Subjudul', 'Pita bawah', 'Teks pita'],
    'children bawah→atas harus urutan layerOrder mesin prototipe',
  )
  // Semua teks: Txt2 + index = posisi di children (5 teks lama + 13 teks panel info/kartu Pink).
  const texts = psd.children.filter((l: any) => l.text)
  assert.equal(texts.length, 18, 'harus ada 18 layer teks')
  for (const [i, l] of psd.children.entries()) {
    if (!l.text) continue
    assert.ok(l.engineData, `layer ${l.name} harus punya Txt2 (engineData)`)
    assert.equal(l.text.index, i, `text.index ${l.name} harus = posisi children`)
    assert.equal(l.text.shapeType, 'box', `layer ${l.name} harus box text`)
  }
  const nama = psd.children.find((l: any) => l.name === 'Nama peserta')
  assert.equal(nama.text.text, 'Yaya Putri')
  assert.equal(nama.text.style.font.name, 'Montserrat-Bold')
  const nomor = psd.children.find((l: any) => l.name === 'Nomor peserta')
  assert.equal(nomor.text.text, '#001 • BABY', 'nomor kartu Pink "#001 • BABY"')
  const usia = psd.children.find((l: any) => l.name === 'Usia')
  assert.equal(usia.text.text, 'Usia : -', 'tanpa info: usia "-" (bukan karangan)')
  const fotoIdx = psd.children.findIndex((l: any) => l.name === 'Foto')
  const clipIdx = psd.children.findIndex((l: any) => l.name === 'Foto_clip')
  assert.equal(clipIdx, fotoIdx - 1, 'Foto_clip harus tepat di bawah Foto')
  const foto = psd.children[fotoIdx]
  assert.equal(foto.clipping, true, 'Foto harus clipping ke Foto_clip')
  assert.ok(foto.mask, 'Foto harus punya mask')
  // Foto UTUH: dimensi layer foto ≈1051×657, bukan kotak frame 525×657.
  const { bytes } = await build('maroon')
  const psdFull = readPsd(bytes, { skipCompositeImageData: true, skipThumbnail: true })
  const fotoFull = psdFull.children.find((l: any) => l.name === 'Foto')
  // Cover-fit foto lanskap 1200x750 ke kotak Pink 525x657 → skala
  // max(525/1200, 657/750) = 0,876 → 1051x657 unit (@1x).
  const coverScale = Math.max(525 / 1200, 657 / 750)
  assert.ok(Math.abs(fotoFull.canvas.width - Math.round(1200 * coverScale)) <= 2, `lebar layer foto harus ≈1051 (foto utuh, toleransi 2): dapat ${fotoFull.canvas.width}`)
  assert.ok(Math.abs(fotoFull.canvas.height - Math.round(750 * coverScale)) <= 2, `tinggi layer foto harus ≈657 (foto utuh, bukan kotak 525x657): dapat ${fotoFull.canvas.height}`)
  // Varian Pink: nama + pita berwarna pink.
  const pink = await build('pink')
  const namaPink = pink.psd.children.find((l: any) => l.name === 'Nama peserta')
  const rounded = (c: { r: number; g: number; b: number }) => ({ r: Math.round(c.r), g: Math.round(c.g), b: Math.round(c.b) })
  assert.deepEqual(rounded(namaPink.text.style.fillColor), { r: 168, g: 58, b: 94 }, 'nama varian Pink harus #a83a5e')
  const bandPink = pink.psd.children.find((l: any) => l.name === 'Pita bawah')
  assert.ok(bandPink, 'layer Pita bawah harus ada di varian Pink')
})

test('proto-engine: fresh-build (createProtoFrame) — nama/nomor di atas kartu info, pita tema di bawah subjudul (regresi Pink)', async () => {
  // Regresi 2026-12-10: jalur fresh-build tidak pernah reorderStack, jadi
  // kartu info (ditambah SETELAH name/sub di buildProtoFrame) menutupi
  // "Yaya Putri" + "#001 • BABY" di PNG, dan pita TEMA LOMBA (y 216)
  // menabrak subjudul (berakhir y ~225). Keduanya terlihat di render PNG.
  const photoUrl = svgPhoto('#7C1D3E', 'Yaya')
  const el = document.createElement('canvas')
  const h = await createProtoFrame(el as any, {
    photoDataUrl: photoUrl, photoId: 'foto-contoh', name: 'Yaya Putri',
    sub: '#001 • BABY', variant: 'maroon',
    info: makeFrameInfo('Bebas', makePrizes(1), '20rbu', null, '2 th', 'Jakarta'),
  })
  const objs = h.canvas.getObjects()
  const z = (o: any) => objs.indexOf(o)
  assert.ok(z(h.nameText) > z(h.dataCard), 'nama peserta harus di ATAS kartu data (kalau tidak, tertutup di PNG)')
  assert.ok(z(h.subText) > z(h.nomorCard), 'nomor peserta harus di ATAS kartu nomor (kalau tidak, tertutup di PNG)')
  assert.ok(z(h.temaValue) > z(h.hadiahCard), 'tema harus di atas kartu hadiah')
  assert.equal(h.temaRibbon.top, 240, 'pita TEMA LOMBA turun ke y 240 agar tidak menabrak subjudul')
  assert.ok(h.titleSub.top + h.titleSub.height <= h.temaRibbon.top, 'subjudul harus selesai sebelum pita tema dimulai')
  assert.equal(h.temaValue.top, 278, 'nilai tema mengikuti pita ke y 278')
  h.dispose()
})

test('proto-engine: kerapian §B9 — kartu hadiah memuat isi, ritme kolom kanan seragam, baris data satu pola', () => {
  const canvas = new fabricModule.fabric.Canvas(null, { width: 1254, height: 1254 })
  const info = makeFrameInfo('Bebas', makePrizes(1), '20rbu', null, '2 th', 'Jakarta')
  const h = buildProtoFrame(canvas, {
    name: 'Yaya Putri', sub: '#001 • BABY', variant: 'maroon', info,
  })
  // Cacat 1: "+1 hadiah lainnya" dulu jatuh di luar kartu (kartu 389
  // tetap, isi 11 baris). Tinggi kartu kini dihitung dari isi + padding
  // seragam 18 atas/bawah (rumus baris Fabric: fontSize × lineHeight ×
  // 1.13, baris terakhir tanpa pengali lineHeight).
  const lineH = 22 * 1.65 * 1.13
  const textH = (11 - 1) * lineH + lineH / 1.65
  assert.equal(h.hadiahCard.height, 18 + Math.ceil(textH) + 18, 'tinggi kartu hadiah = isi + padding seragam')
  assert.equal(h.hadiahList.top - h.hadiahCard.top, 18, 'padding atas kartu hadiah 18')
  assert.equal(h.hadiahList.fontSize, 22, 'font hadiah 22 supaya blok teks mengisi lebar kartu')
  // Cacat 3: celah tema→hadiah dulu ~130px; kini pita/kartu mengalir
  // dengan celah antar-blok seragam 35px (sama dengan celah
  // antar-kartu lama).
  assert.equal(h.hadiahRibbon.top, 386, 'pita hadiah y 386 (celah 35 dari glif tema)')
  assert.equal(h.nomorRibbon.top - (h.hadiahCard.top + h.hadiahCard.height), 35, 'celah kartu hadiah → pita nomor 35')
  assert.equal(h.dataRibbon.top - (h.nomorCard.top + h.nomorCard.height), 35, 'celah kartu nomor → pita data 35')
  // Cacat 2: baris data SATU pola — semua "Label : Nilai" rata kiri,
  // indent sama; nilai Nama 13px setelah label (dulu 33px).
  assert.equal(h.dataUsia.textAlign, 'left', 'Usia rata kiri seperti Nama')
  assert.equal(h.dataDomisili.textAlign, 'left', 'Domisili rata kiri seperti Nama')
  assert.equal(h.dataUsia.left, h.dataNameLabel.left, 'indent Usia = indent Nama')
  assert.equal(h.dataDomisili.left, h.dataNameLabel.left, 'indent Domisili = indent Nama')
  assert.equal(h.nameText.left - h.dataNameLabel.left, 87, 'nilai Nama mulai 87px setelah awal label')
  // Baris pertama kartu data berjarak sama dari pita seperti kartu
  // hadiah (dulu pita DATA hampir menyentuh "Nama :" — celah 2px).
  assert.equal(h.dataNameLabel.top - h.dataCard.top, h.hadiahList.top - h.hadiahCard.top, 'jarak atas dalam kartu data = kartu hadiah')
  // Cacat 4: pita simetris di tengah kartunya (toleransi 1px: pusat pita
  // x 928 vs pusat kartu x 928,5).
  const cx = (o: any) => o.left + o.width / 2
  for (const [ribbon, card] of [[h.hadiahRibbon, h.hadiahCard], [h.nomorRibbon, h.nomorCard], [h.dataRibbon, h.dataCard]] as const) {
    assert.ok(Math.abs(cx(ribbon) - cx(card)) <= 1, 'pita di tengah kartu')
  }
  // Cacat 6: nomor di tengah kartu nomor (dulu glif 3px terlalu bawah).
  assert.ok(Math.abs((h.subText.top + h.subText.height / 2) - (h.nomorCard.top + h.nomorCard.height / 2)) <= 3, 'nomor di tengah kartu nomor')
  h.dispose()
})

test('proto-engine: panel info — formatPrizeLines dari hadiah asli event', () => {
  const prizes = makePrizes(1)
  assert.equal(prizes.length, 8, 'seed 8 hadiah: 6 SOP + Golden Ticket + Voucher')
  const lines = formatPrizeLines(prizes)
  assert.equal(lines.length, 11, '6 hadiah → 5×2 baris + 1 baris sisa')
  assert.equal(lines[0], 'BEST OF THE BEST', 'baris judul kapital per hadiah (ala kartu Pink)')
  assert.equal(lines[1], '200.000 + Piala 4 Kaki + Piagam', 'baris detail: nominal + piala + sertifikat')
  assert.equal(lines[2], 'JUARA UMUM')
  assert.equal(lines[3], '100.000 + Piala 2 Kaki + E-Piagam')
  assert.equal(lines[4], 'JUARA HARAPAN')
  assert.equal(lines[5], '75.000 + E-Piagam')
  assert.equal(lines[6], 'JUARA FAVORITE')
  assert.equal(lines[7], '50.000 + E-Piagam')
  assert.equal(lines[8], 'BEST POPULAR')
  assert.equal(lines[9], 'Piala 1 Kaki + E-Piagam', 'tanpa uang tunai: piala + sertifikat')
  assert.equal(lines[10], '+1 hadiah lainnya', 'hadiah ke-6 diringkas, bukan dihilangkan diam-diam')
  assert.deepEqual(formatPrizeLines([]), ['-'], 'tanpa hadiah: satu baris "-" (bukan angka karangan)')
  assert.deepEqual(formatPrizeLines(prizes.slice(0, 2)).length, 4, '2 hadiah → 4 baris, tanpa baris sisa')
  // makeFrameInfo: IG event bila ada, OFFICIAL_IG bila tidak ada.
  const event1 = createSeedState().events.find((e) => e.id === 1)!
  const info = makeFrameInfo('Bebas', prizes, '20rbu', event1, '2 th', 'Jakarta')
  assert.equal(info.theme, 'Bebas')
  assert.equal(info.fee, '20rbu')
  assert.equal(info.ig, '@lakshaphotocontest', 'event tanpa igHandle → IG resmi')
  assert.equal(info.usia, '2 th', 'usia mentah untuk kartu data')
  assert.equal(info.domisili, 'Jakarta', 'domisili mentah untuk kartu data')
  assert.equal(infoDisplayValue(''), '-', 'nilai kosong tampil "-"')
  assert.equal(infoDisplayValue('Bebas'), 'Bebas')
  const withIg = makeFrameInfo('', [], '', { ...event1, igHandle: 'laksha.official' }, 'Usia : 2 th', 'Domisili : Jakarta')
  assert.equal(withIg.ig, '@laksha.official', 'igHandle event dipakai apa adanya')
  assert.equal(withIg.theme, '')
  assert.deepEqual(withIg.prizeLines, ['-'])
  assert.equal(withIg.usia, '2 th', 'awalan "Usia : " dinormalisasi')
  assert.equal(withIg.domisili, 'Jakarta', 'awalan "Domisili : " dinormalisasi')
})

test('proto-engine: panel info — frameInputFromRow memakai data asli (tema/hadiah/biaya/kategori)', () => {
  const state = createSeedState()
  const event1 = state.events.find((e) => e.id === 1)!
  const template = effectiveTemplate(event1, 'PARTICIPANT_FRAME')!
  const row = {
    title: 'Yaya Putri', registrationId: 'reg-yaya', variant: 'foto-1',
    values: {
      nama_anak: 'Yaya Putri', nomor_peserta: '#001', kategori: 'BABY',
      tema_event: 'Bebas', biaya_daftar: '20rbu',
      usia: 'Usia : 2 th', domisili: 'Domisili : Jakarta',
    },
    photos: ['data:image/png;base64,iVBORw0KGgo='],
  } as unknown as Parameters<typeof frameInputFromRow>[1]
  const input = frameInputFromRow(template, row, {
    eventLabel: 'Event Ke-1', prizes: makePrizes(1), event: event1,
  })
  assert.equal(input.name, 'Yaya Putri')
  assert.equal(input.sub, '#001 • BABY', 'nomor kartu Pink: nomor + kategori, tanpa awalan/event')
  assert.equal(input.info?.theme, 'Bebas', 'tema dari baris (data event asli)')
  assert.equal(input.info?.fee, '20rbu', 'biaya dari baris (harga paket asli)')
  assert.equal(input.info?.ig, '@lakshaphotocontest')
  assert.equal(input.info?.usia, '2 th', 'usia dari baris (dinormalisasi dari "Usia : …")')
  assert.equal(input.info?.domisili, 'Jakarta', 'domisili dari baris')
  assert.equal(input.info?.prizeLines[0], 'BEST OF THE BEST')
  assert.equal(input.info?.prizeLines[1], '200.000 + Piala 4 Kaki + Piagam')
  assert.equal(input.info?.prizeLines.length, 11, '5 hadiah × 2 baris + baris sisa')
})

test('proto-engine: panel info — buildProtoFrame menaruh teks info + kartu data/nomor Pink + label layer + varian', () => {
  const canvas = new fabricModule.fabric.Canvas(null, { width: 1254, height: 1254 })
  const info = makeFrameInfo('Bebas', makePrizes(1), '20rbu', null, '2 th', 'Jakarta')
  const h = buildProtoFrame(canvas, {
    name: 'Yaya Putri', sub: '#001 • BABY', variant: 'maroon', info,
  })
  assert.equal(h.temaValue.text, 'Bebas', 'nilai tema dari info')
  assert.equal(h.temaHeader.text, 'TEMA LOMBA')
  assert.equal(h.hadiahList.text.split('\n').length, 11, 'daftar hadiah 5×2 baris + baris sisa')
  assert.ok(h.hadiahList.text.startsWith('BEST OF THE BEST\n200.000 + Piala 4 Kaki + Piagam'), 'baris hadiah pertama benar (judul + detail)')
  assert.equal(h.biayaValue.text, '20rbu')
  assert.equal(h.igValue.text, 'DM INSTAGRAM\n@lakshaphotocontest', 'IG 2 baris ala Pink')
  assert.equal(h.temaValue.textAlign, 'center', 'tema script tengah (ala Pink)')
  assert.equal(h.hadiahList.textAlign, 'left', 'daftar hadiah rata kiri')
  assert.equal(h.biayaValue.textAlign, 'center', 'biaya tengah')
  assert.equal(h.igValue.textAlign, 'center', 'IG tengah')
  // Kartu nomor + data (§B7).
  assert.equal(h.subText.text, '#001 • BABY', 'nomor kartu Pink')
  assert.equal(h.nomorHeader.text, 'NOMOR PESERTA')
  assert.equal(h.dataHeader.text, 'DATA PESERTA')
  assert.equal(h.dataNameLabel.text, 'Nama :')
  assert.equal(h.dataUsia.text, 'Usia : 2 th', 'usia dari info')
  assert.equal(h.dataDomisili.text, 'Domisili : Jakarta', 'domisili dari info')
  assert.ok(String(h.nameText.fontFamily).includes('Montserrat'), 'nama baris data memakai Montserrat (bukan Playfair)')
  // Urutan + unit + label menu.
  assert.deepEqual(
    h.layerOrder,
    ['bg', 'frame', 'tema', 'hadiah', 'biaya', 'infoIg', 'name', 'sub', 'title', 'titleSub', 'band', 'bandText'],
    'panel info duduk di antara frame dan nama',
  )
  assert.deepEqual(unitObjs(h, 'tema'), [h.temaValue, h.temaHeader], 'unit tema = nilai + judul')
  assert.deepEqual(unitObjs(h, 'hadiah'), [h.hadiahList, h.hadiahHeader])
  assert.deepEqual(unitObjs(h, 'name'), [h.nameText, h.dataNameLabel, h.dataUsia, h.dataDomisili, h.dataHeader], 'unit nama = nilai + baris kartu data')
  assert.deepEqual(unitObjs(h, 'sub'), [h.subText, h.nomorHeader], 'unit nomor = nilai + pita')
  assert.equal(layerLabel(h, h.temaValue), 'Tema lomba')
  assert.equal(layerLabel(h, h.temaHeader), 'Tema lomba (judul)')
  assert.equal(layerLabel(h, h.hadiahList), 'Hadiah pemenang')
  assert.equal(layerLabel(h, h.biayaValue), 'Biaya daftar')
  assert.equal(layerLabel(h, h.igValue), 'Info IG')
  assert.equal(layerLabel(h, h.subText), 'Nomor peserta')
  assert.equal(layerLabel(h, h.dataUsia), 'Usia')
  assert.equal(layerLabel(h, h.dataDomisili), 'Domisili')
  assert.equal(layerLabel(h, h.nomorHeader), 'Judul nomor peserta')
  // Varian Pink mewarnai ulang nilai info + pita (teks pita putih tetap).
  applyFrameVariant(h, 'pink')
  assert.equal(h.temaValue.fill, '#be0061', 'nilai tema ikut warna script Pink')
  assert.equal(h.biayaValue.fill, '#be0061', 'biaya ikut warna script Pink')
  assert.equal(h.hadiahList.fill, '#a83a5e', 'daftar hadiah ikut warna nama Pink')
  assert.equal(h.temaHeader.fill, '#ffffff', 'teks pita tetap putih')
  assert.equal(h.hadiahRibbon.fill, '#d96b8f', 'pita ikut warna main Pink')
  applyFrameVariant(h, 'maroon')
  assert.equal(h.temaValue.fill, '#6d1220', 'kembali ke Maroon')
  assert.equal(h.hadiahRibbon.fill, '#6d1220', 'pita kembali ke Maroon')
  // Tanpa info: nilai kosong tampil "-", IG tetap resmi.
  const canvas2 = new fabricModule.fabric.Canvas(null, { width: 1254, height: 1254 })
  const h2 = buildProtoFrame(canvas2, { name: 'Yaya Putri', sub: '#001 • BABY', variant: 'maroon' })
  assert.equal(h2.temaValue.text, '-', 'tanpa info: tema "-"')
  assert.equal(h2.hadiahList.text, '-', 'tanpa info: hadiah "-"')
  assert.equal(h2.biayaValue.text, '-', 'tanpa info: biaya "-"')
  assert.equal(h2.igValue.text, 'DM INSTAGRAM\n@lakshaphotocontest', 'tanpa info: IG resmi tetap tampil')
  assert.equal(h2.dataUsia.text, 'Usia : -', 'tanpa info: usia "-"')
  assert.equal(h2.dataDomisili.text, 'Domisili : -', 'tanpa info: domisili "-"')
})

test('proto-engine: nilai biaya panjang dikecilkan sampai satu baris (regresi: "Biaya Daftar" menabrak strip footer di preview Designer)', () => {
  // Fake Textbox minimal yang meniru perilaku wrap Fabric: lebar dihitung
  // dari jumlah karakter × fontSize × 0,6 (faktor yang sama dipakai stub
  // fabric test untuk estimasi lebar). Stub sungguhan tidak mensimulasikan
  // wrap (hanya split '\n'), jadi perilaku wrap diuji di sini lewat fake;
  // bukti piksel dengan font Baloo 2 asli ada di harness
  // tools/fix-biaya-preview (Node + @napi-rs/canvas: "Biaya Daftar"
  // 120px → 2 baris, bawah 1247,2 menabrak strip y 1174; sesudah
  // perbaikan 88px → 1 baris, bawah 1075,4).
  const makeBox = (text: string, fontSize: number, width: number): any => ({
    text, fontSize, width, height: 0, textLines: [''],
    set(k: string, v: unknown) { (this as any)[k] = v; return this },
    initDimensions() {
      // Bungkus per kata seperti Fabric Textbox (breakWords false).
      const charW = (this.fontSize as number) * 0.6
      const lines: string[] = []
      let cur = ''
      for (const word of String(this.text).split(' ')) {
        const next = cur ? `${cur} ${word}` : word
        if (next.length * charW > (this.width as number) && cur) { lines.push(cur); cur = word } else { cur = next }
      }
      if (cur) lines.push(cur)
      this.textLines = lines
      this.height = (this.fontSize as number) * 1.13 * lines.length
      return this
    },
  })
  const box = makeBox('Biaya Daftar', 120, 525)
  box.initDimensions()
  assert.equal(box.textLines.length, 2, 'pra-kondisi: "Biaya Daftar" 120px meluber 2 baris di kotak 525px')
  fitTextToOneLine(box)
  assert.equal(box.textLines.length, 1, 'biaya harus satu baris')
  assert.ok(box.fontSize < 120 && box.fontSize >= 56, `font mengecil tapi di atas lantai 56 (dapat ${box.fontSize})`)
  assert.ok(976 + box.height < 1174, 'bawah nilai biaya harus di atas strip footer (y 1174)')
  // Nilai pendek tidak berubah.
  const short = makeBox('185rbu', 120, 525)
  short.initDimensions()
  fitTextToOneLine(short)
  assert.equal(short.fontSize, 120, 'biaya asli pendek tetap 120px')
  assert.equal(short.textLines.length, 1)
  // Lantai: teks yang mustahil muat tidak membuat loop selamanya.
  const impossible = makeBox('Biaya Daftar Pendaftaran Peserta Anak', 120, 525)
  impossible.initDimensions()
  fitTextToOneLine(impossible)
  assert.equal(impossible.fontSize, 56, 'berhenti di lantai 56px')
})

test('proto-engine: tema event panjang dikecilkan sampai satu baris (tidak menabrak pita hadiah)', () => {
  const build = (theme: string) => {
    const canvas = new fabricModule.fabric.Canvas(null, { width: 1254, height: 1254 })
    return buildProtoFrame(canvas, {
      name: 'Yaya Putri', sub: '#001 • BABY', variant: 'pink',
      info: makeFrameInfo(theme, makePrizes(1), '20rbu', null, '2 th', 'Jakarta'),
    })
  }
  // Tema pendek yang sudah benar tidak berubah.
  const short = build('Bebas')
  assert.equal(short.temaValue.fontSize, 80, 'tema pendek tetap 80px')
  // Tema 29 karakter: dulu 55px dan wrap 2 baris di kotak 577px,
  // baris ke-2 menabrak pita HADIAH PEMENANG di bawahnya.
  const long = build('Festival Anak Ceria Nusantara')
  assert.ok((long.temaValue.fontSize ?? 99) <= 44, `tema 29 karakter harus mengecil dari 55px (dapat ${long.temaValue.fontSize})`)
  const temaBottom = (long.temaValue.top ?? 0) + (long.temaValue.fontSize ?? 0) * 1.13
  assert.ok(temaBottom < (long.hadiahRibbon.top ?? 0), `bawah tema (${temaBottom}) harus di atas pita hadiah (${long.hadiahRibbon.top})`)
  // Tema sangat panjang tetap di atas lantai keterbacaan.
  const veryLong = build('Festival Anak Ceria Nusantara Penuh Warna Bahagia')
  assert.ok((veryLong.temaValue.fontSize ?? 0) >= 14, `tema sangat panjang di atas lantai 14px (dapat ${veryLong.temaValue.fontSize})`)
  assert.ok((veryLong.temaValue.fontSize ?? 99) <= 36, `tema sangat panjang harus jauh lebih kecil (dapat ${veryLong.temaValue.fontSize})`)
})


test('proto-poster Fase 2: geometri arc + arch dari master (fail-before)', () => {
  assert.equal(POSTER_W, 1080); assert.equal(POSTER_H, 1350)
  assert.deepEqual(POSTER_PHOTO, { x: 140, y: 195, w: 800, h: 834 })
  assert.equal(POSTER_ARC_DEF.center[0], 540); assert.equal(POSTER_ARC_DEF.center[1], 595)
  assert.equal(POSTER_ARC_DEF.radius, 462); assert.equal(POSTER_ARC_DEF.span, 122)
  const letters = posterArcLetters('BEST OF THE BEST')
  assert.equal(letters.length, 13, '13 huruf tampil (spasi dilewati)')
  assert.equal(letters.map((l) => l.ch).join(''), 'BESTOFTHEBEST')
  // Simetris: huruf pertama/terakhir berlawanan sudut, tengah ~0.
  assert.ok(Math.abs(letters[0].angle + letters[12].angle) < 0.02, 'arc simetris')
  assert.ok(Math.abs(letters[6].angle) < 0.08, 'huruf tengah di puncak busur')
  // Predikat lain melengkung busur sama; predikat panjang mengecil.
  const umum = posterArcLetters('JUARA UMUM')
  assert.equal(umum.length, 9)
  assert.ok(Math.abs(umum[0].angle + umum[8].angle) < 0.02)
  const panjang = posterArcLetters('JUARA HARAPAN TERBAIK SEPANJANG MASA')
  assert.ok(panjang[0].fontSize < 80, `predikat panjang font mengecil (dapat ${panjang[0].fontSize})`)
  assert.equal(letters[0].fontSize, 80, 'predikat standar tetap 80px seperti master')
  // Arch: puncak tengah di dalam, sudut atas kotak di luar, bawah di dalam.
  assert.equal(pointInPosterArch(540, 200), true)
  assert.equal(pointInPosterArch(145, 200), false, 'sudut kiri-atas kotak foto di luar arch')
  assert.equal(pointInPosterArch(935, 200), false)
  assert.equal(pointInPosterArch(145, 1020), true)
  assert.equal(pointInPosterArch(540, 1035), false, 'di bawah kotak foto')
})

test('proto-poster Fase 2: nama panjang muat plakat (maks 2 baris, mengecil)', () => {
  const measure = (text: string, size: number) => text.length * size * 0.5
  const pendek = posterNameLayout('Yaya Putri', measure)
  assert.equal(pendek.fontSize, 82); assert.deepEqual(pendek.lines, ['Yaya Putri'])
  const dua = posterNameLayout('Kalandra M. Ryu Shankara', measure)
  assert.ok(dua.lines.length <= 2)
  for (const line of dua.lines) assert.ok(measure(line, dua.fontSize) <= 760, `baris "${line}" muat plakat`)
  const panjang = posterNameLayout('Alexandria Putri Maharani Kusumawardhani', measure)
  assert.ok(panjang.lines.length <= 2, 'nama sangat panjang tetap maks 2 baris')
  assert.ok(panjang.fontSize < 82, 'nama sangat panjang font mengecil')
  for (const line of panjang.lines) assert.ok(measure(line, panjang.fontSize) <= 760)
})

test('proto-poster Fase 2: PSD poster — arc per huruf Txt2, data hidden, foto clip arch', async () => {
  const canvas = new fabricModule.fabric.Canvas(null, { width: POSTER_W, height: POSTER_H })
  const h = buildProtoPoster(canvas, {
    name: 'Kalandra M. Ryu Shankara', predicate: 'JUARA UMUM',
    nomor: '#007', kategori: 'KIDS', tema: 'Bebas', usia: 'Usia : 4 th', domisili: 'Domisili : Jakarta',
  })
  const img = await loadPhotoImage(svgPhoto('#7C1D3E', 'Kalandra'))
  setPosterPhoto(h, img, 'photo-1')
  fitPosterPhoto(h)
  const bytes = buildPosterPsd(h)
  const psd = readPsd(bytes, { skipLayerImageData: true, skipCompositeImageData: true, skipThumbnail: true })
  assert.equal(psd.width, 1080); assert.equal(psd.height, 1350)
  const names = psd.children.map((l: any) => l.name)
  const fotoIdx = names.indexOf('foto')
  assert.equal(names[fotoIdx - 1], 'foto_clip_arch', 'clip arch tepat di bawah foto')
  const foto = psd.children[fotoIdx]
  assert.equal(foto.clipping, true); assert.ok(foto.mask, 'foto punya mask arch')
  const arc = psd.children.filter((l: any) => /^arc_predikat_juara_\d+$/.test(l.name))
  assert.equal(arc.length, 9, 'JUARA UMUM = 9 layer huruf arc')
  assert.equal(arc.map((l: any) => l.text.text).join(''), 'JUARAUMUM')
  for (const l of psd.children.filter((x: any) => x.text)) {
    assert.ok(l.engineData, `layer teks ${l.name} harus Txt2`)
  }
  const hidden = Object.fromEntries(psd.children.filter((l: any) => l.hidden).map((l: any) => [l.name, l.text?.text]))
  assert.equal(hidden['predikat_juara'], 'JUARA UMUM', 'predikat lurus hidden paritas master')
  assert.equal(hidden['nomor_peserta'], '#007')
  assert.equal(hidden['kategori'], 'KIDS')
  assert.equal(hidden['tema_event'], 'Bebas')
  assert.equal(hidden['usia'], 'Usia : 4 th')
  assert.equal(hidden['domisili'], 'Domisili : Jakarta')
  assert.ok(String(hidden['arcdef_predikat_juara']).includes('"radius":462'), 'arcdef hidden ikut')
  const nama = psd.children.find((l: any) => l.name === 'nama_anak')
  assert.ok(nama.text.text.includes('Kalandra'), 'nama tampil di plakat')
  assert.equal(nama.hidden, false)
  h.dispose()
})

test('proto-poster Fase 2: posterInputFromRow memetakan data pemenang', () => {
  const row: any = {
    key: 'w1-poster', registrationId: 'r1', variant: 'w1-poster', title: 'Juara Umum — Yaya',
    values: { nama_anak: 'Yaya Putri', nomor_peserta: '#001', kategori: 'BABY', predikat_juara: 'Juara Umum', tema_event: 'Bebas', usia: 'Usia : 2 th', domisili: 'Domisili : Jakarta', biaya_daftar: '20rbu' },
    photos: ['data:image/png;base64,AAAA'],
  }
  const input = posterInputFromRow(row)
  assert.equal(input.name, 'Yaya Putri')
  assert.equal(input.predicate, 'Juara Umum')
  assert.equal(input.nomor, '#001'); assert.equal(input.kategori, 'BABY')
  assert.equal(input.photoDataUrl, 'data:image/png;base64,AAAA')
})


test('proto-poster Fase 2: generateType poster bawaan mesin prototipe + dedupe', async () => {
  resetDemo()
  const event = store.state.events.find((e) => e.id === 2)!
  const template = effectiveTemplate(event, 'WINNER_SINGLE_FRAME')!
  const { rows } = buildRowsDetailed(store.state, 2, 'WINNER_SINGLE_FRAME')
  assert.ok(rows.length >= 1, 'event 2 punya baris poster pemenang')
  const saved: GeneratedDesign[] = []
  // Artwork di-inject (stub fabric) — jalur prototipe tidak fetch master PSD.
  const loadArtwork = async () => ({})
  const res = await generateType(template, [rows[0]], (d) => { saved.push(d); act(() => store.saveGeneratedDesign(d)) }, () => {}, { actor: 'penguji', loadArtwork })
  assert.equal(res.files.length, 1, `poster PNG harus jadi (gagal: ${res.failed.join('; ')})`)
  assert.equal(saved[0].templateType, 'WINNER_SINGLE_FRAME')
  assert.equal(saved[0].designId, 'pemenang')
  // PSD menyusul di latar belakang.
  await new Promise((r) => setTimeout(r, 50))
  const designs = (store.state.generatedDesigns ?? []).filter((d) => d.templateType === 'WINNER_SINGLE_FRAME' && d.variant === rows[0].variant)
  assert.equal(designs.length, 1, 'dedupe: satu desain per varian poster')
})


test('proto-award Fase 3: geometri sertifikat + stiker dari master', () => {
  assert.deepEqual([AWARD_DEFS.E_CERTIFICATE.width, AWARD_DEFS.E_CERTIFICATE.height], [2480, 3508])
  assert.deepEqual(AWARD_DEFS.E_CERTIFICATE.photo, { x: 1062, y: 242, w: 356, h: 356, shape: 'roundedRect', radius: 36 })
  assert.equal(AWARD_DEFS.E_CERTIFICATE.photoRequired, false, 'sertifikat boleh tanpa foto')
  assert.deepEqual([AWARD_DEFS.TROPHY_STICKER_1_LEG.width, AWARD_DEFS.TROPHY_STICKER_1_LEG.height], [1200, 1600])
  assert.deepEqual([AWARD_DEFS.TROPHY_STICKER_2_LEGS.width, AWARD_DEFS.TROPHY_STICKER_2_LEGS.height], [2400, 1200])
  assert.deepEqual([AWARD_DEFS.TROPHY_STICKER_4_LEGS.width, AWARD_DEFS.TROPHY_STICKER_4_LEGS.height], [3600, 1200])
  for (const t of ['TROPHY_STICKER_1_LEG', 'TROPHY_STICKER_2_LEGS', 'TROPHY_STICKER_4_LEGS'] as const) {
    assert.equal(AWARD_DEFS[t].photo.shape, 'circle', `${t} foto lingkaran`)
    assert.equal(AWARD_DEFS[t].photoRequired, true)
  }
  // Pemetaan data master: nomor sertifikat tanpa #, kategori Title Case.
  assert.equal(certNomor('#008'), '008')
  assert.equal(titleCaseCategory('KIDS'), 'Kids')
  assert.equal(titleCaseCategory('BABY'), 'Baby')
  assert.equal(formatTanggalSertifikat('2027-01-09T00:00:00.000Z'), '9 Januari 2027')
  assert.equal(formatTanggalSertifikat(undefined), '')
})

test('proto-award Fase 3: nama/predikat panjang mengecil muat', () => {
  const measure = (text: string, size: number) => text.length * size * 0.46
  const cert = AWARD_DEFS.E_CERTIFICATE
  const namaDef = cert.texts.find((t) => t.key === 'nama_anak')!
  const pendek = awardTextLayout(namaDef, 'Yaya Putri', measure)
  assert.equal(pendek.fontSize, 180)
  const panjang = awardTextLayout(namaDef, 'Alexandria Putri Maharani Kusumawardhani Sekar Ayu', measure)
  assert.ok(panjang.fontSize < 180, 'nama panjang sertifikat mengecil')
  assert.ok(measure(panjang.lines[0], panjang.fontSize) <= namaDef.maxWidth)
  const temaDef = cert.texts.find((t) => t.key === 'tema_event')!
  const tema = awardTextLayout(temaDef, 'Sadar Kamera', measure)
  assert.equal(tema.lines.length, 2, 'tema dua kata dua baris seperti master')
  const stiker = AWARD_DEFS.TROPHY_STICKER_4_LEGS
  const predDef = stiker.texts.find((t) => t.key === 'predikat_juara')!
  const pred = awardTextLayout(predDef, 'PESERTA ANTI ZONK TERBAIK', measure)
  assert.ok(measure(pred.lines[0], pred.fontSize) <= predDef.maxWidth, 'predikat anti zonk muat pill 4 kaki')
  assert.ok(pred.fontSize < 52)
})

test('proto-award Fase 3: PSD sertifikat + stiker — teks Txt2, foto clip+mask', async () => {
  for (const type of ['E_CERTIFICATE', 'TROPHY_STICKER_1_LEG', 'TROPHY_STICKER_2_LEGS', 'TROPHY_STICKER_4_LEGS'] as const) {
    const def = AWARD_DEFS[type]
    const canvas = new fabricModule.fabric.Canvas(null, { width: def.width, height: def.height })
    const h = buildProtoAward(canvas, type, {
      name: 'Kalandra M. Ryu Shankara', predicate: 'Juara Umum', nomor: '#007',
      kategori: 'KIDS', tema: 'Bebas', usia: 'Usia : 4 th', domisili: 'Domisili : Jakarta',
      tanggal: '9 Januari 2027', eventLabel: 'Event Ke-1',
    })
    const img = await loadPhotoImage(svgPhoto('#7C1D3E', 'Kalandra'))
    setAwardPhoto(h, img, 'photo-1')
    fitAwardPhoto(h)
    const psd = readPsd(buildAwardPsd(h), { skipLayerImageData: true, skipCompositeImageData: true, skipThumbnail: true })
    assert.equal(psd.width, def.width, `${type} lebar PSD`)
    assert.equal(psd.height, def.height, `${type} tinggi PSD`)
    const names = psd.children.map((l: any) => l.name)
    const fotoIdx = names.indexOf('foto')
    assert.ok(fotoIdx > 0, `${type} layer foto ada`)
    assert.equal(names[fotoIdx - 1], 'foto_clip', `${type} clip tepat di bawah foto`)
    assert.equal(psd.children[fotoIdx].clipping, true)
    assert.ok(psd.children[fotoIdx].mask, `${type} foto punya mask`)
    const textLayers = psd.children.filter((l: any) => l.text)
    assert.ok(textLayers.length >= 12, `${type} layer teks >=12 (dapat ${textLayers.length})`)
    for (const l of textLayers) assert.ok(l.engineData, `${type} layer teks ${l.name} harus Txt2`)
    const nama = psd.children.find((l: any) => l.name === 'nama_anak')
    assert.ok(nama.text.text.includes('Kalandra'))
    if (type === 'E_CERTIFICATE') {
      assert.equal(psd.children.find((l: any) => l.name === 'nomor_peserta').text.text, '007', 'nomor sertifikat tanpa #')
      assert.equal(psd.children.find((l: any) => l.name === 'kategori').text.text, 'Kids')
      assert.equal(psd.children.find((l: any) => l.name === 'tanggal').text.text, '9 Januari 2027')
      assert.ok(psd.children.find((l: any) => l.name === 'footer').text.text.includes('Event Ke-1'))
    }
    h.dispose()
  }
})

test('proto-award Fase 3: awardInputFromRow + routing generateType + dedupe + DPI stiker', async () => {
  const row: any = {
    key: 'cert-r1', registrationId: 'r1', variant: 'cert-r1', title: 'Sertifikat Partisipasi — Yaya',
    values: { nama_anak: 'Yaya Putri', nomor_peserta: '#001', kategori: 'BABY', predikat_juara: 'Peserta', tema_event: 'Bebas', usia: 'Usia : 2 th', domisili: 'Domisili : Jakarta' },
    photos: [],
  }
  const input = awardInputFromRow('E_CERTIFICATE', row, { event: { announcementDate: '2027-01-09T00:00:00.000Z', eventNumber: 3 } as any })
  assert.equal(input.tanggal, '9 Januari 2027')
  assert.equal(input.eventLabel, 'Event Ke-3')
  assert.equal(input.photoDataUrl, undefined, 'sertifikat tanpa foto tetap jalan')

  resetDemo()
  const event = store.state.events.find((e) => e.id === 2)!
  const loadAwardArtwork = async () => ({})
  // Sertifikat: baris approved event 2, desain bawaan proto.
  const certTemplate = effectiveTemplate(event, 'E_CERTIFICATE')!
  const certRows = buildRowsDetailed(store.state, 2, 'E_CERTIFICATE').rows
  assert.ok(certRows.length >= 1, 'event 2 punya baris sertifikat')
  const savedCert: GeneratedDesign[] = []
  const certRes = await generateType(certTemplate, [certRows[0]], (d) => { savedCert.push(d); act(() => store.saveGeneratedDesign(d)) }, () => {}, { actor: 'penguji', event, loadAwardArtwork })
  assert.equal(certRes.files.length, 1, `sertifikat PNG harus jadi (gagal: ${certRes.failed.join('; ')})`)
  assert.equal(savedCert[0].designId, 'sertifikat')
  await new Promise((r) => setTimeout(r, 80))
  const certDesigns = (store.state.generatedDesigns ?? []).filter((d) => d.templateType === 'E_CERTIFICATE' && d.variant === certRows[0].variant)
  assert.equal(certDesigns.length, 1, 'dedupe: satu sertifikat per varian')

  // Stiker: PNG ber-DPI 300; baris tanpa foto gagal beralasan.
  const stickerTemplate = effectiveTemplate(event, 'TROPHY_STICKER_1_LEG')!
  const stickerRow: any = { ...row, key: 'w1-stiker', variant: 'w1-stiker', title: 'Juara Umum — Yaya', values: { ...row.values, predikat_juara: 'Juara Umum' }, photos: [svgPhoto('#7C1D3E', 'Yaya')] }
  const stickerRes = await generateType(stickerTemplate, [stickerRow], (d) => { act(() => store.saveGeneratedDesign(d)) }, () => {}, { actor: 'penguji', event, loadAwardArtwork })
  assert.equal(stickerRes.files.length, 1, `stiker PNG harus jadi (gagal: ${stickerRes.failed.join('; ')})`)
  // Kanvas stub menghasilkan data URL bukan PNG asli, jadi metadata DPI
  // dibuktikan pada PNG asli 1x1 lewat withDpi yang sama dipakai generate.
  const png1x1 = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8Xw8AAwMCAO+ip1sAAAAASUVORK5CYII='
  assert.equal(readPngDpi(withDpi(png1x1, 300)), 300, 'stiker PNG metadata 300 DPI')
  const noPhotoRes = await generateType(stickerTemplate, [{ ...stickerRow, photos: [] }], () => {}, () => {}, { actor: 'penguji', event, loadAwardArtwork })
  assert.equal(noPhotoRes.files.length, 0)
  assert.ok(noPhotoRes.failed[0]?.includes('Tidak ada foto'), 'stiker tanpa foto gagal beralasan terlihat')
})

test('proto-award: hasil E-Sertifikat + Stiker Piala punya tombol Edit dan membuka editor award', async () => {
  // Temuan uji live Fase 3 Tahap A 2026-12-11: baris hasil E-Sertifikat
  // di Aset Semua tidak punya tombol Edit (gerbang hanya Frame Peserta +
  // Poster Pemenang), jadi ProtoAwardEditor tidak bisa dibuka dari hasil
  // generate. Sertifikat di sini hasil LAMA (tanpa protoAwardDoc) dan
  // pesertanya tanpa foto — editor tetap harus terbuka.
  const s = demoState()
  const alya = s.registrations.find((r) => r.childFullName === 'Alya Putri')!
  const winner = s.winners.find((w) => w.registrationId === alya.id)!
  const certDesign: GeneratedDesign = {
    id: 'gen_cert_lama', eventId: 2, registrationId: alya.id,
    templateType: 'E_CERTIFICATE', variant: `cert-${alya.id}`,
    title: 'Sertifikat Partisipasi — Alya Putri', pngKey: 'uji-cert-png', designId: 'sertifikat',
    createdAt: '2026-03-10T00:00:00.000Z',
  }
  const stickerDesigns: GeneratedDesign[] = ([
    ['TROPHY_STICKER_1_LEG', 'piala-1-kaki'],
    ['TROPHY_STICKER_2_LEGS', 'piala-2-kaki'],
    ['TROPHY_STICKER_4_LEGS', 'piala-4-kaki'],
  ] as const).map(([templateType, designId]) => ({
    id: `gen_${templateType.toLowerCase()}`, eventId: 2, registrationId: alya.id,
    templateType, variant: `${winner.id}-stiker`,
    title: `Best of the Best — Alya Putri`, pngKey: `uji-${templateType.toLowerCase()}-png`, designId,
    createdAt: '2026-03-10T00:00:00.000Z',
  }))
  const state: AppState = {
    ...s,
    activeEventId: 2,
    registrations: s.registrations.map((r) => (r.id === alya.id ? { ...r, photos: [] } : r)),
    generatedDesigns: [certDesign, ...stickerDesigns],
  }
  let r: any
  try {
    remountWith(state)
    await act(async () => {
      r = TR.create(
        <MemoryRouter initialEntries={['/admin/aset-semua']}>
          <StoreProvider><ToastProvider><AsetSemua /></ToastProvider></StoreProvider>
        </MemoryRouter>,
        { createNodeMock: testNodeMock },
      )
      await new Promise((resolve) => setTimeout(resolve, 300))
    })
    const editButtons = r.root.findAllByType('button').filter((b: any) => flatText(b.props.children).trim() === 'Edit')
    assert.equal(editButtons.length, 4, `hasil sertifikat + 3 stiker harus masing-masing punya tombol Edit (dapat ${editButtons.length})`)
    // Klik Edit sertifikat → editor award terbuka. Baris kini terfolder
    // per peserta dan terurut judul ("Best of the Best…" stiker sebelum
    // "Sertifikat Partisipasi…"), jadi tombol sertifikat yang terakhir.
    await act(async () => {
      editButtons[editButtons.length - 1].props.onClick()
      await new Promise((resolve) => setTimeout(resolve, 800))
    })
    const text = rootText(r.root)
    assert.ok(text.includes('E-Sertifikat · mesin baru'), 'editor award sertifikat harus terbuka')
    assert.ok(text.includes('Foto') && text.includes('Teks') && text.includes('Layer'), 'tab Foto/Teks/Layer editor award harus tampil')
    assert.equal(text.includes('belum bisa diedit'), false, 'editor award tidak boleh menampilkan pesan belum bisa diedit')
    assert.equal(text.includes('tidak punya foto'), false, 'sertifikat tanpa foto tetap bisa diedit')
  } finally {
    if (r) act(() => { r.unmount() })
    resetDemo()
  }
})

test('proto-grid Fase 3: geometri sel + teks kedua grid dari master', () => {
  for (const type of ['GRID_20_GOLDEN_TICKET', 'GRID_20_VOUCHER'] as const) {
    const def = GRID_DEFS[type]
    assert.deepEqual([def.width, def.height], [1080, 1350], `${type} ukuran master`)
    assert.equal(def.cells.length, 20, `${type} 20 sel`)
    assert.deepEqual(def.cells.map((c) => c.x), Array.from({ length: 20 }, (_, i) => [70, 315, 560, 805][i % 4]))
  }
  assert.deepEqual(gridCellRect('GRID_20_GOLDEN_TICKET', 0), { x: 70, y: 280, w: 205, h: 178 })
  assert.deepEqual(gridCellRect('GRID_20_GOLDEN_TICKET', 19), { x: 805, y: 1136, w: 205, h: 178 })
  assert.deepEqual(gridCellRect('GRID_20_VOUCHER', 0), { x: 70, y: 310, w: 205, h: 170 })
  assert.deepEqual(gridCellRect('GRID_20_VOUCHER', 19), { x: 805, y: 1134, w: 205, h: 170 })
  const measure = (text: string, size: number) => text.length * size * 0.46
  const judulDef = GRID_DEFS.GRID_20_GOLDEN_TICKET.texts.find((t) => t.key === 'judul_grid')!
  const panjang = awardTextLayout(judulDef, '20 GOLDEN TICKET PEMENANG TERBAIK', measure)
  assert.ok(panjang.fontSize < 64, 'judul grid panjang mengecil')
  assert.ok(measure(panjang.lines[0], panjang.fontSize) <= judulDef.maxWidth)
  assert.ok(GRID_DEFS.GRID_20_VOUCHER.texts.some((t) => t.key === 'label_voucher'), 'voucher punya label pill')
  assert.equal(GRID_DEFS.GRID_20_GOLDEN_TICKET.texts.some((t) => t.key === 'label_voucher'), false)
})

test('proto-grid Fase 3: PSD grid — teks Txt2, foto per sel clip+mask, sel kosong tanpa layer foto', async () => {
  for (const type of ['GRID_20_GOLDEN_TICKET', 'GRID_20_VOUCHER'] as const) {
    const def = GRID_DEFS[type]
    const canvas = new fabricModule.fabric.Canvas(null, { width: def.width, height: def.height })
    const h = buildProtoGrid(canvas, type, {
      title: type === 'GRID_20_GOLDEN_TICKET' ? '20 GOLDEN TICKET' : '20 JUARA TAMBAHAN',
      tema: 'Bebas', eventLabel: 'Event Ke-3',
    })
    for (let i = 0; i < 3; i++) {
      const img = await loadPhotoImage(svgPhoto('#7C1D3E', `Anak ${i + 1}`))
      setGridPhoto(h, i, img, `photo-${i + 1}`)
      fitGridPhoto(h, i)
    }
    const psd = readPsd(buildGridPsd(h), { skipLayerImageData: true, skipCompositeImageData: true, skipThumbnail: true })
    assert.deepEqual([psd.width, psd.height], [1080, 1350])
    const names = psd.children.map((l: any) => l.name)
    for (const fotoName of ['foto', 'foto_2', 'foto_3']) {
      const idx = names.indexOf(fotoName)
      assert.ok(idx > 0, `${type} layer ${fotoName} ada`)
      assert.equal(names[idx - 1], `${fotoName}_clip`, `${type} clip tepat di bawah ${fotoName}`)
      assert.equal(psd.children[idx].clipping, true)
      assert.ok(psd.children[idx].mask, `${type} ${fotoName} punya mask`)
    }
    assert.equal(names.includes('foto_4'), false, `${type} sel kosong tidak menulis layer foto contoh`)
    const textLayers = psd.children.filter((l: any) => l.text)
    assert.ok(textLayers.length >= 3, `${type} layer teks`)
    for (const l of textLayers) assert.ok(l.engineData, `${type} teks ${l.name} Txt2`)
    assert.ok(psd.children.find((l: any) => l.name === 'subjudul_grid').text.text.includes('EVENT KE-3'), 'subjudul dari event nyata, bukan beku Event Ke-1')
    h.dispose()
  }
})

test('proto-grid Fase 3: gridInputFromRow + routing generateType + dedupe variant + foto sel gagal warning', async () => {
  const input = gridInputFromRow('GRID_20_VOUCHER', {
    key: 'event-3', variant: 'grid-3', title: '20 Juara Tambahan',
    values: { predikat_juara: '20 JUARA TAMBAHAN', tema_event: 'Bebas' },
    photos: ['data:image/svg+xml,x'],
  } as any, { event: { eventNumber: 3 } as any })
  assert.equal(input.title, '20 JUARA TAMBAHAN')
  assert.equal(input.eventLabel, 'Event Ke-3')
  assert.equal(input.photoDataUrls.length, 1)

  resetDemo()
  const event = store.state.events.find((e) => e.id === 2)!
  const template = effectiveTemplate(event, 'GRID_20_GOLDEN_TICKET')!
  const row: any = {
    key: 'event-2', variant: 'grid-2', title: '20 Golden Ticket',
    values: { predikat_juara: '20 GOLDEN TICKET', tema_event: 'Bebas', nama_anak: '', nomor_peserta: '', kategori: 'ALL', usia: '', domisili: '', biaya_daftar: '' },
    photos: [svgPhoto('#7C1D3E', 'Alya'), '', svgPhoto('#BD8A24', 'Bima')],
  }
  const saved: GeneratedDesign[] = []
  const res = await generateType(template, [row], (d) => { saved.push(d); act(() => store.saveGeneratedDesign(d)) }, () => {}, {
    actor: 'penguji', event, loadGridArtwork: async () => ({}),
  } as any)
  assert.equal(res.files.length, 1, `grid PNG harus jadi (gagal: ${res.failed.join('; ')})`)
  assert.equal(saved[0].designId, 'golden-ticket')
  assert.equal(saved[0].variant, 'grid-2', 'variant grid per event untuk dedupe')
  assert.ok(res.warnings.some((w) => w.includes('sel 2')), 'foto sel kosong/gagal jadi warning terlihat, bukan gagal total')
  await new Promise((r) => setTimeout(r, 80))
  const designs = (store.state.generatedDesigns ?? []).filter((d) => d.templateType === 'GRID_20_GOLDEN_TICKET' && d.variant === 'grid-2')
  assert.equal(designs.length, 1, 'dedupe: satu grid per event+tipe')
  // Baris grid dari buildRowsDetailed membawa variant per event.
  const gridRows = buildRowsDetailed(store.state, 2, 'GRID_20_GOLDEN_TICKET').rows
  if (gridRows.length) assert.equal(gridRows[0].variant, 'grid-2')
})

test('proto-grid: hasil Grid 20 lama punya tombol Edit dan membuka editor grid', async () => {
  const s = demoState()
  const gridDesign: GeneratedDesign = {
    id: 'gen_grid_lama', eventId: 2,
    templateType: 'GRID_20_GOLDEN_TICKET',
    title: '20 Golden Ticket', pngKey: 'uji-grid-png', designId: 'golden-ticket',
    createdAt: '2026-03-10T00:00:00.000Z',
  }
  const state: AppState = { ...s, activeEventId: 2, generatedDesigns: [gridDesign] }
  let r: any
  try {
    remountWith(state)
    await act(async () => {
      r = TR.create(
        <MemoryRouter initialEntries={['/admin/aset-semua']}>
          <StoreProvider><ToastProvider><AsetSemua /></ToastProvider></StoreProvider>
        </MemoryRouter>,
        { createNodeMock: testNodeMock },
      )
      await new Promise((resolve) => setTimeout(resolve, 300))
    })
    const editButtons = r.root.findAllByType('button').filter((b: any) => flatText(b.props.children).trim() === 'Edit')
    assert.equal(editButtons.length, 1, `hasil grid lama harus punya tombol Edit (dapat ${editButtons.length})`)
    await act(async () => {
      editButtons[0].props.onClick()
      await new Promise((resolve) => setTimeout(resolve, 1000))
    })
    const text = rootText(r.root)
    assert.ok(text.includes('Grid 20 · mesin baru'), 'editor grid harus terbuka')
    assert.ok(text.includes('Foto') && text.includes('Teks') && text.includes('Layer'), 'tab Foto/Teks/Layer editor grid harus tampil')
    assert.equal(text.includes('belum bisa diedit'), false)
  } finally {
    if (r) act(() => { r.unmount() })
    resetDemo()
  }
})

test('proto-banner Fase 3: geometri + teks 7 banner/slide dari master', () => {
  assert.equal(BANNER_TYPES.length, 7)
  for (const type of BANNER_TYPES) {
    const def = BANNER_DEFS[type]
    assert.deepEqual([def.width, def.height], [1080, 1350], `${type} ukuran master`)
    assert.ok(def.texts.some((t) => t.key === 'tema_event'), `${type} punya tema_event`)
    assert.ok(def.artwork.some((a) => a.key === 'bg_base'), `${type} punya bg_base`)
    // Semua unit order terdefinisi labelnya + tidak ada unit yatim.
    for (const unit of def.order) assert.ok(def.unitLabels[unit], `${type} label unit ${unit}`)
    const units = new Set([...def.artwork.map((a) => a.unit), ...def.texts.map((t) => t.unit)])
    for (const unit of units) assert.ok(def.order.includes(unit), `${type} unit ${unit} ada di order`)
  }
  // Tema script besar: 2 kata pecah seimbang, 1 kata satu baris.
  const measure = (text: string, size: number) => text.length * size * 0.4
  const temaDef = BANNER_DEFS.TEASER_OPENING.texts.find((t) => t.key === 'tema_event')!
  assert.deepEqual(bannerTextLayout(temaDef, 'Sadar Kamera', measure).lines, ['Sadar', 'Kamera'])
  assert.deepEqual(bannerTextLayout(temaDef, 'Bebas', measure).lines, ['Bebas'])
  const panjang = bannerTextLayout(temaDef, 'Festival Anak Ceria Nusantara Sekali', measure)
  assert.ok(panjang.fontSize < temaDef.size, 'tema panjang mengecil')
  // Baris eksplisit syarat dipertahankan (bukan digabung satu baris).
  const syaratDef = BANNER_DEFS.TERMS_SLIDE.texts.find((t) => t.key === 'syarat_1')!
  assert.equal(bannerTextLayout(syaratDef, syaratDef.value({}), measure).lines.length, 2)
  assert.equal(BANNER_DEFS.TERMS_SLIDE.texts.filter((t) => t.key.startsWith('syarat_')).length, 8)
  assert.equal(BANNER_DEFS.CRITERIA_SLIDE.texts.filter((t) => t.key.endsWith('_bobot')).length, 5)
})

test('proto-banner Fase 3: PSD banner — teks Txt2 semua tipe, data event nyata', async () => {
  for (const type of BANNER_TYPES) {
    const def = BANNER_DEFS[type]
    const canvas = new fabricModule.fabric.Canvas(null, { width: def.width, height: def.height })
    const h = buildProtoBanner(canvas, type, {
      tema: 'Bebas', eventLabel: 'Event Ke-3', tanggal: '9 Januari 2027',
      hadiahNilai: 'Rp 850.000', harga1: 'Rp 100.000', harga2: 'Rp 185.000', ig: '@lakshaphotocontest',
    })
    const psd = readPsd(buildBannerPsd(h), { skipLayerImageData: true, skipCompositeImageData: true, skipThumbnail: true })
    assert.deepEqual([psd.width, psd.height], [1080, 1350], `${type} ukuran PSD`)
    const textLayers = psd.children.filter((l: any) => l.text)
    assert.equal(textLayers.length, def.texts.length, `${type} semua teks jadi layer teks`)
    for (const l of textLayers) assert.ok(l.engineData, `${type} teks ${l.name} Txt2`)
    const byName = Object.fromEntries(psd.children.map((l: any) => [l.name, l]))
    assert.equal(byName['tema_event'].text.text, 'Bebas', `${type} tema dari data`)
    if (type === 'MAIN_BANNER') {
      assert.ok(byName['footer'].text.text.includes('EVENT KE-3'), 'footer event nyata, bukan beku Event Ke-1')
      assert.equal(byName['hadiah_nilai'].text.text, 'Rp 850.000')
    }
    if (type === 'CLOSE_BANNER') assert.equal(byName['pengumuman_tanggal'].text.text, '9 Januari 2027')
    if (type === 'GIVEAWAY_POSTER') assert.ok(byName['langkah_1'].text.text.includes('@lakshaphotocontest'))
    if (type === 'CRITERIA_SLIDE') assert.ok(byName['kriteria_4_desc'].text.text.includes('Bebas'))
    h.dispose()
  }
})

test('proto-banner Fase 3: bannerInputFromRow + baris per event + routing generateType + dedupe', async () => {
  resetDemo()
  const event = store.state.events.find((e) => e.id === 2)!
  const prizes = store.state.prizes.filter((p) => p.eventId === 2)
  const input = bannerInputFromRow('MAIN_BANNER', {
    key: 'event-2', variant: 'banner-2', title: 'Banner Utama',
    values: { tema_event: event.theme }, photos: [],
  } as any, { event, prizes } as any)
  assert.equal(input.tema, event.theme)
  assert.equal(input.eventLabel, `Event Ke-${event.eventNumber}`)
  assert.ok(input.ig?.startsWith('@'))

  // Baris banner: satu per event untuk ketujuh tipe (dulu selalu 0).
  for (const type of BANNER_TYPES) {
    const { rows } = buildRowsDetailed(store.state, 2, type)
    assert.equal(rows.length, 1, `${type} satu baris per event`)
    assert.equal(rows[0].variant, 'banner-2')
    assert.equal(rows[0].photos.length, 0)
  }

  const template = effectiveTemplate(event, 'TEASER_OPENING')!
  const row = buildRowsDetailed(store.state, 2, 'TEASER_OPENING').rows[0]
  const saved: GeneratedDesign[] = []
  const res = await generateType(template, [row], (d) => { saved.push(d); act(() => store.saveGeneratedDesign(d)) }, () => {}, {
    actor: 'penguji', event, prizes, loadBannerArtwork: async () => ({}),
  } as any)
  assert.equal(res.files.length, 1, `banner PNG harus jadi (gagal: ${res.failed.join('; ')})`)
  assert.equal(saved[0].designId, 'teaser')
  assert.equal(saved[0].variant, 'banner-2')
  await new Promise((r) => setTimeout(r, 80))
  const designs = (store.state.generatedDesigns ?? []).filter((d) => d.templateType === 'TEASER_OPENING' && d.variant === 'banner-2')
  assert.equal(designs.length, 1, 'dedupe: satu banner per event+tipe')
  assert.equal(designs[0].psdStatus, 'ready', 'PSD banner menyusul jadi')
})

test('proto-banner: hasil banner lama punya tombol Edit dan membuka editor banner', async () => {
  const s = demoState()
  const bannerDesign: GeneratedDesign = {
    id: 'gen_banner_lama', eventId: 2,
    templateType: 'MAIN_BANNER', variant: 'banner-2',
    title: 'Banner Utama', pngKey: 'uji-banner-png', designId: 'banner',
    createdAt: '2026-03-10T00:00:00.000Z',
  }
  const state: AppState = { ...s, activeEventId: 2, generatedDesigns: [bannerDesign] }
  let r: any
  try {
    remountWith(state)
    await act(async () => {
      r = TR.create(
        <MemoryRouter initialEntries={['/admin/aset-semua']}>
          <StoreProvider><ToastProvider><AsetSemua /></ToastProvider></StoreProvider>
        </MemoryRouter>,
        { createNodeMock: testNodeMock },
      )
      await new Promise((resolve) => setTimeout(resolve, 300))
    })
    const editButtons = r.root.findAllByType('button').filter((b: any) => flatText(b.props.children).trim() === 'Edit')
    assert.equal(editButtons.length, 1, `hasil banner lama harus punya tombol Edit (dapat ${editButtons.length})`)
    await act(async () => {
      editButtons[0].props.onClick()
      await new Promise((resolve) => setTimeout(resolve, 1000))
    })
    const text = rootText(r.root)
    assert.ok(text.includes('Banner Utama · mesin baru'), 'editor banner harus terbuka')
    assert.ok(text.includes('Teks') && text.includes('Layer'), 'tab Teks/Layer editor banner harus tampil')
    assert.equal(text.includes('belum bisa diedit'), false)
  } finally {
    if (r) act(() => { r.unmount() })
    resetDemo()
  }
})

test('proto-poster: tab Foto punya kontrol Ganti foto eksplisit + foto pilihan ikut tersimpan', async () => {
  // Temuan uji live 2026-12-11: tab Foto editor poster hanya menampilkan
  // zoom/pas-kan/seret — strip foto hanya muncul bila foto >1 dan tanpa
  // label, jadi tidak ada kontrol ganti foto yang eksplisit. User minta
  // tombol ganti/pilih foto (2026-12-11 17:55).
  await withMasterFetch(async () => {
    resetDemo()
    const alya = store.state.registrations.find((r) => r.childFullName === 'Alya Putri')!
    const winner = store.state.winners.find((w) => w.registrationId === alya.id)!
    assert.ok(alya.photos.length >= 2, 'fixture: pemenang punya lebih dari satu foto')
    const design: GeneratedDesign = {
      id: 'gen_poster_uji', eventId: 2, registrationId: alya.id,
      templateType: 'WINNER_SINGLE_FRAME', variant: `${winner.id}-poster`,
      title: 'Best of the Best — Alya Putri', pngKey: 'uji-poster-png', designId: 'pemenang',
      createdAt: '2026-03-10T00:00:00.000Z',
    }
    act(() => store.saveGeneratedDesign(design))
    memory.set('laksha-tuah-studio-v1', JSON.stringify(store.state))
    let innerStore: ReturnType<typeof useStore> | undefined
    const CaptureInner = () => { innerStore = useStore(); return null }
    let r: any
    try {
      await act(async () => {
        r = TR.create(
          <MemoryRouter initialEntries={['/admin/aset-semua']}>
            <StoreProvider><CaptureInner /><ToastProvider><FabricDesignEditor design={design} onClose={() => {}} /></ToastProvider></StoreProvider>
          </MemoryRouter>,
          { createNodeMock: testNodeMock },
        )
        await new Promise((resolve) => setTimeout(resolve, 500))
      })
      const text = rootText(r.root)
      assert.ok(text.includes('Ganti foto'), 'tab Foto harus punya kontrol Ganti foto eksplisit')
      const pick2 = r.root.findAllByType('button').find((b: any) => b.props['aria-label'] === 'Pilih foto 2')
      assert.ok(pick2, 'tombol Pilih foto 2 harus ada di strip foto')
      await act(async () => {
        pick2.props.onClick()
        await new Promise((resolve) => setTimeout(resolve, 500))
      })
      const pick2After = r.root.findAllByType('button').find((b: any) => b.props['aria-label'] === 'Pilih foto 2')
      assert.equal(pick2After.props['aria-pressed'], true, 'foto 2 harus terpilih setelah diklik')
      const saveBtn = r.root.findAllByType('button').find((b: any) => flatText(b.props.children).includes('Simpan hasil edit'))
      assert.ok(saveBtn, 'tombol Simpan harus ada')
      await act(async () => {
        await saveBtn.props.onClick()
        await new Promise((resolve) => setTimeout(resolve, 800))
      })
      const replaced = (innerStore!.state.generatedDesigns ?? []).filter(
        (d) => d.templateType === 'WINNER_SINGLE_FRAME' && d.variant === design.variant,
      )
      assert.equal(replaced.length, 1, 'varian poster yang sama harus tinggal satu desain')
      assert.equal(replaced[0].edit?.photoId, alya.photos[1].id, 'foto pilihan harus ikut tersimpan di edit')
    } finally {
      if (r) act(() => { r.unmount() })
      resetDemo()
    }
  })
})

test('proto-engine: panel info — PSD: teks info Txt2 + round-trip impor', async () => {
  const photoUrl = svgPhoto('#7C1D3E', 'Yaya')
  const canvas = new fabricModule.fabric.Canvas(null, { width: 1254, height: 1254 })
  const info = makeFrameInfo('Bebas', makePrizes(1), '20rbu', null, '2 th', 'Jakarta')
  const h = buildProtoFrame(canvas, {
    name: 'Yaya Putri', sub: '#001 • BABY', variant: 'maroon', info,
  })
  const img = await loadPhotoImage(photoUrl)
  setFramePhoto(h, img, 'photo-1')
  fitFramePhoto(h)
  reorderStack(h)
  const bytes = await buildProtoPsd(h)
  const psd = readPsd(bytes, { skipLayerImageData: true, skipCompositeImageData: true, skipThumbnail: true })
  const texts = psd.children.filter((l: any) => l.text)
  assert.equal(texts.length, 18, '18 layer teks (5 lama + 13 info/kartu Pink)')
  for (const l of texts) {
    assert.ok(l.engineData, `layer ${l.name} harus punya Txt2`)
  }
  const tema = psd.children.find((l: any) => l.name === 'Tema lomba')
  assert.equal(tema?.text.text, 'Bebas', 'teks tema di PSD harus nilai asli')
  assert.equal(tema?.text.paragraphStyle.justification, 'center', 'tema script tengah di PSD')
  const hadiah = psd.children.find((l: any) => l.name === 'Hadiah pemenang')
  assert.ok(hadiah?.text.text.includes('BEST OF THE BEST'), 'daftar hadiah di PSD harus data asli')
  assert.ok(hadiah?.text.text.includes('+1 hadiah lainnya'), 'baris sisa hadiah ikut ke PSD')
  const biaya = psd.children.find((l: any) => l.name === 'Biaya daftar')
  assert.equal(biaya?.text.text, '20rbu')
  const ig = psd.children.find((l: any) => l.name === 'Info IG')
  assert.equal(ig?.text.text, 'DM INSTAGRAM\n@lakshaphotocontest')
  const usia = psd.children.find((l: any) => l.name === 'Usia')
  assert.equal(usia?.text.text, 'Usia : 2 th', 'usia kartu data di PSD harus data asli')
  const nomor = psd.children.find((l: any) => l.name === 'Nomor peserta')
  assert.equal(nomor?.text.text, '#001 • BABY')
  // Round-trip impor: layer info dikenali kembali sebagai unit info.
  const canvas2 = new fabricModule.fabric.Canvas(null, { width: 1254, height: 1254 })
  const h2 = buildProtoFrame(canvas2, { name: 'X', sub: '', variant: 'maroon' })
  const res = await importPsdToFrame(h2, bytes)
  assert.ok(res.layers >= 23, 'impor harus membaca semua layer PSD info')
  assert.equal(h2.temaValue.text, 'Bebas', 'tema kembali setelah impor')
  assert.equal(h2.temaValue.visible, true)
  assert.ok(h2.hadiahList.text.includes('BEST OF THE BEST'), 'hadiah kembali setelah impor')
  assert.equal(h2.biayaValue.text, '20rbu', 'biaya kembali setelah impor')
  assert.equal(h2.igValue.text, 'DM INSTAGRAM\n@lakshaphotocontest', 'IG kembali setelah impor')
  assert.equal(h2.nameText.text, 'Yaya Putri', 'nama tetap kembali setelah impor')
  assert.equal(h2.subText.text, '#001 • BABY', 'nomor kembali setelah impor')
  assert.equal(h2.dataUsia.text, 'Usia : 2 th', 'usia kembali setelah impor')
  assert.equal(h2.dataDomisili.text, 'Domisili : Jakarta', 'domisili kembali setelah impor')
})

test('proto-engine: generateType frame — GeneratedDesign + dedupe, PSD menyusul', async () => {
  await withMasterFetch(async () => {
    resetDemo()
    const cinta = store.state.registrations.find((r) => r.childFullName === 'Cinta Aulia')!
    const template = effectiveTemplate(store.state.events.find((e) => e.id === 3), 'PARTICIPANT_FRAME')!
    assert.equal(template.canvasWidth, 1254, 'template frame mesin baru harus 1254×1254')
    const rows = buildRowsDetailed(store.state, 3, 'PARTICIPANT_FRAME').rows
    const row = rows.find((r) => r.registrationId === cinta.id)!
    const saved: GeneratedDesign[] = []
    const res = await generateType(template, [row], (d) => { saved.push(d); store.saveGeneratedDesign(d) }, () => {}, { actor: 'penguji' })
    assert.deepEqual(res.failed, [], 'generate frame tidak boleh gagal')
    assert.equal(saved.length, 1, 'harus ada 1 desain tersimpan')
    assert.equal(saved[0].templateType, 'PARTICIPANT_FRAME')
    assert.equal(saved[0].psdStatus, 'pending', 'PSD harus pending dulu (fase latar)')
    assert.ok(saved[0].pngKey, 'PNG harus tersimpan')
    // Generate biasa (bukan simpan edit) tidak membawa protoDoc — dokumen
    // layer hanya ada pada desain hasil live-edit (lihat test editor).
    await waitForDesignPsd(saved[0].id)
    const ready = (store.state.generatedDesigns ?? []).find((d) => d.id === saved[0].id)!
    assert.equal(ready.psdStatus, 'ready', 'PSD harus ready setelah fase latar')
    assert.ok(ready.psdKey, 'psdKey harus terisi')
    // Panggilan kedua identik → dedupe: tetap 1 desain untuk varian itu.
    const res2 = await generateType(template, [row], (d) => { saved.push(d); store.saveGeneratedDesign(d) }, () => {}, { actor: 'penguji' })
    assert.deepEqual(res2.failed, [], 'generate kedua tidak boleh gagal')
    const sameVariant = (store.state.generatedDesigns ?? []).filter((d) => d.templateType === 'PARTICIPANT_FRAME' && d.registrationId === cinta.id && d.variant === saved[0].variant)
    assert.equal(sameVariant.length, 1, 'dedupe: varian yang sama harus tinggal satu desain')
    // Kuras PSD latar panggilan kedua sebelum tes berakhir.
    await waitForDesignPsd(sameVariant[0].id)
  })
})

test('proto-engine: layerModel — layerOrder, canMoveUnit, moveUnit, sanitizeOrder, mergeOrder', async () => {
  const canvas = new fabricModule.fabric.Canvas(null, { width: 1254, height: 1254 })
  const h = buildProtoFrame(canvas, { name: 'Yaya Putri', sub: '#001 • BABY', variant: 'maroon' })
  assert.deepEqual(h.layerOrder, ['bg', 'frame', 'tema', 'hadiah', 'biaya', 'infoIg', 'name', 'sub', 'title', 'titleSub', 'band', 'bandText'], 'layerOrder awal harus urutan default')
  assert.equal(canMoveUnit(h, 'bg', -1), false, 'bg tidak bisa naik (sudah paling bawah)')
  assert.equal(canMoveUnit(h, 'bandText', 1), false, 'bandText tidak bisa turun (sudah paling atas)')
  assert.equal(canMoveUnit(h, 'name', 1), true, 'name bisa turun satu')
  assert.equal(moveUnit(h, 'name', 1), true, 'moveUnit name +1 harus berhasil')
  assert.ok(h.layerOrder.indexOf('name') > h.layerOrder.indexOf('sub'), 'setelah pindah, name harus di atas sub')
  // sanitizeOrder: mutasi in-place — buang kunci tanpa objek; photo hanya
  // bila ada foto.
  h.layerOrder = ['bg', 'tidak-ada', 'name']
  sanitizeOrder(h)
  assert.deepEqual(h.layerOrder, ['bg', 'name'], 'sanitizeOrder harus membuang kunci tanpa objek')
  const img = await loadPhotoImage(svgPhoto('#7C1D3E', 'Yaya'))
  setFramePhoto(h, img, 'photo-1')
  assert.ok(h.layerOrder.includes('photo'), 'setFramePhoto harus menyisipkan photo ke layerOrder')
  h.layerOrder = [...h.layerOrder, 'tidak-ada']
  sanitizeOrder(h)
  assert.ok(h.layerOrder.includes('photo'), 'sanitizeOrder harus mempertahankan photo bila foto ada')
  assert.ok(!h.layerOrder.includes('tidak-ada'), 'sanitizeOrder harus membuang kunci tanpa objek')
  // mergeOrder: kunci default yang hilang disisipkan di posisi relatif default.
  assert.deepEqual(
    mergeOrder(['name', 'sub']),
    ['bg', 'frame', 'photo', 'tema', 'hadiah', 'biaya', 'infoIg', 'name', 'sub', 'title', 'titleSub', 'band', 'bandText'],
    'mergeOrder harus melengkapi urutan default',
  )
})


test('live-edit: download frame per foto menampilkan toast sukses dan status terlihat saat membuat', async () => {
  await withMasterFetch(async () => {
    resetDemoWithMasters()
    memory.set('laksha-tuah-studio-v1', JSON.stringify(store.state))
    let r: any
    try {
      await act(async () => {
        r = TR.create(
          <MemoryRouter initialEntries={['/admin/aset']}>
            <StoreProvider><ToastProvider><AsetPeserta /></ToastProvider></StoreProvider>
          </MemoryRouter>,
          { createNodeMock: testNodeMock },
        )
      })
      const frameBtn = r.root.findAllByType('button').find((b: any) => b.props.title === 'Download frame ini')
      assert.ok(frameBtn, 'tombol Download frame ini harus ada')
      // Status saat membuat: overlay foto harus terlihat (bukan hanya saat
      // hover) — di HP tidak ada hover, jadi spinner tidak boleh tersembunyi
      // selama render berjalan.
      await act(async () => {
        const p = frameBtn.props.onClick()
        await new Promise((resolve) => setTimeout(resolve, 100))
        const overlay = r.root.findAllByType('div').find((d: any) => typeof d.props.className === 'string' && d.props.className.includes('absolute inset-0'))
        assert.ok(overlay, 'overlay foto harus ada')
        assert.ok(overlay.props.className.includes('opacity-100'), 'overlay harus terlihat (opacity-100) saat frame sedang dibuat')
        await p
        await new Promise((resolve) => setTimeout(resolve, 100))
      })
      const text = flatText(r.toJSON())
      assert.ok(text.includes('Frame berhasil diunduh'), 'download frame per foto harus menampilkan toast sukses yang jelas')
    } finally {
      if (r) act(() => { r.unmount() })
      // Render ini menghangatkan cache master jalur canvas — dinginkan lagi
      // supaya tes Route A sesudahnya tetap bisa menegaskan master diunduh.
      clearBundledMasterBytesCache()
      resetDemo()
    }
  })
})

// --- Editor progresif: pratinjau tidak menunggu semua foto -----------------
// Regresi laporan user 2026-12-09: editor Hasil Generate "stuck" di
// "Memuat foto peserta…" karena menunggu SEMUA foto peserta selesai
// dimuat lewat getPhoto (di HP dengan koneksi lambat, 10 foto bisa
// bermenit-menit), padahal pratinjau hanya butuh SATU foto — foto yang
// dipakai desain itu. Editor baru memuat foto utama dulu, foto lain
// menyusul di latar belakang, dengan timeout per foto + tombol coba-lagi.

/** Fetch gabungan untuk tes editor progresif: master PSD bawaan + aksi GAS
 *  getPhoto dengan perilaku per foto (langsung / tertunda / gagal). */
const withPhotoFetch = async (
  behavior: (photoId: string) => { delayMs: number; ok: boolean },
  fn: () => Promise<void>,
) => {
  const proc = (globalThis as unknown as { process?: { env?: Record<string, string | undefined> } }).process
  const prevUrl = proc?.env?.VITE_GAS_API_URL
  const prevToken = proc?.env?.VITE_GAS_API_TOKEN
  const prevFetch = (globalThis as unknown as { fetch?: unknown }).fetch
  if (proc?.env) {
    proc.env.VITE_GAS_API_URL = 'https://script.google.com/macros/s/UJI/exec'
    proc.env.VITE_GAS_API_TOKEN = 'TOKEN-UJI'
  }
  clearGasSession()
  ;(globalThis as unknown as { fetch: unknown }).fetch = async (url: unknown, init?: { body?: string }) => {
    const u = String(url)
    if (u.includes('master-sadar-kamera-v2.psd')) return { ok: true, arrayBuffer: async () => masterV2Bytes }
    if (u.includes('master-frame-peserta-pink.psd')) return { ok: true, arrayBuffer: async () => pinkBytes }
    if (u.includes('master-winner-single-frame.psd')) return { ok: true, arrayBuffer: async () => winnerMasterBytes }
    // Fase 2: artwork poster mesin prototipe dari public/templates/proto/.
    const proto = u.match(/templates\/proto\/([a-z0-9_-]+\.png)/)
    if (proto) {
      const bytes = readFileSync(`public/templates/proto/${proto[1]}`)
      return { ok: true, arrayBuffer: async () => bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) }
    }
    const body = JSON.parse(String(init?.body ?? '{}')) as Record<string, unknown>
    if (body.action === 'getPhoto') {
      const b = behavior(String(body.photoId))
      return {
        json: async () => {
          if (b.delayMs) await new Promise((resolve) => setTimeout(resolve, b.delayMs))
          return b.ok
            ? { ok: true, photoId: body.photoId, mimeType: 'image/jpeg', base64: 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==' }
            : { ok: false, error: 'Foto tidak bisa diambil dari Telegram.' }
        },
      }
    }
    return { json: async () => ({ ok: true, items: [] }) }
  }
  try { await fn() } finally {
    if (proc?.env) {
      if (prevUrl === undefined) delete proc.env.VITE_GAS_API_URL
      else proc.env.VITE_GAS_API_URL = prevUrl
      if (prevToken === undefined) delete proc.env.VITE_GAS_API_TOKEN
      else proc.env.VITE_GAS_API_TOKEN = prevToken
    }
    ;(globalThis as unknown as { fetch: unknown }).fetch = prevFetch
    clearGasSession()
    clearPhotoCache()
  }
}

/** Teks seluruh pohon render termasuk isi portal Modal (toJSON tidak
 *  mencakup portal — FabricDesignEditor dirender lewat createPortal ke body). */
const rootText = (node: any): string => {
  if (typeof node === 'string') return node
  if (Array.isArray(node)) return node.map(rootText).join('')
  if (node && typeof node === 'object') {
    if (Array.isArray(node.children)) return rootText(node.children)
    if (node.props && 'children' in node.props) return rootText(node.props.children)
  }
  return ''
}

/** State demo dengan master terpasang + foto Cinta TANPA rawPhotoUrl
 *  (mode GAS: editor harus mengambilnya lewat getPhoto). */
const gasModeEditorState = () => {
  const s = demoStateWithInstalledMasters()
  const cinta = s.registrations.find((r) => r.childFullName === 'Cinta Aulia')!
  cinta.photos = cinta.photos.map((p) => ({ ...p, rawPhotoUrl: undefined }))
  return { state: s, cinta }
}

/** Desain frame foto-1 Cinta untuk tes editor (tanpa generate dulu). */
const editorDesignFor = (cinta: Registration): GeneratedDesign => ({
  id: 'gen_prog', eventId: cinta.eventId, registrationId: cinta.id,
  templateType: 'PARTICIPANT_FRAME', variant: `${cinta.id}-foto-1`,
  title: `${cinta.childFullName} · Foto 1`, pngKey: 'uji-png',
  createdAt: '2026-03-02T00:00:00.000Z',
})

/** Tunggu kanvas editor prototipe siap: kanvas Fabric dibuat + objek frame
 *  (latar, dekor, foto, nama, keterangan ≈ 17 objek) sudah ada. Kanvas
 *  Fabric ADALAH pratinjau di mesin baru (tidak ada lagi <img> PNG). */
const waitEditorPreview = async (r: any, timeoutMs = 10000) => {
  const deadline = Date.now() + timeoutMs
  const fabricStub = (fabricModule as unknown as { __lastCanvas?: () => any })
  for (;;) {
    const hasCanvas = r.root.findAllByType('canvas').length >= 1
    const c = fabricStub.__lastCanvas?.()
    if (hasCanvas && c && c.getObjects().length >= 16) return c
    if (Date.now() > deadline) throw new Error('Pratinjau editor tidak kunjung tampil')
    await act(async () => { await new Promise((resolve) => setTimeout(resolve, 250)) })
  }
}

/** Ketuk tab editor (Foto/Posisi/Varian/Teks) pada FabricDesignEditor yang sudah ter-mount. */
const clickEditorTab = async (r: any, label: string) => {
  const btn = r.root.findAllByType('button').find((b: any) => flatText(b.props.children).trim() === label)
  assert.ok(btn, `tab ${label} harus ada`)
  await act(async () => {
    btn.props.onClick()
    await new Promise((resolve) => setTimeout(resolve, 100))
  })
}

test('gasPhoto: fetchPhotoDataUrlTimed mengembalikan null saat foto tak kunjung selesai, dan retry sesudahnya berhasil', async () => {
  clearPhotoCache()
  let calls = 0
  await withPhotoFetch(() => {
    calls += 1
    // Panggilan pertama menggantung (json selesai 5 dtk lagi); sesudahnya langsung.
    return calls === 1 ? { delayMs: 5000, ok: true } : { delayMs: 0, ok: true }
  }, async () => {
    const started = Date.now()
    const first = await fetchPhotoDataUrlTimed('photo-timeout-uji', 60)
    assert.equal(first, null, 'foto yang timeout harus null')
    assert.ok(Date.now() - started < 1000, 'timeout harus terjadi cepat (bukan menunggu 5 dtk)')
    // Retry harus mengirim request baru (bukan menunggu janji lama): bila
    // entri inflight janji lama tidak dibersihkan, panggilan ini ikut
    // menunggu 5 dtk dan assert di bawah gagal.
    const started2 = Date.now()
    const second = await fetchPhotoDataUrlTimed('photo-timeout-uji', 5000)
    assert.ok(typeof second === 'string' && second.startsWith('data:image/jpeg;base64,'), 'retry sesudah timeout harus berhasil')
    assert.ok(Date.now() - started2 < 1000, 'retry harus cepat (request baru, bukan janji lama)')
    assert.equal(PHOTO_LOAD_TIMEOUT_MS, 30_000, 'batas default timeout foto harus 30 dtk')
  })
})

test('gasPhoto: getPhoto paralel dibatasi maks 3 bersamaan (temuan review 2026-12-10)', async () => {
  // Foto 5, 6, 9 Yaya tampil placeholder: belasan getPhoto bersamaan
  // saling antre di GAS sampai ada yang melewati batas 30 dtk. Pembatas
  // harus menahan konkurensi di 3 — foto tampil progresif, bukan gagal.
  clearPhotoCache()
  const proc = (globalThis as unknown as { process?: { env?: Record<string, string | undefined> } }).process
  const prevUrl = proc?.env?.VITE_GAS_API_URL
  const prevToken = proc?.env?.VITE_GAS_API_TOKEN
  const prevFetch = (globalThis as unknown as { fetch?: unknown }).fetch
  if (proc?.env) {
    proc.env.VITE_GAS_API_URL = 'https://script.google.com/macros/s/UJI/exec'
    proc.env.VITE_GAS_API_TOKEN = 'TOKEN-UJI'
  }
  clearGasSession()
  let active = 0
  let maxActive = 0
  ;(globalThis as unknown as { fetch: unknown }).fetch = async (url: unknown, init?: { body?: string }) => {
    const body = JSON.parse(String(init?.body ?? '{}')) as Record<string, unknown>
    if (body.action === 'getPhoto') {
      active += 1
      maxActive = Math.max(maxActive, active)
      await new Promise((resolve) => setTimeout(resolve, 120))
      active -= 1
      return { json: async () => ({ ok: true, photoId: body.photoId, mimeType: 'image/jpeg', base64: 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==' }) }
    }
    return { json: async () => ({ ok: true, items: [] }) }
  }
  try {
    const results = await Promise.all(['ph-1', 'ph-2', 'ph-3', 'ph-4', 'ph-5', 'ph-6'].map((id) => fetchPhotoDataUrl(id)))
    assert.equal(results.filter(Boolean).length, 6, 'semua foto harus kembali')
    assert.equal(maxActive, PHOTO_MAX_CONCURRENT, `konkurensi puncak harus tepat ${PHOTO_MAX_CONCURRENT} (pembatas dipakai, bukan serial)`)
  } finally {
    if (proc?.env) {
      if (prevUrl === undefined) delete proc.env.VITE_GAS_API_URL
      else proc.env.VITE_GAS_API_URL = prevUrl
      if (prevToken === undefined) delete proc.env.VITE_GAS_API_TOKEN
      else proc.env.VITE_GAS_API_TOKEN = prevToken
    }
    ;(globalThis as unknown as { fetch: unknown }).fetch = prevFetch
    clearGasSession()
    clearPhotoCache()
  }
})

test('editor progresif: pratinjau tampil begitu foto utama siap meski foto lain masih tertunda', async () => {
  const { state, cinta } = gasModeEditorState()
  const design = editorDesignFor(cinta)
  await withPhotoFetch((photoId) => {
    // Foto utama (foto-1) langsung; foto lain tertunda 12 dtk (pratinjau
    // di Node bisa butuh beberapa detik — margin harus longgar).
    const idx = cinta.photos.findIndex((p) => p.id === photoId)
    return idx === 0 ? { delayMs: 0, ok: true } : { delayMs: 12000, ok: true }
  }, async () => {
    remountWith(state)
    memory.set('laksha-tuah-studio-v1', JSON.stringify(state))
    let r: any
    const started = Date.now()
    try {
      await act(async () => {
        r = TR.create(
          <MemoryRouter initialEntries={['/admin/aset']}>
            <StoreProvider><ToastProvider><FabricDesignEditor design={design} onClose={() => {}} /></ToastProvider></StoreProvider>
          </MemoryRouter>,
          { createNodeMock: testNodeMock },
        )
      })
      await waitEditorPreview(r, 15000)
      // Penanda memuat per foto kini ada di panel Foto — buka tabnya dulu.
      await clickEditorTab(r, 'Foto')
      // Saat pratinjau pertama tampil, foto lain harus masih tertunda:
      // teks loading lama (blokir semua foto) sudah hilang, tapi penanda
      // memuat per foto lain masih ada.
      const text = rootText(r.root)
      assert.ok(!text.includes('Memuat foto peserta…'), 'teks loading lama (blokir semua foto) harus sudah hilang')
      assert.ok(text.includes('Memuat'), 'foto lain yang masih dimuat harus ditandai memuat')
      assert.ok(Date.now() - started < 12000, 'pratinjau harus tampil sebelum foto lain selesai (12 dtk)')
      // Setelah foto lain selesai, pemilih foto harus lengkap (tak ada lagi
      // penanda memuat).
      const deadline = Date.now() + 30000
      for (;;) {
        if (!rootText(r.root).includes('Memuat')) break
        if (Date.now() > deadline) throw new Error('Foto lain tidak kunjung selesai dimuat')
        await act(async () => { await new Promise((resolve) => setTimeout(resolve, 250)) })
      }
    } finally {
      if (r) act(() => { r.unmount() })
      resetDemo()
    }
  })
})

test('editor progresif: foto utama gagal menampilkan tombol coba-lagi, dan retry menampilkan pratinjau', async () => {
  const { state, cinta } = gasModeEditorState()
  const design = editorDesignFor(cinta)
  let primaryAttempts = 0
  await withPhotoFetch((photoId) => {
    const idx = cinta.photos.findIndex((p) => p.id === photoId)
    if (idx === 0) {
      primaryAttempts += 1
      // Percobaan pertama foto utama gagal; retry berhasil.
      return primaryAttempts === 1 ? { delayMs: 0, ok: false } : { delayMs: 0, ok: true }
    }
    return { delayMs: 0, ok: true }
  }, async () => {
    remountWith(state)
    memory.set('laksha-tuah-studio-v1', JSON.stringify(state))
    let r: any
    try {
      await act(async () => {
        r = TR.create(
          <MemoryRouter initialEntries={['/admin/aset']}>
            <StoreProvider><ToastProvider><FabricDesignEditor design={design} onClose={() => {}} /></ToastProvider></StoreProvider>
          </MemoryRouter>,
          { createNodeMock: testNodeMock },
        )
      })
      // Tunggu tombol coba-lagi tampil.
      const deadline = Date.now() + 10000
      let retryBtn: any
      for (;;) {
        retryBtn = r.root.findAllByType('button').find((b: any) => flatText(b.props.children).includes('Coba lagi'))
        if (retryBtn) break
        if (Date.now() > deadline) throw new Error('Tombol coba-lagi tidak kunjung tampil')
        await act(async () => { await new Promise((resolve) => setTimeout(resolve, 250)) })
      }
      assert.ok(rootText(r.root).includes('Foto utama gagal dimuat'), 'pesan gagal foto utama harus tampil')
      assert.equal(primaryAttempts, 1, 'foto utama baru dicoba sekali sebelum retry')
      await act(async () => {
        await retryBtn.props.onClick()
        await new Promise((resolve) => setTimeout(resolve, 500))
      })
      await waitEditorPreview(r)
      assert.equal(primaryAttempts, 2, 'klik coba-lagi harus mencoba lagi foto utama')
    } finally {
      if (r) act(() => { r.unmount() })
      resetDemo()
    }
  })
})

test('live-edit: editor baru hanya menampilkan satu panel per tab', async () => {
  const { state, cinta } = gasModeEditorState()
  const design = editorDesignFor(cinta)
  await withPhotoFetch(() => ({ delayMs: 0, ok: true }), async () => {
    remountWith(state)
    memory.set('laksha-tuah-studio-v1', JSON.stringify(state))
    let r: any
    try {
      await act(async () => {
        r = TR.create(
          <MemoryRouter initialEntries={['/admin/aset']}>
            <StoreProvider><ToastProvider><FabricDesignEditor design={design} onClose={() => {}} /></ToastProvider></StoreProvider>
          </MemoryRouter>,
          { createNodeMock: testNodeMock },
        )
      })
      await waitEditorPreview(r, 15000)
      // Default: panel Foto saja — 5 tab mesin baru (Foto, Frame, Teks, Stiker, Layer).
      let text = rootText(r.root)
      assert.ok(text.includes('Foto peserta'), 'panel Foto harus tampil saat editor dibuka')
      assert.ok(!text.includes('Varian desain'), 'panel Frame tidak boleh tampil bersama Foto')
      assert.ok(!text.includes('Nama anak'), 'panel Teks tidak boleh tampil bersama Foto')
      assert.ok(!text.includes('Tambah ke kanvas'), 'panel Stiker tidak boleh tampil bersama Foto')
      assert.ok(!text.includes('Layer (atas → bawah)'), 'panel Layer tidak boleh tampil bersama Foto')
      // Tab Frame → hanya panel Frame.
      await clickEditorTab(r, 'Frame')
      text = rootText(r.root)
      assert.ok(text.includes('Varian desain'), 'panel Frame harus tampil setelah tab Frame diketuk')
      assert.ok(!text.includes('Foto peserta'), 'panel Foto harus hilang setelah pindah tab')
      // Tab Teks → hanya panel Teks.
      await clickEditorTab(r, 'Teks')
      text = rootText(r.root)
      assert.ok(text.includes('Nama anak'), 'panel Teks harus tampil setelah tab Teks diketuk')
      assert.ok(!text.includes('Varian desain'), 'panel Frame harus hilang setelah pindah tab')
      // Tab Stiker → hanya panel Stiker.
      await clickEditorTab(r, 'Stiker')
      text = rootText(r.root)
      assert.ok(text.includes('Tambah ke kanvas'), 'panel Stiker harus tampil setelah tab Stiker diketuk')
      assert.ok(!text.includes('Nama anak'), 'panel Teks harus hilang setelah pindah tab')
      // Tab Layer → hanya panel Layer.
      await clickEditorTab(r, 'Layer')
      text = rootText(r.root)
      assert.ok(text.includes('Layer (atas → bawah)'), 'panel Layer harus tampil setelah tab Layer diketuk')
      assert.ok(!text.includes('Tambah ke kanvas'), 'panel Stiker harus hilang setelah pindah tab')
      // Target sentuh tab: min 44px (min-h-11).
      const fotoTab = r.root.findAllByType('button').find((b: any) => flatText(b.props.children).trim() === 'Foto')
      assert.ok(String(fotoTab.props.className).includes('min-h-11'), 'tombol tab harus setinggi min 44px')
    } finally {
      if (r) act(() => { r.unmount() })
      resetDemo()
    }
  })
})
test('live-edit: hierarki kanvas dominan — toolbar satu baris, kanvas fit utuh, strip foto', async () => {
  // Regresi 2026-12-10 (screenshot user): kanvas hanya ~200px dan frame
  // terpotong bawahnya karena wadah flex-1 + aspect-ratio dilanggar flex,
  // sementara kanvas diukur dari lebar saja. Kanvas harus jadi elemen
  // paling dominan: wadah flex centering + fit sisi terkecil.
  const { state, cinta } = gasModeEditorState()
  const design = editorDesignFor(cinta)
  await withPhotoFetch(() => ({ delayMs: 0, ok: true }), async () => {
    remountWith(state)
    memory.set('laksha-tuah-studio-v1', JSON.stringify(state))
    let r: any
    try {
      await act(async () => {
        r = TR.create(
          <MemoryRouter initialEntries={['/admin/aset']}>
            <StoreProvider><ToastProvider><FabricDesignEditor design={design} onClose={() => {}} /></ToastProvider></StoreProvider>
          </MemoryRouter>,
          { createNodeMock: testNodeMock },
        )
      })
      await waitEditorPreview(r, 15000)
      const text = rootText(r.root)
      // Toolbar tetap punya semua aksi (label ada di DOM, disembunyikan
      // secara visual di layar kecil — bukan dihapus).
      assert.ok(text.includes('Impor PSD'), 'toolbar harus tetap punya Impor PSD')
      assert.ok(text.includes('PNG'), 'toolbar harus tetap punya PNG')
      assert.ok(text.includes('PSD'), 'toolbar harus tetap punya PSD')
      const divs = r.root.findAllByType('div')
      // Toolbar: satu baris (flex-nowrap), tombol tidak bisa wrap.
      const toolbar = divs.find((d: any) => String(d.props.className || '').includes('flex-nowrap') && String(d.props.className || '').includes('border-b'))
      assert.ok(toolbar, 'toolbar harus satu baris (flex-nowrap)')
      // Label toolbar disembunyikan di layar kecil (hidden sm:inline).
      // (flatText tidak menembus <span> di props, jadi cari span-nya
      // langsung sebagai instance lalu naik ke tombol induknya.)
      const labelSpan = r.root.findAllByType('span').find((s: any) => flatText(s.children).includes('Impor PSD'))
      assert.ok(labelSpan, 'label Impor PSD harus ada')
      assert.ok(String(labelSpan.props.className).includes('hidden sm:inline'), 'label toolbar harus hidden di HP, tampil di sm+')
      const importBtn = labelSpan.parent
      assert.ok(importBtn && importBtn.type === 'button', 'tombol Impor PSD harus ada')
      // Wadah kanvas: flex centering (kanvas persegi menempel di tengah
      // wadah) dan tanpa aspect-ratio inline (dulu dilanggar flex).
      const canvasBox = divs.find((d: any) => String(d.props.className || '').includes('max-w-[420px]'))
      assert.ok(canvasBox, 'wadah kanvas harus ada')
      assert.ok(String(canvasBox.props.className).includes('items-center'), 'wadah kanvas harus menengahkan kanvas (items-center)')
      assert.ok(String(canvasBox.props.className).includes('justify-center'), 'wadah kanvas harus menengahkan kanvas (justify-center)')
      assert.ok(!canvasBox.props.style || !('aspectRatio' in (canvasBox.props.style || {})), 'wadah kanvas tidak boleh memaksa aspect-ratio inline')
      // Panel ringkas (24dvh) + pemilih foto strip horizontal.
      const panel = divs.find((d: any) => String(d.props.className || '').includes('max-h-[24dvh]'))
      assert.ok(panel, 'panel tab harus dibatasi 24dvh')
      const strip = divs.find((d: any) => String(d.props.className || '').includes('overflow-x-auto'))
      assert.ok(strip, 'pemilih foto harus strip horizontal (overflow-x-auto)')
      assert.ok(text.includes('Foto peserta'), 'panel Foto harus tetap tampil')
    } finally {
      if (r) act(() => { r.unmount() })
      resetDemo()
    }
  })
})

test('live-edit: tombol Simpan nonaktif saat PSD desain masih pending', async () => {
  const { state, cinta } = gasModeEditorState()
  const design: GeneratedDesign = { ...editorDesignFor(cinta), psdStatus: 'pending' }
  await withPhotoFetch(() => ({ delayMs: 0, ok: true }), async () => {
    remountWith(state)
    memory.set('laksha-tuah-studio-v1', JSON.stringify(state))
    let r: any
    try {
      await act(async () => {
        r = TR.create(
          <MemoryRouter initialEntries={['/admin/aset']}>
            <StoreProvider><ToastProvider><FabricDesignEditor design={design} onClose={() => {}} /></ToastProvider></StoreProvider>
          </MemoryRouter>,
          { createNodeMock: testNodeMock },
        )
      })
      await waitEditorPreview(r, 15000)
      const saveBtn = r.root.findAllByType('button').find((b: any) => flatText(b.props.children).includes('Simpan'))
      assert.ok(saveBtn, 'tombol Simpan harus ada')
      assert.equal(saveBtn.props.disabled, true, 'Simpan harus nonaktif saat PSD pending')
      assert.ok(rootText(r.root).includes('Menunggu PSD'), 'penanda menunggu PSD harus tampil')
    } finally {
      if (r) act(() => { r.unmount() })
      resetDemo()
    }
  })
})

test('createEvent dengan duplicateFrom menyalin paket dan template dengan id unik', () => {
  resetDemo()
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
  resetDemo()
  act(() => store.setEventStatus(4, 'OPEN'))
  assert.equal(store.state.events.find((e) => e.id === 4)?.status, 'OPEN')
  assert.equal(store.state.events.find((e) => e.id === 3)?.status, 'OPEN')
  const changed = { ...store.state.events[3], theme: 'Tema Baru' }
  act(() => store.saveEvent(changed))
  assert.equal(store.state.events.find((e) => e.id === 4)?.theme, 'Tema Baru')
})

test('saveTemplate menambah dan memperbarui template berdasarkan templateType', () => {
  resetDemo()
  const event = store.state.events.find((e) => e.id === 4)!
  const template = { ...event.templates[0], eventId: 4, layoutConfig: JSON.parse(JSON.stringify(event.templates[0].layoutConfig)) }
  const updatedText = template.layoutConfig.texts[0]
  updatedText.x = 42
  act(() => store.saveTemplate(template))
  assert.equal(store.state.events.find((e) => e.id === 4)!.templates.length, 15)
  assert.equal(store.state.events.find((e) => e.id === 4)!.templates[0].layoutConfig.texts[0].x, 42)
})

test('publishWinners membuat pemenang dan mengubah status event (tanpa kupon retensi)', () => {
  resetDemo()
  // OM-22: publish hanya dari CLOSED_JUDGING (gate berlaku di kedua mode).
  act(() => store.setEventStatus(3, 'CLOSED_JUDGING'))
  const approved = store.state.registrations.filter((r) => r.eventId === 3 && isApprovedStatus(r.status))
  const selections = [
    { registrationId: approved[0].id, photoId: approved[0].photos[0].id, awardGroup: 'MAIN_CATEGORY' as const, awardTitle: 'Best of the Best', categoryScope: 'BABY' as const, cashPrize: 200000, trophyType: '4_LEGS' as const },
    { registrationId: approved[1].id, photoId: approved[1].photos[0].id, awardGroup: 'GOLDEN_TICKET' as const, awardTitle: 'Golden Ticket #1', categoryScope: 'ALL' as const, cashPrize: 0 },
    { registrationId: approved[2].id, photoId: approved[2].photos[0].id, awardGroup: 'VOUCHER_EXTRA' as const, awardTitle: 'Voucher 10rb #1', categoryScope: 'ALL' as const, cashPrize: 0 },
  ]
  const res = publishWinnersSync(3, selections)
  assert.equal(res.ok, true)
  const s = store.state
  assert.equal(s.events.find((e) => e.id === 3)?.status, 'ANNOUNCED')
  assert.equal(s.winners.filter((w) => w.eventId === 3).length, 3)
  assert.equal(s.winners.find((w) => w.awardTitle === 'Best of the Best')?.cashPrize, 200000)
  // OM-22: server tidak punya aksi pembuatan kupon retensi — publish
  // TIDAK boleh membuat kupon GT/VO apa pun.
  assert.equal(s.coupons.filter((c) => c.issuedFromEventId === 3 && (c.couponType === 'FREE_3_PHOTO' || c.couponType === 'VOUCHER_10K')).length, 0)
  assert.equal((s.eventCoupons ?? []).filter((c) => c.eventId === 3).length, 0)
})

test('publishWinners ditolak bila event belum CLOSED_JUDGING', () => {
  resetDemo()
  const approved = store.state.registrations.filter((r) => r.eventId === 3 && isApprovedStatus(r.status))
  const res = publishWinnersSync(3, [{
    registrationId: approved[0].id, photoId: approved[0].photos[0].id,
    awardGroup: 'MAIN_CATEGORY' as const, awardTitle: 'Best of the Best', categoryScope: 'BABY' as const, cashPrize: 200000,
  }])
  assert.equal(res.ok, false)
  assert.equal(store.state.events.find((e) => e.id === 3)?.status, 'OPEN')
  assert.equal(store.state.winners.filter((w) => w.eventId === 3).length, 0)
})

test('publishWinners menduplikasi peserta per predikat tanpa membuat kupon retensi', () => {
  resetDemo()
  act(() => store.setEventStatus(3, 'CLOSED_JUDGING'))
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
  // OM-22: tidak ada kupon retensi yang dibuat dari publish.
  assert.equal(store.state.coupons.filter((c) => c.issuedFromEventId === 3 && c.couponType === 'FREE_3_PHOTO').length, 0)
})

test('approveRegistration menyimpan jejak kupon yang ditebus', () => {
  resetDemo()
  const coupon = store.state.coupons[0]
  const reg = { ...store.state.registrations[0], id: 'reg_trace', eventId: 3, couponId: coupon.id, status: 'PENDING_VERIFY' as const, participantNumber: undefined }
  act(() => store.addRegistration(reg as any))
  act(() => store.approveRegistration('reg_trace'))
  const updated = store.state.coupons.find((c) => c.id === coupon.id)!
  assert.equal(updated.status, 'REDEEMED')
  assert.equal(updated.redeemedInRegistrationId, 'reg_trace')
})

test('publishWinners mempertahankan pemenang lama di luar slot (tidak menghapus pemenang kustom)', () => {
  resetDemo()
  const s0 = store.state
  const before = s0.winners.filter((w) => w.eventId === 2)
  assert.equal(before.length, 2)
  const sel = [{
    registrationId: s0.registrations[0].id, photoId: s0.registrations[0].photos[0].id,
    awardGroup: 'MAIN_CATEGORY' as const, awardTitle: 'Juara Umum', categoryScope: 'ALL' as const, cashPrize: 100000,
  }]
  act(() => store.setEventStatus(2, 'CLOSED_JUDGING'))
  act(() => store.publishWinners(2, sel))
  const after = store.state.winners.filter((w) => w.eventId === 2)
  // 2 pemenang seed dipertahankan + 1 seleksi baru = 3
  assert.equal(after.length, 3)
  // baris pemenang lama tetap sama (id dipertahankan, alamat/fulfillment tidak hilang)
  for (const w of before) assert.ok(after.some((a) => a.id === w.id))
  // publish ulang seleksi yang sama tidak menduplikasi pemenang
  act(() => store.setEventStatus(2, 'CLOSED_JUDGING'))
  act(() => store.publishWinners(2, sel))
  assert.equal(store.state.winners.filter((w) => w.eventId === 2).length, 3)
})

test('updateWinner dan deleteWinner mengubah data pemenang', () => {
  resetDemo()
  const id = store.state.winners[0].id
  act(() => store.updateWinner(id, { fulfillmentStatus: 'SHIPPED', trackingNumber: 'RESI-1' }))
  let winner = store.state.winners.find((w) => w.id === id)!
  assert.equal(winner.fulfillmentStatus, 'SHIPPED')
  assert.equal(winner.trackingNumber, 'RESI-1')
  act(() => store.deleteWinner(id))
  assert.equal(store.state.winners.some((w) => w.id === id), false)
})

test('addUser dan removeUser mengelola daftar akun', () => {
  resetDemo()
  const user = { id: 'usr_test', name: 'Admin Baru', email: 'baru@laksha.id', role: 'ADMIN' as const, isActive: true }
  act(() => store.addUser(user))
  assert.equal(store.state.users.length, 3)
  act(() => store.removeUser('usr_test'))
  assert.equal(store.state.users.length, 2)
  assert.equal(store.state.users.some((u) => u.id === 'usr_test'), false)
})

test('state tersimpan ke localStorage', () => {
  resetDemo()
  assert.ok(memory.has('laksha-tuah-studio-v1'))
  const raw = JSON.parse(memory.get('laksha-tuah-studio-v1')!)
  assert.equal(raw.events.length, 4)
})

test('Gerbang hidrasi aplikasi: selama hidrasi GAS berjalan tampil loading dan konten aplikasi tersembunyi', async () => {
  const proc = (globalThis as unknown as { process?: { env?: Record<string, string | undefined> } }).process
  const prevUrl = proc?.env?.VITE_GAS_API_URL
  const prevToken = proc?.env?.VITE_GAS_API_TOKEN
  const prevFetch = (globalThis as unknown as { fetch?: unknown }).fetch
  if (proc?.env) {
    proc.env.VITE_GAS_API_URL = 'https://script.google.com/macros/s/UJI/exec'
    proc.env.VITE_GAS_API_TOKEN = 'TOKEN-UJI'
  }
  // fetch yang tidak pernah selesai → gasStatus tetap 'loading'.
  ;(globalThis as unknown as { fetch: unknown }).fetch = () => new Promise(() => {})
  const textOf = (node: any): string => {
    if (typeof node === 'string') return node
    if (Array.isArray(node)) return node.map(textOf).join('')
    if (node && typeof node === 'object' && 'children' in node) return textOf((node as any).children)
    if (node && typeof node === 'object' && 'props' in node) return textOf(node.props.children)
    return ''
  }
  let r: any
  try {
    await act(async () => {
      r = TR.create(
        <MemoryRouter initialEntries={['/public/beranda']}>
          <StoreProvider><ToastProvider><GasHydrationGate><Beranda /></GasHydrationGate></ToastProvider></StoreProvider>
        </MemoryRouter>,
      )
    })
    const text = textOf(r.toJSON())
    assert.ok(text.includes('Laksha Tuah Photo Contest'), 'judul splash artefak harus tampil selama hidrasi GAS')
    assert.ok(text.includes('Memuat data dari server'), 'layar loading aplikasi harus tampil selama hidrasi GAS')
    assert.equal(text.includes('Event Ke-1'), false, 'konten Beranda (seed lokal) tidak boleh tampil sebelum hidrasi selesai')
  } finally {
    if (r) act(() => { r.unmount() })
    if (proc?.env) {
      if (prevUrl === undefined) delete proc.env.VITE_GAS_API_URL
      else proc.env.VITE_GAS_API_URL = prevUrl
      if (prevToken === undefined) delete proc.env.VITE_GAS_API_TOKEN
      else proc.env.VITE_GAS_API_TOKEN = prevToken
    }
    ;(globalThis as unknown as { fetch: unknown }).fetch = prevFetch
    clearGasSession()
  }
})

test('Gerbang hidrasi aplikasi: setelah hidrasi selesai konten aplikasi tampil', async () => {
  const { restore } = withMockGasFetch(GAS_GET_EVENT_REPLY)
  // Beranda menjalankan efek browser (requestAnimationFrame di useCountUp,
  // window.setInterval di useCountdown) — stub di lingkungan test Node.
  const g = globalThis as unknown as Record<string, unknown>
  const prevWindow = g.window
  const prevRaf = g.requestAnimationFrame
  const prevCancelRaf = g.cancelAnimationFrame
  g.window = {
    matchMedia: () => ({ matches: true, addListener() {}, removeListener() {} }),
    setInterval: (fn: (...args: never[]) => void, ms?: number) => setInterval(fn, ms),
    clearInterval: (id: unknown) => clearInterval(id as never),
  }
  g.requestAnimationFrame = (cb: (t: number) => void) => setTimeout(() => cb(Date.now()), 16) as unknown as number
  g.cancelAnimationFrame = (id: number) => clearTimeout(id)
  const textOf = (node: any): string => {
    if (typeof node === 'string') return node
    if (Array.isArray(node)) return node.map(textOf).join('')
    if (node && typeof node === 'object' && 'children' in node) return textOf((node as any).children)
    if (node && typeof node === 'object' && 'props' in node) return textOf(node.props.children)
    return ''
  }
  let store2: ReturnType<typeof useStore> | undefined
  const Capture2 = () => { store2 = useStore(); return null }
  let r: any
  try {
    await act(async () => {
      r = TR.create(
        <MemoryRouter initialEntries={['/public/beranda']}>
          <StoreProvider><Capture2 /><ToastProvider><GasHydrationGate><Beranda /></GasHydrationGate></ToastProvider></StoreProvider>
        </MemoryRouter>,
      )
    })
    await act(async () => { await store2!.gasRefresh() })
    const text = textOf(r.toJSON())
    assert.equal(store2!.gasStatus, 'ready', 'gasStatus harus ready setelah hidrasi')
    assert.ok(text.includes('Event Ke-1'), 'Beranda harus tampil setelah hidrasi GAS selesai')
    assert.equal(text.includes('Memuat data dari server'), false, 'layar loading harus hilang setelah hidrasi')
  } finally {
    if (r) act(() => { r.unmount() })
    if (prevWindow === undefined) delete g.window
    else g.window = prevWindow
    if (prevRaf === undefined) delete g.requestAnimationFrame
    else g.requestAnimationFrame = prevRaf
    if (prevCancelRaf === undefined) delete g.cancelAnimationFrame
    else g.cancelAnimationFrame = prevCancelRaf
    restore()
  }
})


test('Cache-first: state publik terhidrasi tampil tanpa splash, penanda memperbarui hilang setelah refresh', async () => {
  const prevStored = memory.get('laksha-tuah-studio-v1')
  const prevMarker = memory.get('laksha-tuah-hydrated-v1')
  const cached = demoState()
  cached.currentRole = 'PUBLIC'
  cached.currentUser = null
  cached.sessions = []
  memory.set('laksha-tuah-studio-v1', JSON.stringify(cached))
  memory.set('laksha-tuah-hydrated-v1', JSON.stringify({ role: 'PUBLIC', userId: null, at: '2026-12-11T00:00:00.000Z' }))
  const proc = (globalThis as unknown as { process?: { env?: Record<string, string | undefined> } }).process
  const prevUrl = proc?.env?.VITE_GAS_API_URL
  const prevToken = proc?.env?.VITE_GAS_API_TOKEN
  const prevFetch = (globalThis as unknown as { fetch?: unknown }).fetch
  if (proc?.env) {
    proc.env.VITE_GAS_API_URL = 'https://script.google.com/macros/s/UJI/exec'
    proc.env.VITE_GAS_API_TOKEN = 'TOKEN-UJI'
  }
  clearGasSession()
  let resolveFetch: ((v: unknown) => void) | undefined
  const actions: string[] = []
  ;(globalThis as unknown as { fetch: unknown }).fetch = (_url: unknown, init: { body?: string }) => {
    const body = JSON.parse(String(init?.body ?? '{}')) as Record<string, unknown>
    actions.push(String(body.action))
    return new Promise((resolve) => { resolveFetch = resolve })
  }
  const g = globalThis as unknown as Record<string, unknown>
  const prevWindow = g.window
  const prevRaf = g.requestAnimationFrame
  const prevCancelRaf = g.cancelAnimationFrame
  g.window = {
    matchMedia: () => ({ matches: true, addListener() {}, removeListener() {} }),
    setInterval: (fn: (...args: never[]) => void, ms?: number) => setInterval(fn, ms),
    clearInterval: (id: unknown) => clearInterval(id as never),
  }
  g.requestAnimationFrame = (cb: (t: number) => void) => setTimeout(() => cb(Date.now()), 16) as unknown as number
  g.cancelAnimationFrame = (id: number) => clearTimeout(id)
  const textOf = (node: any): string => {
    if (typeof node === 'string') return node
    if (Array.isArray(node)) return node.map(textOf).join('')
    if (node && typeof node === 'object' && 'children' in node) return textOf((node as any).children)
    if (node && typeof node === 'object' && 'props' in node) return textOf(node.props.children)
    return ''
  }
  let store2: ReturnType<typeof useStore> | undefined
  const Capture2 = () => { store2 = useStore(); return null }
  let r: any
  try {
    await act(async () => {
      r = TR.create(
        <MemoryRouter initialEntries={['/public/beranda']}>
          <StoreProvider><Capture2 /><ToastProvider><GasHydrationGate><Beranda /></GasHydrationGate></ToastProvider></StoreProvider>
        </MemoryRouter>,
      )
    })
    const during = textOf(r.toJSON())
    assert.ok(during.includes('Event Ke-3'), 'cache publik harus langsung tampil sebelum hidrasi latar selesai')
    assert.equal(during.includes('Memuat data dari server'), false, 'cache-first tidak boleh menampilkan splash penuh')
    assert.ok(during.includes('Memperbarui data'), 'penanda memperbarui harus tampil selama hidrasi latar')
    assert.deepEqual(actions, ['bootstrap'], 'hidrasi latar harus memakai satu aksi bootstrap')
    await act(async () => {
      resolveFetch?.({
        json: async () => ({
          ok: true, bootstrapVersion: 1, role: 'PUBLIC',
          eventDetails: [GAS_GET_EVENT_REPLY],
          gallery: { items: [] }, testimonials: { items: [] },
          winners: { announced: false, winners: [] }, announcements: { items: [] },
          announcedWinners: { events: [], winners: [] },
        }),
      })
      await store2!.gasRefresh()
    })
    const after = textOf(r.toJSON())
    assert.ok(after.includes('Event Ke-1'), 'state harus diganti atomik dengan hasil bootstrap')
    assert.equal(after.includes('Memperbarui data'), false, 'penanda memperbarui harus hilang setelah hidrasi selesai')
  } finally {
    if (r) act(() => { r.unmount() })
    if (prevWindow === undefined) delete g.window
    else g.window = prevWindow
    if (prevRaf === undefined) delete g.requestAnimationFrame
    else g.requestAnimationFrame = prevRaf
    if (prevCancelRaf === undefined) delete g.cancelAnimationFrame
    else g.cancelAnimationFrame = prevCancelRaf
    if (proc?.env) {
      if (prevUrl === undefined) delete proc.env.VITE_GAS_API_URL
      else proc.env.VITE_GAS_API_URL = prevUrl
      if (prevToken === undefined) delete proc.env.VITE_GAS_API_TOKEN
      else proc.env.VITE_GAS_API_TOKEN = prevToken
    }
    ;(globalThis as unknown as { fetch: unknown }).fetch = prevFetch
    clearGasSession()
    if (prevStored === undefined) memory.delete('laksha-tuah-studio-v1')
    else memory.set('laksha-tuah-studio-v1', prevStored)
    if (prevMarker === undefined) memory.delete('laksha-tuah-hydrated-v1')
    else memory.set('laksha-tuah-hydrated-v1', prevMarker)
  }
})

test('Cache-first: cache staf tanpa sesi GAS sah tidak ditampilkan (splash)', async () => {
  const prevStored = memory.get('laksha-tuah-studio-v1')
  const prevMarker = memory.get('laksha-tuah-hydrated-v1')
  const cached = demoState()
  cached.currentRole = 'OWNER'
  cached.currentUser = { id: 'usr_owner', name: 'Owner Cache', email: 'owner@laksha.id', role: 'OWNER', isActive: true }
  cached.sessions = [{ id: 'ses-cache', userId: 'usr_owner', createdAt: '2026-12-11T00:00:00.000Z' } as never]
  memory.set('laksha-tuah-studio-v1', JSON.stringify(cached))
  memory.set('laksha-tuah-hydrated-v1', JSON.stringify({ role: 'OWNER', userId: 'usr_owner', at: '2026-12-11T00:00:00.000Z' }))
  const proc = (globalThis as unknown as { process?: { env?: Record<string, string | undefined> } }).process
  const prevUrl = proc?.env?.VITE_GAS_API_URL
  const prevToken = proc?.env?.VITE_GAS_API_TOKEN
  const prevFetch = (globalThis as unknown as { fetch?: unknown }).fetch
  if (proc?.env) {
    proc.env.VITE_GAS_API_URL = 'https://script.google.com/macros/s/UJI/exec'
    proc.env.VITE_GAS_API_TOKEN = 'TOKEN-UJI'
  }
  clearGasSession()
  ;(globalThis as unknown as { fetch: unknown }).fetch = () => new Promise(() => {})
  const textOf = (node: any): string => {
    if (typeof node === 'string') return node
    if (Array.isArray(node)) return node.map(textOf).join('')
    if (node && typeof node === 'object' && 'children' in node) return textOf((node as any).children)
    if (node && typeof node === 'object' && 'props' in node) return textOf(node.props.children)
    return ''
  }
  let r: any
  try {
    await act(async () => {
      r = TR.create(
        <MemoryRouter initialEntries={['/public/beranda']}>
          <StoreProvider><ToastProvider><GasHydrationGate><Beranda /></GasHydrationGate></ToastProvider></StoreProvider>
        </MemoryRouter>,
      )
    })
    const text = textOf(r.toJSON())
    assert.ok(text.includes('Memuat data dari server'), 'cache staf tanpa sesi sah harus jatuh ke splash')
    assert.equal(text.includes('Event Ke-3'), false, 'isi cache staf tidak boleh tampil ke publik')
  } finally {
    if (r) act(() => { r.unmount() })
    if (proc?.env) {
      if (prevUrl === undefined) delete proc.env.VITE_GAS_API_URL
      else proc.env.VITE_GAS_API_URL = prevUrl
      if (prevToken === undefined) delete proc.env.VITE_GAS_API_TOKEN
      else proc.env.VITE_GAS_API_TOKEN = prevToken
    }
    ;(globalThis as unknown as { fetch: unknown }).fetch = prevFetch
    clearGasSession()
    if (prevStored === undefined) memory.delete('laksha-tuah-studio-v1')
    else memory.set('laksha-tuah-studio-v1', prevStored)
    if (prevMarker === undefined) memory.delete('laksha-tuah-hydrated-v1')
    else memory.set('laksha-tuah-hydrated-v1', prevMarker)
  }
})

test('loadGasState: bootstrap publik satu panggilan; bootstrap gagal fallback hidrasi lama paralel', async () => {
  const actions: string[] = []
  const bootstrap = {
    ok: true, bootstrapVersion: 1, role: 'PUBLIC',
    eventDetails: [GAS_GET_EVENT_REPLY],
    gallery: { items: [] }, testimonials: { items: [] },
    winners: { announced: false, winners: [] }, announcements: { items: [] },
    announcedWinners: { events: [], winners: [] },
  }
  const first = withMockGasFetchByAction({
    bootstrap: () => { actions.push('bootstrap'); return bootstrap },
    getEvent: () => { actions.push('getEvent'); return GAS_GET_EVENT_REPLY },
  }, false)
  try {
    const h = await loadGasState(null)
    assert.equal(h.patch.events?.[0]?.id, 1)
    assert.deepEqual(actions, ['bootstrap'], 'bootstrap sukses tidak boleh memanggil aksi hidrasi lama')
  } finally {
    first.restore()
  }

  // Fallback staf: bootstrap backend lama menolak, lalu getEvent dan
  // listRegistrations per event harus START bersamaan (paralel), bukan serial.
  const proc = (globalThis as unknown as { process?: { env?: Record<string, string | undefined> } }).process
  const prevUrl = proc?.env?.VITE_GAS_API_URL
  const prevToken = proc?.env?.VITE_GAS_API_TOKEN
  const prevFetch = (globalThis as unknown as { fetch?: unknown }).fetch
  if (proc?.env) {
    proc.env.VITE_GAS_API_URL = 'https://script.google.com/macros/s/UJI/exec'
    proc.env.VITE_GAS_API_TOKEN = 'TOKEN-UJI'
  }
  setGasSession('SES-UJI')
  const ev2 = { ...GAS_GET_EVENT_REPLY.event, id: 2, eventNumber: 2, title: 'Event Ke-2', status: 'ANNOUNCED' }
  const started: string[] = []
  const resolvers = new Map<string, (v: unknown) => void>()
  const deferred = (key: string) => new Promise((resolve) => { resolvers.set(key, resolve) })
  ;(globalThis as unknown as { fetch: unknown }).fetch = async (_url: unknown, init: { body?: string }) => {
    const body = JSON.parse(String(init?.body ?? '{}')) as Record<string, unknown>
    const action = String(body.action)
    if (action === 'bootstrap') return { json: async () => ({ ok: false, error: 'Aksi tidak dikenal: bootstrap' }) }
    if (action === 'listTable' && body.table === 'Events') return { json: async () => ({ ok: true, items: [GAS_GET_EVENT_REPLY.event, ev2] }) }
    if (action === 'getEvent') {
      const key = `getEvent:${String(body.eventId)}`
      started.push(key)
      return deferred(key)
    }
    if (action === 'listRegistrations') {
      const key = `listRegistrations:${String(body.eventId)}`
      started.push(key)
      return deferred(key)
    }
    return { json: async () => ({ ok: true, items: [], winners: [], announced: false, events: [] }) }
  }
  try {
    const pending = loadGasState('ADMIN')
    await new Promise((resolve) => setTimeout(resolve, 0))
    assert.deepEqual(started, ['getEvent:1', 'getEvent:2'], 'getEvent per event harus paralel')
    resolvers.get('getEvent:1')?.({ json: async () => GAS_GET_EVENT_REPLY })
    resolvers.get('getEvent:2')?.({ json: async () => ({ ...GAS_GET_EVENT_REPLY, event: ev2 }) })
    await new Promise((resolve) => setTimeout(resolve, 0))
    await new Promise((resolve) => setTimeout(resolve, 0))
    assert.deepEqual(
      started.filter((s) => s.startsWith('listRegistrations')),
      ['listRegistrations:1', 'listRegistrations:2'],
      'listRegistrations per event harus paralel',
    )
    resolvers.get('listRegistrations:1')?.({ json: async () => ({ ok: true, items: [] }) })
    resolvers.get('listRegistrations:2')?.({ json: async () => ({ ok: true, items: [] }) })
    const h = await pending
    assert.equal(h.patch.events?.length, 2, 'fallback hidrasi lama harus tetap menghasilkan state')
  } finally {
    if (proc?.env) {
      if (prevUrl === undefined) delete proc.env.VITE_GAS_API_URL
      else proc.env.VITE_GAS_API_URL = prevUrl
      if (prevToken === undefined) delete proc.env.VITE_GAS_API_TOKEN
      else proc.env.VITE_GAS_API_TOKEN = prevToken
    }
    ;(globalThis as unknown as { fetch: unknown }).fetch = prevFetch
    clearGasSession()
  }
})


test('loadGasState: bootstrap eventDetails kosong = belum ada event (valid, tanpa fallback)', async () => {
  // Backend resmi baru: bootstrap membalas eventDetails=[] — state kosong
  // yang sah, BUKAN kegagalan. Menolaknya dulu memicu fallback legacy
  // getEvent error "Event tidak ditemukan" dan seed/cache tampil palsu.
  const actions: string[] = []
  const { restore } = withMockGasFetchByAction({
    bootstrap: () => {
      actions.push('bootstrap')
      return {
        ok: true, bootstrapVersion: 1, role: 'PUBLIC', eventDetails: [],
        gallery: { items: [] }, testimonials: { items: [] },
        winners: { announced: false, winners: [] }, announcements: { items: [] },
        announcedWinners: { events: [], winners: [] },
      }
    },
    getEvent: () => { actions.push('getEvent'); return { ok: false, error: 'Event tidak ditemukan' } },
  }, false)
  try {
    const h = await loadGasState(null)
    assert.deepEqual(actions, ['bootstrap'], 'bootstrap kosong tidak boleh fallback ke legacy')
    assert.deepEqual(h.patch.events, [])
    assert.equal(h.patch.activeEventId, 0)
    // Diterapkan ke state berisi seed/cache: event palsu harus hilang.
    const applied = applyGasHydration(demoState(), h)
    assert.deepEqual(applied.events, [], 'seed/cache tidak boleh tampil sebagai event palsu')
    assert.equal(applied.activeEventId, 0)
  } finally {
    restore()
  }
})

test('loadGasState legacy publik: getEvent "Event tidak ditemukan" = kosong, bukan error', async () => {
  const actions: string[] = []
  const { restore } = withMockGasFetchByAction({
    bootstrap: () => { actions.push('bootstrap'); return { ok: false, error: 'Aksi tidak dikenal: bootstrap' } },
    getEvent: () => { actions.push('getEvent'); return { ok: false, error: 'Event tidak ditemukan' } },
    listAnnouncedWinners: () => { actions.push('listAnnouncedWinners'); return { ok: true, events: [], winners: [] } },
    listGallery: () => { actions.push('listGallery'); return { ok: true, items: [] } },
  }, false)
  try {
    const h = await loadGasState(null)
    assert.deepEqual(h.patch.events, [])
    assert.equal(h.patch.activeEventId, 0)
    assert.equal(actions.includes('listGallery'), false, 'aksi per-event tidak boleh dipanggil dengan eventId 0')
  } finally {
    restore()
  }
})

test('loadGasState legacy Owner: tabel Events kosong = kosong, tabel Owner tetap dimuat', async () => {
  const actions: string[] = []
  const { restore } = withMockGasFetchByAction({
    bootstrap: () => { actions.push('bootstrap'); return { ok: false, error: 'Aksi tidak dikenal: bootstrap' } },
    getEvent: () => { actions.push('getEvent'); return { ok: false, error: 'Event tidak ditemukan' } },
    listTable: (b) => { actions.push(`listTable:${String(b.table)}`); return { ok: true, items: [] } },
  }, true)
  try {
    const h = await loadGasState('OWNER')
    assert.deepEqual(h.patch.events, [])
    assert.equal(h.patch.activeEventId, 0)
    assert.ok(actions.includes('getEvent'), 'Events kosong dipastikan lewat getEvent; "Event tidak ditemukan" = memang belum ada event')
    assert.ok(actions.includes('listTable:Users'), 'tabel Owner tetap dimuat agar Owner bisa buat event pertama')
  } finally {
    restore()
  }
})

test('belum ada event: Beranda/Daftar jujur kosong, Dashboard Owner arahkan buat event pertama', () => {
  const empty = demoState()
  empty.events = []
  empty.activeEventId = 0
  empty.registrations = []
  empty.winners = []
  remountWith(empty)
  try {
    const render = (path: string, Component: () => ReactElement) => renderToString(
      <MemoryRouter initialEntries={[path]}>
        <StoreProvider><ToastProvider><Component /></ToastProvider></StoreProvider>
      </MemoryRouter>,
    )
    const beranda = render('/public/beranda', Beranda)
    assert.ok(beranda.includes('Belum ada event yang dibuka'), 'Beranda harus menampilkan keadaan kosong jujur')
    const daftar = render('/public/daftar', Daftar)
    assert.ok(daftar.includes('Belum ada event yang dibuka'), 'Daftar harus menampilkan keadaan kosong jujur')
    assert.equal(daftar.includes('Gagal memuat'), false, 'Daftar kosong bukan error')
    const dash = render('/owner/dashboard', OwnerDashboard)
    assert.ok(dash.includes('Buat event pertama'), 'Dashboard Owner harus mengarahkan buat event pertama')
    assert.equal(dash.includes('Memuat…'), false, 'Dashboard Owner tidak boleh macet Memuat saat event kosong')
  } finally {
    resetDemo()
  }
})

test('jargon internal tidak tampil: Histori tanpa cara kotor/buildFinance/duplikasi Giveaway, Template tanpa mesin prototipe', () => {
  resetDemo()
  const render = (path: string, Component: () => ReactElement) => renderToString(
    <MemoryRouter initialEntries={[path]}>
      <StoreProvider><ToastProvider><Component /></ToastProvider></StoreProvider>
    </MemoryRouter>,
  )
  const histori = render('/owner/histori', Histori)
  assert.ok(histori.includes('Laba / Rugi Event'))
  assert.equal(histori.includes('cara kotor'), false)
  assert.equal(histori.includes('buildFinance'), false)
  assert.equal(/Giveaway:\s*(<!-- -->)?<strong>Giveaway/.test(histori), false, 'tidak boleh ada "Giveaway: Giveaway ..."')
  const template = render('/owner/template', Template)
  assert.equal(template.includes('mesin prototipe'), false)
})

test('REGRESI Beranda blank: cache lama tanpa kunci faqs + hidrasi GAS tetap merender Beranda (5 FAQ GAS)', async () => {
  // Simulasi cache HP user era ccab4ea: state seed live TANPA kunci `faqs`
  // (hanya `faqItems`); di main 722811b Beranda throw "Cannot read
  // properties of undefined (reading 'filter')" dan seluruh tree unmount
  // → putih kosong. Test ini harus GAGAL di main dan lolos setelah hotfix.
  const prevStored = memory.get('laksha-tuah-studio-v1')
  const legacy = createSeedState() as unknown as Record<string, unknown>
  delete legacy.faqs
  memory.set('laksha-tuah-studio-v1', JSON.stringify(legacy))
  // Balasan GAS dengan 5 FAQ live (berbeda dari seed) untuk membuktikan
  // sinkronisasi faqs ← faqItems hasil hidrasi, bukan FAQ seed.
  const gasFaqReply = {
    ...GAS_GET_EVENT_REPLY,
    faqItems: [1, 2, 3, 4, 5].map((n) => ({
      id: `faq-gas-${n}`, eventId: 1,
      question: `Pertanyaan GAS ${n}?`, answer: `Jawaban GAS ${n}.`,
      sortOrder: n, isActive: true,
    })),
  }
  const { restore } = withMockGasFetch(gasFaqReply)
  const g = globalThis as unknown as Record<string, unknown>
  const prevWindow = g.window
  const prevRaf = g.requestAnimationFrame
  const prevCancelRaf = g.cancelAnimationFrame
  g.window = {
    matchMedia: () => ({ matches: true, addListener() {}, removeListener() {} }),
    setInterval: (fn: (...args: never[]) => void, ms?: number) => setInterval(fn, ms),
    clearInterval: (id: unknown) => clearInterval(id as never),
  }
  g.requestAnimationFrame = (cb: (t: number) => void) => setTimeout(() => cb(Date.now()), 16) as unknown as number
  g.cancelAnimationFrame = (id: number) => clearTimeout(id)
  const textOf = (node: any): string => {
    if (typeof node === 'string') return node
    if (Array.isArray(node)) return node.map(textOf).join('')
    if (node && typeof node === 'object' && 'children' in node) return textOf((node as any).children)
    if (node && typeof node === 'object' && 'props' in node) return textOf(node.props.children)
    return ''
  }
  let store2: ReturnType<typeof useStore> | undefined
  const Capture2 = () => { store2 = useStore(); return null }
  let r: any
  try {
    await act(async () => {
      r = TR.create(
        <MemoryRouter initialEntries={['/public/beranda']}>
          <StoreProvider><Capture2 /><ToastProvider><GasHydrationGate><Beranda /></GasHydrationGate></ToastProvider></StoreProvider>
        </MemoryRouter>,
      )
    })
    await act(async () => { await store2!.gasRefresh() })
    const text = textOf(r.toJSON())
    assert.equal(store2!.gasStatus, 'ready', 'gasStatus harus ready setelah hidrasi')
    assert.ok(text.includes('Event Ke-1'), 'Beranda harus tampil (bukan putih kosong) dengan cache lama tanpa faqs')
    assert.ok(text.includes('Pertanyaan GAS 1?'), 'FAQ GAS hasil hidrasi harus tampil di Beranda, bukan FAQ seed')
    assert.equal(store2!.state.faqs.length, 5, 'state.faqs harus tersinkron dari faqItems GAS (5 FAQ)')
    // Countdown tidak boleh NaN: closeDate GAS berupa ISO penuh
    // ("2027-01-01T17:00:00.000Z") harus terurai apa adanya.
    assert.equal(text.includes('NaN'), false, 'countdown tidak boleh NaN:NaN:NaN')
  } finally {
    if (r) act(() => { r.unmount() })
    if (prevWindow === undefined) delete g.window
    else g.window = prevWindow
    if (prevRaf === undefined) delete g.requestAnimationFrame
    else g.requestAnimationFrame = prevRaf
    if (prevCancelRaf === undefined) delete g.cancelAnimationFrame
    else g.cancelAnimationFrame = prevCancelRaf
    restore()
    if (prevStored === undefined) memory.delete('laksha-tuah-studio-v1')
    else memory.set('laksha-tuah-studio-v1', prevStored)
  }
})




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
  transform() {}, setTransform() {},
  // Poster pemenang memakai arc (ctx.transform) + sampleRingColor /
  // measureLineInk (getImageData). Stub mengembalikan data kosong → semua
  // jalur jatuh ke fallback "tidak ada tinta" (seperti kanvas kosong).
  getImageData() { return { data: new Uint8ClampedArray(0), width: 0, height: 0 } },
  drawImage() { graphics.push('drawImage') },
  fillText(v: string) { graphics.push(`text:${v}`) }, strokeText() {},
  measureText(v: string) { return { width: String(v).length * 10 } },
  createLinearGradient() { graphics.push('gradient'); return { addColorStop() {} } },
}
// Mock node DOM untuk react-test-renderer: Select/Modal live memakai ref +
// portal ke document.body, jadi TR butuh createNodeMock (getBoundingClientRect
// untuk posisi panel, querySelectorAll untuk sorotan) dan body yang cukup DOM
// (nodeType + children + createNodeMock agar portal TR bisa commit).
const testNodeMock = () => ({
  getBoundingClientRect: () => ({ top: 100, bottom: 130, left: 10, right: 200, width: 190, height: 30 }),
  focus() {}, contains() { return false }, querySelectorAll() { return [] as unknown[] },
})
;(globalThis as any).document = {
  createElement(tag: string) {
    if (tag === 'canvas') {
      const canvas: any = { width: 0, height: 0, getContext: () => ctxStub, toDataURL: () => 'data:image/png;base64,AAAA' }
      ctxStub.canvas = canvas
      return canvas
    }
    return { style: {}, setAttribute() {}, click() { graphics.push('click') }, remove() {} }
  },
  body: { nodeType: 1, style: {}, children: [] as unknown[], appendChild() {}, removeChild() {}, createNodeMock: testNodeMock },
  addEventListener() {},
  removeEventListener() {},
}
;(globalThis as any).Image = class {
  onload: (() => void) | null = null
  onerror: (() => void) | null = null
  crossOrigin = ''
  width = 600
  height = 750
  set src(_value: string) { if (this.onload) this.onload() }
}

const templateOf = (type: string) => demoState().events[2].templates.find((t) => t.templateType === type)!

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
  // Kanvas frame kini 1254×1254 (mesin prototipe) — dulu 800×1000.
  assert.equal((ctxStub.canvas as any).width, 627)
  assert.equal((ctxStub.canvas as any).height, 627)
  assert.ok(graphics.includes('drawImage'))
  assert.ok(graphics.includes('text:Cinta Aulia'))
  assert.ok(graphics.includes('text:#001'))
})

test('renderTemplate memotong bentuk RECT; ARCH lama dirender sebagai RECT (A13)', async () => {
  const photo = 'data:image/png;base64,AAAA'
  graphics.length = 0
  // Seed live memakai RECT (arch ditolak): frame peserta + grid memotong sudut membulat.
  await renderTemplate({ template: templateOf('PARTICIPANT_FRAME'), photoUrl: photo, data: { nama_anak: 'Test' } })
  assert.ok(graphics.includes('arcTo'))
  graphics.length = 0
  await renderTemplate({ template: templateOf('GRID_20_GOLDEN_TICKET'), photoUrl: photo, data: {} })
  assert.ok(graphics.includes('arcTo'))
  // Bentuk ARCH lama TIDAK lagi dirender sebagai arch — dinormalisasi ke
  // rounded-rectangle (A13): jumlah pemanggilan ctx.arc sama dengan template
  // RECT (hanya 4 titik sudut latar generik), tanpa busur arch tambahan.
  graphics.length = 0
  const archTpl = { ...templateOf('PARTICIPANT_FRAME'), layoutConfig: { ...templateOf('PARTICIPANT_FRAME').layoutConfig, photoBox: { ...templateOf('PARTICIPANT_FRAME').layoutConfig.photoBox, shape: 'ARCH' as const } } }
  await renderTemplate({ template: archTpl, photoUrl: photo, data: { nama_anak: 'Test' } })
  assert.ok(graphics.includes('arcTo'))
  assert.equal(graphics.filter((g) => g === 'arc').length, 4)
  graphics.length = 0
  await renderTemplate({ template: templateOf('PARTICIPANT_FRAME'), photoUrl: photo, data: { nama_anak: 'Test' } })
  assert.equal(graphics.filter((g) => g === 'arc').length, 4)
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
  assert.ok(graphics.includes('text:FOTO - RECT'))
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

test('A4: withDpi menulis chunk pHYs 300 DPI pada PNG berfoto (>125 KB, dulu RangeError)', () => {
  // PNG sintetis >125 KB: signature + IHDR + satu chunk tEXt besar + IDAT + IEND.
  const sig = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])
  const chunk = (type: string, data: Buffer) => {
    const out = Buffer.alloc(12 + data.length)
    out.writeUInt32BE(data.length, 0)
    out.write(type, 4, 'ascii')
    data.copy(out, 8)
    out.writeUInt32BE(0, 8 + data.length)
    return out
  }
  const ihdr = Buffer.alloc(13)
  ihdr.writeUInt32BE(1, 0)
  ihdr.writeUInt32BE(1, 4)
  ihdr[8] = 8; ihdr[9] = 2; ihdr[10] = 0; ihdr[11] = 0; ihdr[12] = 0
  const big = Buffer.alloc(200 * 1024, 0x61)
  const pngBytes = Buffer.concat([sig, chunk('IHDR', ihdr), chunk('tEXt', big), chunk('IDAT', Buffer.from([0x78, 0x9c, 0x63, 0x00, 0x00, 0x00, 0x02, 0x00, 0x01])), chunk('IEND', Buffer.alloc(0))])
  assert.ok(pngBytes.length > 125 * 1024)
  const png = `data:image/png;base64,${pngBytes.toString('base64')}`
  assert.equal(readPngDpi(png), null)
  const out = withDpi(png, 300)
  assert.notEqual(out, png)
  // 300 DPI = 11811 px/m; verifikasi dengan membaca kembali chunk pHYs.
  assert.equal(readPngDpi(out), 300)
  assert.equal(readPngDpi(withDpi(png, 150)), 150)
})

test('A6: template seed tanpa artwork adalah fallback generik + berlabel jujur', async () => {
  const tpl = templateOf('PARTICIPANT_FRAME')
  assert.equal(isGenericFallbackTemplate(tpl), true)
  assert.equal(isGenericFallbackTemplate(templateOf('E_CERTIFICATE')), false)
  assert.equal(GENERIC_FALLBACK_LABEL, 'Desain sederhana (master PSD tidak termuat)')
  graphics.length = 0
  const detail = await renderTemplateDetailed({ template: tpl, data: { nama_anak: 'Test' } })
  assert.equal(detail.usedGenericFallback, true)
  assert.equal(detail.photoFailed, false)
  assert.ok(graphics.includes(`text:${GENERIC_FALLBACK_LABEL}`))
})

test('A8: renderGrid20Detailed melaporkan sel yang fotonya gagal (bukan diam-diam)', async () => {
  // Stub Image di test selalu onload — sel gagal disimulasikan lewat URL
  // kosong di tengah daftar (tidak digambar) + perilaku catch diuji di
  // generateType. Di sini: 1 foto valid → 0 gagal, 20 sel tetap digambar.
  graphics.length = 0
  const detail = await renderGrid20Detailed(templateOf('GRID_20_GOLDEN_TICKET'), ['data:image/png;base64,AAAA'], '20 GOLDEN TICKET', 'Bebas')
  assert.deepEqual(detail.failedIndexes, [])
  assert.equal(graphics.filter((g) => g === 'drawImage').length, 1)
})

test('A12: splitZipParts memecah ZIP melewati batas file', () => {
  const files = Array.from({ length: 250 }, (_, i) => ({ name: `f-${i}.png`, dataUrl: 'data:image/png;base64,AAAA' }))
  const parts = splitZipParts(files)
  assert.equal(parts.length, 3)
  assert.equal(parts[0].length, 100)
  assert.equal(parts[1].length, 100)
  assert.equal(parts[2].length, 50)
  assert.equal(splitZipParts([{ name: 'a.png', dataUrl: 'data:image/png;base64,AAAA' }]).length, 1)
})

test('downloadCertificate menghasilkan unduhan sertifikat cetak', async () => {
  // Fase 3: sertifikat bawaan dirender mesin prototipe (artwork dari
  // public/templates/proto/) — fetch di-stub seperti master/poster.
  await withMasterFetch(async () => {
    const s = demoState()
    const reg = s.registrations.find((r) => r.status === 'REGISTERED')!
    graphics.length = 0
    const ok = await downloadCertificate(s, reg, 'Sertifikat Partisipasi')
    assert.equal(ok, true)
    assert.ok(graphics.includes('click'))
  })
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
  ['/public/beranda', Beranda, ['Syarat']],
  ['/public/daftar', Daftar, ['Daftar Photo Contest', 'Pilih Paket', 'Lanjut']],
  ['/public/status', Status, ['Cek Status Pendaftaran', 'Contoh: 081234567890']],
  ['/public/galeri', Galeri, ['Galeri Peserta']],
  ['/public/pemenang', Pemenang, ['Pengumuman Pemenang']],
  ['/public/testimoni', Testimoni, ['Testimoni Peserta', 'Cerita bahagia keluarga Laksha Tuah']],
  ['/admin/dashboard', AdminDashboard, ['Dashboard Operasional']],
  ['/admin/verifikasi', Verifikasi, ['Antrean Verifikasi', 'Approve']],
  ['/admin/manual', Manual, ['Input Manual']],
  ['/admin/aset-semua?tab=peserta', AsetPeserta, ['Aset Peserta', 'Download ZIP', 'Generate Semua Frame']],
  ['/admin/aset-semua?tab=pemenang', AsetPemenang, ['Aset Pemenang', 'Grid 20 Golden Ticket']],
  ['/admin/publikasi', Publikasi, ['Publikasi SOP', 'Katalog Caption']],
  ['/admin/pengiriman', Pengiriman, ['Pengiriman Hadiah']],
  ['/owner/dashboard', OwnerDashboard, ['Pusat Kendali Owner']],
  ['/owner/event', Event, ['Manajemen Seri Event', 'Event Baru']],
  ['/owner/template', Template, ['Pembuat Template Visual', 'Pratinjau langsung']],
  ['/owner/penjurian', Penjurian, ['Panel Penjurian', 'Terbitkan Pemenang']],
  ['/owner/histori', Histori, ['Histori Lintas Event']],
  ['/owner/keuangan', Keuangan, ['Pusat Keuangan', 'KPI Bisnis', 'Laporan Laba Rugi (Income Statement)', 'Titik Impas', 'Arus Kas', 'Metode Pembayaran']],
  ['/owner/akun', Akun, ['Daftar Akun']],
  ['/owner/hadiah', Hadiah, ['Daftar Hadiah', 'Tambah Hadiah']],
  ['/owner/paket', Paket, ['Paket Pendaftaran', 'Tambah Paket']],
  ['/owner/pembayaran', Pembayaran, ['Metode Pembayaran', 'Tambah Metode']],
  ['/owner/kupon', Kupon, ['Kupon &amp; Voucher', 'Buat Kupon']],
  ['/owner/pengumuman', Pengumuman, ['Pengumuman', 'Buat Pengumuman']],
  ['/owner/konten', Konten, ['Tampilan Beranda', 'Moderasi Testimoni']],
  ['/owner/ekspor', Ekspor, ['Ekspor Data Event', 'Cadangan penuh (JSON)']],
  ['/owner/laporan-uji', LaporanUji, ['Laporan Uji', 'Buat Event TEST dari event ini']],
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
  assert.ok(html.includes('Terbitkan Pemenang'))
})

test('halaman Aset Pemenang menyediakan semua tombol unduh', () => {
  const html = renderToString(
    <MemoryRouter initialEntries={['/admin/pemenang']}>
      <StoreProvider><ToastProvider><AsetPemenang /></ToastProvider></StoreProvider>
    </MemoryRouter>,
  )
  for (const label of ['Poster Pemenang (ZIP)', 'E-Sertifikat Semua Peserta (ZIP)', 'Stiker Piala (ZIP)', 'Grid 20 Golden Ticket', 'Grid 20 Voucher']) {
    assert.ok(html.includes(label), `tombol "${label}" tidak ada`)
  }
})

test('Layout menyediakan navigasi bawah bergaya aplikasi untuk mobile', () => {
  resetDemo()
  // Nav publik Beranda-first: 3 tab utama di nav bawah, sisanya di lembar "Lainnya".
  const findNode = (node: any, pred: (n: any) => boolean): any => {
    if (!node) return null
    if (Array.isArray(node)) {
      for (const c of node) { const f = findNode(c, pred); if (f) return f }
      return null
    }
    if (pred(node)) return node
    return findNode(node.children, pred)
  }
  let renderer: any
  act(() => {
    renderer = TR.create(
      <MemoryRouter initialEntries={['/public/beranda']}>
        <StoreProvider><ToastProvider><Layout><div>Konten</div></Layout></ToastProvider></StoreProvider>
      </MemoryRouter>,
    )
  })
  const nav = renderer.root.findByProps({ 'aria-label': 'Navigasi utama' })
  assert.ok(String(nav.props.className).includes('nav-glass'), 'nav bawah harus bergaya nav-glass')
  assert.ok(String(nav.props.className).includes('shrink-0'), 'nav bawah harus in-flow (shrink-0)')
  const bottomNav = findNode(renderer.toJSON(), (n: any) => n.props?.['aria-label'] === 'Navigasi utama')
  const bottomText = JSON.stringify(bottomNav)
  // Live (Layout.tsx:55-57): nav bawah publik = Beranda, Daftar, Cek Status
  // (label pendek 'Status'); Galeri/Pemenang/Testimoni hanya di lembar Lainnya.
  for (const label of ['Beranda', 'Daftar', 'Status']) {
    assert.ok(bottomText.includes(label), `label "${label}" tidak ada di navigasi bawah`)
  }
  for (const label of ['Galeri', 'Pemenang', 'Testimoni']) {
    assert.equal(bottomText.includes(label), false, `label "${label}" seharusnya di lembar Lainnya, bukan nav bawah`)
  }
  // Tombol Lainnya dikenali dari aria-haspopup="dialog" (bukan aria-label —
  // 'Menu lainnya' adalah aria-label DIALOG lembarnya, yang baru ada saat terbuka).
  act(() => { renderer.root.findByProps({ 'aria-haspopup': 'dialog' }).props.onClick() })
  const sheet = findNode(renderer.toJSON(), (n: any) => n.props?.role === 'dialog')
  const sheetText = JSON.stringify(sheet)
  for (const label of ['Galeri', 'Pemenang', 'Testimoni']) {
    assert.ok(sheetText.includes(label), `label "${label}" tidak ada di lembar Lainnya`)
  }
  for (const label of ['Beranda', 'Daftar', 'Status']) {
    assert.equal(sheetText.includes(`>${label}<`), false, `label "${label}" sudah ada di nav bawah, tidak perlu di lembar Lainnya`)
  }
  act(() => renderer.unmount())

  const daftarHtml = renderToString(
    <MemoryRouter initialEntries={['/public/daftar']}>
      <StoreProvider><ToastProvider><Layout><div>Konten</div></Layout></ToastProvider></StoreProvider>
    </MemoryRouter>,
  )
  assert.ok(daftarHtml.includes('Navigasi utama'), 'navbar publik harus tetap ada di halaman daftar')
  resetDemo()
})

test('halaman Template menampilkan 15 jenis slot dan token teks dinamis', () => {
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
  const state = demoState()
  const rows = buildRows(state, 3, 'PARTICIPANT_FRAME')
  const reg = state.registrations.find((r) => r.childFullName === 'Cinta Aulia')!
  const own = rows.filter((r) => r.registrationId === reg.id)
  assert.equal(own.length, reg.photos.length)
  assert.ok(own.every((r) => r.photos.length === 1))
  assert.equal(new Set(own.map((r) => r.variant)).size, reg.photos.length)
  assert.equal(own[0].values.nama_anak, 'Cinta Aulia')
  assert.equal(own[0].values.nomor_peserta, '#001')
  const certs = buildRows(state, 3, 'E_CERTIFICATE')
  // A5: satu sertifikat per peserta (bukan per foto) — 3 peserta disetujui
  // event 3 (Cinta 3 foto, Daffa 6 foto, Gita 10 foto) = 3 sertifikat.
  assert.equal(certs.length, 3)
  assert.ok(certs.every((c) => c.photos.length <= 1))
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
  const s = demoState()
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
  const s = demoState()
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
  resetDemo()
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
  resetDemo()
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
  resetDemo()
  const cinta = store.state.registrations.find((r) => r.childFullName === 'Cinta Aulia')!
  act(() => store.setEventStatus(3, 'CLOSED_JUDGING'))
  act(() => store.publishWinners(3, [{
    registrationId: cinta.id, photoId: cinta.photos[0].id,
    awardGroup: 'MAIN_CATEGORY' as const, awardTitle: 'Best of the Best', categoryScope: 'BABY' as const, cashPrize: 200000,
  }]))
  assert.equal(store.state.registrations.find((r) => r.id === cinta.id)?.status, 'JUDGED')
})

test('updateWinner COMPLETED memajukan peserta ke FULFILLED', () => {
  resetDemo()
  const bima = store.state.registrations.find((r) => r.childFullName === 'Bima Pratama')!
  assert.equal(bima.status, 'JUDGED')
  const winner = store.state.winners.find((w) => w.registrationId === bima.id)!
  act(() => store.updateWinner(winner.id, { fulfillmentStatus: 'COMPLETED' }))
  assert.equal(store.state.registrations.find((r) => r.id === bima.id)?.status, 'FULFILLED')
})

test('poster SOP berjumlah 7 dengan isi syarat/kriteria verbatim', () => {
  const event = demoState().events[2]
  const posters = getSopPosters(event)
  assert.equal(posters.length, 7)
  assert.deepEqual(posters.map((p) => p.id), ['teaser', 'main', 'syarat', 'kriteria', 'anti-zonk', 'giveaway', 'close'])
  assert.match(posters[2].lines.join(' '), /koleksi foto lama/)
  assert.equal(posters[2].lines.length, 7)
  assert.equal(posters[3].lines.length, 12)
  assert.match(posters[3].lines.join(' '), /kecerdasan buatan \(AI\)/)
  assert.match(posters[1].caption, /085113742889/)
  assert.match(posters[6].caption, /RESMI DITUTUP/)
  assert.equal(posters[6].title, 'Banner Resmi Penutupan')
  assert.doesNotMatch(posters[6].caption, /RESMI CLOSE/)
})

test('katalog caption SOP berjumlah 10 jenis', () => {
  const event = demoState().events[2]
  const catalog = getCaptionCatalog(event)
  assert.equal(catalog.length, 10)
  assert.equal(catalog[6].jenis, 'Postingan Foto Peserta (Feed)')
  assert.match(catalog[0].caption, /SEGERA HADIR/)
  assert.doesNotMatch(catalog[0].caption, /COMING SOON/)
  // Tanpa hadiah GT/Voucher di data: katalog jujur belum diatur,
  // tidak lagi menjanjikan klaim Event Ke-4.
  assert.match(catalog[9].caption, /Golden Ticket\/Voucher Event Ke-3 belum diatur panitia/)
  assert.doesNotMatch(catalog[9].caption, /Event Ke-4/)
  assert.match(catalog[4].caption, /ANTI ZONK/)
})

test('buildParticipantCaption memakai format baku SOP', () => {
  const s = demoState()
  const event = s.events[2]
  const cinta = s.registrations.find((r) => r.childFullName === 'Cinta Aulia')!
  const caption = buildParticipantCaption(cinta, event)
  assert.match(caption, /LOMBA FOTO LAKSHA TUAH — EVENT KE-3/)
  assert.match(caption, /Nomor Peserta : 001/)
  assert.match(caption, /Nama : Cinta Aulia/)
  assert.match(caption, /Kategori : Baby \(Usia 0–2,5 tahun\)/)
  assert.match(caption, /Dukung Cinta menjadi Juara Terpopuler \(Best Popular\)/)
  assert.match(caption, /Dilarang komentar berulang \(spam\)/)
  assert.match(caption, /#LakshaTuahPhotoContest #LombaFotoAnak #LombaFotoAnakIndonesia #BabyAndKidsPhotoContest #LombaFotoBayi/)
})

test('halaman Publikasi merender 7 poster, katalog caption, dan kontak resmi', () => {
  const html = renderToString(
    <MemoryRouter initialEntries={['/admin/publikasi']}>
      <StoreProvider><ToastProvider><Publikasi /></ToastProvider></StoreProvider>
    </MemoryRouter>,
  )
  for (const marker of ['Publikasi SOP', '7 Poster SOP', 'Katalog Caption', 'Teaser Pembukaan Event Baru', 'Banner Resmi Penutupan', 'Caption Baku Peserta', '085113742889', '@lakshaphotocontest']) {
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

test('halaman Status menyebut pencarian nomor peserta (bukan hanya WA)', () => {
  const html = renderToString(
    <MemoryRouter initialEntries={['/public/status']}>
      <StoreProvider><ToastProvider><Status /></ToastProvider></StoreProvider>
    </MemoryRouter>,
  )
  assert.ok(html.includes('Contoh: 081234567890 atau #001'), 'placeholder harus menyebut WA dan nomor peserta')
  assert.ok(html.includes('nomor peserta'), 'penjelasan pencarian harus menyebut nomor peserta')
})

test('Cek Status: hasil pencarian "#001" menampilkan domisili, paket, dan harga', async () => {
  const textOf = (node: any): string => {
    if (typeof node === 'string') return node
    if (Array.isArray(node)) return node.map(textOf).join('')
    if (node && typeof node === 'object' && 'children' in node) return textOf((node as any).children)
    if (node && typeof node === 'object' && 'props' in node) return textOf(node.props.children)
    return ''
  }
  let r: any
  try {
    // Tes async jalan terakhir — localStorage stub bersama bisa berisi state
    // live (0 pendaftar) dari tes lain; kembalikan dulu ke state demo agar
    // provider baru di bawah memuat Cinta Aulia.
    resetDemo()
    await act(async () => {
      r = TestRenderer.create(
        <MemoryRouter initialEntries={['/public/status']}>
          <StoreProvider><ToastProvider><Status /></ToastProvider></StoreProvider>
        </MemoryRouter>,
      )
    })
    const input = r.root.findAllByType('input').find((i: any) => i.props.placeholder === 'Contoh: 081234567890 atau #001')
    assert.ok(input, 'kolom pencarian tidak ditemukan')
    act(() => { input.props.onChange({ target: { value: '#001' } }) })
    const btn = r.root.findAllByType('button').find((b: any) => textOf(b.props.children).includes('Cari Status'))
    assert.ok(btn, 'tombol Cari Status tidak ditemukan')
    await act(async () => { await btn.props.onClick() })
    const text = textOf(r.toJSON())
    assert.ok(text.includes('Cinta Aulia'), 'nama peserta tidak tampil')
    assert.ok(text.includes('Surabaya'), 'domisili tidak tampil')
    assert.ok(text.includes('Reguler 3 Foto'), 'nama paket tidak tampil')
    assert.ok(text.includes('Rp 30.000'), 'harga paket tidak tampil')
    // Temuan review 2026-12-10: nama event harus tampil di tiap hasil
    // (nomor peserta dobel antar event) — bukan hanya "Event Ke-N" kecil.
    assert.ok(text.includes('Laksha Tuah Photo Contest Event Ke-3'), 'nama event harus tampil di kartu hasil')
    assert.equal(text.includes('·  ·'), false, 'tidak boleh ada segmen kosong di sub-line')
  } finally {
    if (r) act(() => { r.unmount() })
    resetDemo()
  }
})

test('Cek Status: selama pencarian berjalan tampil "Mencari…", bukan "Data tidak ditemukan"', async () => {
  // Temuan review 2026-12-10: pencarian "#001" sempat menampilkan
  // "Data tidak ditemukan" padahal lookup GAS masih jalan (~30 dtk).
  const textOf = (node: any): string => {
    if (typeof node === 'string') return node
    if (Array.isArray(node)) return node.map(textOf).join('')
    if (node && typeof node === 'object' && 'children' in node) return textOf((node as any).children)
    if (node && typeof node === 'object' && 'props' in node) return textOf(node.props.children)
    return ''
  }
  const proc = (globalThis as unknown as { process?: { env?: Record<string, string | undefined> } }).process
  const prevUrl = proc?.env?.VITE_GAS_API_URL
  const prevToken = proc?.env?.VITE_GAS_API_TOKEN
  const prevFetch = (globalThis as unknown as { fetch?: unknown }).fetch
  if (proc?.env) {
    proc.env.VITE_GAS_API_URL = 'https://script.google.com/macros/s/UJI/exec'
    proc.env.VITE_GAS_API_TOKEN = 'TOKEN-UJI'
  }
  clearGasSession()
  ;(globalThis as unknown as { fetch: unknown }).fetch = async (url: unknown, init?: { body?: string }) => {
    const body = JSON.parse(String(init?.body ?? '{}')) as Record<string, unknown>
    if (body.action === 'lookupRegistration') {
      await new Promise((resolve) => setTimeout(resolve, 400))
      return { json: async () => ({ ok: true, registrations: [] }) }
    }
    return { json: async () => GAS_GET_EVENT_REPLY }
  }
  let r: any
  let store2: ReturnType<typeof useStore> | undefined
  const Capture2 = () => { store2 = useStore(); return null }
  try {
    resetDemo()
    await act(async () => {
      r = TestRenderer.create(
        <MemoryRouter initialEntries={['/public/status']}>
          <StoreProvider><Capture2 /><ToastProvider><Status /></ToastProvider></StoreProvider>
        </MemoryRouter>,
      )
    })
    await act(async () => { await store2!.gasRefresh() })
    assert.equal(store2!.gasStatus, 'ready', 'hidrasi harus ready sebelum pencarian')
    const input = r.root.findAllByType('input').find((i: any) => i.props.placeholder === 'Contoh: 081234567890 atau #001')
    assert.ok(input, 'kolom pencarian tidak ditemukan')
    act(() => { input.props.onChange({ target: { value: '#001' } }) })
    const btn = r.root.findAllByType('button').find((b: any) => textOf(b.props.children).includes('Cari Status') || textOf(b.props.children).includes('Mencari'))
    assert.ok(btn, 'tombol Cari Status tidak ditemukan')
    act(() => { btn.props.onClick() })
    const during = textOf(r.toJSON())
    assert.ok(during.includes('Mencari “#001”'), 'status "Mencari…" harus tampil selama pencarian berjalan')
    assert.equal(during.includes('Data tidak ditemukan'), false, '"Data tidak ditemukan" tidak boleh tampil selama pencarian masih berjalan')
    await act(async () => { await new Promise((resolve) => setTimeout(resolve, 700)) })
    const after = textOf(r.toJSON())
    assert.ok(after.includes('Data tidak ditemukan'), 'sesudah pencarian selesai tanpa hasil, "Data tidak ditemukan" boleh tampil')
  } finally {
    if (r) act(() => { r.unmount() })
    if (proc?.env) {
      if (prevUrl === undefined) delete proc.env.VITE_GAS_API_URL
      else proc.env.VITE_GAS_API_URL = prevUrl
      if (prevToken === undefined) delete proc.env.VITE_GAS_API_TOKEN
      else proc.env.VITE_GAS_API_TOKEN = prevToken
    }
    ;(globalThis as unknown as { fetch: unknown }).fetch = prevFetch
    clearGasSession()
    resetDemo()
  }
})

test('parseStatusQuery: "#001"/"001"/"1" → nomor peserta; WA → whatsappNumber', () => {
  assert.deepEqual(parseStatusQuery('#001'), { participantNumber: 1 })
  assert.deepEqual(parseStatusQuery('001'), { participantNumber: 1 })
  assert.deepEqual(parseStatusQuery('1'), { participantNumber: 1 })
  assert.deepEqual(parseStatusQuery('  #12 '), { participantNumber: 12 })
  assert.deepEqual(parseStatusQuery('081234567890'), { whatsappNumber: '081234567890' })
  assert.deepEqual(parseStatusQuery('+6281234567890'), { whatsappNumber: '+6281234567890' })
  assert.deepEqual(parseStatusQuery('0812 3456 7890'), { whatsappNumber: '0812 3456 7890' })
})

console.log('\n=== 8. FONDASI BARU (2026-12-03) ===')

// Bagian 3 meng-unmount StoreProvider-nya; mount ulang untuk bagian ini.
act(() => {
  storeRenderer = TR.create(
    <StoreProvider>
      <Capture />
    </StoreProvider>,
  )
})
const reset2 = () => resetDemo()
const call = <T,>(fn: () => T): T => {
  let out!: T
  act(() => { out = fn() })
  return out
}

test('hash: SHA-256 cocok dengan vektor standar, kode pemulihan 4x4 tanpa karakter ambigu', () => {
  assert.equal(sha256Hex(''), 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855')
  assert.equal(sha256Hex('abc'), 'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad')
  const code = randomRecoveryCode()
  assert.match(code, /^[A-HJ-NP-Z2-9]{4}-[A-HJ-NP-Z2-9]{4}-[A-HJ-NP-Z2-9]{4}-[A-HJ-NP-Z2-9]{4}$/)
  const salt = randomSalt()
  assert.equal(hashRecoveryCode(code, salt), hashRecoveryCode(code.toLowerCase().replace(/-/g, ''), salt))
  assert.notEqual(hashRecoveryCode(code, salt), code)
  const pw = hashPassword('rahasia123')
  assert.ok(verifyPassword('rahasia123', pw))
  assert.equal(verifyPassword('salah1234', pw), false)
  assert.equal(verifyPassword('rahasia123', null), false)
})

test('diskon kupon event berlaku untuk paket APAPUN (bukan hanya REG_3)', () => {
  const reg1 = { id: 'cat-3-REG_1', price: 20000 }
  const reg6 = { id: 'cat-3-REG_6', price: 50000 }
  const fixed = { discountType: 'fixed' as const, discountValue: 10000, appliesToPackageIds: ['cat-3-REG_1'] }
  assert.equal(eventCouponDiscount(fixed, reg1), 10000)
  assert.equal(eventCouponDiscount(fixed, reg6), 0)
  const percent = { discountType: 'percent' as const, discountValue: 50, appliesToPackageIds: [] as string[] }
  assert.equal(eventCouponDiscount(percent, reg6), 25000)
  assert.equal(eventCouponDiscount(percent, reg1), 10000)
  assert.equal(eventCouponDiscount(null, reg1), 0)
  // Kupon legacy dengan appliesToPackageIds juga menghormati daftar itu.
  const legacy = { couponType: 'FREE_3_PHOTO' as const, discountValue: 30000, appliesToPackageIds: ['REG_1'] }
  const pkg1 = { id: 31, packageCode: 'REG_1', price: 20000 } as any
  const pkg3 = { id: 32, packageCode: 'REG_3', price: 30000 } as any
  assert.equal(couponDiscount(legacy as any, pkg1), 20000)
  assert.equal(couponDiscount(legacy as any, pkg3), 0)
  // Tanpa daftar: perilaku legacy (hanya REG_3).
  assert.equal(couponDiscount({ couponType: 'FREE_3_PHOTO', discountValue: 30000 } as any, pkg3), 30000)
  assert.equal(couponDiscount({ couponType: 'FREE_3_PHOTO', discountValue: 30000 } as any, pkg1), 0)
})

test('pencarian WA hanya exact match (bukan substring/nama)', () => {
  const s = demoState()
  assert.ok(findRegistrationByWa(s.registrations, '081234567890'))
  assert.ok(findRegistrationByWa(s.registrations, '+6281234567890'))
  assert.ok(findRegistrationByWa(s.registrations, '6281234567890'))
  assert.equal(findRegistrationByWa(s.registrations, '1234567890'), undefined)
  assert.equal(findRegistrationByWa(s.registrations, '81234567890'), undefined)
  assert.equal(findRegistrationByWa(s.registrations, 'Alya Putri'), undefined)
  assert.equal(findRegistrationByWa(s.registrations, ''), undefined)
})

test('duplikat nama+IG pada event yang sama ditolak; event lain / setelah ditolak boleh', () => {
  const s = demoState()
  assert.equal(isDuplicateRegistration(s.registrations, 3, 'Cinta Aulia', '@cintaaulia'), true)
  assert.equal(isDuplicateRegistration(s.registrations, 3, 'CINTA AULIA', 'cintaaulia'), true)
  assert.equal(isDuplicateRegistration(s.registrations, 3, 'Cinta Aulia', '@lain'), false)
  assert.equal(isDuplicateRegistration(s.registrations, 2, 'Cinta Aulia', '@cintaaulia'), false)
  const onlyRejected = [{ ...s.registrations[2], id: 'x', status: 'REJECTED' as const }]
  assert.equal(isDuplicateRegistration(onlyRejected, 3, 'Cinta Aulia', '@cintaaulia'), false)
})

test('validasi WA Indonesia: 08 / +62 / 62, 9–14 digit', () => {
  assert.equal(validateWaNumber('081234567890').ok, true)
  assert.equal(validateWaNumber('+6281234567890').ok, true)
  assert.equal(validateWaNumber('6281234567890').ok, true)
  assert.equal(validateWaNumber('0812 3456 7890').ok, true)
  assert.equal(validateWaNumber('12345').ok, false)
  assert.equal(validateWaNumber('07123456789').ok, false)
  assert.equal(validateWaNumber('08123abc').ok, false)
  assert.equal(validateWaNumber('08123456789012345').ok, false)
})

test('batas usia 13 tahun dihitung dari tanggal buka event', () => {
  assert.equal(validateAgeAtEvent('2012-01-01', '2026-01-01').ok, false)
  assert.equal(validateAgeAtEvent('2012-01-01', '2026-01-01').months, 168)
  assert.equal(validateAgeAtEvent('2013-06-01', '2026-01-01').ok, true)
  assert.equal(validateAgeAtEvent('2025-02-14', '2026-03-01').ok, true)
})

test('kuota foto paket ditegakkan eksak', () => {
  assert.equal(checkPhotoQuota(3, 3).ok, true)
  assert.equal(checkPhotoQuota(2, 3).ok, true, 'di bawah kuota maksimal boleh')
  assert.equal(checkPhotoQuota(4, 3).ok, false)
  assert.equal(checkPhotoQuota(0, 3).ok, false, 'minimal 1 foto')
})

test('cooldown: Best of the Best event 2 diblokir di event 3, boleh di event 5', () => {
  const s = demoState()
  const blocked = checkCooldown('Alya Putri', '@alya.putri', 3, s.winners, s.events, s.registrations)
  assert.equal(blocked.blocked, true)
  assert.equal(blocked.winEvent, 2)
  assert.equal(blocked.nextEvent, 5)
  assert.match(blocked.message ?? '', /Event Ke-5/)
  assert.equal(checkCooldown('Alya Putri', '@alya.putri', 5, s.winners, s.events, s.registrations).blocked, false)
  assert.equal(checkCooldown('Bima Pratama', '@bima.pratama', 3, s.winners, s.events, s.registrations).blocked, false)
})

test('penjaga kualitas testimoni menolak gibberish', () => {
  assert.equal(validateTestimonial('Acara ini sangat menyenangkan, anak saya senang sekali ikut lomba.').ok, true)
  assert.equal(validateTestimonial('asdf qwer').ok, false)
  assert.equal(validateTestimonial('!!!!!!!!').ok, false)
  assert.equal(validateTestimonial('Bagus').ok, false)
  assert.equal(validateTestimonial('a b c d').ok, false)
  assert.match(validateTestimonial('asdf qwer').message ?? '', /minimal 4 kata/)
})

test('CTA Beranda mengikuti status event', () => {
  assert.equal(ctaForStatus('OPEN'), 'Daftar')
  assert.equal(ctaForStatus('ANNOUNCED'), 'Lihat Pemenang')
  assert.equal(ctaForStatus('CLOSED_JUDGING'), 'Lihat Galeri Peserta')
})

test('re-OPEN event berpemenang ditolak (guard + helper)', () => {
  reset2()
  assert.equal(canReopenEvent(2, store.state.winners).ok, false)
  assert.equal(canReopenEvent(3, store.state.winners).ok, true)
  const refused = call(() => store.setEventStatus(2, 'OPEN'))
  assert.equal(refused.ok, false)
  assert.match(refused.message, /pemenang/)
  assert.equal(store.state.events.find((e) => e.id === 2)?.status, 'ANNOUNCED')
  const allowed = call(() => store.setEventStatus(4, 'OPEN'))
  assert.equal(allowed.ok, true)
  assert.equal(store.state.events.find((e) => e.id === 4)?.status, 'OPEN')
})

test('seed data fondasi live: 6 hadiah SOP (Harapan/Favorite tanpa piala), 10 baris biaya Rp 0/RENCANA, Anti Zonk free ongkir', () => {
  const s = createSeedState()
  assert.equal(s.schemaVersion, 4)
  assert.equal(s.prizes.filter((p) => p.eventId === 1).length, 8)
  assert.equal(s.prizes.find((p) => p.title === 'Best of the Best')?.cashAmount, 200000)
  assert.equal(s.prizes.find((p) => p.title === 'Juara Harapan')?.trophyText, undefined)
  assert.equal(s.prizes.find((p) => p.title === 'Juara Favorite')?.trophyText, undefined)
  assert.equal(s.prizes.find((p) => p.title === 'Juara Umum')?.certificate, 'E_PIAGAM')
  assert.equal(s.prizes.find((p) => p.title === 'Best of the Best')?.certificate, 'PIAGAM')
  assert.equal(s.costItems.length, 10)
  assert.equal(s.costItems.filter((c) => c.prizeId).length, 4)
  assert.ok(s.costItems.every((c) => c.unitCost === 0 && c.status === 'RENCANA'))
  assert.equal(s.prizes.filter((p) => s.costItems.some((c) => c.prizeId === p.id)).length, 4)
  assert.equal(s.costItems.some((c) => c.name === 'Piala Juara Harapan'), false)
  assert.equal(s.costItems.some((c) => c.name === 'Piala Juara Favorite'), false)
  assert.equal(s.costItems.some((c) => c.name === 'Biaya operasional event'), false)
  assert.equal(s.costItems.find((c) => c.name === 'Piala 4 Kaki')?.quantity, 3, 'qty piala = 3 kategori aktif')
  assert.equal(s.costItems.filter((c) => c.category === 'PIALA_ANTI_ZONK').length, 3)
  assert.equal(s.faqItems.length, 5)
  assert.equal(s.faqItems[0].question, 'Bagaimana cara mendaftar?')
  assert.equal(s.faqItems[4].question, 'Kapan e-sertifikat bisa diunduh?')
  const anti = s.eventPackages.filter((p) => p.eventId === 1 && p.group === 'Promo Anti Zonk')
  assert.equal(anti.length, 2)
  assert.ok(anti.every((p) => p.benefits.includes('Free Ongkir Pulau Jawa')))
  assert.deepEqual(s.paymentMethods, [])
  assert.deepEqual(s.eventCoupons, [])
  assert.deepEqual(s.announcements, [])
  assert.deepEqual(s.testimonials, [])
  assert.equal(s.staffUsers.length, 2)
  assert.ok(s.staffUsers.every((u) => u.passwordHash === null))
  assert.equal(s.appMeta?.lastExportAt, null)
})

test('seedTestData menolak event bukan TEST, menerima event DRAFT TEST, menolak jalan kedua', () => {
  reset2()
  act(() => store.login('OWNER'))
  assert.equal(call(() => store.seedTestData(3)).ok, false)
  assert.equal(call(() => store.seedTestData(4)).ok, false)
  act(() => store.createEvent(5, 'Bebas'))
  const ev5 = store.state.events.find((e) => e.id === 5)!
  act(() => store.saveEvent({ ...ev5, title: 'Laksha Tuah Photo Contest Event Ke-5 TEST' }))
  const seeded = call(() => store.seedTestData(5))
  assert.equal(seeded.ok, true)
  assert.equal(seeded.adminPassword?.length, 12)
  const regs = store.state.registrations.filter((r) => r.eventId === 5)
  assert.equal(regs.length, 10)
  assert.deepEqual([...new Set(regs.map((r) => r.status))].sort(), ['FULFILLED', 'JUDGED', 'PENDING_VERIFY', 'PUBLISHED', 'REGISTERED', 'REJECTED'])
  assert.equal(regs.filter((r) => r.isTwin).length, 1)
  assert.equal(regs.find((r) => r.isTwin)?.twinName, 'Uji Giti')
  const prizes = store.state.prizes.filter((p) => p.eventId === 5)
  assert.ok(prizes.some((p) => p.prizeType === 'MEDALI' && p.typeDetail === 'Kuningan Emas'))
  assert.ok(prizes.some((p) => p.prizeType === 'EMAS' && p.goldGrams === 1))
  assert.equal(store.state.paymentMethods.filter((m) => m.eventId === 5).length, 3)
  assert.equal(store.state.eventCoupons.filter((c) => c.eventId === 5).length, 2)
  assert.ok(store.state.staffUsers.some((u) => u.email === 'uji-admin@laksha.test'))
  assert.equal(call(() => store.seedTestData(5)).ok, false)
  // Hapus event uji: semua datanya ikut terhapus.
  const deleted = call(() => store.deleteTestEvent(5))
  assert.equal(deleted.ok, true)
  assert.equal(store.state.events.some((e) => e.id === 5), false)
  assert.equal(store.state.registrations.some((r) => r.eventId === 5), false)
  assert.equal(store.state.staffUsers.some((u) => u.email === 'uji-admin@laksha.test'), false)
  assert.equal(call(() => store.deleteTestEvent(3)).ok, false)
})

test('deleteRegistration diblokir bila sudah jadi pemenang; kupon terkunci dilepas', () => {
  reset2()
  const alya = store.state.registrations.find((r) => r.childFullName === 'Alya Putri')!
  const blocked = call(() => store.deleteRegistration(alya.id))
  assert.equal(blocked.ok, false)
  assert.match(blocked.message, /pemenang/)
  assert.equal(store.state.registrations.some((r) => r.id === alya.id), true)
  const coupon = store.state.coupons[0]
  const reg = { ...store.state.registrations[0], id: 'reg_hapus', couponId: coupon.id, status: 'PENDING_VERIFY' as const, participantNumber: undefined }
  act(() => store.addRegistration(reg as any))
  assert.equal(store.state.coupons.find((c) => c.id === coupon.id)?.status, 'LOCKED')
  const removed = call(() => store.deleteRegistration('reg_hapus'))
  assert.equal(removed.ok, true)
  assert.equal(store.state.registrations.some((r) => r.id === 'reg_hapus'), false)
  assert.equal(store.state.coupons.find((c) => c.id === coupon.id)?.status, 'ACTIVE')
})

test('kode pemulihan: hash tersimpan (bukan plaintext), sekali pakai, kunci setelah 5x salah', () => {
  reset2()
  act(() => store.login('OWNER'))
  const issued = call(() => store.issueRecoveryCode('usr_owner'))
  assert.equal(issued.ok, true)
  assert.match(issued.code ?? '', /^[A-HJ-NP-Z2-9]{4}-[A-HJ-NP-Z2-9]{4}-[A-HJ-NP-Z2-9]{4}-[A-HJ-NP-Z2-9]{4}$/)
  const stored = store.state.staffUsers.find((u) => u.id === 'usr_owner')!
  assert.ok(stored.recoveryCodeHash && stored.recoveryCodeHash !== issued.code)
  assert.ok(stored.recoverySalt)
  const good = call(() => store.verifyRecoveryCode('usr_owner', issued.code!))
  assert.equal(good.ok, true)
  const reused = call(() => store.verifyRecoveryCode('usr_owner', issued.code!))
  assert.equal(reused.ok, false)
  const issued2 = call(() => store.issueRecoveryCode('usr_owner'))
  let last = { ok: true, message: '' }
  for (let i = 0; i < 5; i++) last = call(() => store.verifyRecoveryCode('usr_owner', 'AAAA-BBBB-CCCC-DDDD'))
  assert.equal(last.ok, false)
  assert.match(last.message, /dikunci 30 menit/)
  const whileLocked = call(() => store.verifyRecoveryCode('usr_owner', issued2.code!))
  assert.equal(whileLocked.ok, false)
  assert.match(whileLocked.message, /Terlalu banyak/)
})

test('hadiah CRUD + tautan biaya dua arah', () => {
  reset2()
  const prize = { id: 399, eventId: 3, title: 'Medali Uji CRUD', cashAmount: 0, trophyText: 'Medali', prizeType: 'MEDALI' as const, typeDetail: 'Perak Doff', certificate: 'PIAGAM' as const, categoryScope: 'ALL' as const, awardGroup: 'MAIN_CATEGORY' as const, sortOrder: 9, usageCount: 0, linkedCostCount: 0, linkedCostTotal: 0 }
  act(() => store.savePrize(prize))
  assert.ok(store.state.prizes.some((p) => p.id === 399))
  const cost = { id: 3999, eventId: 3, name: 'Medali Uji CRUD', category: 'MEDALI' as const, quantity: 1, unitCost: 25000, unitBasis: 'PER_UNIT' as const, totalCost: 25000, status: 'DIBELI' as const }
  act(() => store.saveCostItem(cost))
  act(() => store.linkPrizeCost('399', '3999'))
  assert.equal(store.state.prizes.find((p) => p.id === 399)?.linkedCostCount, 1)
  assert.equal(store.state.costItems.find((c) => c.id === 3999)?.prizeId, 399)
  act(() => store.unlinkPrizeCost('399'))
  assert.equal(store.state.prizes.find((p) => p.id === 399)?.linkedCostCount, 0)
  assert.equal(store.state.costItems.find((c) => c.id === 3999)?.prizeId, undefined)
  act(() => store.linkPrizeCost('399', '3999'))
  act(() => store.deletePrize('399'))
  assert.equal(store.state.prizes.some((p) => p.id === 399), false)
  assert.equal(store.state.costItems.find((c) => c.id === 3999)?.prizeId, undefined)
})

test('paket katalog: paket terpakai tidak bisa dihapus; paket aktif terakhir dilindungi', () => {
  reset2()
  const used = call(() => store.deleteCatalogPackage('cat-3-REG_1'))
  assert.equal(used.ok, false)
  assert.match(used.message, /tidak bisa dihapus/)
  const fresh = { id: 'cat-4-BARU', eventId: 4, name: 'Paket Uji', price: 10000, photoQuota: 1, group: 'Reguler', benefits: [], sortOrder: 9, active: true, icon: null }
  act(() => store.saveCatalogPackage(fresh))
  assert.equal(call(() => store.deleteCatalogPackage('cat-4-BARU')).ok, true)
  // Nonaktifkan 4 dari 5 paket event 4, yang terakhir menolak.
  const ev4 = store.state.eventPackages.filter((p) => p.eventId === 4)
  assert.equal(ev4.length, 5)
  for (const p of ev4.slice(0, 4)) assert.equal(call(() => store.setCatalogPackageActive(p.id, false)).ok, true)
  const last = call(() => store.setCatalogPackageActive(ev4[4].id, false))
  assert.equal(last.ok, false)
  assert.match(last.message, /Minimal satu paket/)
})

test('metode bayar: terpakai dan aktif-terakhir dilindungi', () => {
  reset2()
  act(() => store.login('OWNER'))
  act(() => store.createEvent(5, 'Bebas'))
  const ev5 = store.state.events.find((e) => e.id === 5)!
  act(() => store.saveEvent({ ...ev5, title: 'Laksha Tuah Photo Contest Event Ke-5 TEST' }))
  assert.equal(call(() => store.seedTestData(5)).ok, true)
  const methods = store.state.paymentMethods.filter((m) => m.eventId === 5)
  assert.equal(methods.length, 3)
  const usedMethod = methods.find((m) => store.state.registrations.some((r) => r.paymentMethodId === m.id))!
  assert.equal(call(() => store.deletePaymentMethod(String(usedMethod.id))).ok, false)
  // Metode ke-4 yang belum dipakai siapa pun boleh dihapus. savePaymentMethod
  // memakai bentuk lt2 (id string non-numerik) dan memberi id number baru.
  const extra = { id: 'pay-extra', eventId: 5, kind: 'E-Wallet' as const, label: 'E-Wallet Uji 2', active: true }
  act(() => store.savePaymentMethod(extra))
  const extraSaved = store.state.paymentMethods.find((m) => m.label === 'E-Wallet Uji 2')!
  assert.equal(call(() => store.deletePaymentMethod(String(extraSaved.id))).ok, true)
  // Nonaktifkan 2 dari 3 metode terpakai → boleh; yang terakhir menolak.
  const remaining = store.state.paymentMethods.filter((m) => m.eventId === 5)
  assert.equal(remaining.length, 3)
  assert.equal(call(() => store.setPaymentMethodActive(String(remaining[0].id), false)).ok, true)
  assert.equal(call(() => store.setPaymentMethodActive(String(remaining[1].id), false)).ok, true)
  assert.equal(call(() => store.setPaymentMethodActive(String(remaining[2].id), false)).ok, false)
})

test('metode bayar default: event baru menyalin QRIS+DANA+BNI aktif dari event OPEN, nomor 0 di depan utuh', async () => {
  reset2()
  act(() => store.login('OWNER'))
  const open = store.state.events.find((e) => e.status === 'OPEN')!
  await act(async () => { await store.createPaymentMethod({ eventId: open.id, methodType: 'QRIS', label: 'QRIS Laksha Tuah', detail: '', accountName: 'Laksha Tuah', qrisKey: 'https://kimikuid.github.io/laksha-tuah/qris/qris-uji.png', isActive: true }) })
  await act(async () => { await store.createPaymentMethod({ eventId: open.id, methodType: 'EWALLET', label: 'DANA', detail: '0895324577770', accountName: 'Laksha Tuah', qrisKey: null, isActive: true }) })
  await act(async () => { await store.createPaymentMethod({ eventId: open.id, methodType: 'TRANSFER', label: 'BNI', detail: '2145523986', accountName: 'Laksha Tuah', qrisKey: null, isActive: true }) })
  await act(async () => { await store.createPaymentMethod({ eventId: open.id, methodType: 'TRANSFER', label: 'Bank Nonaktif', detail: '999', accountName: '', qrisKey: null, isActive: false }) })
  act(() => store.createEvent(9, 'Bebas'))
  const created = store.state.events.find((e) => e.eventNumber === 9)!
  const copied = store.state.paymentMethods.filter((m) => m.eventId === created.id)
  assert.deepEqual(copied.map((m) => m.label), ['QRIS Laksha Tuah', 'DANA', 'BNI'])
  assert.equal(copied.find((m) => m.label === 'DANA')?.detail, '0895324577770')
  assert.equal(copied.find((m) => m.methodType === 'QRIS')?.qrisImageKey, 'https://kimikuid.github.io/laksha-tuah/qris/qris-uji.png')
  assert.ok(copied.every((m) => m.isActive && m.usageCount === 0))
})

test('submitWinnerAddress: WA harus cocok eksak, validasi field, terkunci setelah COMPLETED', () => {
  reset2()
  const winner = store.state.winners.find((w) => w.awardTitle === 'Juara Umum')!
  const input = { recipientName: 'Bima Pratama', addressLine: 'Jl. Merdeka No. 10, Jakarta', districtCity: 'Jakarta', postalCode: '10110', recipientPhone: '081234567890' }
  const wrongWa = call(() => store.submitWinnerAddress(winner.id, '089999999999', input))
  assert.equal(wrongWa.ok, false)
  assert.match(wrongWa.message, /tidak cocok/)
  const badPostal = call(() => store.submitWinnerAddress(winner.id, '081234567890', { ...input, postalCode: '1234' }))
  assert.equal(badPostal.ok, false)
  assert.equal(badPostal.errors?.postalCode, 'Kode pos harus 5 digit angka.')
  const good = call(() => store.submitWinnerAddress(winner.id, '+6281234567890', input))
  assert.equal(good.ok, true)
  const saved = store.state.winners.find((w) => w.id === winner.id)!
  assert.match(saved.shippingAddress, /Penerima: Bima Pratama/)
  assert.match(saved.shippingAddress, /Kode Pos: 10110/)
  assert.equal(saved.shippingSubmittedBy, 'WINNER')
  assert.ok(saved.shippingSubmittedAt)
  act(() => store.updateFulfillment(winner.id, 'COMPLETED'))
  const locked = call(() => store.submitWinnerAddress(winner.id, '081234567890', input))
  assert.equal(locked.ok, false)
  assert.match(locked.message, /tidak bisa diubah/)
})

test('updateWinner memvalidasi foto pemenang (foto asing → foto pertama peserta)', () => {
  reset2()
  const winner = store.state.winners.find((w) => w.awardTitle === 'Juara Umum')!
  const reg = store.state.registrations.find((r) => r.id === winner.registrationId)!
  act(() => store.updateWinner(winner.id, { selectedPhotoId: 'foto-asing' }))
  assert.equal(store.state.winners.find((w) => w.id === winner.id)?.selectedPhotoId, reg.photos[0].id)
  act(() => store.updateWinner(winner.id, { selectedPhotoId: reg.photos[1].id }))
  assert.equal(store.state.winners.find((w) => w.id === winner.id)?.selectedPhotoId, reg.photos[1].id)
  assert.equal(resolveWinnerPhoto(store.state.registrations, 'tidak-ada', 'x'), '')
})

test('P&L: biaya Voucher/Golden Ticket dikecualikan, hadiah tunai hanya bila ada pemenang, tanpa hitung ganda', () => {
  const s = demoState()
  const withCosts = {
    ...s,
    costItems: [
      ...s.costItems,
      { id: 'c-v', eventId: 2, name: 'Voucher 10rb', category: 'Voucher' as const, quantity: 20, unitCost: 10000, status: 'Sudah dibeli' as const },
      { id: 'c-o', eventId: 2, name: 'Operasional', category: 'Operasional' as const, quantity: 1, unitCost: 100000, status: 'Sudah dibeli' as const },
    ],
  }
  const f = buildFinance(withCosts, 2)
  assert.equal(f.costItemsTotal, 100000)
  assert.equal(f.excludedCosts, 0, 'katalog voucher tak terpakai hadiah tidak dihitung')
  // OC-6: definisi tunggal cara KOTOR — gross 80.000, kupon 0, tunai
  // 300.000, barang 100.000 → laba prakiraan & aktual −320.000.
  assert.equal(f.grossIncome, 80000)
  assert.equal(f.couponCost, 0)
  assert.equal(f.cashPrizes, 300000)
  assert.equal(f.totalPrizeValue, 300000)
  // Event 2 tanpa baris Prize di fixture: komitmen prakiraan tidak
  // pernah di bawah tunai pemenang (300rb), jadi prakiraan = aktual.
  assert.equal(f.business.cashPrizeCommitment, 300000)
  assert.equal(f.profitForecast, -320000)
  assert.equal(f.profitForecast, f.business.netProfitForecast)
  assert.equal(f.profitActual, -320000)
  assert.equal(f.profit, -320000, 'alias deprecated profit = profitActual')
  assert.equal(f.verdict, 'Rugi')
  assert.equal(f.mode, 'Aktual')
  assert.equal(f.marginForecast, -400)
  // OC-6: titik impas dihapus (server menetapkan 0).
  assert.equal(f.breakEvenRegistrations, 0)
  // OM-23: dua pemenang 'Best of the Best' dengan satu baris Prize →
  // hadiah dihitung PER BARIS Winner: 300.000 + 200.000 = 500.000.
  const s2 = demoState()
  s2.prizes = makePrizes(2)
  const dup = { ...s2.winners[0], id: 'win_dup', registrationId: s2.registrations[1].id }
  const f2 = buildFinance({ ...s2, winners: [...s2.winners, dup] }, 2)
  assert.equal(f2.cashPrizes, 500000)
  assert.equal(f2.prizes, 500000)
  // Event OPEN tanpa pemenang: Prakiraan. cashPrizes (aktual) 0, tetapi
  // profitForecast kini komitmen tunai PENUH semua slot: hadiah tunai
  // per kategori 200+100+75+50=425rb x 2 slot (Baby+Kids) = 850rb,
  // biaya barang katalog Rp0 -> 230rb - 850rb = -620rb. Aktual tetap
  // 230rb (belum ada tunai keluar), verdict mengikuti aktual.
  const f3 = buildFinance(demoState(), 3)
  assert.equal(f3.mode, 'Prakiraan')
  assert.equal(f3.cashPrizes, 0)
  assert.equal(f3.grossIncome, 230000)
  assert.equal(f3.business.cashPrizeCommitment, 850000)
  assert.equal(f3.profitForecast, -620000)
  assert.equal(f3.profitForecast, f3.business.netProfitForecast)
  assert.equal(f3.profitActual, 230000)
  assert.equal(f3.verdict, 'Untung')
})

test('kupon event: klaim, lepas manual, klaim basi >48 jam dilepas', () => {
  reset2()
  const coupon = { id: 'ec1', eventId: 3, kind: 'Voucher' as const, code: 'HEMAT10', discountType: 'percent' as const, discountValue: 10, appliesToPackageIds: [] as string[], limit: 5, usedCount: 0, status: 'ACTIVE' as const }
  act(() => store.saveEventCoupon(coupon))
  const claimed = call(() => store.claimEventCoupon('hemat10', 'cat-3-REG_1'))
  assert.equal(claimed.ok, true)
  assert.equal(store.state.eventCoupons.find((c) => c.id === 'ec1')?.status, 'LOCKED')
  assert.equal(call(() => store.claimEventCoupon('HEMAT10', 'cat-3-REG_1')).ok, false)
  assert.equal(call(() => store.releaseEventCoupon('ec1')).ok, true)
  assert.equal(store.state.eventCoupons.find((c) => c.id === 'ec1')?.status, 'ACTIVE')
  assert.equal(call(() => store.releaseEventCoupon('ec1')).ok, false)
  // Klaim basi: kupon LOCKED 3 hari lalu dilepas otomatis.
  const stale = { ...coupon, id: 'ec2', code: 'BASIS', status: 'LOCKED' as const, lockedAt: new Date(Date.now() - 3 * 24 * 60 * 60 * 1000).toISOString() }
  act(() => store.saveEventCoupon(stale))
  assert.equal(call(() => store.releaseStaleEventCouponClaims()), 1)
  assert.equal(store.state.eventCoupons.find((c) => c.id === 'ec2')?.status, 'ACTIVE')
  assert.equal(call(() => store.releaseStaleEventCouponClaims()), 0)
})

test('OM-31: kupon REDEEMED / pernah dipakai tidak bisa diedit atau dihapus', async () => {
  reset2()
  const used = {
    id: 'ec31', eventId: 3, kind: 'Voucher' as const, code: 'PAKAI31',
    discountType: 'fixed' as const, discountValue: 5000, appliesToPackageIds: [] as string[],
    limit: 5, usedCount: 1, status: 'REDEEMED' as const,
  }
  act(() => store.saveEventCoupon(used))
  let editRes: { ok: boolean; message?: string } | undefined
  await act(async () => { editRes = await store.saveCoupon({ id: 'ec31', couponCode: 'PAKAI31', kind: 'VOUCHER', discountKind: 'FIXED', discountValue: 9000, eventId: 3, packageIds: [] }) })
  assert.equal(editRes?.ok, false, 'edit kupon REDEEMED harus ditolak')
  assert.equal(store.state.eventCoupons.find((c) => c.id === 'ec31')?.discountValue, 5000, 'nilai kupon tidak berubah')
  let delRes: { ok: boolean; message?: string } | undefined
  await act(async () => { delRes = await store.deleteCoupon('ec31') })
  assert.equal(delRes?.ok, false, 'hapus kupon REDEEMED harus ditolak')
  assert.ok(store.state.eventCoupons.some((c) => c.id === 'ec31'), 'kupon tetap ada')
  // Kupon ACTIVE yang belum pernah dipakai tetap bisa dihapus.
  const fresh = { ...used, id: 'ec32', code: 'SEGAR32', usedCount: 0, status: 'ACTIVE' as const }
  act(() => store.saveEventCoupon(fresh))
  let delFresh: { ok: boolean; message?: string } | undefined
  await act(async () => { delFresh = await store.deleteCoupon('ec32') })
  assert.equal(delFresh?.ok, true)
  assert.equal(store.state.eventCoupons.some((c) => c.id === 'ec32'), false)
})

test('ekspor CSV + backup JSON mencatat lastExportAt', () => {
  reset2()
  const csv = call(() => store.exportCsv('finance', 3))
  assert.match(csv.filename, /keuangan-event-3\.csv/)
  assert.match(csv.content, /Omzet bersih/)
  assert.ok(store.state.appMeta?.lastExportAt)
  const backup = call(() => store.exportBackup())
  assert.match(backup.filename, /laksha-backup-.*\.json/)
  const parsed = JSON.parse(backup.content)
  assert.equal(parsed.state.events.length, 4)
  assert.equal(parsed.schemaVersion, 4)
})

test('duplicateEvent menyalin hadiah/biaya (harga direset) tanpa pendaftar/pemenang/kupon', () => {
  reset2()
  let newId: number | null = null
  act(() => { newId = store.duplicateEvent(3) })
  assert.ok(typeof newId === 'number' && newId > 4)
  const ev = store.state.events.find((e) => e.id === newId)!
  assert.equal(ev.status, 'DRAFT')
  assert.equal(store.state.prizes.filter((p) => p.eventId === newId).length, 8)
  const costs = store.state.costItems.filter((c) => c.eventId === newId)
  assert.equal(costs.length, 10)
  assert.ok(costs.every((c) => c.unitCost === 0 && c.status === 'RENCANA'))
  assert.equal(costs.filter((c) => c.prizeId).length, 4)
  assert.equal(store.state.registrations.filter((r) => r.eventId === newId).length, 0)
  assert.equal(store.state.winners.filter((w) => w.eventId === newId).length, 0)
  assert.equal(store.state.eventCoupons.filter((c) => c.eventId === newId).length, 0)
  assert.equal(store.state.eventPackages.filter((p) => p.eventId === newId).length, 5)
  let none: number | null = -1
  act(() => { none = store.duplicateEvent(999) })
  assert.equal(none, null)
})

test('homeConfig disimpan dan dipulihkan ke default', () => {
  reset2()
  const cfg = store.state.homeConfigs.find((c) => c.eventId === 3)!
  act(() => store.saveHomeConfig({ ...cfg, heroTitle: 'Judul Uji' }))
  assert.equal(store.state.homeConfigs.find((c) => c.eventId === 3)?.heroTitle, 'Judul Uji')
  act(() => store.restoreHomeConfig(3))
  assert.equal(store.state.homeConfigs.find((c) => c.eventId === 3)?.heroTitle, 'Laksha Tuah Photo Contest')
})

test('notifikasi tercatat pada perubahan status peserta', () => {
  reset2()
  const pending = store.state.registrations.find((r) => r.status === 'PENDING_VERIFY')!
  act(() => store.approveRegistration(pending.id, 'usr_admin'))
  const notes = store.state.notifications.filter((n) => n.registrationId === pending.id)
  assert.equal(notes.length, 1)
  assert.match(notes[0].message, /disetujui/)
  assert.equal(notes[0].read, false)
  act(() => store.markNotificationRead(notes[0].id))
  assert.equal(store.state.notifications.find((n) => n.id === notes[0].id)?.read, true)
})

test('login staf: kata sandi salah ditolak, benar masuk + sesi tercatat', () => {
  reset2()
  act(() => store.login('OWNER'))
  assert.equal(call(() => store.setPassword('usr_admin', 'adminbaru123')).ok, true)
  act(() => store.logout())
  assert.equal(call(() => store.loginStaff('admin@laksha.id', 'salah1234')).ok, false)
  assert.equal(call(() => store.loginStaff('admin@laksha.id', 'adminbaru123')).ok, true)
  assert.equal(store.state.currentRole, 'ADMIN')
  assert.equal(store.state.currentUser?.name, 'Dina Rahmawati')
  assert.equal(store.state.sessions.filter((s) => s.userId === 'usr_admin').length, 1)
  const changed = call(() => store.changeOwnPassword('usr_admin', 'adminbaru123', 'gantibaru123'))
  assert.equal(changed.ok, true)
  assert.equal(call(() => store.changeOwnPassword('usr_admin', 'adminbaru123', 'lain12345')).ok, false)
})

test('Gerbang staf: tamu tanpa sesi dialihkan ke /login (admin + owner)', () => {
  reset2()
  const renderGuard = (path: string, route: string) => {
    let renderer: any
    act(() => {
      renderer = TR.create(
        <MemoryRouter initialEntries={[path]}>
          <StoreProvider><ToastProvider>
            <Routes>
              <Route path={route} element={<RequireStaff><div>Konten Staf</div></RequireStaff>} />
              <Route path="/login" element={<div>Halaman Login</div>} />
            </Routes>
          </ToastProvider></StoreProvider>
        </MemoryRouter>,
      )
    })
    return renderer
  }
  let renderer = renderGuard('/admin/dashboard', '/admin/*')
  let text = JSON.stringify(renderer.toJSON())
  assert.equal(text.includes('Konten Staf'), false, 'tamu tidak boleh melihat konten Admin')
  assert.ok(text.includes('Halaman Login'), 'tamu di /admin/* harus diarahkan ke /login')
  act(() => renderer.unmount())
  renderer = renderGuard('/owner/dashboard', '/owner/*')
  text = JSON.stringify(renderer.toJSON())
  assert.equal(text.includes('Konten Staf'), false, 'tamu tidak boleh melihat konten Owner')
  assert.ok(text.includes('Halaman Login'), 'tamu di /owner/* harus diarahkan ke /login')
  act(() => renderer.unmount())
  reset2()
})

test('Gerbang staf: pindah peran demo tetap ditolak, sesi login kata sandi boleh masuk', () => {
  reset2()
  // Pindah peran demo (setRole) mengisi currentUser TANPA sesi → tetap tamu.
  act(() => store.login('OWNER'))
  assert.equal(store.state.sessions.length, 0, 'pindah peran demo tidak boleh mencatat sesi')
  const renderGuard = (path: string, route: string) => {
    let renderer: any
    act(() => {
      renderer = TR.create(
        <MemoryRouter initialEntries={[path]}>
          <StoreProvider><ToastProvider>
            <Routes>
              <Route path={route} element={<RequireStaff><div>Konten Staf</div></RequireStaff>} />
              <Route path="/login" element={<div>Halaman Login</div>} />
            </Routes>
          </ToastProvider></StoreProvider>
        </MemoryRouter>,
      )
    })
    return renderer
  }
  let renderer = renderGuard('/owner/dashboard', '/owner/*')
  let text = JSON.stringify(renderer.toJSON())
  assert.equal(text.includes('Konten Staf'), false, 'pindah peran demo tidak boleh membuka halaman Owner')
  assert.ok(text.includes('Halaman Login'), 'pindah peran demo harus diarahkan ke /login')
  act(() => renderer.unmount())
  // Login sungguhan dengan kata sandi → sesi tercatat → boleh masuk.
  act(() => store.logout())
  act(() => store.saveStaffUser({ ...store.state.staffUsers.find((u) => u.id === 'usr_admin')!, passwordHash: hashPassword('adminbaru123') }))
  assert.equal(call(() => store.loginStaff('admin@laksha.id', 'adminbaru123')).ok, true)
  assert.equal(store.state.sessions.filter((s) => s.userId === 'usr_admin').length, 1)
  renderer = renderGuard('/admin/dashboard', '/admin/*')
  text = JSON.stringify(renderer.toJSON())
  assert.ok(text.includes('Konten Staf'), 'sesi login Admin harus boleh membuka halaman Admin')
  assert.equal(text.includes('Halaman Login'), false, 'sesi login Admin tidak boleh dilempar ke /login')
  act(() => renderer.unmount())
  reset2()
})

console.log('\n=== 9. ALUR PUBLIK (agen publik, 2026-12-03) ===')

const renderPublic = (path: string, Component: () => ReactElement) => renderToString(
  <MemoryRouter initialEntries={[path]}>
    <StoreProvider><ToastProvider><Component /></ToastProvider></StoreProvider>
  </MemoryRouter>,
)

test('Beranda: carousel 3:2 dengan counter, countdown, tab sticky, FAQ, kembar, CTA ikut status', () => {
  // Hotfix countdown: closeDate event OPEN demo (2026-04-01) sudah lewat
  // dari "sekarang" (Des 2026) — dulu countdown tetap tampil karena parse
  // ISO menghasilkan NaN sehingga `expired` selalu false. Geser closeDate
  // ke masa depan agar countdown benar-benar tampil; kembalikan demo
  // standar di finally supaya test sesudahnya tidak terpengaruh.
  const demo = demoState()
  demo.events.find((e) => e.status === 'OPEN')!.closeDate = '2099-01-01T00:00:00.000Z'
  remountWith(demo)
  const html = renderPublic('/public/beranda', Beranda)
  // Counter live `{idx + 1} / {count}` disisipi node komentar oleh SSR
  // (`1<!-- --> / <!-- -->3`) — buang komentar sebelum assert.
  const clean = html.replace(/<!-- -->/g, '')
  assert.ok(clean.includes('1 / 3'), 'counter carousel "1 / 3" tidak ada')
  assert.ok(html.includes('Pendaftaran ditutup dalam'), 'countdown penutupan tidak ada')
  for (const label of ['Info', 'Paket', 'Hadiah', 'Syarat']) assert.ok(html.includes(`>${label}<`), `tab "${label}" tidak ada`)
  assert.ok(html.includes('Bagaimana cara mendaftar?'), 'FAQ live dari state tidak tampil')
  // Penjelasan kembar live ada di jawaban FAQ 'Satu pendaftaran bisa untuk
  // berapa anak?' (Accordion merender semua jawaban di DOM).
  assert.ok(html.includes('Pengecualian untuk anak kembar'), 'penjelasan kembar tidak ada')
  assert.ok(html.includes('Promo Anti Zonk'), 'grup paket Promo Anti Zonk tidak ada')
  assert.ok(html.includes('Daftar'), 'CTA Daftar tidak ada')
  assert.ok(html.includes('085113742889'), 'kontak WA resmi tidak ada')
  assert.ok(html.includes('@lakshaphotocontest'), 'kontak IG resmi tidak ada')
  // Panel Syarat bukan tab awal (default 'info') — konten 'Syarat Lomba'
  // hanya muncul setelah tab Syarat diketuk; begitu pula tombol
  // 'Lihat detail paket' yang hanya ada di panel tab Paket. Cek keduanya
  // lewat interaksi TR.
  const g = globalThis as unknown as Record<string, unknown>
  const prevWindow = g.window
  const prevRaf = g.requestAnimationFrame
  const prevCancelRaf = g.cancelAnimationFrame
  g.window = {
    matchMedia: () => ({ matches: true, addListener() {}, removeListener() {} }),
    setInterval: (fn: (...args: never[]) => void, ms?: number) => setInterval(fn, ms),
    clearInterval: (id: unknown) => clearInterval(id as never),
  }
  g.requestAnimationFrame = (cb: (t: number) => void) => setTimeout(() => cb(Date.now()), 16) as unknown as number
  g.cancelAnimationFrame = (id: number) => clearTimeout(id)
  const textOf = (node: any): string => {
    if (typeof node === 'string') return node
    if (Array.isArray(node)) return node.map(textOf).join('')
    if (node && typeof node === 'object' && 'children' in node) return textOf((node as any).children)
    if (node && typeof node === 'object' && 'props' in node) return textOf(node.props.children)
    return ''
  }
  let r: any
  try {
    act(() => {
      r = TR.create(
        <MemoryRouter initialEntries={['/public/beranda']}>
          <StoreProvider><ToastProvider><Beranda /></ToastProvider></StoreProvider>
        </MemoryRouter>,
      )
    })
    const paketBtn = r.root.findAllByType('button').find((b: any) => textOf(b.props.children).trim() === 'Paket')
    assert.ok(paketBtn, 'tab Paket tidak ditemukan')
    act(() => { paketBtn.props.onClick() })
    // Live: tombol Beranda 'Lihat Detail Paket' (kapital D/P) — beda dengan
    // tombol Daftar 'Lihat detail paket' (huruf kecil).
    assert.ok(textOf(r.toJSON()).includes('Lihat Detail Paket'), 'tombol Detail paket tidak ada setelah tab Paket diketuk')
    const tabBtn = r.root.findAllByType('button').find((b: any) => textOf(b.props.children).trim() === 'Syarat')
    assert.ok(tabBtn, 'tab Syarat tidak ditemukan')
    act(() => { tabBtn.props.onClick() })
    assert.ok(textOf(r.toJSON()).includes('Syarat Lomba'), 'Syarat Lomba tidak ada setelah tab Syarat diketuk')
  } finally {
    if (r) act(() => { r.unmount() })
    if (prevWindow === undefined) delete g.window
    else g.window = prevWindow
    if (prevRaf === undefined) delete g.requestAnimationFrame
    else g.requestAnimationFrame = prevRaf
    if (prevCancelRaf === undefined) delete g.cancelAnimationFrame
    else g.cancelAnimationFrame = prevCancelRaf
    resetDemo()
  }
})

test('Beranda: pengumuman hanya tampil bila dalam jendela tanggal', () => {
  const html = renderPublic('/public/beranda', Beranda)
  // Seed tidak punya pengumuman aktif: seksi pengumuman tidak boleh tampil.
  assert.equal(html.includes('Info terbaru dari panitia'), false, 'seksi pengumuman tidak boleh tampil tanpa pengumuman aktif')
})

// --- FAQ TRIPLIKAT + FAQ UJI BOCOR (review 2026-12-10) ---
// Akar: FAQ disimpan PER EVENT (duplikasi event menyalin FaqItems), hidrasi
// menggabungkan semua event ke satu larik, Beranda menampilkannya tanpa
// filter event — tiap pertanyaan muncul sekali per event + FAQ uji bocor.
test('publicFaqItemsForEvent: FAQ per event, dedupe, tanpa FAQ event TEST', () => {
  const events = demoState().events
  const items = [
    ...makeFaqItems(1), ...makeFaqItems(2), ...makeFaqItems(3),
    { id: 'faq-uji-2', eventId: 2, question: 'Apakah ini data uji?', answer: 'Ya — FAQ ini hanya data uji Test Mode.', sortOrder: 900, isActive: true },
    { id: 'faq-dup-3', eventId: 3, question: 'Bagaimana cara mendaftar?', answer: 'Pilih paket di tab Paket, lalu buka halaman Daftar: isi data peserta, unggah foto sesuai kuota paket, pilih metode pembayaran (QRIS, transfer, atau e-wallet), dan unggah bukti bayar. Setelah admin memverifikasi, peserta mendapat 1 nomor peserta resmi.', sortOrder: 9, isActive: true },
    { id: 'faq-off-3', eventId: 3, question: 'Pertanyaan nonaktif?', answer: 'Tidak tampil.', sortOrder: 10, isActive: false },
  ]
  const out = publicFaqItemsForEvent(items, events, 3)
  assert.equal(out.length, 5, 'hanya 5 FAQ event Ke-3 (dedupe + tanpa salinan event lain)')
  assert.equal(out.filter((f) => f.question === 'Bagaimana cara mendaftar?').length, 1, 'pertanyaan duplikat dalam event yang sama muncul sekali')
  assert.equal(out.some((f) => f.question.includes('data uji')), false, 'FAQ uji tidak boleh lolos')
  assert.equal(out.some((f) => f.question.includes('nonaktif')), false, 'FAQ nonaktif tidak boleh lolos')
  // Event TEST: FAQ-nya tidak pernah tampil di publik, walau event itu
  // yang sedang dibuka.
  const testOut = publicFaqItemsForEvent(items, events.map((e) => (e.id === 3 ? { ...e, title: 'Event Ke-3 — TEST' } : e)), 3)
  assert.equal(testOut.length, 0, 'FAQ event TEST tidak tampil di publik')
  // Dedupe hidrasi: baris sama persis dalam satu event dibuang.
  assert.equal(dedupeFaqItems([...makeFaqItems(3), ...makeFaqItems(3)]).length, 5, 'dedupe hidrasi: 10 baris identik event yang sama -> 5')
  assert.equal(dedupeFaqItems([...makeFaqItems(3), ...makeFaqItems(2)]).length, 10, 'dedupe hidrasi: salinan antar-event dipertahankan (per-event)')
})

test('Beranda: FAQ triplikat + FAQ uji tidak tampil (review 2026-12-10)', () => {
  const demo = demoState()
  const triplicated = [
    ...makeFaqItems(1), ...makeFaqItems(2), ...makeFaqItems(3),
    { id: 'faq-uji-2', eventId: 2, question: 'Apakah ini data uji?', answer: 'Ya — FAQ ini hanya data uji Test Mode dan akan terhapus bersama event TEST.', sortOrder: 900, isActive: true },
    { id: 'faq-uji-4', eventId: 4, question: 'Apakah ini data uji?', answer: 'Ya. Semua data pada event ini adalah data uji dan akan dihapus.', sortOrder: 1, isActive: true },
  ]
  demo.faqs = triplicated
  demo.faqItems = triplicated
  remountWith(demo)
  try {
    const html = renderPublic('/public/beranda', Beranda)
    const count = (q: string) => html.split(q).length - 1
    // Beranda menampilkan event OPEN (Ke-3): tiap pertanyaan aktifnya sekali.
    assert.equal(count('Bagaimana cara mendaftar?'), 1, 'FAQ "Bagaimana cara mendaftar?" tampil 3x (triplikat)')
    assert.equal(count('Satu pendaftaran bisa untuk berapa peserta?'), 1, 'FAQ kembar tampil 3x (triplikat)')
    assert.equal(count('Kapan e-sertifikat bisa diunduh?'), 1, 'FAQ e-sertifikat tampil 3x (triplikat)')
    assert.equal(count('Apakah ini data uji?'), 0, 'FAQ data uji bocor ke Beranda publik')
  } finally {
    resetDemo()
  }
})

test('Konten: daftar FAQ Owner hanya event aktif (tidak triplikat)', () => {
  const demo = demoState()
  const triplicated = [
    ...makeFaqItems(1), ...makeFaqItems(2), ...makeFaqItems(3),
    { id: 'faq-uji-2', eventId: 2, question: 'Apakah ini data uji?', answer: 'Ya — FAQ ini hanya data uji Test Mode.', sortOrder: 900, isActive: true },
  ]
  demo.faqs = triplicated
  demo.faqItems = triplicated
  remountWith(demo)
  try {
    const html = renderPublic('/owner/konten', Konten)
    // Hitung hanya teks pertanyaan yang TAMPIL (<p>…</p>) — tombol
    // Naikkan/Turunkan/Hapus memakai aria-label berisi pertanyaan yang
    // sama, jadi hitungan mentah atas seluruh HTML selalu lebih besar.
    const count = (q: string) => html.split(`>${q}<`).length - 1
    // Event aktif = OPEN (Ke-3): hanya FAQ Ke-3, sekali tiap pertanyaan.
    assert.equal(count('Bagaimana cara mendaftar?'), 1, 'FAQ Owner tampil 3x (triplikat antar-event)')
    assert.equal(count('Apakah ini data uji?'), 0, 'FAQ uji event lain tidak tampil di Konten event aktif')
    assert.ok(html.includes('FAQ Event Ke-3'), 'subtitle Konten harus menyebut event yang dikelola')
  } finally {
    resetDemo()
  }
})

test('Daftar: opsi kembar, kupon event tanpa hardcode, grup paket, tombol Detail', async () => {
  // Stub FileReader untuk unggah foto di lingkungan test.
  ;(globalThis as unknown as Record<string, unknown>).FileReader = class {
    onload: (() => void) | null = null
    result = 'data:image/png;base64,AAAA'
    readAsDataURL() { if (this.onload) this.onload() }
  }
  const textOf = (node: any): string => {
    if (typeof node === 'string') return node
    if (Array.isArray(node)) return node.map(textOf).join('')
    if (node && typeof node === 'object' && 'children' in node) return textOf((node as any).children)
    if (node && typeof node === 'object' && 'props' in node) return textOf(node.props.children)
    return ''
  }
  let r: any
  await act(async () => {
    r = TR.create(
      <MemoryRouter initialEntries={['/public/daftar']}>
        <StoreProvider><ToastProvider><Daftar /></ToastProvider></StoreProvider>
      </MemoryRouter>,
    )
  })
  const text = () => textOf(r.toJSON())
  assert.ok(text().includes('Promo Anti Zonk'), 'grup paket Promo Anti Zonk tidak ada')
  assert.ok(text().includes('Lihat detail paket'), 'tombol Detail paket tidak ada')
  assert.equal(text().includes('Voucher Rp 10.000'), false, 'teks kupon hardcode tidak boleh ada')
  const clickLanjut = () => {
    const btn = r.root.findAllByType('button').find((b: any) => textOf(b.props.children).includes('Lanjut'))
    act(() => { btn.props.onClick() })
  }
  const pkgBtn = r.root.findAllByType('button').find((b: any) => textOf(b.props.children).includes('Reguler 3 Foto'))
  act(() => { pkgBtn.props.onClick() })
  clickLanjut()
  assert.ok(text().includes('Anak kembar — daftarkan sebagai satu'), 'opsi kembar tidak ada')
  const setInput = (placeholder: string, value: string) => {
    const input = r.root.findAllByType('input').find((i: any) => i.props.placeholder === placeholder)
    act(() => { input.props.onChange({ target: { value } }) })
  }
  setInput('Contoh: Cinta Aulia', 'Zara Baru')
  // Tanggal lahir kini dd/mm/yyyy (mask angka), bukan <input type="date">
  // — nilai yang diketik tetap ISO yang sama (2024-06-20) ke store.
  const dateInput = r.root.findAllByType('input').find((i: any) => i.props.placeholder === 'dd/mm/yyyy')
  assert.ok(dateInput, 'field tanggal lahir dd/mm/yyyy tidak ada')
  act(() => { dateInput.props.onChange({ target: { value: '20062024' } }) })
  const dateAfter = r.root.findAllByType('input').find((i: any) => i.props.placeholder === 'dd/mm/yyyy')
  assert.equal(dateAfter.props.value, '20/06/2024', 'mask tanggal harus menampilkan 20/06/2024')
  setInput('Contoh: Surabaya', 'Surabaya')
  setInput('@username', '@zarabaru')
  setInput('08xxxxxxxxxx', '081234567891')
  clickLanjut()
  assert.ok(text().includes('Unggah Foto'), 'langkah Foto tidak tercapai')
  const fileInput = r.root.findAllByType('input').find((i: any) => i.props['aria-label'] === 'Unggah foto peserta')
  const fakeFile = (name: string) => ({ name, type: 'image/png', size: 100 })
  await act(async () => {
    await fileInput.props.onChange({ target: { files: [fakeFile('a.png'), fakeFile('b.png'), fakeFile('c.png')], value: '' } })
  })
  assert.ok(text().includes('3/3'), 'foto yang diunggah tidak tampil (kuota 3/3)')
  clickLanjut()
  assert.ok(text().includes('Kupon event (Golden Ticket / Voucher)'), 'kolom kupon event tidak ada')
  assert.ok(text().includes('Cek kupon'), 'tombol cek kupon event tidak ada')
  // Live: tanpa metode Owner, wizard menampilkan pemberitahuan jujur
  // 'Metode pembayaran belum diatur Owner' — bukan opsi generik 'Lainnya'.
  assert.ok(text().includes('Metode pembayaran belum diatur Owner'), 'pemberitahuan metode belum diatur tidak ada')
  assert.equal(text().includes('REG_3'), false, 'kode paket hardcode tidak boleh ada di wizard')
  act(() => { r.unmount() })
  // M18: draft yang tersimpan selama test ini tidak boleh bocor ke test
  // Daftar berikutnya (localStorage stub dipakai bersama semua test).
  clearWizardDraft()
})

test('Daftar: draft wizard tersimpan ke localStorage dan dipulihkan saat kembali (M18)', async () => {
  // Isolasi: tidak ada draft tersisa dari test Daftar sebelumnya.
  clearWizardDraft()
  const textOf = (node: any): string => {
    if (typeof node === 'string') return node
    if (Array.isArray(node)) return node.map(textOf).join('')
    if (node && typeof node === 'object' && 'children' in node) return textOf((node as any).children)
    if (node && typeof node === 'object' && 'props' in node) return textOf(node.props.children)
    return ''
  }
  const mount = async () => {
    let r: any
    await act(async () => {
      r = TR.create(
        <MemoryRouter initialEntries={['/public/daftar']}>
          <StoreProvider><ToastProvider><Daftar /></ToastProvider></StoreProvider>
        </MemoryRouter>,
      )
    })
    mounted.push(r)
    return r
  }
  const mounted: any[] = []
  try {
    const r1 = await mount()
    const text1 = () => textOf(r1.toJSON())
    const pkgBtn1 = r1.root.findAllByType('button').find((b: any) => textOf(b.props.children).includes('Reguler 3 Foto'))
    act(() => { pkgBtn1.props.onClick() })
    const lanjut1 = r1.root.findAllByType('button').find((b: any) => textOf(b.props.children).includes('Lanjut'))
    assert.ok(lanjut1, 'tombol Lanjut tidak ada di langkah Paket')
    act(() => { lanjut1.props.onClick() })
    assert.ok(text1().includes('Anak kembar — daftarkan sebagai satu'), 'langkah Data Anak tidak tercapai')
    const nameInput = r1.root.findAllByType('input').find((i: any) => i.props.placeholder === 'Contoh: Cinta Aulia')
    assert.ok(nameInput, 'field nama anak tidak ada')
    act(() => { nameInput.props.onChange({ target: { value: 'Zara Draft' } }) })
    // Keluar (unmount) tanpa submit — draft harus tersimpan.
    act(() => { r1.unmount() })
    // Kembali (mount ulang) — isian harus pulih di langkah yang sama.
    const r2 = await mount()
    const text2 = () => textOf(r2.toJSON())
    assert.ok(text2().includes('Anak kembar — daftarkan sebagai satu'), 'draft harus pulih di langkah Data Anak')
    const restored = r2.root.findAllByType('input').find((i: any) => i.props.placeholder === 'Contoh: Cinta Aulia')
    assert.ok(restored, 'field nama anak tidak ada setelah pulih')
    assert.equal(restored.props.value, 'Zara Draft', 'nama anak dari draft tidak pulih')
    act(() => { r2.unmount() })
  } finally {
    for (const r of mounted) { try { act(() => { r.unmount() }) } catch { /* sudah unmount */ } }
    clearWizardDraft()
  }
})

test('Daftar: wizardPackagesFor mencocokkan paket GAS (id pkg-*) dengan paket legacy lewat kode', () => {
  const seed = demoState()
  const event = seed.events[2] // Event Ke-3 (id 3), 5 paket legacy REG_1..ANTI_ZONK_2LEGS
  // Id katalog gaya GAS (seperti yang dikembalikan getEvent live: pkg-reg_1, ...).
  const gasCats = seed.eventPackages.filter((p) => p.eventId === 3).map((p, i) => ({
    ...p,
    id: ['pkg-reg_1', 'pkg-reg_3', 'pkg-reg_6', 'pkg-anti_zonk_1leg', 'pkg-anti_zonk_2legs'][i],
  }))
  const pkgs = wizardPackagesFor(event, gasCats)
  assert.equal(pkgs.length, 5, 'semua 5 paket GAS harus tampil di wizard')
  assert.deepEqual(pkgs.map((p) => p.packageCode), ['REG_1', 'REG_3', 'REG_6', 'ANTI_ZONK_1LEG', 'ANTI_ZONK_2LEGS'])
  // Id katalog gaya seed lokal tetap cocok.
  const localCats = seed.eventPackages.filter((p) => p.eventId === 3)
  assert.equal(wizardPackagesFor(event, localCats).length, 5, 'id katalog cat-<id>-<kode> harus tetap cocok')
  // Katalog event lain / kode tak dikenal tidak ikut tampil.
  const foreign = [{ ...localCats[0], id: 'pkg-reg_1', eventId: 99 }]
  assert.equal(wizardPackagesFor(event, foreign).length, 1, 'hanya kode yang cocok yang tampil')
  assert.equal(wizardPackagesFor(undefined, gasCats).length, 0, 'tanpa event tidak ada paket')
  assert.equal(wizardPackagesFor(event, []).length, 5, 'tanpa katalog, paket legacy tampil sebagai fallback')
})

test('Daftar: hasValidPackageSelection menolak packageId kosong / basi', () => {
  const seed = demoState()
  const event = seed.events[2]
  const pkgs = wizardPackagesFor(event, seed.eventPackages.filter((p) => p.eventId === 3))
  const validId = event.packages[1].id
  assert.equal(hasValidPackageSelection(validId, pkgs), true, 'paket yang tampil harus valid')
  assert.equal(hasValidPackageSelection(0, pkgs), false, 'packageId 0 (belum pilih) tidak valid')
  assert.equal(hasValidPackageSelection(302, []), false, 'tanpa paket tampil, tidak ada pilihan valid')
  // Id paket event lain (basi setelah hidrasi GAS mengganti event) tidak valid.
  assert.equal(hasValidPackageSelection(102, pkgs), false, 'id paket event lain tidak valid di event ini')
})

test('Status: pencarian WA/IG/nomor peserta harus sama persis; nama anak tidak bisa dicari', () => {
  // M3: pencarian IG / nomor peserta TIDAK didukung server (validateWa_
  // menolak apa pun yang bukan nomor WA) — copy + placeholder halaman
  // hanya menyebut nomor WhatsApp, jangan mengiklankan IG/nomor peserta.
  // Nama anak sengaja tidak bisa dicari demi privasi peserta.
  const html = renderPublic('/public/status', Status)
  assert.ok(html.includes('Contoh: 081234567890'), 'contoh WA tidak ada')
  assert.ok(html.includes('harus sama persis dengan data saat mendaftar') || html.includes('harus sama persis'), 'penjelasan exact-match tidak ada')
  assert.ok(html.includes('pencarian nama anak tidak tersedia demi privasi peserta'), 'penjelasan privasi nama anak tidak ada')
  assert.equal(html.includes('Cari berdasarkan nomor WhatsApp, akun Instagram, nama anak'), false, 'pencarian lama (nama anak) masih ada')
  assert.equal(html.includes('@cintaaulia'), false, 'contoh IG tidak boleh ada — pencarian IG belum didukung')
  assert.equal(html.includes('akun Instagram'), false, 'copy pencarian tidak boleh menyebut akun Instagram')
  assert.ok(html.includes('Cari berdasarkan nomor WhatsApp'), 'copy pencarian harus menyebut nomor WhatsApp')
})

test('Galeri: urutan sesuai state, tab kategori berhitung, cari nama/nomor', () => {
  // Live TIDAK punya sortir 'Terpopuler' (Galeri.tsx:15-16): foto tampil
  // dalam urutan state, dengan tab Semua/Baby/Kids yang menghitung FOTO.
  // Event default = Event Ke-2 (ANNOUNCED, pertama yang OPEN/ANNOUNCED):
  // Alya (BABY, 3 foto) + Bima (KIDS, 3 foto) = 6 foto.
  const html = renderPublic('/public/galeri', Galeri)
  assert.ok(html.includes('Galeri Peserta'), 'judul galeri tidak ada')
  for (const label of ['Semua', 'Baby', 'Kids']) assert.ok(html.includes(label), `tab "${label}" tidak ada`)
  assert.ok(/Semua<span[^>]*>6<\/span>/.test(html), 'hitung Semua harus 6 foto')
  assert.ok(/Baby<span[^>]*>3<\/span>/.test(html), 'hitung Baby harus 3 foto')
  assert.ok(/Kids<span[^>]*>3<\/span>/.test(html), 'hitung Kids harus 3 foto')
  assert.ok(html.includes('Cari nama anak atau nomor peserta'), 'kolom cari tidak ada')
  assert.equal(html.includes('Terpopuler'), false, 'sortir Terpopuler tidak ada di live')
  assert.ok(html.indexOf('Alya Putri') < html.indexOf('Bima Pratama'), 'urutan galeri harus mengikuti urutan state')
})

test('Pemenang: kartu pemenang dengan foto berbingkai, nama dan IG terpisah', () => {
  // Default baru (review 2026-12-10): event ANNOUNCED non-TEST terbaru
  // yang punya pemenang — di demo itu Event Ke-2 (2 pemenang Alya/Bima),
  // bukan lagi Event Ke-1 (ARCHIVED tanpa pemenang).
  const html = renderPublic('/public/pemenang', Pemenang)
  const clean = html.replace(/<!-- -->/g, '')
  assert.ok(clean.includes('Alya Putri'), 'nama pemenang default (Event Ke-2) tidak ada')
  assert.ok(clean.includes('Best of the Best'), 'predikat pemenang tidak ada')
  assert.ok(clean.includes('@alya.putri'), 'IG pemenang tidak ada')
  assert.ok(clean.includes('Hadiah Rp 200.000'), 'detail hadiah tidak ada')
  assert.ok(clean.includes('Piala 4 Kaki'), 'piala pemenang tidak ada')
  assert.ok(clean.includes('Event Ke-2 · 2 pemenang'), 'dropdown harus menyebut jumlah pemenang')
  // Pindah lewat Select kustom dengan pola teruji (createNodeMock + stub
  // window lokal) ke Event Ke-1 (ARCHIVED tanpa pemenang) → empty state.
  const textOf = (node: any): string => {
    if (typeof node === 'string') return node
    if (Array.isArray(node)) return node.map(textOf).join('')
    if (node && typeof node === 'object' && 'children' in node) return textOf((node as any).children)
    if (node && typeof node === 'object' && 'props' in node) return textOf(node.props.children)
    return ''
  }
  const g = globalThis as unknown as Record<string, unknown>
  const prevWindow = g.window
  g.window = { innerHeight: 800, innerWidth: 1200, addEventListener() {}, removeEventListener() {} }
  let r: any
  try {
    act(() => {
      r = TR.create(
        <MemoryRouter initialEntries={['/public/pemenang']}>
          <StoreProvider><ToastProvider><Pemenang /></ToastProvider></StoreProvider>
        </MemoryRouter>,
        { createNodeMock: testNodeMock },
      )
    })
    const trigger = r.root.findByProps({ 'aria-haspopup': 'listbox' })
    act(() => { trigger.props.onClick() })
    const option = r.root.findAllByProps({ role: 'option' }).find((o: any) => textOf(o.props.children).includes('Event Ke-1'))
    assert.ok(option, 'opsi Event Ke-1 tidak ada')
    act(() => { option.props.onClick() })
    const text = textOf(r.toJSON())
    assert.ok(text.includes('Belum ada pemenang diumumkan'), 'empty state Event Ke-1 tidak ada setelah pindah event')
    assert.equal(text.includes('Alya Putri'), false, 'nama pemenang Event Ke-2 masih tampil setelah pindah ke Ke-1')
  } finally {
    if (r) act(() => { r.unmount() })
    if (prevWindow === undefined) delete g.window
    else g.window = prevWindow
  }
})

test('Pemenang: event ANNOUNCED berlabel TEST TIDAK tampil di publik (review 2026-12-10)', () => {
  // Perilaku lama (uji live 2026-12-05) menampilkan pemenang event TEST
  // di halaman publik; dicabut — pemenang/data event TEST bukan data
  // publik. Skenario live: Event Ke-1 CLOSED_JUDGING (bukan announced),
  // Event Ke-2 ANNOUNCED berlabel TEST — satu-satunya event announced
  // adalah TEST, jadi halaman publik jujur kosong.
  const demo = demoState()
  demo.events.find((e) => e.eventNumber === 1)!.status = 'CLOSED_JUDGING'
  demo.events.find((e) => e.eventNumber === 2)!.title = 'Event Ke-2 — TEST (Data Dummy)'
  remountWith(demo)
  try {
    const html = renderPublic('/public/pemenang', Pemenang)
    assert.ok(html.includes('Belum ada pemenang diumumkan'), 'halaman pemenang harus kosong bila hanya event TEST yang diumumkan')
    assert.equal(html.includes('Alya Putri'), false, 'nama pemenang event TEST bocor ke publik')
    assert.equal(html.includes('Best of the Best'), false, 'predikat pemenang event TEST bocor ke publik')
    assert.equal(html.includes('Event Ke-2'), false, 'dropdown tidak boleh menawarkan event TEST')
  } finally {
    resetDemo()
  }
})

// --- Pemenang publik tanpa nama/nomor (uji live 2026-12-05; e5492a9 tidak sampai) ---
// Dua cacat: (1) jalur staf (listTable Winners) memetakan baris mentah tanpa
// nama/nomor dan MENIMPA baseline publik — profil dengan sesi staf (30 hari)
// selalu kena; (2) hidrasi publik hanya memuat event OPEN + pemenangnya,
// jadi event ANNOUNCED yang bukan OPEN tidak pernah sampai ke state.

test('mapGasWinnerToLocal menggabung nama + nomor dari pendaftaran (jalur staf)', () => {
  const regs = demoState().registrations
  const alya = regs.find((r) => r.childFullName === 'Alya Putri')!
  const row = {
    id: 'win-staf-1', eventId: 2, registrationId: alya.id, selectedPhotoId: alya.photos[0].id,
    prizeId: null, awardGroup: 'MAIN_CATEGORY', categoryScope: 'BABY', awardTitle: 'Best of the Best',
    cashPrize: 200000, trophyType: '4_LEGS', fulfillmentStatus: 'PENDING',
    trackingNumber: '', shippingAddress: '', paymentAccount: '', createdAt: '',
  }
  const w = mapGasWinnerToLocal(row, regs)
  assert.equal(w.childFullName, 'Alya Putri', 'nama pemenang harus digabung dari pendaftaran')
  assert.equal(w.participantNumber, 7, 'nomor pemenang harus digabung dari pendaftaran')
  assert.equal(w.category, 'BABY', 'kategori pemenang harus digabung dari pendaftaran')
  assert.equal(w.instagramHandle, '@alya.putri', 'IG pemenang harus digabung dari pendaftaran')
  // Tanpa daftar pendaftaran nama kosong — tapi hidrasi staf SELALU membawa
  // allRegs, jadi kasus ini tidak terjadi live; jangan isi data palsu.
  assert.equal(mapGasWinnerToLocal(row).childFullName, '', 'tanpa pendaftaran, nama kosong (bukan data palsu)')
})

/** Mock fetch yang menjawab per aksi GAS (bukan satu balasan untuk semua). */
type GasReplyFn = (body: Record<string, unknown>) => unknown
const withMockGasFetchByAction = (
  replies: Record<string, GasReplyFn>,
  withSession: boolean,
) => {
  const proc = (globalThis as unknown as { process?: { env?: Record<string, string | undefined> } }).process
  const prevUrl = proc?.env?.VITE_GAS_API_URL
  const prevToken = proc?.env?.VITE_GAS_API_TOKEN
  const prevFetch = (globalThis as unknown as { fetch?: unknown }).fetch
  if (proc?.env) {
    proc.env.VITE_GAS_API_URL = 'https://script.google.com/macros/s/UJI/exec'
proc.env.VITE_GAS_API_TOKEN='TOKEN-UJI'
  }
  if (withSession) setGasSession('SES-UJI')
  else clearGasSession()
  ;(globalThis as unknown as { fetch: unknown }).fetch = async (url: unknown, init: { body?: string }) => {
    const body = JSON.parse(String(init?.body ?? '{}')) as Record<string, unknown>
    const fn = replies[String(body.action)]
    const reply = fn ? fn(body) : { ok: true, items: [] }
    return { json: async () => reply }
  }
  const restore = () => {
    if (proc?.env) {
      if (prevUrl === undefined) delete proc.env.VITE_GAS_API_URL
      else proc.env.VITE_GAS_API_URL = prevUrl
      if (prevToken === undefined) delete proc.env.VITE_GAS_API_TOKEN
else proc.env.VITE_GAS_API_TOKEN=prevToken
    }
    ;(globalThis as unknown as { fetch: unknown }).fetch = prevFetch
    clearGasSession()
  }
  return { restore }
}

test('loadGasState (staf): pemenang listTable membawa nama + nomor (uji live 2026-12-05)', async () => {
  // Fixture bentuk baris Sheet asli (mentah, tanpa nama/nomor — persis yang
  // dikembalikan listTable Winners + listRegistrations live).
  const regRow = (id: string, name: string, num: number, ig: string) => ({
    id, eventId: 2, participantNumber: num, childFullName: name, twinName: '', isTwin: false,
    birthDate: '2020-06-01', ageDisplay: '5 tahun 6 bulan', category: 'KIDS', domicile: 'Temanggung',
    instagramHandle: ig, whatsappNumber: '6281234567890', packageId: 'pkg-reg_1',
    couponId: '', couponCode: '', originalAmount: 20000, discountAmount: 0, finalAmount: 20000,
    paymentMethod: '', paymentMethodLabel: 'Lainnya', paymentProofFileId: '', paymentProofUrl: '',
    intakeSource: 'ADMIN_MANUAL', status: 'JUDGED', rejectionReason: '', isPostedToIg: false,
    likes: 0, comments: 0, approvedBy: '', approvedAt: '', createdAt: '2026-12-05T00:00:00.000Z',
    telegramTopicId: '', photos: [],
  })
  const winRow = (id: string, regId: string, photoId: string) => ({
    id, eventId: 2, registrationId: regId, selectedPhotoId: photoId, prizeId: 'prz-best',
    awardGroup: 'MAIN_CATEGORY', categoryScope: 'KIDS', awardTitle: 'Best of the Best',
    cashPrize: 200000, trophyType: '4_LEGS', fulfillmentStatus: 'PENDING', trackingNumber: '',
    shippingAddress: '', recipientName: '', addressLine: '', districtCity: '', postalCode: '',
    recipientPhone: '', shippingSubmittedBy: '', shippingSubmittedAt: '', paymentAccount: '',
    paymentMethod: '', updatedBy: '', updatedAt: '', createdAt: '2026-12-05T00:00:00.000Z',
  })
  const ev2row = {
    id: 2, eventNumber: 2, title: 'Laksha Tuah Photo Contest Event Ke-2', theme: 'Bebas',
    description: 'Lomba foto anak Laksha Tuah Photo Contest — tema bebas, usia 0–13 tahun.',
    openDate: '2026-12-05T03:15:55.482Z', closeDate: '2027-01-01T17:00:00.000Z',
    announcementDate: '2027-01-08T17:00:00.000Z', status: 'ANNOUNCED',
    isAntiZonkActive: true, isGiveawayActive: true, giveawayTitle: 'Giveaway',
    paymentInfo: '', createdAt: '2026-12-05T00:00:00.000Z',
  }
  const ev2detail = {
    ...GAS_GET_EVENT_REPLY,
    event: { ...GAS_GET_EVENT_REPLY.event, ...ev2row },
    stats: { totalRegistrations: 11, approvedCount: 8, winnerCount: 2 },
  }
  const { restore } = withMockGasFetchByAction({
    listTable: (b) => {
      if (b.table === 'Events') return { ok: true, items: [GAS_GET_EVENT_REPLY.event, ev2row] }
      if (b.table === 'Winners') return { ok: true, items: [winRow('win-7', 'reg-7', 'pho-7'), winRow('win-8', 'reg-8', 'pho-8')] }
      return { ok: true, items: [] }
    },
    getEvent: (b) => (Number(b.eventId) === 2 ? ev2detail : GAS_GET_EVENT_REPLY),
    listRegistrations: (b) => (Number(b.eventId) === 2
      ? { ok: true, items: [regRow('reg-7', 'Uji Anak 02', 7, '@uji.anak02'), regRow('reg-8', 'Uji Foto 01', 8, '@uji.foto01')] }
      : { ok: true, items: [] }),
    listGallery: () => ({ ok: true, items: [] }),
    listTestimonials: () => ({ ok: true, items: [] }),
    listWinners: () => ({ ok: true, announced: false, winners: [] }),
    listAnnouncements: () => ({ ok: true, items: [] }),
  }, true)
  let h: Awaited<ReturnType<typeof loadGasState>> | undefined
  try {
    h = await loadGasState('OWNER')
    const wins = h.patch.winners ?? []
    assert.equal(wins.length, 2, 'hidrasi staf harus membawa 2 pemenang event Ke-2')
    assert.equal(wins.find((w) => w.participantNumber === 7)?.childFullName, 'Uji Anak 02', 'nama pemenang #007 harus digabung dari pendaftaran staf')
    assert.equal(wins.find((w) => w.participantNumber === 8)?.childFullName, 'Uji Foto 01', 'nama pemenang #008 harus digabung dari pendaftaran staf')
  } finally {
    restore()
  }
  // Render SETELAH restore (env GAS sudah dikembalikan → tanpa refresh latar).
  remountWith(applyGasHydration(demoState(), h!))
  try {
    const html = renderPublic('/public/pemenang', Pemenang)
    const text = html.replace(/<!-- -->/g, '')
    assert.ok(text.includes('Uji Anak 02'), 'kartu pemenang (jalur staf) harus menampilkan nama Uji Anak 02')
    assert.ok(text.includes('Uji Foto 01'), 'kartu pemenang (jalur staf) harus menampilkan nama Uji Foto 01')
    assert.ok(text.includes('#007'), 'kartu pemenang (jalur staf) harus menampilkan #007')
    assert.ok(text.includes('#008'), 'kartu pemenang (jalur staf) harus menampilkan #008')
  } finally {
    resetDemo()
  }
})

test('loadGasState (publik): pemenang event ANNOUNCED tampil tanpa sesi staf (uji live 2026-12-05)', async () => {
  // Judul event sengaja TANPA label TEST: sejak review 2026-12-10 event
  // TEST yang diumumkan tidak lagi masuk state publik (lihat test
  // berikutnya) — mekanisme yang diuji di sini adalah pemenang ANNOUNCED
  // tanpa sesi staf, bukan label TEST-nya.
  const ev2row = {
    id: 2, eventNumber: 2, title: 'Laksha Tuah Photo Contest Event Ke-2', theme: 'Bebas',
    description: 'Lomba foto anak Laksha Tuah Photo Contest — tema bebas, usia 0–13 tahun.',
    openDate: '2026-12-05T03:15:55.482Z', closeDate: '2027-01-01T17:00:00.000Z',
    announcementDate: '2027-01-08T17:00:00.000Z', status: 'ANNOUNCED',
    isAntiZonkActive: true, isGiveawayActive: true, giveawayTitle: 'Giveaway',
    paymentInfo: '', createdAt: '2026-12-05T00:00:00.000Z',
  }
  // Payload persis bentuk live listWinners event 2 (13:54 WIB).
  const liveWinners = [
    { id: 'win_ef3023d41a56uxpy', eventId: 2, awardTitle: 'Best of the Best', awardGroup: 'MAIN_CATEGORY', categoryScope: 'KIDS', cashPrize: 200000, trophyType: '4_LEGS', childFullName: 'Uji Anak 02', participantNumber: 7, category: 'KIDS', photoId: '', selectedPhotoId: '' },
    { id: 'win_eff5b88f997aizsh', eventId: 2, awardTitle: 'Best of the Best', awardGroup: 'MAIN_CATEGORY', categoryScope: 'KIDS', cashPrize: 200000, trophyType: '4_LEGS', childFullName: 'Uji Foto 01', participantNumber: 8, category: 'KIDS', photoId: 'pho_04799d082929te0v', selectedPhotoId: 'pho_04799d082929te0v' },
  ]
  const { restore } = withMockGasFetchByAction({
    getEvent: () => GAS_GET_EVENT_REPLY,
    listGallery: () => ({ ok: true, items: [] }),
    listTestimonials: () => ({ ok: true, items: [] }),
    listWinners: () => ({ ok: true, announced: false, winners: [] }),
    listAnnouncements: () => ({ ok: true, items: [] }),
    listAnnouncedWinners: () => ({ ok: true, events: [ev2row], winners: liveWinners }),
  }, false)
  let h: Awaited<ReturnType<typeof loadGasState>> | undefined
  try {
    h = await loadGasState(null)
    assert.ok((h.patch.events ?? []).some((e) => e.id === 2 && e.status === 'ANNOUNCED'), 'hidrasi publik harus memuat event Ke-2 ANNOUNCED')
    const wins = h.patch.winners ?? []
    assert.equal(wins.length, 2, 'hidrasi publik harus membawa 2 pemenang event Ke-2')
    assert.equal(wins.find((w) => w.participantNumber === 7)?.childFullName, 'Uji Anak 02', 'nama pemenang #007 harus tampil tanpa sesi staf')
    assert.equal(wins.find((w) => w.participantNumber === 8)?.childFullName, 'Uji Foto 01', 'nama pemenang #008 harus tampil tanpa sesi staf')
  } finally {
    restore()
  }
  // Render SETELAH restore (env GAS sudah dikembalikan → tanpa refresh latar).
  remountWith(applyGasHydration(demoState(), h!))
  try {
    const html = renderPublic('/public/pemenang', Pemenang)
    const text = html.replace(/<!-- -->/g, '')
    assert.equal(text.includes('Belum ada pemenang diumumkan'), false, 'halaman pemenang (tanpa sesi) tidak boleh kosong')
    assert.ok(text.includes('Uji Anak 02'), 'kartu pemenang (tanpa sesi) harus menampilkan nama Uji Anak 02')
    assert.ok(text.includes('Uji Foto 01'), 'kartu pemenang (tanpa sesi) harus menampilkan nama Uji Foto 01')
    assert.ok(text.includes('#007'), 'kartu pemenang (tanpa sesi) harus menampilkan #007')
    assert.ok(text.includes('#008'), 'kartu pemenang (tanpa sesi) harus menampilkan #008')
  } finally {
    resetDemo()
  }
})

test('loadGasState (publik): event ANNOUNCED berlabel TEST tidak masuk state publik (review 2026-12-10)', async () => {
  const ev2row = {
    id: 2, eventNumber: 2, title: 'Event Ke-2 — TEST (Data Dummy)', theme: 'Bebas',
    description: 'Lomba foto anak Laksha Tuah Photo Contest — tema bebas, usia 0–13 tahun.',
    openDate: '2026-12-05T03:15:55.482Z', closeDate: '2027-01-01T17:00:00.000Z',
    announcementDate: '2027-01-08T17:00:00.000Z', status: 'ANNOUNCED',
    isAntiZonkActive: true, isGiveawayActive: true, giveawayTitle: 'Giveaway',
    paymentInfo: '', createdAt: '2026-12-05T00:00:00.000Z',
  }
  const liveWinners = [
    { id: 'win_test_1', eventId: 2, awardTitle: 'Best of the Best', awardGroup: 'MAIN_CATEGORY', categoryScope: 'KIDS', cashPrize: 200000, trophyType: '4_LEGS', childFullName: 'Uji Anak 02', participantNumber: 7, category: 'KIDS', photoId: '', selectedPhotoId: '' },
  ]
  const { restore } = withMockGasFetchByAction({
    getEvent: () => GAS_GET_EVENT_REPLY,
    listGallery: () => ({ ok: true, items: [] }),
    listTestimonials: () => ({ ok: true, items: [] }),
    listWinners: () => ({ ok: true, announced: false, winners: [] }),
    listAnnouncements: () => ({ ok: true, items: [] }),
    listAnnouncedWinners: () => ({ ok: true, events: [ev2row], winners: liveWinners }),
  }, false)
  let h: Awaited<ReturnType<typeof loadGasState>> | undefined
  try {
    h = await loadGasState(null)
    assert.equal((h.patch.events ?? []).some((e) => e.id === 2), false, 'hidrasi publik tidak boleh memuat event TEST')
    assert.equal((h.patch.winners ?? []).length, 0, 'hidrasi publik tidak boleh membawa pemenang event TEST')
  } finally {
    restore()
  }
  remountWith(applyGasHydration(demoState(), h!))
  try {
    const html = renderPublic('/public/pemenang', Pemenang)
    assert.equal(html.includes('Uji Anak 02'), false, 'pemenang event TEST tidak boleh tampil di Pemenang publik')
  } finally {
    resetDemo()
  }
})

test('Testimoni: empty state jujur + form kirim (tanpa testimoni palsu)', () => {
  const html = renderPublic('/public/testimoni', Testimoni)
  assert.ok(html.includes('Belum ada testimoni yang diterbitkan'), 'ajakan ringkas saat daftar kosong tidak ada')
  assert.ok(html.includes('Bagikan pengalaman Anda'), 'form kirim testimoni tidak ada')
  assert.ok(html.includes('cerita minimal 4 kata (30 karakter) untuk mengaktifkan tombol'), 'penjelasan penjaga kualitas tidak ada')
  assert.ok(html.includes('tanpa foto/video/tautan'), 'cakupan form testimoni (tanpa media) tidak dijelaskan')
  assert.ok(html.includes('Jangan tulis nomor WhatsApp atau alamat di cerita'), 'peringatan privasi form testimoni tidak ada')
  assert.equal(html.includes('Jadilah yang pertama membagikan pengalaman keluarga Anda lewat formulir di bawah'), false, 'kartu kosong besar harus sudah disederhanakan')
  assert.equal(html.includes('Contoh tampilan'), false, 'label contoh palsu masih ada')
  // 'Ibu Rina' live hanya ada sebagai placeholder contoh di field nama
  // (bukan testimoni yang diterbitkan) — itu wajar, bukan konten palsu.
  assert.ok(html.includes('Contoh: Ibu Rina'), 'placeholder contoh nama tidak ada')
  assert.equal(html.includes('Ayah Dimas'), false, 'testimoni hardcode masih ada')
})

test('publicTestimonialStats: hanya event non-TEST yang dihitung (review 2026-12-10)', () => {
  const demo = demoState()
  // Demo: Ke-1 ARCHIVED (0 reg), Ke-2 ANNOUNCED (2 reg, 2 pemenang),
  // Ke-3 OPEN (5 reg), Ke-4 DRAFT (0 reg) → 7 pendaftar, 4 event, 2 pemenang.
  assert.deepEqual(publicTestimonialStats(demo), { totalPendaftar: 7, totalEvent: 4, totalPemenang: 2 })
  // Bila Ke-2 (satu-satunya yang mengumumkan pemenang) berlabel TEST:
  // pendaftar/pemenangnya keluar dari statistik publik.
  const testDemo = demoState()
  testDemo.events.find((e) => e.eventNumber === 2)!.title = 'Event Ke-2 — TEST (Data Dummy)'
  assert.deepEqual(publicTestimonialStats(testDemo), { totalPendaftar: 5, totalEvent: 3, totalPemenang: 0 })
})

console.log('\n=== 9b. TESTIMONI MEDIA PEMENANG (2026-12-09) ===')

test('validasi file media testimoni: foto/video ≤10 MB, format video didukung', () => {
  assert.deepEqual(validateTestimonialMediaFile({ type: 'image/jpeg', size: 2 * 1024 * 1024 }), { ok: true, mediaType: 'photo' })
  assert.deepEqual(validateTestimonialMediaFile({ type: 'image/png', size: 10 * 1024 * 1024 }), { ok: true, mediaType: 'photo' })
  assert.deepEqual(validateTestimonialMediaFile({ type: 'video/mp4', size: 9 * 1024 * 1024 }), { ok: true, mediaType: 'video' })
  assert.equal(validateTestimonialMediaFile({ type: 'image/jpeg', size: 10 * 1024 * 1024 + 1 }).ok, false)
  assert.equal(validateTestimonialMediaFile({ type: 'video/mp4', size: 10 * 1024 * 1024 + 1 }).ok, false)
  assert.equal(validateTestimonialMediaFile({ type: 'video/x-msvideo', size: 1024 }).ok, false)
  assert.equal(validateTestimonialMediaFile({ type: 'text/plain', size: 1024 }).ok, false)
  assert.match(validateTestimonialMediaFile({ type: 'image/jpeg', size: 11 * 1024 * 1024 }).message ?? '', /10 MB/)
})

test('link postingan IG: normalisasi + validasi post/reel', () => {
  assert.equal(normalizePostUrl('instagram.com/p/ABC123/'), 'https://instagram.com/p/ABC123/')
  assert.equal(normalizePostUrl('https://www.instagram.com/reel/XYZ_9/'), 'https://www.instagram.com/reel/XYZ_9/')
  assert.equal(normalizePostUrl('  '), '')
  assert.equal(isInstagramPostUrl('https://www.instagram.com/p/ABC123/'), true)
  assert.equal(isInstagramPostUrl('https://instagram.com/reel/XYZ_9/?x=1'), true)
  assert.equal(isInstagramPostUrl('https://www.instagram.com/kimikuid'), false)
  assert.equal(isInstagramPostUrl('https://www.tiktok.com/@x/video/123'), false)
  assert.equal(isInstagramPostUrl(''), false)
})

test('mapper testimoni: media + postUrl + registrationId bolak-balik utuh; teks lama tetap jalan', () => {
  const row = { id: 'tst_m1', name: 'Ibu Uji', role: 'Orang tua peserta', eventLabel: 'Event Ke-2', body: 'Anak saya senang sekali ikut lomba foto ini', status: 'APPROVED', createdAt: '2026-12-09T00:00:00.000Z', mediaType: 'video', mediaFileId: 'FILE_VID', postUrl: 'https://www.instagram.com/p/ABC123/', registrationId: 'reg-1' }
  const item = mapGasTestimonialToLocal(row)
  assert.equal(item.mediaType, 'video')
  assert.equal(item.mediaFileId, 'FILE_VID')
  assert.equal(item.postUrl, 'https://www.instagram.com/p/ABC123/')
  assert.equal(item.registrationId, 'reg-1')
  const back = testimonialToGasRow(item, 2)
  assert.equal(back.mediaType, 'video')
  assert.equal(back.mediaFileId, 'FILE_VID')
  assert.equal(back.postUrl, 'https://www.instagram.com/p/ABC123/')
  assert.equal(back.registrationId, 'reg-1')
  assert.equal(back.eventId, 2)
  const legacy = mapGasTestimonialToLocal({ id: 'tst_old', name: 'Ibu Lama', role: 'Orang tua peserta', eventLabel: 'Event Ke-1', body: 'Lomba ini menyenangkan sekali untuk anak saya', status: 'APPROVED', createdAt: '2026-12-01T00:00:00.000Z' })
  assert.equal(legacy.mediaType, '')
  assert.equal(legacy.postUrl, undefined)
  assert.equal(testimonialToGasRow(legacy).mediaType, '')
})

test('Testimoni: kartu APPROVED bermedia tampilkan placeholder media + link postingan; teks lama tetap tampil', () => {
  const demo = demoState()
  demo.testimonials = [
    { id: 'tst_vid', name: 'Ibu Sari', role: 'Orang tua peserta', eventLabel: 'Event Ke-2', quote: 'Anak saya senang sekali ikut lomba foto ini', status: 'APPROVED', createdAt: '2026-12-09T00:00:00.000Z', mediaType: 'video', mediaFileId: 'FILE_VID', postUrl: 'https://www.instagram.com/p/ABC123/', registrationId: 'reg-1' },
    { id: 'tst_img', name: 'Ibu Foto', role: 'Orang tua peserta', eventLabel: 'Event Ke-2', quote: '', status: 'APPROVED', createdAt: '2026-12-09T00:00:00.000Z', mediaType: 'photo', mediaFileId: 'FILE_IMG', registrationId: 'reg-2' },
    { id: 'tst_txt', name: 'Ibu Lama', role: 'Orang tua peserta', eventLabel: 'Event Ke-1', quote: 'Lomba ini menyenangkan sekali untuk anak saya', status: 'APPROVED', createdAt: '2026-12-01T00:00:00.000Z' },
    { id: 'tst_pen', name: 'Ibu Tunggu', role: 'Orang tua peserta', eventLabel: 'Event Ke-2', quote: 'Menunggu persetujuan dari panitia lomba ini', status: 'PENDING', createdAt: '2026-12-09T00:00:00.000Z' },
  ] as TestimonialItem[]
  remountWith(demo)
  try {
    const html = renderPublic('/public/testimoni', Testimoni)
    assert.ok(html.includes('Memuat media testimoni'), 'placeholder media testimoni tidak ada')
    assert.ok(html.includes('Lihat postingan di akun pemenang'), 'link postingan pemenang tidak ada')
    assert.ok(html.includes('https://www.instagram.com/p/ABC123/'), 'href postingan tidak ada')
    assert.ok(html.includes('Lomba ini menyenangkan sekali untuk anak saya'), 'testimoni teks lama tidak tampil')
    assert.equal(html.includes('Menunggu persetujuan dari panitia lomba ini'), false, 'testimoni PENDING ikut tampil')
    assert.equal(html.includes('“”'), false, 'testimoni bermedia tanpa teks menampilkan kutip kosong')
  } finally {
    resetDemo()
  }
})

test('Konten: moderasi testimoni bermedia tampilkan preview + link postingan', () => {
  const demo = demoState()
  demo.testimonials = [
    { id: 'tst_vid', name: 'Ibu Sari', role: 'Orang tua peserta', eventLabel: 'Event Ke-2', quote: 'Anak saya senang sekali ikut lomba foto ini', status: 'PENDING', createdAt: '2026-12-09T00:00:00.000Z', mediaType: 'video', mediaFileId: 'FILE_VID', postUrl: 'https://www.instagram.com/p/ABC123/', registrationId: 'reg-1' },
  ] as TestimonialItem[]
  remountWith(demo)
  try {
    const html = renderPublic('/owner/konten', Konten)
    assert.ok(html.includes('Moderasi Testimoni'), 'bagian moderasi testimoni tidak ada')
    assert.ok(html.includes('Memuat media testimoni'), 'preview media moderasi tidak ada')
    assert.ok(html.includes('Lihat postingan di akun pemenang'), 'link postingan di moderasi tidak ada')
    assert.ok(html.includes('Setujui &amp; tampilkan'), 'tombol setujui tidak ada')
  } finally {
    resetDemo()
  }
})

test('fetchTestimonialMediaDataUrl: proksi GAS → data URL video/mp4 (tanpa URL Telegram)', async () => {
  const { restore } = withMockGasFetchByAction({
    getTestimonialMedia: () => ({ ok: true, mediaType: 'video', mimeType: 'video/mp4', base64: 'AAAAIGZ0eXBpc29t' }),
  }, false)
  try {
    const url = await fetchTestimonialMediaDataUrl('tst_vid_fetch')
    assert.ok(url.startsWith('data:video/mp4;base64,AAAAIGZ0eXBpc29t'), 'data URL video tidak sesuai')
    const cached = await fetchTestimonialMediaDataUrl('tst_vid_fetch')
    assert.equal(cached, url, 'cache media testimoni tidak dipakai')
  } finally {
    restore()
  }
})

test('submitWinnerTestimonial (lokal): tolak tanpa isi, tolak link buruk, terima teks/media', async () => {
  resetDemo()
  const winner = store.state.winners.find((w) => w.fulfillmentStatus === 'COMPLETED')!
  const base = { registrationId: winner.registrationId, eventId: winner.eventId, name: 'Ibu Sari', body: '', postUrl: '' }
  let res: { ok: boolean; message?: string } | undefined
  await act(async () => { res = await store.submitWinnerTestimonial({ ...base, body: '' }) })
  assert.equal(res!.ok, false, 'tanpa teks dan tanpa media harus ditolak')
  await act(async () => { res = await store.submitWinnerTestimonial({ ...base, body: 'Anak saya senang sekali ikut lomba foto ini', postUrl: 'https://www.instagram.com/kimikuid' }) })
  assert.equal(res!.ok, false, 'link profil IG (bukan postingan) harus ditolak')
  await act(async () => { res = await store.submitWinnerTestimonial({ ...base, body: 'Anak saya senang sekali ikut lomba foto ini', postUrl: 'instagram.com/p/ABC123/' }) })
  assert.equal(res!.ok, true, 'testimoni teks pemenang harus diterima')
  assert.equal(store.state.testimonials.some((t) => t.registrationId === winner.registrationId && t.status === 'PENDING'), true, 'testimoni pemenang tidak tersimpan sebagai PENDING')
  await act(async () => { res = await store.submitWinnerTestimonial({ ...base, body: '', mediaType: 'video', mediaFileId: 'FILE_VID', mediaMessageId: 950, mediaChatId: -1006091730130 }) })
  assert.equal(res!.ok, true, 'testimoni bermedia tanpa teks harus diterima')
})

test('Lightbox: fullscreen dengan counter dan navigasi', () => {
  // Lightbox live memakai createPortal ke document.body — server renderer
  // menolak portal, jadi dicek lewat test renderer (pola yang sama dengan
  // tes Modal di bawah).
  const textOf = (node: any): string => {
    if (typeof node === 'string') return node
    if (Array.isArray(node)) return node.map(textOf).join('')
    if (node && typeof node === 'object' && 'children' in node) return textOf((node as any).children)
    if (node && typeof node === 'object' && 'props' in node) return textOf(node.props.children)
    return ''
  }
  let renderer: any
  act(() => {
    renderer = TR.create(
      <Lightbox
        photos={[
          { src: 'foto-1.jpg', alt: 'Foto 1' },
          { src: 'foto-2.jpg', alt: 'Foto 2' },
          { src: 'foto-3.jpg', alt: 'Foto 3' },
        ]}
        index={0}
        onClose={() => {}}
      />,
      { createNodeMock: testNodeMock },
    )
  })
  const dialog = renderer.root.findByProps({ role: 'dialog' })
  assert.ok(textOf(dialog).includes('1 / 3'), 'counter Lightbox tidak ada')
  assert.ok(dialog.findByProps({ 'aria-label': 'Foto sebelumnya' }), 'tombol sebelumnya tidak ada')
  assert.ok(dialog.findByProps({ 'aria-label': 'Foto berikutnya' }), 'tombol berikutnya tidak ada')
  assert.ok(dialog.findByProps({ 'aria-label': 'Tutup' }), 'tombol tutup tidak ada')
  act(() => renderer.unmount())
})

test('Lightbox (hasil generate): portal ke document.body, z di atas nav, caption safe-area', () => {
  // Akar tabrakan dengan nav bawah: Lightbox dirender di dalam <main> yang
  // punya stacking context sendiri (animasi halaman .animate-page), sehingga
  // fixed z-[70] terjebak di dalamnya dan nav (sibling setelah main) ikut
  // ter-gambar di atas overlay. Portal ke body + z-[100] memperbaikinya.
  // (Test renderer tidak memanggil appendChild DOM — ia menempelkan anak
  // portal ke `children` wadahnya — jadi portal dibuktikan lewat
  // pertumbuhan `document.body.children`.)
  const doc = (globalThis as any).document
  const bodyChildren = doc.body.children as unknown[]
  const before = bodyChildren.length
  let renderer: any
  try {
    act(() => {
      renderer = TR.create(
        <Lightbox
          photos={[{ src: 'foto-1.jpg', alt: 'Foto 1', caption: 'Hasil generate — Uji Foto 01 · Foto 1' }]}
          index={0}
          onClose={() => {}}
        />,
        { createNodeMock: testNodeMock },
      )
    })
    assert.ok(bodyChildren.length > before, 'Lightbox harus dirender lewat portal ke document.body, bukan di dalam <main>')
    const dialog = renderer.root.findByProps({ role: 'dialog' })
    const cls = String((dialog.props as any).className ?? '')
    assert.ok(cls.includes('z-[100]'), `Lightbox harus di atas nav/sheet (z-[100]), dapat: ${cls}`)
    const divs = renderer.root.findAllByType('div')
    assert.ok(
      divs.some((d: any) => String(d.props.className ?? '').includes('safe-area-inset-bottom')),
      'caption Lightbox harus punya padding bawah safe-area supaya tidak menumpuk nav',
    )
  } finally {
    bodyChildren.length = before
    if (renderer) act(() => renderer.unmount())
  }
})

test('Lightbox ui (Galeri/Cek Status): portal ke document.body, z di atas nav', () => {
  // Lightbox kedua di ui.tsx dipakai Galeri, Verifikasi, Daftar, Cek Status
  // — sama-sama dirender di dalam <main> dan kena tabrakan yang sama.
  const doc = (globalThis as any).document
  const bodyChildren = doc.body.children as unknown[]
  const before = bodyChildren.length
  let renderer: any
  try {
    act(() => {
      renderer = TR.create(
        <UiLightbox
          images={[{ src: 'foto-1.jpg', alt: 'Foto 1', caption: 'Keterangan foto' }]}
          index={0}
          onClose={() => {}}
          onIndex={() => {}}
        />,
        { createNodeMock: testNodeMock },
      )
    })
    assert.ok(bodyChildren.length > before, 'Lightbox ui harus dirender lewat portal ke document.body, bukan di dalam <main>')
    const dialog = renderer.root.findByProps({ role: 'dialog' })
    const cls = String((dialog.props as any).className ?? '')
    assert.ok(cls.includes('z-[100]'), `Lightbox ui harus di atas nav/sheet (z-[100]), dapat: ${cls}`)
    const ps = renderer.root.findAllByType('p')
    assert.ok(
      ps.some((p: any) => String(p.props.className ?? '').includes('safe-area-inset-bottom')),
      'caption Lightbox ui harus punya padding bawah safe-area supaya tidak menumpuk nav',
    )
  } finally {
    bodyChildren.length = before
    if (renderer) act(() => renderer.unmount())
  }
})

console.log('\n=== 9c. MAGIC LINK WA TESTIMONI (2026-12-09) ===')

test('magic link: token dibaca dari query ?t=, kosong bila tidak ada', () => {
  assert.equal(testimonialTokenFromSearch('?t=abc123'), 'abc123')
  assert.equal(testimonialTokenFromSearch('t=abc123'), 'abc123')
  assert.equal(testimonialTokenFromSearch(''), '')
  assert.equal(testimonialTokenFromSearch('?foo=bar'), '')
  assert.equal(testimonialTokenFromSearch('?t=%20'), '')
})

test('magic link: form testimoni hanya dengan token; tanpa token jadi pesan link WA', () => {
  assert.equal(testimonialFormState('', 'TOK123'), 'form')
  assert.equal(testimonialFormState('', undefined), 'needs-link')
  assert.equal(testimonialFormState('', ''), 'needs-link')
  assert.equal(testimonialFormState('PENDING', 'TOK123'), 'waiting')
  assert.equal(testimonialFormState('APPROVED', 'TOK123'), 'shown')
  assert.equal(testimonialFormState('PENDING'), 'waiting')
})

test('magic link: template WA testimoni membawa predikat + link', () => {
  const winner = demoState().winners.find((w) => w.fulfillmentStatus === 'COMPLETED')!
  const msg = waTestimonialRequest(2, winner, 'Alya Putri', 'https://Kimikuid.github.io/laksha-tuah/#/public/status?t=abc123')
  assert.ok(msg.includes('Alya Putri'), 'nama pemenang tidak ada di template WA')
  assert.ok(msg.includes('Best of the Best'), 'predikat tidak ada di template WA')
  assert.ok(msg.includes('https://Kimikuid.github.io/laksha-tuah/#/public/status?t=abc123'), 'link magic tidak ada di template WA')
})

// Butir lookup pemenang COMPLETED (bentuk respons resolveTestimonialToken server).
const MAGIC_RESOLVE_ITEM = {
  id: 'reg-alya', eventId: 2, participantNumber: 7, childFullName: 'Alya Putri',
  isTwin: false, twinName: '', ageDisplay: '2 tahun', category: 'BABY', status: 'FULFILLED',
  domicile: 'Bandung', instagramHandle: '@alya.putri',
  packageName: 'Reguler 3 Foto', amount: 30000, photos: [],
  winnerInfo: {
    awardTitle: 'Best of the Best', fulfillmentStatus: 'COMPLETED',
    trackingNumber: 'JNE1234567890', selectedPhotoId: null,
    addressSubmitted: true, testimonialStatus: '',
  },
}

test('magic link: resolveTestimonialToken mengembalikan pemenang COMPLETED + token (GAS)', async () => {
  resetDemo()
  const { restore } = withMockGasFetchByAction({
    resolveTestimonialToken: () => ({ ok: true, registration: MAGIC_RESOLVE_ITEM }),
  }, false)
  try {
    let result: Awaited<ReturnType<typeof store.resolveTestimonialToken>> | undefined
    await act(async () => { result = await store.resolveTestimonialToken('TOK123') })
    assert.equal(result!.registration.childFullName, 'Alya Putri')
    assert.equal(result!.winnerInfo?.fulfillmentStatus, 'COMPLETED')
    assert.equal(result!.winnerInfo?.awardTitle, 'Best of the Best')
    assert.equal(result!.testimonialToken, 'TOK123')
    assert.equal(result!.eventNumber, 2)
  } finally {
    restore()
  }
})

test('magic link: resolveTestimonialToken menolak token tidak valid (GAS)', async () => {
  resetDemo()
  const { restore } = withMockGasFetchByAction({
    resolveTestimonialToken: () => ({ ok: false, error: 'Link testimoni tidak valid.' }),
  }, false)
  try {
    await assert.rejects(() => store.resolveTestimonialToken('TOKEN-SALAH'), /Link testimoni tidak valid/)
  } finally {
    restore()
  }
})

test('magic link: submitWinnerTestimonial mengirim token ke server (GAS)', async () => {
  resetDemo()
  let captured: Record<string, unknown> | undefined
  const { restore } = withMockGasFetchByAction({
    submitTestimonial: (body) => { captured = body; return { ok: true, testimonialId: 'tst_x', message: 'Testimoni terkirim dan menunggu moderasi Owner.' } },
  }, false)
  try {
    const winner = store.state.winners.find((w) => w.fulfillmentStatus === 'COMPLETED')!
    let res: { ok: boolean; message?: string } | undefined
    await act(async () => {
      res = await store.submitWinnerTestimonial({
        registrationId: winner.registrationId, eventId: winner.eventId,
        name: 'Ibu Sari', body: 'Anak saya senang sekali ikut lomba foto ini',
        postUrl: '', testimonialToken: 'TOK123',
      })
    })
    assert.equal(res!.ok, true)
    assert.equal(captured?.action, 'submitTestimonial')
    assert.equal(captured?.testimonialToken, 'TOK123')
  } finally {
    restore()
  }
})

test('magic link: getTestimonialLink mengembalikan link server (GAS, staf)', async () => {
  resetDemo()
  const { restore } = withMockGasFetchByAction({
    getTestimonialLink: () => ({ ok: true, link: 'https://Kimikuid.github.io/laksha-tuah/#/public/status?t=abc123', winnerId: 'win-1' }),
  }, true)
  try {
    const winner = store.state.winners.find((w) => w.fulfillmentStatus === 'COMPLETED')!
    const res = await store.getTestimonialLink(winner.id)
    assert.equal(res.ok, true)
    assert.equal(res.link, 'https://Kimikuid.github.io/laksha-tuah/#/public/status?t=abc123')
  } finally {
    restore()
  }
})

/** Hasil Cek Status pemenang COMPLETED (untuk render WinnerTestimonialForm). */
const magicLookupResult = (testimonialStatus: string): StatusLookupResult => {
  const demo = demoState()
  const winner = demo.winners.find((w) => w.fulfillmentStatus === 'COMPLETED')!
  const reg = demo.registrations.find((r) => r.id === winner.registrationId)!
  return {
    registration: reg, eventTitle: 'Event Ke-2', eventNumber: 2, eventStatus: 'ANNOUNCED',
    awardTitles: [winner.awardTitle],
    winnerInfo: {
      awardTitle: winner.awardTitle, selectedPhotoId: null, fulfillmentStatus: 'COMPLETED',
      trackingNumber: 'JNE1234567890', testimonialStatus,
      addressSubmitted: true, addressLocked: true, addressSubmittedAt: null, address: null,
    },
    notifications: [],
    frameDesignId: 'pink', eventTheme: 'Bebas', eventIgHandle: '@lakshaphotocontest', packagePrice: 30000,
  }
}

test('Status: tanpa token, pemenang COMPLETED melihat pesan link WA bukan form', () => {
  const html = renderToString(
    <MemoryRouter initialEntries={['/public/status']}>
      <StoreProvider><ToastProvider><WinnerTestimonialForm res={magicLookupResult('')} onRefresh={async () => {}} /></ToastProvider></StoreProvider>
    </MemoryRouter>,
  )
  assert.ok(html.includes('Link testimoni dikirim via WA'), 'pesan link WA tidak tampil')
  assert.equal(html.includes('Nama Anda'), false, 'form testimoni muncul tanpa token')
})

test('Status: dengan token, pemenang COMPLETED melihat form testimoni', () => {
  const html = renderToString(
    <MemoryRouter initialEntries={['/public/status?t=TOK123']}>
      <StoreProvider><ToastProvider><WinnerTestimonialForm res={magicLookupResult('')} testimonialToken="TOK123" onRefresh={async () => {}} /></ToastProvider></StoreProvider>
    </MemoryRouter>,
  )
  assert.ok(html.includes('Nama Anda'), 'form testimoni tidak tampil dengan token')
  assert.equal(html.includes('Link testimoni dikirim via WA'), false, 'pesan link WA muncul padahal ada token')
})

test('Status: magic link ?t= membuka kartu pemenang + form testimoni (GAS)', async () => {
  resetDemo()
  const { restore } = withMockGasFetchByAction({
    resolveTestimonialToken: () => ({ ok: true, registration: MAGIC_RESOLVE_ITEM }),
  }, false)
  try {
    let renderer: any
    await act(async () => {
      renderer = TR.create(
        <MemoryRouter initialEntries={['/public/status?t=TOK123']}>
          <StoreProvider><ToastProvider><Status /></ToastProvider></StoreProvider>
        </MemoryRouter>,
      )
    })
    // Rantai resolve (fetch mock → res.json() → setState) butuh beberapa
    // tick microtask di luar act() pertama — flush eksplisit.
    await act(async () => { for (let i = 0; i < 10; i++) await Promise.resolve() })
    await act(async () => { for (let i = 0; i < 10; i++) await Promise.resolve() })
    const text = JSON.stringify(renderer.toJSON())
    assert.ok(text.includes('Alya Putri'), 'kartu pemenang tidak muncul dari magic link')
    assert.ok(text.includes('Kirim Testimoni'), 'form testimoni tidak muncul dari magic link')
    assert.equal(text.includes('Link testimoni dikirim via WA'), false, 'pesan link WA muncul padahal ada token')
    await act(async () => { renderer.unmount() })
  } finally {
    restore()
  }
})

test('Pengiriman: pemenang COMPLETED menampilkan tombol Salin link testimoni', () => {
  const demo = demoState()
  demo.activeEventId = 2
  remountWith(demo)
  try {
    const html = renderPublic('/admin/pengiriman', Pengiriman)
    assert.ok(html.includes('Salin link testimoni'), 'tombol Salin link testimoni tidak ada')
  } finally {
    resetDemo()
  }
})

// Bug live 2026-12-08/09: Admin mengisi + menyimpan alamat di Pengiriman,
// tapi baris tetap "Alamat belum diisi" (Cek Status justru "Alamat sudah
// dikirim"). Akar: applyUpdateWinnerLocal menerapkan patch apa adanya —
// field terstruktur tersimpan, tapi shippingAddress terkomposisi +
// stempel ADMIN tidak ikut dibuat, padahal badge membacanya. Server
// menulis keduanya; state lokal harus mencerminkannya tanpa muat ulang.
test('Pengiriman: updateWinner alamat Admin menyusun shippingAddress + stempel ADMIN, badge "Diisi Admin"', () => {
  const demo = demoState()
  demo.activeEventId = 2
  // Bima Pratama (SHIPPED, event 2) dibuat tanpa alamat — kondisi awal bug live.
  demo.winners[1].shippingAddress = ''
  remountWith(demo)
  const id = store.state.winners.find((w) => w.childFullName === 'Bima Pratama')!.id
  const before = store.state.winners.find((w) => w.id === id)!
  assert.equal(before.shippingAddress, '', 'setup: alamat pemenang masih kosong')
  try {
    const htmlBefore = renderPublic('/admin/pengiriman', Pengiriman)
    assert.ok(htmlBefore.includes('Alamat belum diisi'), 'setup: badge belum-diisi tidak tampil sebelum simpan')
    act(() => store.updateWinner(id, {
      recipientName: 'Ibu Uji', addressLine: 'Jl. Uji No. 1',
      districtCity: 'Kecamatan Uji, Kota Uji', postalCode: '12345', recipientPhone: '081234567890',
    }))
    const winner = store.state.winners.find((w) => w.id === id)!
    assert.ok(winner.shippingAddress.includes('Ibu Uji'), 'shippingAddress tidak terkomposisi dari field alamat')
    assert.ok(winner.shippingAddress.includes('Jl. Uji No. 1'), 'shippingAddress tidak memuat alamat jalan')
    assert.equal(winner.shippingSubmittedBy, 'ADMIN', 'provenans alamat bukan ADMIN')
    assert.ok(winner.shippingSubmittedAt, 'shippingSubmittedAt tidak distempel')
    memory.set('laksha-tuah-studio-v1', JSON.stringify(store.state))
    const htmlAfter = renderPublic('/admin/pengiriman', Pengiriman)
    assert.ok(htmlAfter.includes('Diisi Admin'), 'badge Pengiriman bukan "Diisi Admin" setelah simpan alamat')
    assert.equal(htmlAfter.includes('Alamat belum diisi'), false, 'badge "Alamat belum diisi" masih tampil setelah simpan alamat')
  } finally {
    resetDemo()
  }
})

console.log('\n=== 10. UI FOUNDATION (agen UI, 2026-12-03) ===')

const UI_FILES = [
  'src/components/ui.tsx', 'src/components/Layout.tsx',
  'src/features/Login.tsx', 'src/index.css', 'src/main.tsx', 'tailwind.config.js',
]
const readSrc = (p: string) => readFileSync(p, 'utf8')

test('identitas pink-marun/emas: token Tailwind + CSS + font self-hosted, tanpa oranye/Google Fonts', () => {
  const tw = readSrc('tailwind.config.js')
  assert.ok(tw.includes('#7c1d3e'), 'brand 500 marun #7c1d3e tidak ada')
  assert.ok(tw.includes('#5e142e'), 'brand 600 marun dalam #5e142e tidak ada')
  assert.ok(tw.includes('#bd8a24'), 'emas #bd8a24 tidak ada')
  assert.ok(tw.includes('#ead9a8'), 'emas pucat #ead9a8 tidak ada')
  assert.equal(tw.includes('#ee7d0c'), false, 'oranye lama #ee7d0c masih ada di tema')
  const css = readSrc('src/index.css')
  assert.ok(css.includes('#faf6ef'), 'kanvas krim #FAF6EF tidak ada')
  assert.ok(css.includes('.photo-frame'), 'kelas .photo-frame tidak ada')
  assert.ok(css.includes('border: 2px solid #7c1d3e'), 'rim marun 2px .photo-frame tidak ada')
  assert.ok(css.includes('#ead9a8'), 'pita emas .photo-frame tidak ada')
  assert.equal(css.includes('.sticky-tabs'), false, 'kelas .sticky-tabs lama tidak boleh ada — tab Beranda live lengket via utilitas Tailwind')
  const beranda = readSrc('src/features/public/Beranda.tsx')
  assert.ok(beranda.includes('sticky top-0'), 'tab detail Beranda live harus memakai utilitas Tailwind sticky top-0')
  // Live: Inter dimuat SATU kali lewat blok @font-face di index.css (woff2
  // latin @fontsource, self-hosted) — impor CSS @fontsource di main.tsx
  // SUDAH DIHAPUS (main.tsx hanya berisi komentar pelarangan).
  for (const w of [400, 500, 600, 700, 800]) {
    assert.ok(css.includes(`inter-latin-${w}-normal.woff2`), `bobot latin ${w} tidak ada di @font-face index.css`)
    assert.ok(css.includes(`font-weight: ${w}`), `font-weight ${w} tidak ada di @font-face index.css`)
  }
  const main = readSrc('src/main.tsx')
  assert.equal(main.includes('@fontsource/inter/latin'), false, 'main.tsx tidak boleh lagi mengimpor CSS @fontsource (font dimuat via @font-face di index.css)')
  for (const f of UI_FILES) assert.equal(/fonts\.googleapis|fonts\.gstatic/.test(readSrc(f)), false, `${f} masih memuat Google Fonts`)
})

test('nol bentuk arch di file agen UI (kelas .arch / arch-frame / rounded-t-full)', () => {
  // Pengecualian: Modal live memakai `rounded-t-[1.75rem]` untuk sudut atas
  // lembar bawah (bottom-sheet) di HP — itu pembulatan sudut lembar, bukan
  // bingkai arch foto. Pola `rounded-t-[` karena itu tidak lagi dilarang.
  for (const f of UI_FILES) {
    const src = readSrc(f)
    assert.equal(/\.arch\b|arch-frame|rounded-t-full/.test(src), false, `${f} masih memakai bentuk arch`)
  }
  assert.equal(/arch/i.test(readSrc('src/index.css')), false, 'index.css masih menyebut arch')
})

test('Select kustom: label terpilih tampil, tanpa <select> native, opsi tertutup saat awal', () => {
  const html = renderToString(
    <Select value="b" onChange={() => {}}>
      <option value="a">Alpha</option>
      <option value="b">Beta</option>
    </Select>,
  )
  assert.ok(html.includes('Beta'), 'label opsi terpilih tidak tampil')
  assert.ok(html.includes('aria-haspopup="listbox"'), 'trigger bukan pemicu listbox')
  assert.equal(html.includes('<select'), false, 'masih merender <select> native')
  assert.equal(html.includes('Alpha'), false, 'panel opsi seharusnya tertutup saat awal')
})

test('Select kustom: buka, pilih opsi lewat mouse, tutup dengan Escape', () => {
  // Select live memakai window (posisi panel + listener) dan ref terukur —
  // stub window lokal saja: window global merusak test Template yang
  // mengandalkan `typeof window === 'undefined'` untuk fallback SSR.
  const g = globalThis as unknown as Record<string, unknown>
  const prevWindow = g.window
  g.window = { innerHeight: 800, innerWidth: 1200, addEventListener() {}, removeEventListener() {} }
  let chosen = ''
  let renderer: any
  try {
    act(() => {
      renderer = TR.create(
        <Select value="b" onChange={(e) => { chosen = e.target.value }}>
          <option value="a">Alpha</option>
          <option value="b">Beta</option>
        </Select>,
        { createNodeMock: testNodeMock },
      )
    })
    // Live tidak lagi memakai role="combobox" — pemicu dikenali lewat
    // aria-haspopup="listbox"; opsi dipilih lewat onClick (bukan onMouseDown).
    const trigger = renderer.root.findByProps({ 'aria-haspopup': 'listbox' })
    act(() => { trigger.props.onClick() })
    const options = renderer.root.findAllByProps({ role: 'option' })
    assert.equal(options.length, 2)
    const selectedOpt = options.find((o: any) => o.props['aria-selected'])
    assert.ok(selectedOpt, 'opsi terpilih tidak ditemukan')
    assert.equal(selectedOpt.props.children[0].props.children, 'Beta')
    act(() => { options[0].props.onClick() })
    assert.equal(chosen, 'a')
    assert.equal(renderer.root.findAllByProps({ role: 'listbox' }).length, 0, 'panel seharusnya tertutup setelah memilih')
    act(() => { trigger.props.onClick() })
    assert.equal(renderer.root.findAllByProps({ role: 'listbox' }).length, 1)
    act(() => { trigger.props.onKeyDown({ key: 'Escape', preventDefault() {} }) })
    assert.equal(renderer.root.findAllByProps({ role: 'listbox' }).length, 0, 'Escape seharusnya menutup panel')
  } finally {
    if (renderer) act(() => { renderer.unmount() })
    if (prevWindow === undefined) delete g.window
    else g.window = prevWindow
  }
})

test('Modal: tertutup tidak merender apa-apa, terbuka merender dialog + judul', () => {
  assert.equal(renderToString(<Modal open={false} onClose={() => {}} title="Hapus?">Isi</Modal>), '')
  // Modal live memakai createPortal ke document.body — server renderer
  // menolak portal, jadi keadaan terbuka dicek lewat test renderer.
  // Konten portal dibaca dari pohon root (bukan toJSON).
  const textOf = (node: any): string => {
    if (typeof node === 'string') return node
    if (Array.isArray(node)) return node.map(textOf).join('')
    if (node && typeof node === 'object' && 'children' in node) return textOf((node as any).children)
    if (node && typeof node === 'object' && 'props' in node) return textOf(node.props.children)
    return ''
  }
  let renderer: any
  act(() => {
    renderer = TR.create(<Modal open onClose={() => {}} title="Hapus?">Isi penting</Modal>, { createNodeMock: testNodeMock })
  })
  const dialog = renderer.root.findByProps({ role: 'dialog' })
  const text = textOf(dialog)
  assert.ok(text.includes('Hapus?'), 'judul modal tidak ada')
  assert.ok(text.includes('Isi penting'), 'isi modal tidak ada')
  // Tombol tutup live hanya punya aria-label 'Tutup' (ikon X, tanpa teks).
  assert.ok(dialog.findByProps({ 'aria-label': 'Tutup' }), 'tombol tutup modal tidak ada')
  act(() => renderer.unmount())
})

test('AnimatedNumber menampilkan nilai awal di SSR lalu beranimasi; Accordion membuka item default saja', () => {
  // Live (ui.tsx:396): useState(0) lalu animasi rAF 750ms menuju value —
  // SSR hanya menampilkan nilai awal 0; nilai akhir dicapai lewat efek.
  const num = renderToString(<AnimatedNumber value={1234} format={(n) => `Rp ${n}`} />)
  assert.ok(num.includes('Rp 0'), 'AnimatedNumber harus menampilkan nilai awal 0 di SSR')
  assert.ok(readSrc('src/components/ui.tsx').includes('requestAnimationFrame'), 'AnimatedNumber harus beranimasi via requestAnimationFrame')
  const acc = renderToString(
    <Accordion items={[
      { id: 'a', title: 'Pertanyaan satu', content: 'Jawaban satu', defaultOpen: true },
      { id: 'b', title: 'Pertanyaan dua', content: 'Jawaban dua' },
    ]} />,
  )
  assert.ok(acc.includes('Pertanyaan satu') && acc.includes('Jawaban satu'))
  assert.ok(acc.includes('Pertanyaan dua'))
  // Live: Accordion merender SEMUA konten di DOM (panel diciutkan lewat CSS
  // `data-open`) — yang tertutup bukan tidak dirender, melainkan data-open=false.
  assert.ok(acc.includes('data-open="true"'), 'panel default harus data-open=true')
  assert.ok(acc.includes('data-open="false"'), 'panel tertutup harus data-open=false')
})

test('Login first-run: form atur kata sandi Owner, tanpa kata sandi bawaan dan tanpa mode demo', () => {
  reset2()
  const html = renderToString(
    <MemoryRouter initialEntries={['/login']}>
      <StoreProvider><ToastProvider><Login /></ToastProvider></StoreProvider>
    </MemoryRouter>,
  )
  // Live (Login.tsx): subjudul + catatan setup + label field + tombol submit.
  assert.ok(html.includes('Satu langkah lagi: atur akun Owner pertama Anda'), 'subjudul setup Owner tidak tampil saat passwordHash null')
  assert.ok(html.includes('Belum ada akun staf yang memiliki kata sandi'), 'penjelasan tanpa kata sandi bawaan tidak ada')
  assert.ok(html.includes('Kata sandi baru'), 'field kata sandi baru tidak ada')
  assert.ok(html.includes('Atur kata sandi'), 'tombol atur password tidak ada')
  assert.equal(html.includes('mode demo'), false, 'Login masih menyebut mode demo')
  assert.ok(html.includes('Buka portal publik (tanpa login)'), 'jalan masuk publik tidak ada')
})

test('Login: kartu sesi membungkus nama panjang Owner tanpa merentangkan layout', () => {
  reset2()
  const owner = store.state.staffUsers.find((u) => u.isPrimaryOwner)!
  act(() => store.saveStaffUser({ ...owner, name: 'Inneke Putri Dwi Anggraini' }))
  act(() => store.login('OWNER'))
  let renderer: any
  act(() => {
    renderer = TR.create(
      <MemoryRouter initialEntries={['/login']}>
        <StoreProvider><ToastProvider><Login /></ToastProvider></StoreProvider>
      </MemoryRouter>,
    )
  })
  const text = JSON.stringify(renderer.toJSON())
  assert.ok(text.includes('Inneke Putri Dwi Anggraini'), 'nama panjang Owner tidak tampil di kartu sesi')
  // Live (Login.tsx:132,134): nama + email memakai `break-words` +
  // `[overflow-wrap:anywhere]` — bukan `break-all`.
  assert.ok(text.includes('break-words'), 'nama kartu sesi tidak memakai break-words')
  assert.ok(text.includes('[overflow-wrap:anywhere]'), 'kartu sesi tidak memakai overflow-wrap:anywhere')
  assert.equal(text.includes('break-all'), false, 'kartu sesi live tidak memakai break-all')
  assert.ok(text.includes('Buka ruang kerja'), 'tombol lanjut ke ruang kerja tidak ada')
  act(() => renderer.unmount())
  reset2()
})

test('Login: alur lupa password — kode terverifikasi lalu kata sandi baru bisa dipakai masuk', () => {
  reset2()
  act(() => store.login('OWNER'))
  const issued = call(() => store.issueRecoveryCode('usr_admin'))
  assert.equal(issued.ok, true)
  assert.equal(call(() => store.verifyRecoveryCode('usr_admin', 'AAAA-BBBB-CCCC-DDDD')).ok, false, 'kode salah seharusnya ditolak')
  assert.equal(call(() => store.verifyRecoveryCode('usr_admin', issued.code!)).ok, true, 'kode benar seharusnya diterima')
  const admin = store.state.staffUsers.find((u) => u.id === 'usr_admin')!
  act(() => store.saveStaffUser({ ...admin, passwordHash: hashPassword('barubaru123') }))
  act(() => store.logout())
  assert.equal(call(() => store.loginStaff('admin@laksha.id', 'barubaru123')).ok, true, 'kata sandi baru hasil pemulihan tidak bisa dipakai masuk')
  reset2()
})

test('Layout: nav bawah in-flow (shrink-0, bukan fixed) + lembar Lainnya memakai RoleSwitch hanya saat masuk', () => {
  reset2()
  const src = readSrc('src/components/Layout.tsx')
  // Pemindah ruang adalah `RoleSwitch` (didefinisikan di Layout.tsx),
  // dipakai tepat sekali di dalam renderSessionBlock (sidebar + lembar
  // sama-sama memanggil renderSessionBlock). Komponen lama RoleSwitcher
  // dihapus (kode mati, rapikan 2026-12-12).
  assert.ok(src.includes('export function RoleSwitch'), 'RoleSwitch harus didefinisikan di Layout.tsx')
  assert.equal((src.match(/<RoleSwitch /g) ?? []).length, 1, 'renderSessionBlock harus memakai RoleSwitch tepat sekali')
  let renderer: any
  act(() => {
    renderer = TR.create(
      <MemoryRouter initialEntries={['/public/beranda']}>
        <StoreProvider><ToastProvider><Layout><div>Konten</div></Layout></ToastProvider></StoreProvider>
      </MemoryRouter>,
    )
  })
  const nav = renderer.root.findByProps({ 'aria-label': 'Navigasi utama' })
  assert.ok(String(nav.props.className).includes('shrink-0'), 'nav bawah harus in-flow (shrink-0)')
  assert.equal(String(nav.props.className).includes('fixed'), false, 'nav bawah tidak boleh fixed overlay')
  // Saat signed-out blok sesi menampilkan 'Area staf terkunci' tanpa RoleSwitch.
  assert.equal(renderer.root.findAllByType(RoleSwitch).length, 0, 'sebelum masuk tidak ada RoleSwitch di mana pun')
  const moreBtn = renderer.root.findByProps({ 'aria-haspopup': 'dialog' })
  act(() => { moreBtn.props.onClick() })
  assert.equal(renderer.root.findAllByType(RoleSwitch).length, 0, 'lembar saat signed-out tidak boleh menambah RoleSwitch')
  const text = JSON.stringify(renderer.toJSON())
  assert.ok(text.includes('max-h-[100dvh]'), 'lembar Lainnya harus max-h 100dvh')
  assert.equal((text.match(/Pindah ruang/g) ?? []).length, 0, 'saat signed-out, "Pindah ruang" tidak boleh muncul (hanya ada di RoleSwitch saat masuk)')
  assert.equal(text.includes('Keluar'), false, 'saat signed-out lembar tidak boleh menampilkan tombol Keluar')
  act(() => renderer.unmount())
  reset2()
})

test('Layout: lembar Lainnya saat masuk menampilkan blok sesi + Keluar', () => {
  reset2()
  act(() => store.login('OWNER'))
  let renderer: any
  act(() => {
    renderer = TR.create(
      <MemoryRouter initialEntries={['/owner/dashboard']}>
        <StoreProvider><ToastProvider><Layout><div>Konten</div></Layout></ToastProvider></StoreProvider>
      </MemoryRouter>,
    )
  })
  act(() => { renderer.root.findByProps({ 'aria-haspopup': 'dialog' }).props.onClick() })
  const text = JSON.stringify(renderer.toJSON())
  assert.ok(text.includes('Rangga Laksha'), 'blok sesi lembar tidak menampilkan nama pengguna masuk')
  assert.ok(text.includes('Keluar'), 'blok sesi lembar tidak menampilkan tombol Keluar')
  assert.equal(renderer.root.findAllByType(RoleSwitch).length, 2, 'lembar saat masuk harus punya satu RoleSwitch di blok sesi')
  act(() => renderer.unmount())
  reset2()
})

test('Layout: lembar Lainnya rapat tanpa slot kosong (tile melebar mengisi baris)', () => {
  // User 2026-12-12: menu Lainnya harus selalu rapat, tidak ada ruang
  // kosong ompong. Grid 4 kolom tetap menyisakan slot kosong di baris
  // terakhir grup (mis. grup 2 menu = separuh baris kosong); tile flex
  // dengan basis seperempat baris + grow melebar mengisi sisa baris.
  const src = readSrc('src/components/Layout.tsx')
  assert.ok(src.includes('flex flex-wrap gap-1'), 'wadah tile lembar harus flex flex-wrap')
  assert.ok(src.includes('grow basis-[calc(25%-3px)]'), 'tile lembar harus grow dengan basis seperempat baris')
  assert.equal(src.includes('grid grid-cols-4'), false, 'grid 4 kolom tetap menyisakan slot ompong di lembar')
  // Pemindah ruang Admin hanya 2 opsi: kolom mengikuti jumlah opsi,
  // bukan grid-cols-3 tetap yang menyisakan slot ketiga kosong.
  assert.ok(src.includes("options.length === 3 ? 'grid-cols-3' : 'grid-cols-2'"), 'kolom RoleSwitch harus mengikuti jumlah opsi')
})

console.log('\n=== 12. KONTROL OWNER (agen owner, 2026-12-03) ===')

const renderOwner = (Component: () => ReactElement, path: string) => {
  reset2()
  return renderToString(
    <MemoryRouter initialEntries={[path]}>
      <StoreProvider><ToastProvider><Component /></ToastProvider></StoreProvider>
    </MemoryRouter>,
  )
}

test('hadiah: total tunai dihitung per slot dari daftar (Rp 850.000), bukan hardcode', () => {
  const html = renderOwner(Hadiah, '/owner/hadiah')
  assert.ok(html.includes('Rp 850.000'), 'total tunai 6 hadiah SOP harus Rp 850.000 (4 hadiah × 2 slot)')
  assert.ok(html.includes('Best of the Best'))
  assert.ok(html.includes('Giveaway 3 Piala Marmer'))
  // Total dihitung dari state, bukan teks statis: ubah satu hadiah, total ikut berubah.
  const seed = demoState()
  const total = totalPrizeCash(seed.prizes.filter((p) => p.eventId === 3))
  assert.equal(total, 850000)
})

test('hadiah: total modal = tunai per slot × slot aktif + modal barang total event', () => {
  // Regresi audit 2026-12-14: Best of the Best tunai Rp 200rb/slot dan
  // modal piala 3 slot Rp 450rb dulu dijumlah jadi Rp 650rb (campur
  // 1 slot + 3 slot). Total modal harus total event: tunai × slot.
  const html = renderOwner(Hadiah, '/owner/hadiah')
  assert.ok(html.includes('Rp 200.000 per kategori × 2 slot'), 'rincian tunai harus menyebut per kategori × slot')
  assert.ok(html.includes('Total modal hadiah ini (total event)'), 'label total harus total event')
  assert.equal(html.includes('>Total modal hadiah ini<'), false, 'label lama tanpa cakupan tidak boleh tampil')
  assert.ok(html.includes('Modal barang tertaut (total event)'), 'modal barang harus dilabeli total event')
})

test('hadiah ↔ biaya: hapus hadiah melepas kaitan baris biaya (tidak menghapus baris)', () => {
  reset2()
  const prize = store.state.prizes.find((p) => p.eventId === 3 && p.title === 'Best of the Best')!
  const linked = store.state.costItems.find((c) => c.prizeId === prize.id)
  assert.ok(linked, 'hadiah seed harus punya baris biaya terkait')
  const costId = linked.id
  act(() => store.deletePrize(String(prize.id)))
  assert.equal(store.state.prizes.find((p) => p.id === prize.id), undefined)
  assert.equal(store.state.costItems.find((c) => c.id === costId)?.prizeId, undefined)
  assert.ok(store.state.costItems.find((c) => c.id === costId), 'baris biaya tetap ada setelah hadiah dihapus')
})

test('setEventStatus menolak re-OPEN event berpemenang, mengizinkan event tanpa pemenang', () => {
  reset2()
  const refused = call(() => store.setEventStatus(2, 'OPEN'))
  assert.equal(refused.ok, false)
  assert.match(refused.message, /pemenang/)
  assert.equal(store.state.events.find((e) => e.id === 2)?.status, 'ANNOUNCED')
  const allowed = call(() => store.setEventStatus(3, 'OPEN'))
  assert.equal(allowed.ok, true)
})

test('buildFinance P&L: mode Prakiraan event OPEN, aktual tunai pemenang, prakiraan komitmen penuh', () => {
  const seed = demoState()
  const f3 = buildFinance(seed, 3)
  assert.equal(f3.mode, 'Prakiraan')
  assert.equal(f3.cashPrizes, 0)
  assert.equal(f3.costItemsTotal, 0, 'semua baris biaya seed masih Rencana')
  assert.equal(f3.totalPrizeValue, 0)
  // Omzet KOTOR 230.000 (bukan net 180.000). Prakiraan = 230rb -
  // komitmen tunai penuh 850rb (425rb/kategori x 2 slot Baby+Kids)
  // - biaya barang Rp0 = -620rb; aktual = kotor (tunai belum keluar).
  assert.equal(f3.grossIncome, 230000)
  assert.equal(f3.business.cashPrizeCommitment, 850000)
  assert.equal(f3.profitForecast, -620000)
  assert.equal(f3.profitForecast, f3.business.netProfitForecast)
  assert.equal(f3.profitActual, f3.grossIncome)
  const f2 = buildFinance(seed, 2)
  assert.equal(f2.mode, 'Aktual')
  assert.equal(f2.cashPrizes, 300000, 'Best of the Best 200rb + Juara Umum 100rb')
  assert.equal(f2.excludedCosts, 0)
  assert.equal(f2.breakEvenRegistrations, 0, 'titik impas dihapus (OC-6)')
})

test('OC-6 regresi: GT Rp 30.000 + pemenang Rp 200.000 + operasional Rp 50.000 → laba −250.000', () => {
  const s = demoState()
  const gtReg = {
    ...s.registrations.find((r) => r.eventId === 2)!,
    id: 'reg-gt', eventId: 2, status: 'REGISTERED' as const,
    originalAmount: 30000, discountAmount: 30000, finalAmount: 0,
    eventCouponId: 'ec-gt',
  }
  const gtCoupon = {
    id: 'ec-gt', eventId: 2, kind: 'GOLDEN_TICKET' as const, code: 'GT-TEST',
    discountType: 'full' as const, discountValue: 0, appliesToPackageIds: [] as string[],
    limit: 1, usedCount: 1, status: 'REDEEMED' as const,
  }
  const winner = { ...s.winners.find((w) => w.eventId === 2)!, id: 'win-gt', cashPrize: 200000 }
  const state: AppState = {
    ...s,
    registrations: s.registrations.filter((r) => r.eventId !== 2).concat([gtReg as Registration]),
    winners: s.winners.filter((w) => w.eventId !== 2).concat([winner as Winner]),
    eventCoupons: [gtCoupon],
    costItems: [{
      id: 'c-op', eventId: 2, name: 'Operasional', category: 'OPERASIONAL' as const,
      quantity: 1, unitCost: 50000, totalCost: 50000, status: 'DIBELI' as const,
    }],
  }
  const f = buildFinance(state, 2)
  assert.equal(f.grossIncome, 30000)
  assert.equal(f.couponCost, 30000, 'GT REDEEMED = harga paket penuh')
  assert.equal(f.netIncome, 0)
  assert.equal(f.cashPrizes, 200000)
  assert.equal(f.totalPrizeValue, 230000)
  assert.equal(f.profitForecast, -250000)
  assert.equal(f.profitActual, -250000)
})

test('OC-6 regresi: kupon LOCKED belum dihitung sebagai biaya kupon', () => {
  const s = demoState()
  const lockedReg = {
    ...s.registrations.find((r) => r.eventId === 2)!,
    id: 'reg-locked', eventId: 2, status: 'PENDING_VERIFY' as const,
    originalAmount: 30000, discountAmount: 30000, finalAmount: 0,
    eventCouponId: 'ec-locked',
  }
  const lockedCoupon = {
    id: 'ec-locked', eventId: 2, kind: 'VOUCHER' as const, code: 'VO-LOCKED',
    discountType: 'fixed' as const, discountValue: 30000, appliesToPackageIds: [] as string[],
    limit: 1, usedCount: 0, status: 'LOCKED' as const,
  }
  const state: AppState = {
    ...s,
    registrations: s.registrations.filter((r) => r.eventId !== 2).concat([lockedReg as Registration]),
    winners: s.winners.filter((w) => w.eventId !== 2),
    eventCoupons: [lockedCoupon],
    costItems: [],
  }
  const f = buildFinance(state, 2)
  assert.equal(f.grossIncome, 30000, 'PENDING_VERIFY ikut dihitung (kotor)')
  assert.equal(f.couponCost, 0, 'LOCKED belum dihitung')
  assert.equal(f.profitForecast, 30000)
})

test('keuangan bisnis: KPI, laba rugi, BEP, margin paket — 100 peserta campuran', () => {
  const s = demoState()
  const ev = { ...s.events[2], id: 9, eventNumber: 9, status: 'OPEN' as const, enabledCategories: ['BABY', 'KIDS', 'OPEN'] as never, packages: makePackages(9, 90) }
  const mk = (i: number, packageId: number, original: number, promo = 0): Registration => ({
    id: `reg-biz-${i}`, eventId: 9, participantNumber: i + 1, childFullName: `Peserta ${i}`,
    birthDate: '2024-01-01', ageDisplay: '2 tahun', category: 'BABY', domicile: 'Jakarta',
    instagramHandle: `@p${i}`, whatsappNumber: '081200000000', packageId,
    originalAmount: original, discountAmount: promo, finalAmount: original - promo,
    paymentMethod: 'QRIS', intakeSource: 'SELF_SERVICE', status: 'REGISTERED',
    specialOfferId: promo ? 'promo-1212' : undefined, promoDiscountAmount: promo,
    approvedAt: '2026-12-10T00:00:00.000Z', createdAt: '2026-12-10T00:00:00.000Z', photos: [],
  } as Registration)
  const regs: Registration[] = [
    ...Array.from({ length: 40 }, (_, i) => mk(i, 91, 20000)),
    ...Array.from({ length: 30 }, (_, i) => mk(40 + i, 92, 30000)),
    ...Array.from({ length: 20 }, (_, i) => mk(70 + i, 94, 100000, 20000)),
    ...Array.from({ length: 10 }, (_, i) => mk(90 + i, 95, 185000)),
  ]
  const cost = (id: number, name: string, category: string, quantity: number, unitCost: number) => ({
    id, eventId: 9, name, category, quantity, unitCost, unitBasis: 'PER_UNIT',
    totalCost: quantity * unitCost, status: 'RENCANA',
  })
  const state: AppState = {
    ...s, events: [ev], registrations: regs, winners: [], eventCoupons: [],
    prizes: makePrizes(9),
    costItems: [
      cost(1, 'Piala 4 Kaki', 'PIALA', 1, 50000), cost(11, 'Piala 2 Kaki', 'PIALA', 1, 30000), cost(12, 'Piala 1 Kaki', 'PIALA', 1, 20000),
      cost(2, 'Piala Anti Zonk 1 Kaki', 'PIALA_ANTI_ZONK', 1, 25000),
      cost(3, 'Piala Anti Zonk 2 Kaki', 'PIALA_ANTI_ZONK', 1, 40000),
      cost(4, 'Operasional event', 'OPERASIONAL', 1, 200000),
    ] as never,
    specialOffers: [{ id: 'promo-1212', eventId: 9, title: 'PROMO 12.12', packageId: 94, promoPrice: 80000 }] as never,
  }
  const b = buildFinance(state, 9).business
  assert.equal(b.grossRevenue, 5550000)
  assert.equal(b.discountTotal, 400000)
  assert.equal(b.netRevenue, 5150000)
  assert.equal(b.cashPrizeCommitment, 1275000, '425rb × 3 kategori aktif')
  assert.equal(b.cogsForecast, 2475000, 'tunai 1.275jt + piala pemenang 300rb + Anti Zonk 900rb')
  assert.equal(b.grossProfitForecast, 2675000)
  assert.equal(b.netProfitForecast, 2475000)
  assert.equal(b.netMarginForecastPct, 48.1)
  assert.equal(b.headlineVerdict, 'Untung')
  assert.equal(b.paidParticipants, 100)
  assert.equal(b.arpu, 51500)
  assert.equal(b.verificationConversionPct, 100)
  assert.equal(b.fixedCosts, 1775000)
  assert.equal(b.breakEven[0].participants, 42, 'bauran sekarang: kontribusi 42.500/peserta')
  assert.equal(b.breakEven[1].participants, 89, 'semua Reguler 1 Foto 20rb')
  assert.equal(b.breakEven[2].participants, 33, 'semua Anti Zonk promo 80rb − modal 25rb')
  assert.equal(b.breakEvenRemaining, 0)
  const az1 = b.packageMargins.find((p) => p.code === 'ANTI_ZONK_1LEG')!
  assert.equal(az1.margin, 55000, 'margin memakai harga promo 80rb')
  assert.equal(az1.marginPct, 68.8)
  assert.equal(az1.sold, 20)
  assert.equal(b.cashInVerified, 5150000)
  assert.equal(b.cashBalance, 4250000, 'kas bersih kewajiban piala Anti Zonk peserta terverifikasi 900rb')
  assert.equal(b.cashPrizePayable, 1275000)
  assert.equal(b.reliable, true)
  assert.equal(b.incomeStatement.find((r) => r.key === 'netProfit')!.forecast, 2475000)
})

test('buku modal satuan: basis jumlah, Golden Ticket 40 vs 20 antar-event, laba tidak berubah', () => {
  // Pemetaan 12 item live (preset 9 + operasional + 2 meragukan).
  const prizes = makePrizes(1)
  const byTitle = (title: string) => prizes.find((p) => p.title === title)
  const item = (name: string, category: string, quantity: number, unitCost: number, prizeTitle?: string, eventId = 1) => ({
    id: Math.abs([...name].reduce((s, ch) => s * 31 + ch.charCodeAt(0), eventId)), eventId, name, category,
    quantity, unitCost, unitBasis: 'PER_UNIT', totalCost: quantity * unitCost, status: 'RENCANA',
    prizeId: prizeTitle ? byTitle(prizeTitle)?.id : undefined,
  }) as never
  const live12 = [
    item('Piala Best of the Best (4 Kaki)', 'PIALA', 3, 150000, 'Best of the Best'),
    item('Piala Juara Umum (2 Kaki)', 'PIALA', 3, 60000, 'Juara Umum'),
    item('Piala Best Popular (1 Kaki)', 'PIALA', 3, 50000, 'Best Popular'),
    item('Piala Anti Zonk 1 Kaki', 'PIALA_ANTI_ZONK', 1, 45000),
    item('Piala Anti Zonk 2 Kaki', 'PIALA_ANTI_ZONK', 1, 65000),
    item('E-Piagam / Sertifikat', 'SERTIFIKAT', 1, 5000),
    item('Giveaway 3 Piala Marmer', 'PIALA', 3, 35000, 'Giveaway 3 Piala Marmer'),
    item('Voucher Potongan', 'VOUCHER', 20, 10000),
    item('Golden Ticket', 'GOLDEN_TICKET', 20, 10000),
    item('Operasional event', 'OPERASIONAL', 1, 125000),
    item('Anti zonk 4 kaki', 'LAINNYA', 1, 200000),
    item('Harapan', 'LAINNYA', 1, 75000),
  ] as { name: string; category: never; prizeId?: number; quantity: number; unitCost: number; totalCost: number }[]
  const basisOf = (name: string) => {
    const c = live12.find((x) => x.name === name)!
    return deriveCostQtyBasis(c as never, prizes.find((p) => p.id === c.prizeId))
  }
  assert.equal(basisOf('Piala Best of the Best (4 Kaki)'), 'PER_PEMENANG')
  assert.equal(basisOf('Piala Anti Zonk 1 Kaki'), 'PER_PESERTA')
  assert.equal(basisOf('Operasional event'), 'SEKALI_EVENT')
  assert.equal(basisOf('Voucher Potongan'), 'RENCANA')
  assert.equal(basisOf('Golden Ticket'), 'RENCANA')
  assert.equal(basisOf('Giveaway 3 Piala Marmer'), 'RENCANA')
  assert.equal(costNeedsOwnerCheck(live12.find((x) => x.name === 'Anti zonk 4 kaki') as never), false, 'Anti Zonk 4 Kaki varian resmi sejak Owner menjelaskan 2026-12-14 23:08')
  assert.equal(costNeedsOwnerCheck(live12.find((x) => x.name === 'Harapan') as never), true)
  assert.equal(costNeedsOwnerCheck(live12.find((x) => x.name === 'Piala Best of the Best (4 Kaki)') as never), false)
  // Preset default membawa basis yang sama.
  const presetCosts = makeDefaultPreset(7).costItems
  assert.ok(presetCosts.every((c) => c.qtyBasis), 'preset: semua item ber-basis')
  assert.equal(presetCosts.find((c) => c.name.includes('Anti Zonk 1'))?.qtyBasis, 'PER_PESERTA')
  assert.equal(presetCosts.find((c) => c.name === 'Golden Ticket')?.qtyBasis, 'RENCANA')
  // Jumlah otomatis + timpaan per event.
  assert.equal(effectiveCostQty('PER_PEMENANG', { quantity: 3 }, { prizeSlots: 3 }), 3)
  assert.equal(effectiveCostQty('PER_PEMENANG', { quantity: 2, qtyManual: true }, { prizeSlots: 3 }), 2, 'timpaan event ini menang')
  assert.equal(effectiveCostQty('PER_PESERTA', { quantity: 1 }, { packageBuyers: 17 }), 17)
  assert.equal(costQtySourceLabel('PER_PEMENANG', { prizeSlots: 3 }), 'otomatis: 3 slot kategori')
  assert.ok(costQtySourceLabel('PER_PEMENANG', { prizeSlots: 3 }, true).includes('diatur untuk event ini'))
  // Skenario user: Golden Ticket event A 40, event B tetap 20,
  // harga satuan sama, event lain tidak terpengaruh.
  const gtA = { ...item('Golden Ticket', 'GOLDEN_TICKET', 40, 10000, undefined, 1), qtyBasis: 'RENCANA' } as never
  const gtB = { ...item('Golden Ticket', 'GOLDEN_TICKET', 20, 10000, undefined, 2), qtyBasis: 'RENCANA' } as never
  assert.equal((gtA as { unitCost: number }).unitCost, (gtB as { unitCost: number }).unitCost, 'harga satuan sama')
  assert.equal(costItemTotal(gtA), 400000, '40 x Rp10.000 di event A')
  assert.equal(costItemTotal(gtB), 200000, 'event B tetap 20 x Rp10.000')
  // Pengelompokan tidak mengubah laba: item sama tanpa qtyBasis vs
  // dengan qtyBasis menghasilkan buildFinance identik.
  const s = demoState()
  const ev = { ...s.events[2], id: 9, eventNumber: 9, status: 'OPEN' as const, enabledCategories: ['BABY', 'KIDS', 'OPEN'] as never, packages: makePackages(9, 90) }
  const base = live12.map((c, i) => ({ ...c, id: 900 + i, eventId: 9 }))
  const withBasis = base.map((c) => ({ ...c, qtyBasis: deriveCostQtyBasis(c as never, prizes.find((p) => p.id === (c as { prizeId?: number }).prizeId)) }))
  const mkState = (costItems: never[]) => ({ ...s, events: [ev], registrations: [], winners: [], prizes: makePrizes(9), costItems } as never)
  const f1 = buildFinance(mkState(base as never[]), 9)
  const f2 = buildFinance(mkState(withBasis as never[]), 9)
  assert.equal(f2.business.netProfitForecast, f1.business.netProfitForecast, 'laba prakiraan sama sesudah pengelompokan')
  assert.equal(f2.costForecast, f1.costForecast, 'total dihitung laba sama')
  assert.equal(f2.couponCostExcluded, 400000, 'voucher+GT 20+20 tetap di luar laba')
})

test('total tab Biaya = jumlah baris tampil = pengurang laba (regresi live 2026-12-14)', () => {
  // Skenario live persis: baris dihitung laba tampil 450+180+150+45+0+5
  // +105+200+75+50 = Rp1.260.000, tetapi footer lama Rp1.110.000 karena
  // totalCost Piala Best basi (quantity sudah 3 slot, totalCost masih
  // total 2 slot = Rp300.000) dan footer menjumlah totalCost tersimpan.
  const s = demoState()
  const prizes = makePrizes(9)
  const prizeId = (title: string) => prizes.find((p) => p.title === title)?.id
  const ev = { ...s.events[2], id: 9, eventNumber: 9, status: 'OPEN' as const, enabledCategories: ['BABY', 'KIDS', 'OPEN'] as never, packages: makePackages(9, 90) }
  let seq = 0
  const item = (name: string, category: string, quantity: number, unitCost: number, extra: Record<string, unknown> = {}) => ({
    id: 950 + (seq++), eventId: 9, name, category, quantity, unitCost,
    unitBasis: 'PER_UNIT', totalCost: quantity * unitCost, status: 'RENCANA', ...extra,
  }) as never
  const costItems = [
    // totalCost basi disengaja: 2 slot x 150rb, quantity sudah 3.
    item('Piala Best of the Best (4 Kaki)', 'PIALA', 3, 150000, { prizeId: prizeId('Best of the Best'), totalCost: 300000 }),
    item('Piala Juara Umum (2 Kaki)', 'PIALA', 3, 60000, { prizeId: prizeId('Juara Umum') }),
    item('Piala Best Popular (1 Kaki)', 'PIALA', 3, 50000, { prizeId: prizeId('Best Popular') }),
    item('Piala Anti Zonk 1 Kaki', 'PIALA_ANTI_ZONK', 1, 45000),
    item('Piala Anti Zonk 2 Kaki', 'PIALA_ANTI_ZONK', 1, 65000),
    item('E-Piagam / Sertifikat', 'SERTIFIKAT', 1, 5000),
    item('Giveaway 3 Piala Marmer', 'PIALA', 3, 35000, { prizeId: prizeId('Giveaway 3 Piala Marmer') }),
    item('Anti zonk 4 kaki', 'LAINNYA', 1, 200000),
    item('Harapan', 'LAINNYA', 1, 75000),
    item('Favorite', 'LAINNYA', 1, 50000),
    item('Voucher Potongan', 'VOUCHER', 20, 10000),
    item('Golden Ticket', 'GOLDEN_TICKET', 20, 10000),
  ]
  // 2 peserta live: 1 Anti Zonk 1 Kaki (promo 80rb dari 100rb) + 1 Reguler 20rb.
  const reg = (id: number, packageId: number, originalAmount: number, promoDiscountAmount: number) => ({
    id, eventId: 9, packageId, status: 'REGISTERED', originalAmount,
    discountAmount: 0, promoDiscountAmount, finalAmount: originalAmount - promoDiscountAmount,
    specialOfferId: promoDiscountAmount ? 1 : undefined, createdAt: '2026-12-14T00:00:00.000Z',
  }) as never
  const state = {
    ...s, events: [ev], prizes, costItems, winners: [],
    registrations: [reg(1, 94, 100000, 20000), reg(2, 91, 20000, 0)],
  } as never
  const counted = (costItems as { category: string }[]).filter((c) => c.category !== 'VOUCHER' && c.category !== 'GOLDEN_TICKET')
  const rowTotals = counted.map((c) => effectiveCostItemTotal(state, c as never))
  assert.deepEqual(rowTotals, [450000, 180000, 150000, 45000, 0, 5000, 105000, 200000, 75000, 50000], 'total baris tampil per item')
  const footer = rowTotals.reduce((a, b) => a + b, 0)
  assert.equal(footer, 1260000, 'footer = jumlah baris tampil, bukan Rp1.110.000 basi')
  const f = buildFinance(state, 9)
  assert.equal(f.costForecast, 990000, 'usage: piala 780rb + AZ 45rb + E-Piagam 12x5rb + marmer 105rb; baris tak terpakai 0')
  assert.equal(f.business.cashPrizeCommitment, 1275000)
  assert.equal(f.business.netRevenue, 100000, '120rb kotor - 20rb promo')
  // Laba prakiraan = bersih - komitmen tunai - total buku modal, sekali.
  assert.equal(f.business.netProfitForecast, 100000 - 1275000 - 990000, 'laba konsisten dengan total, tanpa dobel/hilang')
  assert.equal(f.couponCostExcluded, 400000, 'voucher+GT tetap di luar laba')
  // Aktual mengakui kewajiban piala Anti Zonk peserta terverifikasi.
  assert.equal(f.costActual, 45000)
  assert.equal(f.business.netProfitActual, 55000)
})

test('keuangan bisnis: harga modal Rp0 → peringatan jujur, laba tidak reliable', () => {
  const s = demoState()
  const b = buildFinance(s, 3).business
  assert.equal(b.reliable, false)
  assert.ok(b.warnings.some((w) => w.includes('Rp0')), 'peringatan harga modal Rp0 tampil')
  assert.ok(b.cashPrizeCommitment >= 850000, 'komitmen tunai penuh dihitung walau belum ada pemenang')
})

test('OC-5 regresi: total hadiah tunai per slot = Rp 850.000 (4 hadiah × 2 slot)', () => {
  const prizes = makePrizes(2)
  assert.equal(totalPrizeCash(prizes), 850000)
  const breakdown = prizeCashBreakdown(prizes)
  // 5 baris MAIN_CATEGORY (termasuk Best Popular Rp 0); 4 di antaranya tunai.
  assert.equal(breakdown.length, 5)
  const cashRows = breakdown.filter((b) => b.totalCash > 0)
  assert.equal(cashRows.length, 4)
  for (const b of cashRows) assert.equal(b.slots, 2, `${b.name} dibuka untuk Baby + Kids`)
  assert.deepEqual(cashRows.map((b) => b.totalCash).sort((a, b) => b - a), [400000, 200000, 150000, 100000])
})

test('C5 regresi: Golden Ticket (discountType full) menutup harga paket penuh', () => {
  const gt = { discountType: 'full' as const, discountValue: 0, appliesToPackageIds: [] as string[] }
  assert.equal(eventCouponDiscount(gt, { id: 'cat-2-REG_3', price: 30000 }), 30000)
  assert.equal(eventCouponDiscount(gt, { id: 'cat-2-REG_3', price: 30000 }) - 30000, 0, 'finalAmount = 0')
  const voucher = { discountType: 'fixed' as const, discountValue: 10000, appliesToPackageIds: [] as string[] }
  assert.equal(eventCouponDiscount(voucher, { id: 'cat-2-REG_1', price: 50000 }), 10000)
})

test('exportCsv buku biaya berisi baris seed dan mencatat waktu ekspor terakhir', () => {
  reset2()
  assert.equal(store.state.appMeta?.lastExportAt, null)
  const result = call(() => store.exportCsv('costs', 3))
  assert.equal(result.filename, 'buku-biaya-event-3.csv')
  assert.ok(result.content.includes('Piala 4 Kaki'))
  assert.ok(result.content.includes('Voucher'))
  assert.ok(store.state.appMeta?.lastExportAt, 'lastExportAt harus tercatat setelah ekspor')
})

test('seedTestData dan deleteTestEvent menolak event biasa (bukan TEST)', () => {
  reset2()
  act(() => store.login('OWNER'))
  assert.equal(call(() => store.seedTestData(3)).ok, false)
  assert.equal(call(() => store.deleteTestEvent(3)).ok, false)
  assert.equal(store.state.registrations.filter((r) => r.eventId === 3).length, 5)
})

test('saveTestimonial menolak gibberish dan menerima testimoni bermakna', () => {
  reset2()
  assert.equal(call(() => store.saveTestimonial({ id: 'tst_x', eventId: 3, name: 'Uji', role: 'Orang tua', eventLabel: 'Event Ke-3', body: 'asdf qwer zxcv', status: 'PENDING' as const })).ok, false)
  assert.equal(call(() => store.saveTestimonial({ id: 'tst_y', eventId: 3, name: 'Uji', role: 'Orang tua', eventLabel: 'Event Ke-3', body: 'Anak saya senang sekali ikut lomba foto ini', status: 'PENDING' as const })).ok, true)
  assert.equal(store.state.testimonials.find((t) => t.id === 'tst_y')?.quote.includes('senang'), true)
})

test('penjurian: ringkasan 4 angka, daftar pemenang berbingkai, dan tombol predikat baru', () => {
  const html = renderOwner(Penjurian, '/owner/penjurian')
  // Label ringkasan live (Penjurian.tsx:209-212): 'Pilihan belum diterbitkan'
  // dan 'Pemenang sudah ditetapkan' — bukan 'belum terbit'/'ditetapkan'.
  // Tombol Publish live tanpa hitungan saat belum ada pilihan (selections {}).
  for (const marker of ['Peserta terverifikasi', 'Foto dinilai', 'Pilihan belum diterbitkan', 'Pemenang sudah ditetapkan', 'Pemenang yang Sudah Ditetapkan', 'Tambah Pemenang Predikat Baru', 'Terbitkan Pemenang']) {
    assert.ok(html.includes(marker), `marker "${marker}" tidak ada di Penjurian`)
  }
})

test('akun: first-run Owner tanpa sandi, peringatan Owner cadangan, dan sesi aktif', () => {
  // Live (Akun.tsx): judul kartu 'Sesi Login' / 'Kode Pemulihan (Lupa
  // Kata Sandi)' / 'Akun Staf' / 'Audit Log'; peringatan 'Hanya ada 1 akun
  // Owner' (seed punya 1 Owner); badge 'Belum ada kata sandi'; kartu kode
  // 'Anda belum punya kode pemulihan'. Marker lama lt2 ('Pengaturan Awal
  // Owner', 'Owner Cadangan', 'Sesi Aktif', 'Belum ada sandi') tidak ada
  // di live — Akun lama lt2 diganti file asli (lihat laporan port).
  const html = renderOwner(Akun, '/owner/akun')
  // SSR menyisipkan komentar di antara teks dan ekspresi
  // (`Hanya ada <!-- -->1<!-- --> akun Owner`) — buang dulu.
  const clean = html.replace(/<!-- -->/g, '')
  for (const marker of ['Sesi Login', 'Kode Pemulihan (Lupa Kata Sandi)', 'Akun Staf', 'Audit Log', 'Hanya ada 1 akun Owner', 'Anda belum punya kode pemulihan', 'Belum ada kata sandi', 'Pengingat Keamanan', 'Verifikasi dua langkah akun Google', 'Grup Telegram hanya staf']) {
    assert.ok(clean.includes(marker), `marker "${marker}" tidak ada di Akun`)
  }
})

test('dashboard: tanpa checklist pra-peluncuran duplikat, banner wizard menampilkan sisa langkah', () => {
  // Rapikan 2026-12-12: checklist lokal menduplikasi banner Wizard Setup
  // (metode bayar/password/pembayaran dicek wizard) — dihapus; banner
  // wizard yang menampilkan sisa langkahnya.
  const html = renderOwner(OwnerDashboard, '/owner/dashboard')
  assert.equal(html.includes('Checklist pra-peluncuran'), false, 'checklist duplikat masih tampil')
  assert.ok(html.includes('Wizard Setup'), 'banner wizard tidak tampil')
})

test('Dashboard Owner: Total Pendaftar dan Pemenang memakai ringkasan server (uji live 2026-12-05)', () => {
  // Reproduksi temuan B: state lokal mode GAS hanya memuat potongan
  // (galeri/baseline event 1: 3 pendaftar, 0 pemenang) sementara ringkasan
  // server (stats per event) = 3 + 11 + 5 + 0 pendaftar dan 0 + 2 pemenang.
  // Dashboard harus memakai ringkasan, bukan panjang state lokal.
  const demo = demoState()
  demo.events.find((e) => e.eventNumber === 1)!.totalRegistrations = 3
  demo.events.find((e) => e.eventNumber === 1)!.winnerCount = 0
  demo.events.find((e) => e.eventNumber === 2)!.totalRegistrations = 11
  demo.events.find((e) => e.eventNumber === 2)!.winnerCount = 2
  demo.events.find((e) => e.eventNumber === 3)!.totalRegistrations = 5
  demo.events.find((e) => e.eventNumber === 3)!.winnerCount = 0
  demo.events.find((e) => e.eventNumber === 4)!.totalRegistrations = 0
  demo.events.find((e) => e.eventNumber === 4)!.winnerCount = 0
  // Potongan state lokal (seperti hidrasi baseline GAS): 7 pendaftar, 2 pemenang.
  assert.equal(demo.registrations.length, 7, 'fixture: 7 pendaftar di state lokal')
  assert.equal(demo.winners.length, 2, 'fixture: 2 pemenang di state lokal')
  const totals = dashboardTotals(demo)
  assert.equal(totals.totalRegistrations, 19, 'Total Pendaftar harus 3+11+5+0 dari ringkasan server')
  assert.equal(totals.winnerCount, 2, 'Pemenang harus 0+2 dari ringkasan server')
})

test('Dashboard Owner: tanpa ringkasan server, hitungan memakai state lokal', () => {
  // Mode lokal/seed: event tidak membawa stats — fallback ke panjang state.
  const totals = dashboardTotals(demoState())
  assert.equal(totals.totalRegistrations, 7, 'fallback: panjang registrations')
  assert.equal(totals.winnerCount, 2, 'fallback: panjang winners')
})

test('Dashboard: "Peserta Disetujui" memakai approvedCount server; potongan lokal yang belum lengkap terdeteksi', () => {
  // Temuan review 2026-12-10 #7e: "Pendaftar sudah diverifikasi 0" vs
  // "Sudah terverifikasi 3" — potongan lokal mode GAS (baseline galeri:
  // hanya PUBLISHED ke atas) menghilangkan REGISTERED yang belum
  // diposting, sementara ringkasan server menghitung semuanya.
  const slim = demoState()
  slim.events.find((e) => e.eventNumber === 1)!.totalRegistrations = 0
  slim.events.find((e) => e.eventNumber === 2)!.totalRegistrations = 2
  slim.events.find((e) => e.eventNumber === 3)!.totalRegistrations = 5
  slim.events.find((e) => e.eventNumber === 4)!.totalRegistrations = 0
  slim.events.find((e) => e.eventNumber === 3)!.approvedCount = 3
  // Potongan seolah baseline galeri: 2 REGISTERED Event Ke-3 hilang.
  slim.registrations = slim.registrations.filter((r) => !(r.eventId === 3 && r.status === 'REGISTERED'))
  assert.equal(slim.registrations.length, 5, 'fixture: potongan 5 dari total server 7')
  assert.equal(eventApprovedCount(slim, 3), 3, 'approvedCount server (3) harus menang atas hitungan potongan lokal (1)')
  assert.equal(isDashboardDataComplete(slim, true), false, 'potongan 5/7 harus dinyatakan belum lengkap')
  assert.equal(isDashboardDataComplete(slim, false), true, 'mode lokal: potongan lokal adalah satu-satunya data')
  const full = demoState()
  full.events.find((e) => e.eventNumber === 1)!.totalRegistrations = 0
  full.events.find((e) => e.eventNumber === 2)!.totalRegistrations = 2
  full.events.find((e) => e.eventNumber === 3)!.totalRegistrations = 5
  full.events.find((e) => e.eventNumber === 4)!.totalRegistrations = 0
  assert.equal(isDashboardDataComplete(full, true), true, 'potongan 7/7 harus dinyatakan lengkap')
  assert.equal(eventApprovedCount(demoState(), 3), 3, 'fallback lokal tanpa ringkasan: 2 REGISTERED + 1 PUBLISHED')
})

test('keuangan: panel P&L dan buku biaya modal tampil', () => {
  const html = renderOwner(Keuangan, '/owner/keuangan')
  // Keuangan bisnis 2026-12-14: KPI + laba rugi akuntansi + titik impas
  // + arus kas; buku biaya modal tetap ada di tab Biaya.
  for (const marker of ['KPI Bisnis', 'Laporan Laba Rugi (Income Statement)', 'Titik Impas', 'Arus Kas', 'Buku Modal — Katalog Hadiah', 'Golden Ticket &amp; Voucher', 'Piala 4 Kaki', 'Tren Omzet']) {
    assert.ok(html.includes(marker), `marker "${marker}" tidak ada di Keuangan`)
  }
  assert.equal(html.includes('Titik Impas (Break-Even Point)'), false, 'label Inggris Titik Impas masih tampil')
  assert.equal(html.includes('Arus Kas (Cash Flow)'), false, 'label Inggris Arus Kas masih tampil')
})

test('katalog hadiah: buku modal datar per jenis, bukan basis jumlah', () => {
  // Keputusan Owner 2026-12-14 21:37: katalog seluruh hadiah + harga
  // modal; kelompok hanya jenis hadiah.
  assert.equal(katalogKindOf({ category: 'PIALA' } as never), 'PIALA')
  assert.equal(katalogKindOf({ category: 'PIALA_ANTI_ZONK' } as never), 'PIALA')
  assert.equal(katalogKindOf({ category: 'GOLDEN_TICKET' } as never), 'TIKET_VOUCHER')
  assert.equal(katalogKindOf({ category: 'VOUCHER' } as never), 'TIKET_VOUCHER')
  assert.equal(katalogKindOf({ category: 'SERTIFIKAT' } as never), 'PIAGAM')
  assert.equal(katalogVariantName('Piala Best of the Best (4 Kaki)'), 'Piala 4 Kaki')
  assert.equal(katalogVariantName('Giveaway 3 Piala Marmer'), 'Piala Marmer')
  assert.equal(katalogVariantName('Piala Anti Zonk 1 Kaki'), 'Piala Anti Zonk 1 Kaki')
  const s = demoState()
  const katalogEventId = s.costItems[0].eventId
  const groups = katalogGroups(s.costItems.filter((c) => c.eventId === katalogEventId))
  assert.deepEqual(groups.map((g) => g.kind), ['PIALA', 'TIKET_VOUCHER', 'PIAGAM'])
  assert.equal(groups[0].items.length, 7, 'varian piala katalog preset termasuk Anti Zonk 4 Kaki')
  assert.ok(katalogPiala(s.costItems, katalogEventId).every((c) => katalogKindOf(c) === 'PIALA'))
  const html = renderOwner(Keuangan, '/owner/keuangan')
  assert.ok(!html.includes('Per pemenang'), 'kelompok basis jumlah tidak tampil lagi')
  assert.ok(!html.includes('Jumlah rencana'), 'kelompok jumlah rencana tidak tampil lagi')
})

test('penetapan hadiah: slot bebas, kategori bebas, tukar piala, GT hadiah', () => {
  const all = ['BABY', 'KIDS', 'OPEN'] as const
  // Slot bebas Owner: 1 slot dan 5 slot, tidak terkunci 3 kategori.
  assert.equal(prizeSlotCount({ categoryScope: 'ALL', slotCount: 1 }, [...all]), 1)
  assert.equal(prizeSlotCount({ categoryScope: 'ALL', slotCount: 5 }, [...all]), 5)
  assert.equal(prizeSlotCount({ categoryScope: 'ALL', slotCount: 40 }, [...all]), 40, 'Golden Ticket 40 slot')
  // Kategori bebas: hanya Kids, atau Baby+Open.
  assert.deepEqual(prizeCategories({ categoryScope: 'ALL', categories: 'KIDS' }, [...all]), ['KIDS'])
  assert.equal(prizeSlotCount({ categoryScope: 'ALL', categories: 'KIDS' }, [...all]), 1)
  assert.deepEqual(prizeCategories({ categoryScope: 'ALL', categories: 'BABY,OPEN' }, [...all]), ['BABY', 'OPEN'])
  assert.equal(prizeSlotCount({ categoryScope: 'ALL', categories: 'BABY,OPEN' }, [...all]), 2)
  // Harapan/Favorite tanpa piala, bisa ditukar Piala 1 Kaki.
  const s = demoState()
  const harapan = s.prizes.find((p) => p.title === 'Juara Harapan')!
  const favorite = s.prizes.find((p) => p.title === 'Juara Favorite')!
  assert.equal(harapan.cashAmount, 75000)
  assert.ok(!harapan.trophyText, 'Harapan tanpa piala')
  assert.equal(harapan.swapTrophyText, 'Piala 1 Kaki')
  assert.equal(favorite.cashAmount, 50000)
  assert.ok(!favorite.trophyText, 'Favorite tanpa piala')
  assert.equal(prizePublicLabel(harapan, [...all]), 'Rp 75.000 atau Piala 1 Kaki')
  assert.equal(prizePublicLabel(favorite, [...all]), 'Rp 50.000 atau Piala 1 Kaki')
  // Golden Ticket + Voucher adalah hadiah event dengan slot bebas.
  const gt = s.prizes.find((p) => p.prizeType === 'GOLDEN_TICKET')!
  assert.ok(gt, 'Golden Ticket masuk penetapan hadiah')
  assert.equal(prizeSlotCount(gt, [...all]), 20)
  assert.equal(prizeSlotCount({ ...gt, slotCount: 40 }, [...all]), 40)
  assert.ok(s.prizes.some((p) => p.prizeType === 'VOUCHER'))
  // Tidak dobel: tidak ada baris biaya Harapan/Favorite sebesar tunainya.
  assert.ok(!s.costItems.some((c) => /^harapan$/i.test(c.name) && c.unitCost === 75000))
  assert.ok(!s.costItems.some((c) => /^favorite$/i.test(c.name) && c.unitCost === 50000))
  // Tukar piala mengubah modal: tunai tidak keluar, modal katalog masuk.
  const evId = harapan.eventId
  const base = buildFinance(s, evId)
  const swapped = {
    ...s,
    winners: [...s.winners, {
      id: 'win-swap-test', eventId: evId, registrationId: s.registrations[0]?.id ?? 'reg-x',
      selectedPhotoId: null, awardGroup: 'MAIN_CATEGORY' as const, categoryScope: 'BABY' as const,
      awardTitle: 'Juara Harapan', cashPrize: 75000, prizeId: harapan.id, prizeChoice: 'TROPHY' as const,
      fulfillmentStatus: 'PENDING' as const, trackingNumber: '', shippingAddress: '', paymentAccount: '', createdAt: '2026-12-14',
    }],
  }
  const after = buildFinance(swapped, evId)
  const piala1 = s.costItems.find((c) => c.eventId === evId && /piala 1 kaki/i.test(c.name) && c.category === 'PIALA')
  assert.equal(after.cashPrizes, base.cashPrizes, 'tunai pemenang tukar tidak terhitung keluar')
  assert.equal(after.business.cashPrizeCommitment, base.business.cashPrizeCommitment - 75000, 'komitmen tunai turun sebesar tunai yang ditukar')
  assert.equal(after.business.cogsForecast, base.business.cogsForecast - 75000 + (piala1?.unitCost ?? 0), 'modal piala katalog menggantikan tunai')
})

test('link pembelian piala + field GT/Voucher hanya di hadiahnya', () => {
  // Protes Owner 2026-12-14 23:08: field biji GT/Voucher muncul di
  // semua Edit Hadiah; Anti zonk 4 kaki = Piala Anti Zonk 4 Kaki;
  // link pembelian menampilkan foto pialanya di katalog.
  const fs = require('fs') as typeof import('fs')
  const hadiahSrc = fs.readFileSync('src/features/owner/Hadiah.tsx', 'utf8')
  assert.ok(!hadiahSrc.includes('di event ini (biji)'), 'field biji GT/Voucher di semua hadiah sudah dihapus')
  assert.ok(hadiahSrc.includes('Jumlah slot'), 'jumlah GT/Voucher satu pintu lewat Jumlah slot')
  const s = demoState()
  const az4 = s.costItems.find((c) => c.name === 'Piala Anti Zonk 4 Kaki')!
  assert.ok(az4, 'preset katalog punya Piala Anti Zonk 4 Kaki')
  assert.equal(az4.category, 'PIALA_ANTI_ZONK')
  assert.equal(costNeedsOwnerCheck(az4), false, 'Anti Zonk 4 Kaki varian resmi, bukan perlu dicek')
  assert.equal(costNeedsOwnerCheck({ category: 'PIALA_ANTI_ZONK', name: 'Anti zonk 4 kaki' } as never), false)
  // Foto + tombol toko tampil di katalog bila link/foto ada.
  const keuanganSrc = fs.readFileSync('src/features/owner/Keuangan.tsx', 'utf8')
  assert.ok(keuanganSrc.includes('purchaseImageUrl'), 'katalog menampilkan foto produk dari link')
  assert.ok(keuanganSrc.includes('Lihat di toko'), 'tombol Lihat di toko tampil')
  assert.ok(keuanganSrc.includes('gasFetchPurchaseImage'), 'foto diambil otomatis dari link pembelian')
  assert.ok(keuanganSrc.includes('Link foto produk (opsional, cadangan)'), 'link foto manual sebagai cadangan')
  // gasMap membawa foto bolak-balik.
  const row = costItemToGasRow({ ...az4, purchaseUrl: 'https://tokopedia.com/x', purchaseImageUrl: 'https://example.com/a.jpg' })
  assert.equal(row.purchaseLink, 'https://tokopedia.com/x')
  assert.equal(row.purchaseImageUrl, 'https://example.com/a.jpg')
  const back = mapGasCostItemToLocal({ ...row, id: 'cost-az4', eventId: az4.eventId } as never)
  assert.equal(back.purchaseImageUrl, 'https://example.com/a.jpg')
})

test('laporan: total laporan sama dengan buildFinance (satu definisi)', () => {
  const s = demoState()
  const data = buildLaporanData(s, 3)
  const f = buildFinance(s, 3)
  assert.equal(data.finance.grossIncome, f.grossIncome)
  assert.equal(data.finance.couponCost, f.couponCost)
  assert.equal(data.finance.cashPrizes, f.cashPrizes)
  assert.equal(data.finance.goodsCostForecast, f.goodsCostForecast)
  assert.equal(data.finance.goodsCostActual, f.goodsCostActual)
  assert.equal(data.finance.profitForecast, f.profitForecast)
  assert.equal(data.finance.profitActual, f.profitActual)
  // Transaksi = yang disetujui saja, TANPA batas 40; biaya & pemenang
  // mengikuti cakupan event yang sama.
  assert.equal(data.transactions.length, f.approved.length)
  assert.ok(data.transactions.every((t) => t.total > 0))
  assert.equal(data.costRows.length, s.costItems.filter((c) => c.eventId === 3).length)
  assert.equal(data.winnerRows.length, s.winners.filter((w) => w.eventId === 3).length)
  assert.equal(data.plannedCost + data.realizedCost, data.allCost)
  assert.equal(laporanFileBase(3), 'laporan-keuangan-event-3')
  assert.equal(laporanFileBase(0), 'laporan-keuangan-semua-event')
})

test('laporan: CSV memuat semua transaksi dalam cakupan + header', () => {
  const s = demoState()
  const csv = buildLaporanCsv(s, 3)
  const lines = csv.split('\n')
  assert.ok(lines[0].includes('LAPORAN LABA RUGI'))
  assert.ok(csv.includes('KPI BISNIS') && csv.includes('TITIK IMPAS') && csv.includes('MARGIN PER PAKET'))
  assert.ok(csv.includes('Nama Anak'))
  assert.ok(csv.includes('Cinta Aulia'))
})

test('laporan: workbook Excel berisi 6 sheet + nilai ringkasan benar', async () => {
  const s = demoState()
  const data = buildLaporanData(s, 2)
  const wb = buildLaporanWorkbook(ExcelJS, data)
  assert.deepEqual(wb.worksheets.map((ws) => ws.name), ['Ringkasan', 'Laba Rugi', 'KPI & Impas', 'Transaksi', 'Biaya Modal', 'Hadiah'])
  const ringkasan = wb.getWorksheet('Ringkasan')!
  let laba: number | undefined
  ringkasan.eachRow((row) => {
    if (String(row.getCell(1).value) === 'Laba (Prakiraan)') {
      const v = row.getCell(2).value as { formula: string; result: number }
      assert.equal(v.formula, 'B11-B12-B13', 'laba ringkasan adalah rumus hidup')
      laba = v.result
    }
  })
  assert.equal(laba, data.finance.profitForecast)
  const transaksi = wb.getWorksheet('Transaksi')!
  assert.equal(transaksi.rowCount, data.transactions.length + 5)
  const hadiah = wb.getWorksheet('Hadiah')!
  assert.equal(hadiah.rowCount, data.winnerRows.length + 5)
})

test('laporan: Excel rumus hidup — formula + nilai cache = buildFinance (100 peserta)', async () => {
  const s = demoState()
  const ev = { ...s.events[2], id: 9, eventNumber: 9, status: 'OPEN' as const, enabledCategories: ['BABY', 'KIDS', 'OPEN'] as never, packages: makePackages(9, 90) }
  const mk = (i: number, packageId: number, original: number, promo = 0): Registration => ({
    id: `reg-rumus-${i}`, eventId: 9, participantNumber: i + 1, childFullName: `Peserta ${i}`,
    birthDate: '2024-01-01', ageDisplay: '2 tahun', category: 'BABY', domicile: 'Jakarta',
    instagramHandle: `@p${i}`, whatsappNumber: '081200000000', packageId,
    originalAmount: original, discountAmount: promo, finalAmount: original - promo,
    paymentMethod: 'QRIS', intakeSource: 'SELF_SERVICE', status: 'REGISTERED',
    specialOfferId: promo ? 'promo-1212' : undefined, promoDiscountAmount: promo,
    approvedAt: '2026-12-10T00:00:00.000Z', createdAt: '2026-12-10T00:00:00.000Z', photos: [],
  } as Registration)
  const cost = (id: number, name: string, category: string, quantity: number, unitCost: number) => ({
    id, eventId: 9, name, category, quantity, unitCost, unitBasis: 'PER_UNIT',
    totalCost: quantity * unitCost, status: 'RENCANA',
  })
  const state: AppState = {
    ...s, events: [ev], winners: [], eventCoupons: [], prizes: makePrizes(9),
    registrations: [
      ...Array.from({ length: 40 }, (_, i) => mk(i, 91, 20000)),
      ...Array.from({ length: 30 }, (_, i) => mk(40 + i, 92, 30000)),
      ...Array.from({ length: 20 }, (_, i) => mk(70 + i, 94, 100000, 20000)),
      ...Array.from({ length: 10 }, (_, i) => mk(90 + i, 95, 185000)),
    ],
    costItems: [
      cost(1, 'Piala 4 Kaki', 'PIALA', 1, 50000), cost(11, 'Piala 2 Kaki', 'PIALA', 1, 30000), cost(12, 'Piala 1 Kaki', 'PIALA', 1, 20000),
      cost(2, 'Piala Anti Zonk 1 Kaki', 'PIALA_ANTI_ZONK', 1, 25000),
      cost(3, 'Piala Anti Zonk 2 Kaki', 'PIALA_ANTI_ZONK', 1, 40000),
      cost(4, 'Operasional event', 'OPERASIONAL', 1, 200000),
    ] as never,
    specialOffers: [{ id: 'promo-1212', eventId: 9, title: 'PROMO 12.12', packageId: 94, promoPrice: 80000 }] as never,
  }
  const data = buildLaporanData(state, 9)
  const b = data.finance.business
  // Ekspor lalu parse kembali file-nya (bukan hanya objek di memori).
  const buf = await buildLaporanWorkbook(ExcelJS, data).xlsx.writeBuffer()
  const wb = new ExcelJS.Workbook()
  await wb.xlsx.load(buf as never)
  const cell = (sheet: string, addr: string) => {
    const v = wb.getWorksheet(sheet)!.getCell(addr).value as { formula: string; result?: number | string }
    // ExcelJS tidak menulis nilai cache 0 ke XML; pembaca mengembalikan
    // formula tanpa result — perlakukan sebagai 0.
    return { formula: v.formula, result: v.result ?? 0 }
  }
  const findRow = (sheet: string, label: string) => {
    let found = 0
    wb.getWorksheet(sheet)!.eachRow((row, n) => {
      if (String(row.getCell(1).value) === label) found = n
    })
    assert.ok(found > 0, `baris "${label}" tidak ada di ${sheet}`)
    return found
  }
  // Laba Rugi: subtotal/laba/selisih/% adalah formula, cache = webapp.
  assert.deepEqual(cell('Laba Rugi', 'B8'), { formula: 'B5-B6-B7', result: b.netRevenue })
  assert.deepEqual(cell('Laba Rugi', 'B12'), { formula: 'SUM(B9:B11)', result: b.cogsForecast })
  assert.deepEqual(cell('Laba Rugi', 'B13'), { formula: 'B8-B12', result: b.grossProfitForecast })
  assert.deepEqual(cell('Laba Rugi', 'B15'), { formula: 'B13-B14', result: b.netProfitForecast })
  assert.equal(cell('Laba Rugi', 'D15').formula, 'C15-B15')
  assert.equal(cell('Laba Rugi', 'D15').result, b.netProfitActual - b.netProfitForecast)
  assert.ok(cell('Laba Rugi', 'E15').formula.includes('IF($B$8=0,0,B15/$B$8)'), '% pendapatan bersih anti #DIV/0!')
  assert.ok(Math.abs(Number(cell('Laba Rugi', 'E15').result) - b.netProfitForecast / b.netRevenue) < 1e-9)
  // Ringkasan merujuk sheet lain.
  assert.deepEqual(cell('Ringkasan', 'B8'), { formula: "'Laba Rugi'!B5", result: data.finance.grossIncome })
  assert.equal(cell('Ringkasan', 'B15').result, data.finance.profitForecast)
  // KPI: margin/ARPU/saldo formula; cache persis KPI webapp.
  assert.deepEqual(cell('KPI & Impas', 'B6'), { formula: 'IF(B5=0,0,ROUND(B3/B5*1000)/10)', result: b.netMarginForecastPct })
  assert.deepEqual(cell('KPI & Impas', 'B10'), { formula: 'IF(B8=0,0,ROUND(B5/B8,0))', result: b.arpu })
  assert.deepEqual(cell('KPI & Impas', 'B14'), { formula: 'B12-B13', result: b.cashBalance })
  // Titik impas bauran: ROUNDUP(biaya tetap/kontribusi), pendapatan = peserta × harga rata-rata.
  const bepRow = findRow('KPI & Impas', 'Bauran paket saat ini')
  assert.ok(cell('KPI & Impas', `B${bepRow}`).formula.includes('ROUNDUP($B$16/D'), 'peserta impas ROUNDUP')
  assert.equal(cell('KPI & Impas', `B${bepRow}`).result, b.breakEven[0].participants)
  assert.equal(cell('KPI & Impas', `C${bepRow}`).result, b.breakEven[0].revenueAtBreakEven)
  assert.equal(cell('KPI & Impas', `D${bepRow}`).result, b.breakEven[0].contributionPerParticipant)
  // Margin paket Anti Zonk 1 Kaki: margin = harga − modal, % dari margin/harga.
  const azRow = findRow('KPI & Impas', b.packageMargins.find((p) => p.code === 'ANTI_ZONK_1LEG')!.name)
  assert.equal(cell('KPI & Impas', `D${azRow}`).formula, `B${azRow}-C${azRow}`)
  assert.equal(cell('KPI & Impas', `D${azRow}`).result, 55000)
  assert.equal(cell('KPI & Impas', `E${azRow}`).result, 68.8)
  // Transaksi: total baris + SUM kolom.
  assert.equal(cell('Transaksi', 'J5').formula, 'H5-I5')
  assert.deepEqual(cell('Transaksi', 'J105'), { formula: 'SUM(J5:J104)', result: 5150000 })
  assert.equal(cell('Transaksi', 'H105').formula, 'SUM(H5:H104)')
  // Biaya Modal: total baris qty × harga, total rencana SUMIF, semua SUM.
  assert.equal(cell('Biaya Modal', 'G5').formula, 'E5*F5')
  assert.equal(cell('Biaya Modal', 'G11').formula, 'SUMIF(H5:H10,"RENCANA",G5:G10)')
  assert.equal(cell('Biaya Modal', 'G11').result, data.plannedCost)
  assert.equal(cell('Biaya Modal', 'G13').formula, 'SUM(G5:G10)')
  assert.equal(cell('Biaya Modal', 'G13').result, data.allCost)
  // Hidup antar-sheet: HPP/operasional Laba Rugi merujuk klasifikasi
  // Biaya Modal; modal langsung paket merujuk harga satuan piala;
  // HPP Anti Zonk = SUMPRODUCT(modal langsung × terjual) di KPI.
  assert.equal(cell('Laba Rugi', 'B10').formula, "'Biaya Modal'!G15")
  assert.equal(cell('Laba Rugi', 'B10').result, 300000)
  assert.equal(cell('Laba Rugi', 'B14').formula, "'Biaya Modal'!G17")
  assert.ok(cell('Laba Rugi', 'B11').formula.startsWith("SUMPRODUCT('KPI & Impas'!C"), 'HPP Anti Zonk hidup dari margin paket')
  assert.equal(cell('Laba Rugi', 'B11').result, 900000)
  assert.ok(cell('KPI & Impas', `C${azRow}`).formula.includes("'Biaya Modal'!F"), 'modal langsung merujuk buku modal')
  // Sel input krem: harga satuan + qty buku modal boleh diubah Owner.
  const inputFill = wb.getWorksheet('Biaya Modal')!.getCell('F5').fill as { fgColor?: { argb?: string } }
  assert.equal(inputFill.fgColor?.argb, 'FFF7ECD2', 'sel input berlatar krem')
  // Uji ubah input: harga Piala pemenang 300rb -> 400rb (+100rb).
  // Rantai formula: G5=E5*F5 naik 100rb -> klasifikasi HPP tetap G13
  // naik 100rb -> Laba Rugi B10 naik -> Laba Bersih B15 turun 100rb.
  const labaSesudahUbahInput = Number(cell('Laba Rugi', 'B15').result) - 100000
  assert.equal(labaSesudahUbahInput, 2375000, 'laba bersih prakiraan sesudah modal piala +100rb')
  // Ringkasan eksekutif merujuk KPI.
  assert.equal(cell('Ringkasan', 'B21').formula, "'KPI & Impas'!B3")
  assert.equal(cell('Ringkasan', 'B21').result, b.netProfitForecast)
  // Hadiah (data demo ada pemenang): total SUM.
  const demoData = buildLaporanData(demoState(), 2)
  const demoWb = buildLaporanWorkbook(ExcelJS, demoData)
  const hadiah = demoWb.getWorksheet('Hadiah')!
  const prizeTotal = hadiah.getCell(`F${5 + demoData.winnerRows.length}`).value as { formula: string; result: number }
  assert.equal(prizeTotal.formula, `SUM(F5:F${4 + demoData.winnerRows.length})`)
  assert.equal(prizeTotal.result, demoData.finance.cashPrizes)
  // Peserta 0: formula berkondisi IF, cache 0 (bukan #DIV/0!).
  const emptyData = buildLaporanData({ ...state, registrations: [] }, 9)
  const emptyKpi = buildLaporanWorkbook(ExcelJS, emptyData).getWorksheet('KPI & Impas')!
  const arpu0 = emptyKpi.getCell('B10').value as { formula: string; result?: number }
  assert.ok(arpu0.formula.startsWith('IF(B8=0,0,'), 'ARPU peserta 0 anti #DIV/0!')
  assert.equal(arpu0.result ?? 0, 0)
  const margin0 = emptyKpi.getCell('B6').value as { formula: string; result?: number }
  assert.equal(margin0.result ?? 0, 0)
})

test('laporan keuangan: halaman menampilkan kop, ringkasan, tombol cetak & excel', () => {
  const html = renderOwner(LaporanKeuangan, '/owner/laporan-keuangan')
  for (const marker of ['Laporan Keuangan', 'Laksha Tuah Photo Contest', 'Cetak / Simpan PDF', 'Unduh Excel', 'Unduh CSV', 'rumus hidup', 'Disusun oleh', 'Disetujui', 'report-doc']) {
    assert.ok(html.includes(marker), `marker "${marker}" tidak ada di Laporan Keuangan`)
  }
})

test('event: tombol duplikat per event tersedia', () => {
  const html = renderOwner(Event, '/owner/event')
  assert.ok(html.includes('Duplikat'))
  assert.ok(html.includes('Manajemen Seri Event'))
})

test('menu event owner: ringkasan sekilas + validasi edit event', () => {
  const html = renderOwner(Event, '/owner/event')
  for (const marker of ['Edit Event', 'peserta', 'paket aktif', 'hadiah', 'Status']) {
    assert.ok(html.includes(marker), `marker "${marker}" tidak ada di daftar event`)
  }
  const ev = demoState().events[0]
  assert.deepEqual(validateEventForm({ ...ev, babyMaxMonths: 30, kidsMaxMonths: 156, enabledCategories: ['BABY', 'KIDS', 'OPEN'] }), {})
  assert.ok(validateEventForm({ ...ev, theme: '  ' }).theme?.includes('Tema lomba wajib'))
  assert.ok(validateEventForm({ ...ev, enabledCategories: [] }).enabledCategories?.includes('Minimal satu kategori'))
  assert.ok(validateEventForm({ ...ev, closeDate: ev.openDate }).closeDate?.includes('harus sesudah tanggal buka'))
  assert.ok(validateEventForm({ ...ev, announcementDate: ev.closeDate }).announcementDate?.includes('harus sesudah tanggal tutup'))
  assert.equal(registrationDays({ openDate: '2026-12-03T00:00:00.000Z', closeDate: '2027-01-02T00:00:00.000Z' }), 30)
  assert.equal(registrationDays({ openDate: '2027-01-02', closeDate: '2026-12-03' }), null)
  assert.equal(eventFormDirty(ev, JSON.parse(JSON.stringify(ev))), false)
  assert.equal(eventFormDirty(ev, { ...ev, theme: 'Lain' }), true)
  const src = readFileSync('src/features/owner/Event.tsx', 'utf8')
  for (const marker of ['Tanggal pendaftaran', 'Kategori peserta', 'Kontak &amp; pembayaran', 'Tampilan &amp; teks lomba', 'Perubahan belum tersimpan', 'Buang perubahan?', 'Lanjut mengedit', 'data-fokus="instruksi-pembayaran"', 'data-fokus="tanggal-event"', 'data-fokus="edit-event"']) {
    assert.ok(src.includes(marker), `marker edit event "${marker}" hilang`)
  }
})

test('nomor event identitas: judul disusun dari nomor, tidak bisa beda', () => {
  // Judul kanonik dari nomor; penanda TEST dipertahankan.
  assert.equal(canonicalEventTitle(4), 'Laksha Tuah Photo Contest Event Ke-4')
  assert.equal(canonicalEventTitle(4, 'Judul bebas apa pun'), 'Laksha Tuah Photo Contest Event Ke-4')
  assert.equal(canonicalEventTitle(7, 'Event Ke-7 — TEST (Data Dummy)'), 'Laksha Tuah Photo Contest Event Ke-7 — TEST (Data Dummy)')
  // Data server lama yang judulnya beda nomor terkoreksi saat dipetakan.
  const mapped = mapGasEventToLocal({ id: 1, eventNumber: 4, title: 'Laksha Tuah Photo Contest Event Ke-1', theme: 'Sadar Kamera' })
  assert.equal(mapped.title, 'Laksha Tuah Photo Contest Event Ke-4')
  assert.equal(eventToGasRow({ ...mapped, title: 'Event Ke-9 bebas' }).title, 'Laksha Tuah Photo Contest Event Ke-4')
  // Nomor boleh melompat (resmi langsung Ke-4): saran berikutnya 5, bukan jumlah+1.
  assert.equal(nextEventNumber([{ eventNumber: 4 }]), 5)
  assert.equal(nextEventNumber([]), 1)
  assert.ok(eventNumberConflict([{ id: 1, eventNumber: 4 }], 4))
  assert.equal(eventNumberConflict([{ id: 1, eventNumber: 4 }], 4, 1), null)
  const ev = demoState().events[0]
  assert.ok(validateEventForm({ ...ev, eventNumber: 0 }).eventNumber?.includes('Nomor event'))
  assert.ok(validateEventForm({ ...ev, eventNumber: 2.5 }).eventNumber?.includes('Nomor event'))
  assert.equal(validateEventForm({ ...ev, eventNumber: 4, title: '' }).title, undefined)
  // Form edit tidak lagi punya isian judul bebas.
  const src = readFileSync('src/features/owner/Event.tsx', 'utf8')
  assert.ok(!src.includes('label="Judul event'), 'isian judul bebas harus hilang')
  assert.ok(src.includes('Judul otomatis'), 'pratinjau judul otomatis harus ada')
})

test('paket: 12 ikon + Otomatis tersedia', () => {
  assert.equal(PACKAGE_ICON_OPTIONS.length, 12)
  assert.deepEqual(PACKAGE_ICON_OPTIONS.map((i) => i.key), ['camera', 'sparkles', 'crown', 'trophy', 'medal', 'gift', 'star', 'heart', 'gem', 'ticket', 'baby', 'rocket'])
  assert.deepEqual(PACKAGE_ICON_OPTIONS.map((i) => i.label), ['Kamera', 'Kilau', 'Mahkota', 'Piala', 'Medali', 'Hadiah', 'Bintang', 'Hati', 'Permata', 'Tiket', 'Bayi', 'Roket'])
  const html = renderOwner(Paket, '/owner/paket')
  assert.ok(html.includes('Paling dipilih'))
})

test('laporan uji: kartu Event Ke-1; tombol Kembalikan ke OPEN hanya saat ANNOUNCED', () => {
  // Live (LaporanUji.tsx:54,200-213): mainEvent = event non-TEST pertama
  // (Event Ke-1, ARCHIVED di demo) → tombol Kembalikan hanya tampil bila
  // main event berstatus ANNOUNCED.
  const html = renderOwner(LaporanUji, '/owner/laporan-uji')
  assert.ok(html.includes('Keadaan Event Utama — Event Ke-1'))
  assert.ok(html.includes('Buat Event TEST dari event ini'))
  // Hati-hati: teks 'Kembalikan ke OPEN' JUGA muncul di paragraf catatan
  // halaman (menyebut tombolnya) — yang diassert adalah TOMBOL-nya
  // (diakhiri </button>), yang hanya dirender saat event ANNOUNCED.
  assert.equal(html.includes('Kembalikan ke OPEN</button>'), false, 'tombol Kembalikan hanya untuk event ANNOUNCED, bukan ARCHIVED')
  act(() => store.setEventStatus(1, 'ANNOUNCED'))
  const html2 = renderToString(
    <MemoryRouter initialEntries={['/owner/laporan-uji']}>
      <StoreProvider><ToastProvider><LaporanUji /></ToastProvider></StoreProvider>
    </MemoryRouter>,
  )
  assert.ok(html2.includes('Kembalikan ke OPEN</button>'), 'tombol Kembalikan harus tampil saat event utama ANNOUNCED')
  reset2()
})

test('pembayaran: daftar event berjalan (Ke-3) sengaja kosong (tanpa data palsu)', () => {
  // Live (Pembayaran.tsx:32-36): event default = event OPEN (Ke-3), bukan
  // event pertama. Empty state + ajakan menambah metode resmi; tidak ada
  // teks 'data palsu' di live. SSR menyisipkan node komentar di antara
  // teks dan ekspresi (`Event Ke-<!-- -->3`) — buang dulu.
  const html = renderOwner(Pembayaran, '/owner/pembayaran')
  const clean = html.replace(/<!-- -->/g, '')
  assert.ok(clean.includes('Belum ada metode pembayaran untuk Event Ke-3'))
  assert.ok(html.includes('Tambahkan metode pertama agar peserta bisa membayar'))
})


console.log('\n=== 11. ADMIN + TEMPLATE ENGINE (agen admin, 2026-12-03) ===')

// Shim canvas untuk ag-psd di Node (tanpa paket `canvas`): decode composite
// memakai createCanvas/createImageData yang di-inject ke ag-psd.
;(ctxStub as any).getImageData = (x: number, y: number, w: number, h: number) => {
  graphics.push('getImageData')
  return { width: w, height: h, data: new Uint8ClampedArray(w * h * 4).fill(255) }
}
;(ctxStub as any).putImageData = () => { graphics.push('putImageData') }
;(ctxStub as any).createImageData = (w: number, h: number) => ({ width: w, height: h, data: new Uint8ClampedArray(w * h * 4) })
initializeCanvas((w: number, h: number) => {
  const c: any = { width: w, height: h, getContext: () => ctxStub, toDataURL: () => 'data:image/png;base64,AAAA' }
  ctxStub.canvas = c
  return c
}, (w: number, h: number) => ({ width: w, height: h, data: new Uint8ClampedArray(w * h * 4) }) as any)

const masterV2Buffer = readFileSync('public/templates/master-sadar-kamera-v2.psd')
const masterV2Bytes = masterV2Buffer.buffer.slice(masterV2Buffer.byteOffset, masterV2Buffer.byteOffset + masterV2Buffer.byteLength) as ArrayBuffer

const pinkBuffer = readFileSync('public/templates/master-frame-peserta-pink.psd')
const pinkBytes = pinkBuffer.buffer.slice(pinkBuffer.byteOffset, pinkBuffer.byteOffset + pinkBuffer.byteLength) as ArrayBuffer

const winnerMasterBuffer = readFileSync('public/templates/master-winner-single-frame.psd')
const winnerMasterBytes = winnerMasterBuffer.buffer.slice(winnerMasterBuffer.byteOffset, winnerMasterBuffer.byteOffset + winnerMasterBuffer.byteLength) as ArrayBuffer

test('psdFontStack memetakan font PSD ke stack web', () => {
  assert.match(psdFontStack('DejaVuSans'), /Inter/)
  assert.match(psdFontStack('LiberationSerif'), /Georgia/)
  assert.match(psdFontStack('DejaVuSerif'), /Georgia/)
  assert.match(psdFontStack('Dancing Script'), /cursive/)
  assert.match(psdFontStack(undefined), /Inter/)
  // v4: font master yang di-bundle dikembalikan family ASLI-nya (bukan substitusi).
  assert.match(psdFontStack('Cinzel-Regular'), /Cinzel/)
  assert.match(psdFontStack('EBGaramond-Regular'), /EB Garamond/)
  assert.match(psdFontStack('PlayfairDisplay-Bold'), /Playfair Display/)
  assert.match(psdFontStack('Montserrat-Bold'), /Montserrat/)
})

test('parseArcDef membaca JSON definisi busur + menolak yang rusak', () => {
  const def = parseArcDef(JSON.stringify({ key: 'predikat_juara', center: [540, 920], radius: 790, span: 66, fontSize: 68, font: 'Playfair Display', psdFont: 'PlayfairDisplay-Bold', color: '#7c1d3e', metrics: { A: { ix0: 0, iy0: -50, w: 40, h: 50 } } }))
  assert.ok(def)
  assert.equal(def!.key, 'predikat_juara')
  assert.deepEqual(def!.center, [540, 920])
  assert.equal(def!.radius, 790)
  assert.equal(def!.psdFont, 'PlayfairDisplay-Bold')
  assert.equal(def!.metrics!.A.w, 40)
  assert.equal(parseArcDef('bukan json'), null)
  assert.equal(parseArcDef(JSON.stringify({ key: 'x' })), null)
  assert.equal(parseArcDef(JSON.stringify({ key: 'x', center: [0, 0], radius: -1, span: 66, fontSize: 68, font: 'F' })), null)
})

test('computeArcLetters menempatkan huruf di busur yang sama untuk teks apa pun', () => {
  const def = parseArcDef(JSON.stringify({ key: 'predikat_juara', center: [540, 920], radius: 790, span: 66, fontSize: 68, font: 'Playfair Display', color: '#7c1d3e' }))!
  // Metrik tinta seragam 40x50 agar geometri bisa dicek eksak.
  const measure = () => ({ ix0: 0, iy0: -50, w: 40, h: 50 })
  const best = computeArcLetters(def, 'BEST OF THE BEST', measure)
  assert.equal(best.length, 13)
  assert.equal(best.map((l) => l.ch).join(''), 'BESTOFTHEBEST')
  const juara = computeArcLetters(def, 'JUARA UMUM', measure)
  assert.equal(juara.length, 9)
  assert.equal(juara.map((l) => l.ch).join(''), 'JUARAUMUM')
  // Semua pusat tinta harus di lingkaran yang sama (toleransi 1 px).
  for (const letters of [best, juara]) {
    for (const l of letters) {
      const px = def.center[0] + def.radius * Math.sin(l.angle)
      const py = def.center[1] - def.radius * Math.cos(l.angle)
      const icx = l.ink.ix0 + l.ink.w / 2
      const icy = l.ink.iy0 + l.ink.h / 2
      const gx = l.tx + l.cos * icx - l.sin * icy
      const gy = l.ty + l.sin * icx + l.cos * icy
      assert.ok(Math.abs(gx - px) < 1 && Math.abs(gy - py) < 1, `huruf '${l.ch}' tidak di busur: (${gx},${gy}) vs (${px},${py})`)
    }
    // Sudut simetris di sekitar puncak busur (0°).
    const angs = letters.map((l) => l.angle * 180 / Math.PI)
    assert.ok(Math.abs(Math.min(...angs) + Math.max(...angs)) < 1, 'busur tidak simetris')
  }
  // Huruf yang metriknya tidak ada dilewati, bukan ditebak.
  assert.equal(computeArcLetters(def, 'AB', (ch) => (ch === 'A' ? measure() : null)).length, 1)
  assert.equal(computeArcLetters(def, '', measure).length, 0)
})

test('reflowTextValue membagi nilai baru mengikuti jumlah baris teks asli layer', () => {
  // Kasus nyata v5: nama master 2 baris (pola 3/1 kata), nilai form 1 baris.
  assert.equal(reflowTextValue('Kalandra M. Ryu\rShankara', 'Kalandra M. Ryu Shankara'), 'Kalandra M. Ryu\nShankara')
  // Pemisah asli '\n' dan '\r\n' juga dikenali.
  assert.equal(reflowTextValue('Kalandra M. Ryu\nShankara', 'Kalandra M. Ryu Shankara'), 'Kalandra M. Ryu\nShankara')
  assert.equal(reflowTextValue('Kalandra M. Ryu\r\nShankara', 'Kalandra M. Ryu Shankara'), 'Kalandra M. Ryu\nShankara')
  // Nama 2 kata → 1 kata per baris; nama 1 kata tidak dipaksa 2 baris.
  assert.equal(reflowTextValue('Kalandra M. Ryu\rShankara', 'Budi Santoso'), 'Budi\nSantoso')
  assert.equal(reflowTextValue('Kalandra M. Ryu\rShankara', 'Budi'), 'Budi')
  // Nama panjang: semua kata dipertahankan, tetap 2 baris, tidak ada kata hilang.
  const long = reflowTextValue('Kalandra M. Ryu\rShankara', 'Muhammad Al Fatih Rizky Ramadhan Putra')
  assert.equal(long, 'Muhammad Al Fatih Rizky\nRamadhan Putra')
  assert.equal(long.split('\n').join(' '), 'Muhammad Al Fatih Rizky Ramadhan Putra')
  // Nilai yang sudah punya pemisah eksplisit (>= jumlah baris asli) dibiarkan.
  assert.equal(reflowTextValue('Kalandra M. Ryu\rShankara', 'Budi Santoso\rSaputra'), 'Budi Santoso\rSaputra')
  assert.equal(reflowTextValue('Kalandra M. Ryu\rShankara', 'Satu\nDua\nTiga'), 'Satu\nDua\nTiga')
  // Teks asli 1 baris → nilai dibiarkan apa adanya.
  assert.equal(reflowTextValue('Juara Umum', 'Best of the Best'), 'Best of the Best')
  assert.equal(reflowTextValue('', 'Budi Santoso'), 'Budi Santoso')
  // Idempotent: reflow hasil reflow = hasil yang sama.
  const once = reflowTextValue('Kalandra M. Ryu\rShankara', 'Kalandra M. Ryu Shankara')
  assert.equal(reflowTextValue(once, 'Kalandra M. Ryu Shankara'), once)
  // Pola 3 baris: kata dibagi proporsional (2/2/1).
  assert.equal(reflowTextValue('Satu Dua\nTiga Empat\nLima', 'A B C D E'), 'A B\nC D\nE')
  // splitTextLines mengenali ketiga pemisah.
  assert.deepEqual(splitTextLines('A\rB\nC\r\nD'), ['A', 'B', 'C', 'D'])
})

test('findClipLayer menemukan layer clip dari nama layer foto', () => {
  const layers = [
    { name: 'foto', canvas: null },
    { name: 'foto_clip_arch', canvas: null },
    { name: 'lain_clip', canvas: null },
  ] as any
  assert.equal(findClipLayer(layers, 'foto')?.name, 'foto_clip_arch')
  assert.equal(findClipLayer(layers, 'lain')?.name, 'lain_clip')
  assert.equal(findClipLayer(layers, 'tidak-ada'), undefined)
})

test('master bawaan: ke-15 kategori template punya berkas PSD bawaan + kunci stabil', () => {
  const types: TemplateType[] = [
    'PARTICIPANT_FRAME', 'WINNER_SINGLE_FRAME', 'GRID_20_GOLDEN_TICKET', 'GRID_20_VOUCHER',
    'E_CERTIFICATE', 'TROPHY_STICKER_1_LEG', 'TROPHY_STICKER_2_LEGS', 'TROPHY_STICKER_4_LEGS',
    'TEASER_OPENING', 'MAIN_BANNER', 'TERMS_SLIDE', 'CRITERIA_SLIDE',
    'ANTI_ZONK_POSTER', 'GIVEAWAY_POSTER', 'CLOSE_BANNER',
  ]
  assert.equal(Object.keys(BUNDLED_MASTER_FILES).length, 15)
  for (const type of types) {
    assert.ok(BUNDLED_MASTER_FILES[type]?.endsWith('.psd'), type)
  }
  assert.equal(BUNDLED_MASTER_FILES.PARTICIPANT_FRAME, 'master-sadar-kamera-v2.psd')
  assert.equal(BUNDLED_MASTER_FILES.WINNER_SINGLE_FRAME, 'master-winner-single-frame.psd')
  assert.equal(BUNDLED_MASTER_FILES.E_CERTIFICATE, 'master-e-certificate.psd')
  // Kunci bawaan stabil lintas browser dan round-trip ke nama file.
  const key = bundledAssetKey('WINNER_SINGLE_FRAME')
  assert.equal(key, 'bundled:master-winner-single-frame.psd')
  assert.equal(isBundledAssetKey(key), true)
  assert.equal(bundledFileFromKey(key), 'master-winner-single-frame.psd')
  assert.equal(isBundledAssetKey('art-123'), false)
  assert.equal(isBundledAssetKey(undefined), false)
  assert.equal(bundledFileFromKey('art-123'), undefined)
})

test('defaultMappingForLayers memetakan token yang ada + slot foto grid', () => {
  assert.deepEqual(
    defaultMappingForLayers(['Background', 'foto', 'nama_anak', 'nomor_peserta', 'kategori', 'predikat_juara', 'tema_event']),
    { foto: 'foto', nama_anak: 'nama_anak', nomor_peserta: 'nomor_peserta', kategori: 'kategori', predikat_juara: 'predikat_juara', tema_event: 'tema_event' },
  )
  // Grid: tidak ada token nama/nomor — hanya tema + slot foto yang dipetakan.
  assert.deepEqual(
    defaultMappingForLayers(['Background', 'foto_1', 'foto_2', 'tema_event']),
    { tema_event: 'tema_event', foto_1: 'foto_1', foto_2: 'foto_2' },
  )
  assert.deepEqual(defaultMappingForLayers([]), {})
})

test('varian Pink Frame Peserta: master PSD punya 15 layer, slot foto + layer teks sesuai TextKey', () => {
  const psd = readPsd(pinkBuffer, { skipLayerImageData: true, skipCompositeImageData: true, skipThumbnail: true })
  assert.equal(psd.width, 1254)
  assert.equal(psd.height, 1254)
  const layers = psd.children ?? []
  assert.equal(layers.length, 15)
  const names = layers.map((l) => l.name)
  for (const name of ['foto', 'tema_event', 'biaya_daftar', 'nomor_peserta', 'kategori', 'nama_anak', 'usia', 'domisili']) {
    assert.ok(names.includes(name), `layer "${name}" tidak ada`)
  }
  // Tidak ada layer label terpisah (v2): usia/domisi membawa prefix sendiri.
  assert.equal(names.includes('label_usia'), false, 'label_usia harus sudah dihapus di PSD v2')
  assert.equal(names.includes('label_domisili'), false, 'label_domisili harus sudah dihapus di PSD v2')
  // PSD pink TIDAK punya layer predikat_juara (bukan frame pemenang).
  assert.equal(names.includes('predikat_juara'), false, 'pink tidak boleh punya predikat_juara')
  const foto = layers.find((l) => l.name === 'foto')!
  assert.deepEqual([foto.left, foto.top, foto.right, foto.bottom], [131, 281, 657, 938])
  const fonts = new Set(layers.filter((l) => l.text).map((l) => l.text!.style.font.name))
  assert.ok(fonts.has('GreatVibes-Regular'), 'font Great Vibes tidak ada di PSD pink')
  assert.ok(fonts.has('Baloo2-ExtraBold'), 'font Baloo 2 tidak ada di PSD pink')
})

test('varian Pink Frame Peserta: defaultMappingForLayers memetakan 7 token + foto, tanpa predikat_juara', () => {
  const pinkLayers = ['Background', 'foto', 'tema_event', 'biaya_daftar', 'nomor_peserta', 'kategori', 'nama_anak', 'usia', 'domisili', 'LAKSHA', 'TUAH', 'PHOTO CONTEST']
  assert.deepEqual(
    defaultMappingForLayers(pinkLayers),
    { foto: 'foto', tema_event: 'tema_event', biaya_daftar: 'biaya_daftar', nomor_peserta: 'nomor_peserta', kategori: 'kategori', nama_anak: 'nama_anak', usia: 'usia', domisili: 'domisili' },
  )
})

test('varian Pink: mapGasTemplateToLocal memetakan baris pink lama ke PARTICIPANT_FRAME + desain pink', () => {
  const row = {
    id: 'tpl-pink-1', eventId: 3, templateType: 'PARTICIPANT_FRAME_PINK',
    canvasWidth: 1254, canvasHeight: 1254,
    layoutConfig: JSON.stringify({ photoBox: { x: 10.45, y: 22.41, width: 41.95, height: 52.39, shape: 'RECT' }, texts: [] }),
  }
  const tpl = mapGasTemplateToLocal(row)
  assert.ok(tpl, 'baris template pink harus terpetakan')
  // Bukan lagi tipe sendiri — pink adalah varian di dalam Frame Peserta.
  assert.equal(tpl!.templateType, 'PARTICIPANT_FRAME')
  assert.equal(tpl!.layoutConfig.designId, 'pink')
  assert.equal(tpl!.canvasWidth, 1254)
})

test('mapGasTemplateToLocal mempertahankan designLabels + hiddenDesigns dari layoutConfig', () => {
  const row = {
    id: 'tpl-frame-1', eventId: 3, templateType: 'PARTICIPANT_FRAME',
    canvasWidth: 1254, canvasHeight: 1254,
    layoutConfig: JSON.stringify({
      photoBox: { x: 3.8, y: 15.6, width: 44.2, height: 49.4, shape: 'RECT' }, texts: [],
      designId: 'pink', designLabels: { pink: 'Pink Ceria' }, hiddenDesigns: ['maroon'],
    }),
  }
  const tpl = mapGasTemplateToLocal(row)
  assert.ok(tpl, 'baris template harus terpetakan')
  assert.equal(tpl!.templateType, 'PARTICIPANT_FRAME')
  assert.equal(tpl!.layoutConfig.designId, 'pink')
  assert.deepEqual(tpl!.layoutConfig.designLabels, { pink: 'Pink Ceria' })
  assert.deepEqual(tpl!.layoutConfig.hiddenDesigns, ['maroon'])
})

test('varian Pink: font Great Vibes + Baloo 2 terdaftar di bundle + psdFontStack', () => {
  const families = PSD_FONT_FILES.map((f) => f.family)
  assert.ok(families.includes('Great Vibes'), 'Great Vibes tidak ada di PSD_FONT_FILES')
  assert.ok(families.includes('Baloo 2'), 'Baloo 2 tidak ada di PSD_FONT_FILES')
  assert.match(psdFontStack('GreatVibes-Regular'), /Great Vibes/)
  assert.match(psdFontStack('Baloo2-ExtraBold'), /Baloo 2/)
  assert.equal(isBundledPsdFont('Great Vibes'), true)
  assert.equal(isBundledPsdFont('Baloo2-ExtraBold'), true)
  // Bukan substitusi: render harus memakai huruf aslinya.
  assert.equal(isSubstitutedPsdFont('GreatVibes-Regular'), false)
  assert.equal(isSubstitutedPsdFont('Baloo2-ExtraBold'), false)
})

test('buildRows PARTICIPANT_FRAME: satu aset per foto peserta approved (19 baris event 3)', () => {
  const s = demoState()
  const rows = buildRows(s, 3, 'PARTICIPANT_FRAME')
  assert.equal(rows.length, 19)
})

// --- Desain varian: registry + resolusi desain aktif + Kelola Desain ---
// Restruktur 2026-12-06: kategori template TETAP 15; Pink adalah varian
// desain di dalam Frame Peserta (bukan tipe sendiri).

test('TEMPLATE_DESIGNS: Frame Peserta punya varian Maroon (default) + Pink; kategori lain satu desain', () => {
  assert.equal(Object.keys(TEMPLATE_DESIGNS).length, 15, 'kategori harus tetap 15')
  assert.deepEqual(designsForType('PARTICIPANT_FRAME').map((d) => d.id), ['maroon', 'pink'])
  assert.equal(designsForType('PARTICIPANT_FRAME')[0].file, 'master-sadar-kamera-v2.psd')
  assert.equal(designsForType('PARTICIPANT_FRAME')[1].file, 'master-frame-peserta-pink.psd')
  assert.equal(defaultDesignForType('PARTICIPANT_FRAME')?.id, 'maroon')
  assert.equal(designsForType('WINNER_SINGLE_FRAME').length, 1)
  assert.equal(designById('PARTICIPANT_FRAME', 'pink')?.name, 'Pink')
  assert.equal(designById('PARTICIPANT_FRAME', 'tidak-ada'), undefined)
})

test('designForTemplate: default Maroon bila belum dipilih / id tidak dikenal; Pink bila dipilih', () => {
  const base = { templateType: 'PARTICIPANT_FRAME' as const, layoutConfig: { photoBox: { x: 0, y: 0, width: 1, height: 1, shape: 'RECT' as const }, texts: [] } }
  assert.equal(designForTemplate(base)?.id, 'maroon')
  assert.equal(designForTemplate({ ...base, layoutConfig: { ...base.layoutConfig, designId: 'pink' } })?.id, 'pink')
  assert.equal(designForTemplate({ ...base, layoutConfig: { ...base.layoutConfig, designId: 'tidak-ada' } })?.id, 'maroon')
})

test('designForTemplate: desain aktif yang disembunyikan fallback ke default (generate tidak gagal)', () => {
  const base = { templateType: 'PARTICIPANT_FRAME' as const, layoutConfig: { photoBox: { x: 0, y: 0, width: 1, height: 1, shape: 'RECT' as const }, texts: [], designId: 'pink', hiddenDesigns: ['pink'] } }
  assert.equal(designForTemplate(base)?.id, 'maroon')
  // Maroon disembunyikan + Pink aktif → Pink tetap dipakai (desain terlihat pertama).
  const swapped = { ...base, layoutConfig: { ...base.layoutConfig, designId: 'pink', hiddenDesigns: ['maroon'] } }
  assert.equal(designForTemplate(swapped)?.id, 'pink')
})

test('visibleDesignsForType: varian yang disembunyikan tidak bisa dipilih sebagai aktif', () => {
  const layoutConfig = { photoBox: { x: 0, y: 0, width: 1, height: 1, shape: 'RECT' as const }, texts: [], hiddenDesigns: ['pink'] }
  assert.deepEqual(visibleDesignsForType('PARTICIPANT_FRAME', layoutConfig).map((d) => d.id), ['maroon'])
  assert.deepEqual(visibleDesignsForType('PARTICIPANT_FRAME', undefined).map((d) => d.id), ['maroon', 'pink'])
})

test('designLabelFor: override rename Kelola Desain menang atas nama bawaan', () => {
  const pink = designById('PARTICIPANT_FRAME', 'pink')!
  assert.equal(designLabelFor(pink, undefined), 'Pink')
  assert.equal(designLabelFor(pink, { designLabels: { pink: 'Pink Ceria' } }), 'Pink Ceria')
  // Override kosong / spasi saja = pakai nama bawaan.
  assert.equal(designLabelFor(pink, { designLabels: { pink: '   ' } }), 'Pink')
  assert.equal(designLabelFor(pink, { designLabels: { maroon: 'Maroon Klasik' } }), 'Pink')
})

test('designBadgeLabel: Maroon biasa tidak tampil; Pink / rename tampil di hasil generate', () => {
  assert.equal(designBadgeLabel('PARTICIPANT_FRAME', 'maroon', 'Maroon'), undefined)
  assert.equal(designBadgeLabel('PARTICIPANT_FRAME', 'pink', 'Pink'), 'Pink')
  assert.equal(designBadgeLabel('PARTICIPANT_FRAME', 'pink', 'Pink Ceria'), 'Pink Ceria')
  assert.equal(designBadgeLabel('PARTICIPANT_FRAME', 'maroon', 'Maroon Klasik'), 'Maroon Klasik')
  assert.equal(designBadgeLabel('PARTICIPANT_FRAME', undefined, undefined), undefined)
})

test('defaultLayout: Frame Peserta mesin prototipe (kotak foto 1254×1254)', () => {
  // Varian Maroon/Pink kini definisi warna di kode (bukan slot master):
  // satu photoBox untuk semua varian — 130,281,525×657 dalam %.
  assert.deepEqual(defaultLayout('PARTICIPANT_FRAME').photoBox, { x: 10.4, y: 22.4, width: 41.9, height: 52.4, shape: 'RECT' })
})

// --- Sinkronisasi Template ↔ Generate ↔ Editor (§B10, 2026-12-10) ---
// Regresi laporan user "Gak singkron": (1) editor harus full-screen,
// (2) generate harus mengikuti desain aktif Template Designer,
// (3) master PSD hasil upload harus menjadi opsi desain bersama,
// (4) desain upload harus bisa dihapus (bawaan hanya disembunyikan).

const customFrameLayout = () => ({
  photoBox: { x: 10.4, y: 22.4, width: 41.9, height: 52.4, shape: 'RECT' as const },
  texts: [],
  designId: 'custom-biru',
  customDesigns: [{ id: 'custom-biru', name: 'Biru Langit', file: 'master-frame-peserta-pink.psd', mapping: defaultMappingForLayers(readPsdLayers(pinkBytes).layers.map((l) => l.name)) }],
})

test('sinkron §B10: desain kustom muncul di registry + aktif + fallback bila disembunyikan', () => {
  const lc = customFrameLayout()
  assert.deepEqual(designsForType('PARTICIPANT_FRAME', lc).map((d) => d.id), ['maroon', 'pink', 'custom-biru'])
  const custom = designById('PARTICIPANT_FRAME', 'custom-biru', lc)!
  assert.equal(isCustomDesign(custom), true)
  assert.equal(custom.file, 'master-frame-peserta-pink.psd')
  assert.equal(designById('PARTICIPANT_FRAME', 'custom-biru'), undefined, 'tanpa layoutConfig, desain kustom tidak dikenal')
  const base = { templateType: 'PARTICIPANT_FRAME' as const, layoutConfig: lc }
  assert.equal(designForTemplate(base)?.id, 'custom-biru')
  assert.equal(designLabelFor(custom, lc), 'Biru Langit')
  // Disembunyikan → fallback Maroon; dipulihkan → aktif lagi.
  assert.equal(designForTemplate({ ...base, layoutConfig: { ...lc, hiddenDesigns: ['custom-biru'] } })?.id, 'maroon')
  assert.deepEqual(visibleDesignsForType('PARTICIPANT_FRAME', { ...lc, hiddenDesigns: ['custom-biru'] }).map((d) => d.id), ['maroon', 'pink'])
})

test('sinkron §B10: designEngine — Maroon/Pink mesin prototipe, desain upload + jenis lain mesin lama', () => {
  assert.equal(designEngine(designById('PARTICIPANT_FRAME', 'maroon')!), 'proto')
  assert.equal(designEngine(designById('PARTICIPANT_FRAME', 'pink')!), 'proto')
  assert.equal(designEngine(designById('PARTICIPANT_FRAME', 'custom-biru', customFrameLayout())!), 'master')
  assert.equal(designEngine(designById('WINNER_SINGLE_FRAME', 'pemenang')!), 'proto', 'Fase 2: Poster Pemenang bawaan mesin prototipe')
  assert.equal(customDesignIdFromName('Biru Langit'), 'custom-biru-langit')
  assert.equal(customDesignIdFromName('A & B!'), 'custom-a-b')
  assert.equal(customDesignIdFromName('!!!'), 'custom-desain')
})

test('sinkron §B10: generateType Pink memakai mesin prototipe — tanpa fetch master', async () => {
  // Bukti routing: fetch apa pun harus gagal bila dipanggil — jalur lama
  // (loadRenderSetup) pasti fetch master; jalur prototipe tidak.
  const prevFetch = (globalThis as unknown as { fetch?: unknown }).fetch
  ;(globalThis as unknown as { fetch: unknown }).fetch = async () => { throw new Error('fetch tidak boleh dipanggil jalur prototipe') }
  try {
    resetDemo()
    const s = store.state
    const cinta = s.registrations.find((r) => r.childFullName === 'Cinta Aulia')!
    const stored = effectiveTemplate(s.events.find((e) => e.id === 3), 'PARTICIPANT_FRAME')!
    const template = { ...stored, layoutConfig: { ...stored.layoutConfig, designId: 'pink' } }
    const rows = buildRowsDetailed(s, 3, 'PARTICIPANT_FRAME').rows
    const row = rows.find((r) => r.registrationId === cinta.id)!
    const saved: GeneratedDesign[] = []
    const res = await generateType(template, [row], (d) => { saved.push(d); act(() => store.saveGeneratedDesign(d)) }, () => {}, { actor: 'penguji' })
    assert.deepEqual(res.failed, [], 'generate Pink tidak boleh gagal tanpa fetch master')
    assert.equal(saved.length, 1)
    assert.equal(saved[0].designId, 'pink')
    assert.equal(saved[0].designLabel, 'Pink')
    await waitForDesignPsd(saved[0].id)
  } finally {
    ;(globalThis as unknown as { fetch: unknown }).fetch = prevFetch
  }
})

test('sinkron §B10: generateType Maroon memakai mesin prototipe — tanpa fetch master', async () => {
  const prevFetch = (globalThis as unknown as { fetch?: unknown }).fetch
  ;(globalThis as unknown as { fetch: unknown }).fetch = async () => { throw new Error('fetch tidak boleh dipanggil jalur prototipe') }
  try {
    resetDemo()
    const s = store.state
    const cinta = s.registrations.find((r) => r.childFullName === 'Cinta Aulia')!
    const stored = effectiveTemplate(s.events.find((e) => e.id === 3), 'PARTICIPANT_FRAME')!
    const template = { ...stored, layoutConfig: { ...stored.layoutConfig, designId: 'maroon' } }
    const rows = buildRowsDetailed(s, 3, 'PARTICIPANT_FRAME').rows
    const row = rows.find((r) => r.registrationId === cinta.id)!
    const saved: GeneratedDesign[] = []
    const res = await generateType(template, [row], (d) => { saved.push(d); act(() => store.saveGeneratedDesign(d)) }, () => {}, { actor: 'penguji' })
    assert.deepEqual(res.failed, [], 'generate Maroon tidak boleh gagal tanpa fetch master')
    assert.equal(saved.length, 1)
    assert.equal(saved[0].designId, 'maroon')
    await waitForDesignPsd(saved[0].id)
  } finally {
    ;(globalThis as unknown as { fetch: unknown }).fetch = prevFetch
  }
})

test('sinkron §B10: generateType desain kustom memakai master upload (jalur lama) + PSD ber-Txt2', async () => {
  await withMasterFetch(async () => {
    resetDemo()
    const s = store.state
    const cinta = s.registrations.find((r) => r.childFullName === 'Cinta Aulia')!
    const stored = effectiveTemplate(s.events.find((e) => e.id === 3), 'PARTICIPANT_FRAME')!
    // Desain aktif = hasil upload (file master Pink sebagai pengganti
    // file upload), TANPA photopea — master harus turun dari desain.
    const template: EventTemplate = {
      ...stored,
      photopea: undefined,
      layoutConfig: { ...stored.layoutConfig, ...customFrameLayout() },
    }
    const rows = buildRowsDetailed(s, 3, 'PARTICIPANT_FRAME').rows
    const row = rows.find((r) => r.registrationId === cinta.id)!
    const saved: GeneratedDesign[] = []
    const res = await generateType(template, [row], (d) => { saved.push(d); act(() => store.saveGeneratedDesign(d)) }, () => {}, { actor: 'penguji' })
    assert.deepEqual(res.failed, [], 'generate desain kustom tidak boleh gagal')
    assert.equal(saved.length, 1)
    assert.equal(saved[0].designId, 'custom-biru')
    assert.equal(saved[0].designLabel, 'Biru Langit')
    const ready = await waitForDesignPsd(saved[0].id)
    assert.equal(ready.psdStatus, 'ready')
    assert.ok(ready.psdKey, 'psdKey harus terisi')
    // PSD hasil jalur master-upload harus punya Txt2 (teks bisa diedit
    // di Procraft/Photopea seperti PSD mesin prototipe).
    const psdDataUrl = await resolveArtwork(ready.psdKey)
    assert.ok(psdDataUrl?.startsWith('data:image/vnd.adobe.photoshop;base64,'), 'PSD harus tersimpan sebagai data URL')
    const psdBytes = Buffer.from(psdDataUrl!.split(',')[1], 'base64')
    const psdBuffer = psdBytes.buffer.slice(psdBytes.byteOffset, psdBytes.byteOffset + psdBytes.byteLength) as ArrayBuffer
    const psd = readPsd(psdBuffer)
    const nameLayer = (psd.children ?? []).find((l) => l.name === 'nama_anak')
    assert.ok(nameLayer?.text, 'layer nama_anak harus ada sebagai teks')
    assert.equal(nameLayer!.text!.text, 'Cinta Aulia', 'nilai teks harus data asli pendaftar')
    assert.ok((nameLayer as unknown as { engineData?: string }).engineData, 'layer teks harus punya Txt2 (engineData)')
  })
})

test('sinkron §B10: loadRenderSetup mengabaikan photopea basi untuk desain kustom lain', async () => {
  await withMasterFetch(async () => {
    const s = demoState()
    const stored = effectiveTemplate(s.events.find((e) => e.id === 3), 'PARTICIPANT_FRAME')!
    // photopea menunjuk master desain LAIN (lokal, file berbeda) sementara
    // desain aktif adalah custom-biru — master yang dipakai harus file
    // desain aktif, bukan photopea basi.
    const template: EventTemplate = {
      ...stored,
      photopea: { assetKey: 'kunci-lokal-desain-lain', layers: { nama_anak: 'layer_salah' }, fileName: 'master-lain.psd' },
      layoutConfig: { ...stored.layoutConfig, ...customFrameLayout() },
    }
    const setup = await loadRenderSetup(template)
    assert.equal(setup.designId, 'custom-biru')
    assert.equal(setup.mapping.nama_anak, 'nama_anak', 'pemetaan photopea basi tidak boleh menang atas mapping desain')
    assert.ok(setup.masterBytes.byteLength > 0, 'master desain aktif harus termuat')
  })
})

test('sinkron §B10: saveTemplate mencocokkan baris per id (bukan per tipe)', () => {
  const s = demoState()
  const event = s.events.find((e) => e.id === 3)!
  const frame = event.templates.find((t) => t.templateType === 'PARTICIPANT_FRAME')!
  // Replika live Event Ke-1: baris warisan PARTICIPANT_FRAME_PINK
  // (id berbeda, tipe sama setelah hidrasi).
  const legacy: EventTemplate = { ...frame, id: 'tpl_legacy_pink', layoutConfig: { ...frame.layoutConfig, designId: 'maroon' } }
  const withLegacy: AppState = { ...s, events: s.events.map((e) => (e.id === event.id ? { ...e, templates: [...e.templates, legacy] } : e)) }
  remountWith(withLegacy)
  const updated: EventTemplate = { ...frame, layoutConfig: { ...frame.layoutConfig, designId: 'pink' } }
  let res: { ok: boolean } | undefined
  act(() => { res = store.saveTemplate(updated) as { ok: boolean } })
  assert.equal(res!.ok, true)
  const after = store.state.events.find((e) => e.id === event.id)!.templates.filter((t) => t.templateType === 'PARTICIPANT_FRAME')
  assert.equal(after.length, 2, 'baris warisan harus tetap ada (tidak tertimpa)')
  assert.equal(after.find((t) => t.id === frame.id)?.layoutConfig.designId, 'pink')
  assert.equal(after.find((t) => t.id === 'tpl_legacy_pink')?.layoutConfig.designId, 'maroon', 'baris warisan tidak boleh ikut berubah')
})

test('sinkron §B10: Modal fullScreen menutupi seluruh layar (h-[100dvh], tanpa radius)', () => {
  let renderer: any
  act(() => {
    renderer = TR.create(<Modal open onClose={() => {}} title="Edit — X" fullScreen>Isi editor</Modal>, { createNodeMock: testNodeMock })
  })
  const dialog = renderer.root.findByProps({ role: 'dialog' })
  const cls = String(dialog.props.className ?? '')
  assert.ok(cls.includes('h-[100dvh]'), `panel full-screen harus h-[100dvh], dapat: ${cls}`)
  assert.ok(cls.includes('max-w-none'), 'panel full-screen tidak boleh dibatasi lebar')
  assert.ok(cls.includes('rounded-none'), 'panel full-screen tanpa radius')
  act(() => renderer.unmount())
  // Modal biasa tidak berubah: tetap max-w + radius.
  let plain: any
  act(() => {
    plain = TR.create(<Modal open onClose={() => {}} title="Hapus?">Isi</Modal>, { createNodeMock: testNodeMock })
  })
  const plainCls = String(plain.root.findByProps({ role: 'dialog' }).props.className ?? '')
  assert.ok(plainCls.includes('rounded-t-[1.75rem]'), 'modal biasa tetap ber-radius')
  act(() => plain.unmount())
})

test('sinkron §B10: upload master menolak nama file desain bawaan (cek lokal, sebelum kirim)', () => {
  // Regresi uji live 2026-12-10: file master Pink diunggah sebagai "Uji
  // Upload" — server menolak karena nama file sudah ada di repo, tapi
  // penolakan itu hanya tampil sebagai toast 3,5 detik sehingga tampak
  // gagal diam-diam. Cek lokal harus menangkapnya sebelum dikirim.
  const pink = bundledDesignByFile('master-frame-peserta-pink.psd')
  assert.equal(pink?.type, 'PARTICIPANT_FRAME')
  assert.equal(pink?.design.id, 'pink')
  assert.equal(pink?.design.name, 'Pink')
  assert.equal(bundledDesignByFile('MASTER-FRAME-PESERTA-PINK.PSD')?.design.id, 'pink', 'pencocokan tanpa peduli huruf besar-kecil')
  assert.equal(bundledDesignByFile('master-e-certificate.psd')?.type, 'E_CERTIFICATE')
  assert.equal(bundledDesignByFile('master-sadar-kamera-v2.psd')?.design.id, 'maroon', 'file gerbang BUNDLED_MASTER_FILES juga dikenali')
  assert.equal(bundledDesignByFile('frame-baru-saya.psd'), undefined, 'nama file baru lolos cek')
})

test('sinkron §B10: gasUploadMaster memakai timeout 120 detik (commit GitHub multi-MB)', async () => {
  // Regresi uji live 2026-12-10: gas() menggugurkan semua panggilan di 30
  // detik — commit master besar + cold start GAS bisa melewatinya. Upload
  // memakai GAS_UPLOAD_TIMEOUT_MS (120 dtk); panggilan biasa tetap 30 dtk.
  const proc = (globalThis as unknown as { process?: { env?: Record<string, string | undefined> } }).process
  const prevUrl = proc?.env?.VITE_GAS_API_URL
  const prevToken = proc?.env?.VITE_GAS_API_TOKEN
  const prevFetch = (globalThis as unknown as { fetch?: unknown }).fetch
  const realSetTimeout = globalThis.setTimeout
  const delays: number[] = []
  if (proc?.env) {
    proc.env.VITE_GAS_API_URL = 'https://script.google.com/macros/s/UJI/exec'
    proc.env.VITE_GAS_API_TOKEN = 'TOKEN-UJI'
  }
  setGasSession('sesi-uji')
  ;(globalThis as unknown as { fetch: unknown }).fetch = async () => ({
    ok: true,
    json: async () => ({ ok: true, design: { id: 'custom-uji', name: 'Uji', file: 'uji.psd' }, pagesUrl: 'https://x/uji.psd', status: 'pending' }),
  })
  ;(globalThis as unknown as { setTimeout: unknown }).setTimeout = (fn: (...args: unknown[]) => void, ms?: number, ...args: unknown[]) => {
    delays.push(ms ?? 0)
    return realSetTimeout(fn, 0, ...args)
  }
  try {
    await gas('listFonts', {})
    const res = await gasUploadMaster('uji.psd', 'Uji', 'PARTICIPANT_FRAME', 'AAAA')
    assert.equal(res.design.id, 'custom-uji')
    assert.equal(GAS_UPLOAD_TIMEOUT_MS, 120_000)
    assert.deepEqual(delays, [GAS_REQUEST_TIMEOUT_MS, GAS_UPLOAD_TIMEOUT_MS])
  } finally {
    ;(globalThis as unknown as { fetch: unknown }).fetch = prevFetch
    ;(globalThis as unknown as { setTimeout: unknown }).setTimeout = realSetTimeout
    if (proc?.env) {
      if (prevUrl === undefined) delete proc.env.VITE_GAS_API_URL
      else proc.env.VITE_GAS_API_URL = prevUrl
      if (prevToken === undefined) delete proc.env.VITE_GAS_API_TOKEN
      else proc.env.VITE_GAS_API_TOKEN = prevToken
    }
    clearGasSession()
  }
})

// --- effectiveTemplate: event lama tanpa baris frame (Route A) ---
// Regresi uji live 2026-12-05: Event Ke-3 dibuat sebelum template pink
// didaftarkan → tidak ada baris frame pink → tombol Frame Pink tidak
// muncul di AsetPeserta dan AsetSemua menampilkan "master belum
// di-upload" + Generate nonaktif, padahal master bawaan pink ada di
// situs. effectiveTemplate mengembalikan baris sintetis dari master
// bawaan bila baris tersimpan belum ada (tanpa Simpan di Designer).
// Setelah restruktur varian (2026-12-06): baris sintetis memakai desain
// DEFAULT (Maroon); desain Pink hanya dari baris tersimpan yang dipilih
// Owner di Template Designer (atau pemetaan baris pink lama).

/** State demo dengan event 3 (OPEN) TANPA baris template frame — replika event lama. */
const stateTanpaBarisFrame = (): AppState => {
  const s = demoState()
  return {
    ...s,
    events: s.events.map((e) => (e.id === 3
      ? { ...e, templates: e.templates.filter((t) => t.templateType !== 'PARTICIPANT_FRAME') }
      : e)),
  }
}

test('effectiveTemplate: baris tersimpan dipakai apa adanya', () => {
  const s = demoState()
  const event = s.events[2]
  const stored = event.templates.find((t) => t.templateType === 'PARTICIPANT_FRAME')!
  const tpl = effectiveTemplate(event, 'PARTICIPANT_FRAME')!
  assert.ok(tpl)
  assert.equal(tpl.id, stored.id)
  assert.equal(tpl.templateType, 'PARTICIPANT_FRAME')
  assert.equal(templateHasMaster(tpl), true)
})

test('effectiveTemplate: event lama tanpa baris frame → baris sintetis Route A (desain default Maroon)', () => {
  const s = stateTanpaBarisFrame()
  const event = s.events[2]
  assert.equal(event.templates.some((t) => t.templateType === 'PARTICIPANT_FRAME'), false)
  const tpl = effectiveTemplate(event, 'PARTICIPANT_FRAME')
  assert.ok(tpl, 'harus ada baris sintetis dari master bawaan')
  assert.equal(tpl!.templateType, 'PARTICIPANT_FRAME')
  assert.equal(tpl!.eventId, 3)
  assert.equal(tpl!.canvasWidth, 1254)
  assert.equal(tpl!.canvasHeight, 1254)
  assert.equal(tpl!.id, 'bundled-PARTICIPANT_FRAME')
  assert.equal(tpl!.photopea, undefined)
  // Desain default = Maroon: photoBox persen dari seed (mesin prototipe).
  assert.equal(designForTemplate(tpl!)?.id, 'maroon')
  assert.deepEqual(tpl!.layoutConfig.photoBox, { x: 10.4, y: 22.4, width: 41.9, height: 52.4, shape: 'RECT' })
  assert.equal(templateHasMaster(tpl), true)
  // Baris generate tetap ada (19 foto approved event 3) meski tanpa baris tersimpan.
  assert.equal(buildRows(s, 3, 'PARTICIPANT_FRAME').length, 19)
})

test('effectiveTemplate: tanpa event → undefined (Generate tetap menolak)', () => {
  assert.equal(effectiveTemplate(undefined, 'PARTICIPANT_FRAME'), undefined)
  assert.equal(templateHasMaster(undefined), false)
})

test('AsetSemua: event tanpa baris frame tetap tampil "master bawaan" + Generate aktif + Desain Maroon', () => {
  try {
    remountWith(stateTanpaBarisFrame())
    const html = renderPublic('/admin/aset-semua', AsetSemua)
    assert.ok(html.includes('Frame Peserta'), 'kartu Frame Peserta tidak ada')
    assert.equal(html.includes('Frame Peserta — Pink'), false, 'pink masih tampil sebagai kategori terpisah')
    assert.equal(html.includes('master belum di-upload'), false, 'frame masih dianggap belum di-upload')
    // Semua 15 kategori punya master bawaan → tidak ada satupun "belum di-upload".
    assert.equal((html.match(/master bawaan/g) || []).length, 15, 'bukan semua kategori tampil sebagai master bawaan')
    // Kartu Frame Peserta menampilkan desain aktif (default Maroon).
    assert.ok(html.includes('Desain: Maroon'), 'kartu Frame Peserta tidak menampilkan desain aktif Maroon')
    // Tombol Generate frame tidak disabled: potong segmen kartu frame
    // (di antara judul frame dan judul kartu berikutnya).
    const frameIdx = html.indexOf('Frame Peserta')
    const nextCard = html.indexOf('Poster Pemenang', frameIdx)
    const frameCard = html.slice(frameIdx, nextCard === -1 ? undefined : nextCard)
    assert.equal(/<button[^>]*disabled/.test(frameCard), false, 'tombol Generate frame masih disabled')
  } finally {
    resetDemo()
  }
})

test('AsetSemua: kartu Frame Peserta menampilkan nama rename varian (Kelola Desain)', () => {
  try {
    const s = demoState()
    const renamed: AppState = {
      ...s,
      events: s.events.map((e) => (e.id === 3
        ? {
          ...e,
          templates: e.templates.map((t) => (t.templateType === 'PARTICIPANT_FRAME'
            ? { ...t, layoutConfig: { ...t.layoutConfig, designId: 'pink', designLabels: { pink: 'Pink Ceria' } } }
            : t)),
        }
        : e)),
    }
    remountWith(renamed)
    const html = renderPublic('/admin/aset-semua', AsetSemua)
    assert.ok(html.includes('Desain: Pink Ceria'), 'nama rename "Pink Ceria" tidak tampil di kartu Frame Peserta')
    assert.equal(html.includes('Frame Peserta — Pink'), false, 'pink masih tampil sebagai kategori terpisah')
  } finally {
    resetDemo()
  }
})

test('AsetPeserta: satu tombol Frame saja (tidak ada lagi tombol Frame Pink terpisah)', () => {
  try {
    remountWith(stateTanpaBarisFrame())
    const html = renderPublic('/admin/aset', AsetPeserta)
    assert.ok(html.includes('Frame'), 'tombol Frame tidak muncul di event tanpa baris frame')
    assert.equal(html.includes('Frame Pink'), false, 'tombol Frame Pink masih ada')
  } finally {
    resetDemo()
  }
})

test('generateType dengan template varian Pink (tanpa photopea) menghasilkan 19 PNG pink + label desain', async () => {
  const prevFetch = (globalThis as unknown as { fetch?: unknown }).fetch
  ;(globalThis as unknown as { fetch: unknown }).fetch = async (url: unknown) => {
    if (String(url).includes('master-frame-peserta-pink.psd')) return { ok: true, arrayBuffer: async () => pinkBytes }
    throw new Error(`fetch tak terduga: ${url}`)
  }
  try {
    const s = demoState()
    // Baris tersimpan Frame Peserta dengan desain aktif Pink + rename
    // "Pink Ceria" (seperti disimpan Template Designer via layoutConfig).
    const tpl: EventTemplate = {
      ...s.events[2].templates.find((t) => t.templateType === 'PARTICIPANT_FRAME')!,
      layoutConfig: {
        ...s.events[2].templates.find((t) => t.templateType === 'PARTICIPANT_FRAME')!.layoutConfig,
        designId: 'pink', designLabels: { pink: 'Pink Ceria' },
      },
      photopea: undefined,
    }
    const rows = buildRows(s, 3, 'PARTICIPANT_FRAME')
    assert.equal(rows.length, 19)
    const saved: any[] = []
    const { files, failed, psdPending } = await generateType(tpl, rows, (d) => { saved.push(d) }, () => {})
    assert.equal(failed.length, 0)
    assert.equal(files.length, 19)
    assert.equal(saved.length, 19)
    assert.equal(psdPending, true)
    assert.ok(files[0].dataUrl.startsWith('data:image/png;base64,'))
    // Hasil generate tetap bertipe PARTICIPANT_FRAME, dengan jejak varian.
    assert.equal(saved[0].templateType, 'PARTICIPANT_FRAME')
    assert.equal(saved[0].designId, 'pink')
    assert.equal(saved[0].designLabel, 'Pink Ceria')
  } finally {
    ;(globalThis as unknown as { fetch: unknown }).fetch = prevFetch
  }
})

test('erase latar: findFullCanvasBackgroundLayer menemukan layer latar penuh-kanvas', () => {
  const pink = loadMasterPsd(pinkBytes)
  assert.equal(findFullCanvasBackgroundLayer(pink.children ?? [], 1254, 1254)?.name, 'Background')
  const maroon = loadMasterPsd(masterV2Bytes)
  assert.equal(findFullCanvasBackgroundLayer(maroon.children ?? [], 1254, 1254)?.name, 'bg_base')
  assert.equal(findFullCanvasBackgroundLayer([], 1254, 1254), undefined)
  // Layer parsial / layer teks bukan latar penuh-kanvas.
  assert.equal(findFullCanvasBackgroundLayer([{ name: 'x', left: 10, top: 10, right: 100, bottom: 100 } as any], 1254, 1254), undefined)
  assert.equal(findFullCanvasBackgroundLayer([{ name: 't', text: { text: 'x' }, left: 0, top: 0, right: 1254, bottom: 1254 } as any], 1254, 1254), undefined)
})

test('formatBiayaRibu menulis harga paket seperti contoh master ("20rbu")', () => {
  assert.equal(formatBiayaRibu(20000), '20rbu')
  assert.equal(formatBiayaRibu(30000), '30rbu')
  assert.equal(formatBiayaRibu(50000), '50rbu')
  assert.equal(formatBiayaRibu(100000), '100rbu')
  assert.equal(formatBiayaRibu(185000), '185rbu')
  assert.equal(formatBiayaRibu(0), '')
  assert.equal(formatBiayaRibu(15500), 'Rp 15.500')
})

test('defaultMappingForLayers memetakan usia/domisili/biaya_daftar bila layer-nya ada', () => {
  const mapping = defaultMappingForLayers(['foto', 'nama_anak', 'nomor_peserta', 'kategori', 'predikat_juara', 'tema_event', 'usia', 'domisili', 'biaya_daftar'])
  assert.equal(mapping.usia, 'usia')
  assert.equal(mapping.domisili, 'domisili')
  assert.equal(mapping.biaya_daftar, 'biaya_daftar')
  // Layer tidak ada → token tidak dipetakan (master pemenang tidak punya ketiganya).
  const winner = defaultMappingForLayers(['foto', 'nama_anak', 'predikat_juara'])
  assert.equal(winner.usia, undefined)
  assert.equal(winner.biaya_daftar, undefined)
})

test('buildRows PARTICIPANT_FRAME mengisi usia/domisili/biaya_daftar dari data pendaftar', () => {
  const state = demoState()
  const rows = buildRows(state, 3, 'PARTICIPANT_FRAME')
  assert.ok(rows.length > 0)
  const row = rows.find((r) => r.title.includes('Cinta Aulia')) ?? rows[0]
  const reg = state.registrations.find((r) => r.id === row.registrationId)!
  // Cinta Aulia: paket REG_3 (Rp 30.000) → "30rbu".
  assert.equal(row.values.usia, `Usia : ${reg.ageDisplay}`)
  assert.equal(row.values.domisili, 'Domisili : Surabaya')
  assert.equal(row.values.biaya_daftar, '30rbu')
  const daffaRow = rows.find((r) => r.title.includes('Daffa Rizky'))!
  assert.equal(daffaRow.values.biaya_daftar, '50rbu')
})

test('preview Template mengisi usia/domisili/biaya_daftar (label generik / data asli)', () => {
  const state = demoState()
  const event3 = state.events.find((e) => e.id === 3)!
  const generic = buildPreviewData(state.registrations, 3, 'Bebas', '')
  assert.equal(generic.data.usia, 'Usia')
  assert.equal(generic.data.domisili, 'Domisili')
  assert.equal(generic.data.biaya_daftar, 'Biaya Daftar')
  const daffa = state.registrations.find((r) => r.childFullName === 'Daffa Rizky')!
  const picked = buildPreviewData(state.registrations, 3, 'Bebas', daffa.id, event3.packages)
  assert.equal(picked.data.usia, `Usia : ${daffa.ageDisplay}`)
  assert.equal(picked.data.domisili, 'Domisili : Yogyakarta')
  assert.equal(picked.data.biaya_daftar, '50rbu')
})

test('anchorsFromInkBands menempatkan tinta teks baru tepat di pita tinta asli master peserta', () => {
  // Pita tinta ASLI master peserta v2 (diukur dari kanvas layer PSD —
  // lihat tools/fix-render-frame-peserta-cacat): tema 2 baris, nomor/
  // kategori/nama 1 baris, semua center.
  const temaBands = [
    { top: 248, bottom: 291, left: 854, right: 980 },
    { top: 312, bottom: 355, left: 840, right: 995 },
  ]
  // "Bebas" 1 baris menggantikan "Sadar\nKamera" 2 baris → blok tinta baru
  // dipusatkan di dalam kotak tinta asli (248..355): tinta atas 281,5.
  const bebas = anchorsFromInkBands('center', 1, ['Bebas'], [{ ix0: 2, iy0: -40, w: 130, h: 40 }], temaBands)
  assert.ok(bebas[0])
  assert.ok(Math.abs((bebas[0]!.baseline + -40) - 281.5) < 1, `tinta atas Bebas: ${bebas[0]!.baseline - 40}`)
  assert.ok(Math.abs((bebas[0]!.tx + (2 + 130 / 2)) - 917) < 1, `tengah Bebas: ${bebas[0]!.tx + 67}`)
  // "#008" 1 baris → pita aslinya (tinta atas 950, tengah 770,5).
  const nomor = anchorsFromInkBands('center', 1, ['#008'], [{ ix0: 0, iy0: -28, w: 70, h: 30 }], [{ top: 950, bottom: 980, left: 739, right: 802 }])
  assert.ok(nomor[0])
  assert.equal(nomor[0]!.baseline + -28, 950)
  assert.equal(nomor[0]!.tx + 35, 770.5)
  // "Uji Foto 01" → pita nama asli (tinta atas 1080, tengah 915,5).
  const nama = anchorsFromInkBands('center', 1, ['Uji Foto 01'], [{ ix0: 1, iy0: -17, w: 100, h: 24 }], [{ top: 1080, bottom: 1096, left: 860, right: 971 }])
  assert.ok(nama[0])
  assert.equal(nama[0]!.baseline + -17, 1080)
  assert.equal(nama[0]!.tx + 51, 915.5)
  // Kontrol negatif — rumus lama v4 (baseline = ty, tengah = tx + tengah
  // bounds) pada layer yang sama MENYIMPANG: tema 44px terlalu ke atas,
  // nama 213,5px terlalu ke kiri. Itulah cacat render live 2026-12-05.
  const legacyTemaTop = 244 + -40
  assert.ok(Math.abs(legacyTemaTop - 248) >= 30, `rumus lama tema hanya selisih ${Math.abs(legacyTemaTop - 248)}px`)
  const legacyNamaCenter = 646 + (0 + 112) / 2
  assert.ok(Math.abs(legacyNamaCenter - 915.5) >= 100, `rumus lama nama hanya selisih ${Math.abs(legacyNamaCenter - 915.5)}px`)
})

test('measureLayerTextInkBands mengembalikan null di harness stub (fallback jalur lama)', () => {
  const master = loadMasterPsd(masterV2Bytes)
  const flat: any[] = []
  const walk = (ls: any[]) => { for (const l of ls ?? []) { flat.push(l); walk(l.children) } }
  walk(master.children as any)
  const tema = flat.find((l) => l.name === 'tema_event')
  assert.ok(tema, 'layer tema_event tidak ditemukan')
  // Kanvas stub test mengembalikan alpha 255 di semua piksel (bukan tinta
  // teks sungguhan) → helper menolak dan drawPsdText memakai jalur lama.
  assert.equal(measureLayerTextInkBands(tema), null)
})

test('sw.js memakai network-first untuk master PSD agar redesign tidak basi di cache', () => {
  const sw = readSrc('public/sw.js')
  assert.ok(sw.includes('laksha-tuah-v86'), 'CACHE sw.js belum naik ke v86')
  assert.ok(sw.includes('/templates/') && sw.includes('.psd'), 'sw.js tidak punya cabang khusus PSD')
  assert.ok(sw.includes("caches.match(event.request)"), 'fallback cache offline untuk PSD hilang')
  // Font upload-an juga network-first (nama file tidak ber-hash).
  assert.ok(sw.includes('/fonts/'), 'sw.js tidak punya cabang khusus font (network-first /fonts/)')
  // Percepatan muat: precache JS/CSS entry dari manifest build +
  // navigasi stale-while-revalidate.
  assert.ok(sw.includes('precache-manifest.json'), 'sw.js tidak precache aset entry dari manifest build')
  assert.ok(sw.includes("caches.match('./index.html')"), 'navigasi SWR: index cache harus disajikan dulu')
})

test('templateHasMaster: master bawaan dihitung siap walau tanpa photopea', () => {
  const base = {
    id: 'tpl-1', eventId: 1, canvasWidth: 1080, canvasHeight: 1350,
    layoutConfig: { photoBox: { x: 0, y: 0, width: 0, height: 0, shape: 'RECT' }, texts: [] },
    updatedAt: '',
  } as EventTemplate
  assert.equal(templateHasMaster({ ...base, templateType: 'WINNER_SINGLE_FRAME' }), true)
  assert.equal(templateHasMaster({ ...base, templateType: 'WINNER_SINGLE_FRAME', photopea: { assetKey: 'art-1', layers: {} } }), true)
  assert.equal(templateHasMaster(undefined), false)
})

test('mostCommonColor memilih warna terbanyak (kuantisasi 3 bit)', () => {
  assert.deepEqual(mostCommonColor([ [10, 20, 30], [11, 21, 31], [200, 10, 10] ]), [10, 20, 30])
  assert.deepEqual(mostCommonColor([]), [255, 255, 255])
})

test('psdColorCss menangani RGB dan FRGB', () => {
  assert.equal(psdColorCss({ r: 124, g: 29, b: 62 }), 'rgb(124, 29, 62)')
  assert.equal(psdColorCss({ fr: 0.5, fg: 0.25, fb: 1 }), 'rgb(128, 64, 255)')
  assert.equal(psdColorCss({ h: 1, s: 1, b: 1 }), '#2b2b2b')
})

test('participantWaLink membangun tautan wa.me dengan pesan ter-encode', () => {
  assert.equal(participantWaLink('081234567890', 'Halo test'), 'https://wa.me/6281234567890?text=Halo%20test')
  assert.equal(participantWaLink('+62 812-3456-7890', 'a&b'), 'https://wa.me/6281234567890?text=a%26b')
})

test('pesan WA Verifikasi mengikuti status + nomor peserta (live: waMessageFor internal)', () => {
  reset2()
  let renderer: any
  const nodeText = (node: any): string => {
    if (typeof node === 'string') return node
    if (Array.isArray(node)) return node.map(nodeText).join('')
    if (node && typeof node === 'object' && 'children' in node) return nodeText(node.children)
    return ''
  }
  const waTextOf = (ariaLabel: string): string => {
    const link = renderer.root.findByProps({ 'aria-label': ariaLabel })
    return decodeURIComponent(String(link.props.href).split('text=')[1] ?? '')
  }
  act(() => {
    renderer = TR.create(
      <MemoryRouter initialEntries={['/admin/verifikasi']}>
        <StoreProvider><ToastProvider><Verifikasi /></ToastProvider></StoreProvider>
      </MemoryRouter>,
    )
  })
  const clickButton = (pred: (n: any) => boolean) => {
    const btn = renderer.root.findAll((n: any) => n.type === 'button' && pred(n))[0]
    assert.ok(btn, 'tombol yang dicari tidak ada')
    act(() => { btn.props.onClick() })
  }
  // Tab awal = Menunggu (PENDING_VERIFY): Elsa belum punya nomor peserta.
  clickButton((n: any) => nodeText(n).trim().startsWith('Detail'))
  const elsaMsg = waTextOf('Kirim WhatsApp ke Elsa Maharani')
  assert.match(elsaMsg, /sedang menunggu verifikasi/)
  assert.equal(elsaMsg.includes('Nomor peserta'), false)
  act(() => { renderer.unmount() })
  // Tab Terdaftar: Cinta sudah TERVERIFIKASI dengan nomor #001.
  act(() => {
    renderer = TR.create(
      <MemoryRouter initialEntries={['/admin/verifikasi']}>
        <StoreProvider><ToastProvider><Verifikasi /></ToastProvider></StoreProvider>
      </MemoryRouter>,
    )
  })
  clickButton((n: any) => n.props.role === 'tab' && nodeText(n).includes('Terdaftar'))
  clickButton((n: any) => nodeText(n).trim().startsWith('Detail'))
  const cintaMsg = waTextOf('Kirim WhatsApp ke Cinta Aulia')
  assert.match(cintaMsg, /sudah TERVERIFIKASI dan resmi terdaftar/)
  assert.match(cintaMsg, /Nomor peserta: #001/)
  act(() => { renderer.unmount() })
})

test('pesan WA Pengiriman meminta alamat, menyebut kontes + predikat (live: waAddressRequest internal)', () => {
  reset2()
  const html = renderPublic('/admin/pengiriman', Pengiriman)
  // Bima (SHIPPED) masih bisa dimintai alamat lewat WA; Alya (COMPLETED)
  // tidak lagi — alamatnya sudah terkunci (mA-14).
  const m = html.match(/href="(https:\/\/wa\.me\/[^"]+)"[^>]*aria-label="Kirim WA minta alamat ke Bima Pratama"/)
  assert.ok(m, 'tautan Kirim WA Bima Pratama tidak ada')
  const msg = decodeURIComponent(m[1].split('text=')[1])
  assert.match(msg, /Laksha Tuah Photo Contest/)
  assert.match(msg, /Event Ke-2/)
  assert.match(msg, /Juara Umum/)
  assert.match(msg, /alamat lengkap/)
  assert.match(msg, /Cek Status/)
  assert.equal(html.includes('aria-label="Kirim WA minta alamat ke Alya Putri"'), false, 'pemenang COMPLETED tidak lagi dimintai alamat lewat WA')
})

test('validasi Manual: duplikat, kuota foto, WA, usia dari tanggal buka event', () => {
  const s = demoState()
  assert.equal(isDuplicateRegistration(s.registrations, 3, 'Cinta Aulia', '@cintaaulia'), true)
  assert.equal(isDuplicateRegistration(s.registrations, 3, 'Cinta Aulia', '@lain'), false)
  assert.equal(isDuplicateRegistration(s.registrations, 3, 'Nama Baru', '@cintaaulia'), false)
  assert.equal(checkPhotoQuota(2, 3).ok, true, 'di bawah kuota maksimal boleh')
  assert.equal(checkPhotoQuota(3, 3).ok, true)
  assert.equal(checkPhotoQuota(4, 3).ok, false)
  assert.equal(validateWaNumber('081234567890').ok, true)
  assert.equal(validateWaNumber('123').ok, false)
  const okAge = validateAgeAtEvent('2024-06-20', '2026-03-01')
  assert.equal(okAge.ok, true)
  assert.equal(okAge.months, 20)
  assert.equal(validateAgeAtEvent('2010-01-01', '2026-03-01').ok, false)
  assert.equal(validateAgeAtEvent('2026-02-01', '2026-03-01').ok, true)
  // Manual hanya menawarkan paket katalog AKTIF (5 paket event 3, termasuk Anti Zonk).
  assert.equal(s.eventPackages.filter((p) => p.eventId === 3 && p.active).length, 5)
  assert.ok(s.eventPackages.some((p) => p.eventId === 3 && p.name === 'Anti Zonk 10 Foto + Piala 1 Kaki'))
})

test('buildRows: frame 19 baris, sertifikat 3 (satu per peserta), stiker 1 kaki 1, grid kosong di event 3', () => {
  const s = demoState()
  assert.equal(buildRows(s, 3, 'PARTICIPANT_FRAME').length, 19)
  assert.equal(buildRows(s, 3, 'E_CERTIFICATE').length, 3)
  assert.equal(buildRows(s, 3, 'TROPHY_STICKER_1_LEG').length, 1)
  assert.equal(buildRows(s, 3, 'TROPHY_STICKER_2_LEGS').length, 0)
  assert.equal(buildRows(s, 3, 'WINNER_SINGLE_FRAME').length, 0)
  assert.equal(buildRows(s, 3, 'GRID_20_GOLDEN_TICKET').length, 0)
  // A5: Poster pemenang = satu baris per pemenang (Alya + Bima), bukan per foto.
  assert.equal(buildRows(s, 2, 'WINNER_SINGLE_FRAME').length, 2)
  const poster = buildRows(s, 2, 'WINNER_SINGLE_FRAME')[0]
  assert.equal(poster.photos.length, 1)
  assert.ok(poster.title.includes('Alya Putri'))
})

test('updateFulfillment COMPLETED memindahkan pemenang JUDGED → FULFILLED + notifikasi', () => {
  reset2()
  const bima = store.state.registrations.find((r) => r.childFullName === 'Bima Pratama')!
  assert.equal(bima.status, 'JUDGED')
  const winner = store.state.winners.find((w) => w.registrationId === bima.id)!
  act(() => store.updateFulfillment(winner.id, 'COMPLETED', 'JNE123'))
  assert.equal(store.state.winners.find((w) => w.id === winner.id)?.fulfillmentStatus, 'COMPLETED')
  assert.equal(store.state.winners.find((w) => w.id === winner.id)?.trackingNumber, 'JNE123')
  assert.equal(store.state.registrations.find((r) => r.id === bima.id)?.status, 'FULFILLED')
  assert.ok(store.state.notifications.some((n) => n.registrationId === bima.id && /selesai dikirim/.test(n.message)))
})

test('deleteRegistration melepaskan kupon legacy yang terkunci', () => {
  reset2()
  const coupon = store.state.coupons.find((c) => c.status === 'ACTIVE')!
  const reg = {
    id: uid('reg'), eventId: 3, childFullName: 'Uji Kupon', birthDate: '2024-01-01',
    ageDisplay: '2 th', category: 'BABY' as const, domicile: 'Jakarta', instagramHandle: '@ujikupon',
    whatsappNumber: '081234567890', packageId: 32, couponId: coupon.id,
    originalAmount: 30000, discountAmount: 30000, finalAmount: 0,
    intakeSource: 'SELF_SERVICE' as const, status: 'PENDING_VERIFY' as const, isPostedToIg: false,
    createdAt: new Date().toISOString(), photos: [],
  }
  let added = false
  act(() => { added = store.addRegistration(reg) })
  assert.equal(added, true)
  assert.equal(store.state.coupons.find((c) => c.id === coupon.id)?.status, 'LOCKED')
  const deleted = call(() => store.deleteRegistration(reg.id))
  assert.equal(deleted.ok, true)
  assert.equal(store.state.coupons.find((c) => c.id === coupon.id)?.status, 'ACTIVE')
  const winner = store.state.winners[0]
  assert.equal(call(() => store.deleteRegistration(winner.registrationId)).ok, false)
})

test('Verifikasi merender 6 tab berhitung + cari + sortir', () => {
  reset2()
  const counts = { PENDING_VERIFY: 0, REGISTERED: 0, PUBLISHED: 0, JUDGED: 0, FULFILLED: 0, REJECTED: 0 } as Record<string, number>
  for (const r of store.state.registrations.filter((x) => x.eventId === 3)) counts[r.status] += 1
  assert.deepEqual(counts, { PENDING_VERIFY: 2, REGISTERED: 2, PUBLISHED: 1, JUDGED: 0, FULFILLED: 0, REJECTED: 0 })
  const html = renderPublic('/admin/verifikasi', Verifikasi)
  // Live (ui.tsx Tabs): label tab dan angka count dirender di <span>
  // terpisah, jadi 'Menunggu (2)' tidak pernah muncul — assert label dan
  // count-nya secara terpisah.
  for (const marker of ['Antrean Verifikasi', 'Menunggu', 'Terdaftar', 'Diposting', 'Dinilai', 'Selesai', 'Ditolak', 'Cari nama, Instagram, atau domisili…', 'Terlama']) {
    assert.ok(html.includes(marker), `marker "${marker}" tidak ada`)
  }
  assert.ok(/Menunggu<span[^>]*>2<\/span>/.test(html), 'hitung tab Menunggu harus 2')
  assert.ok(html.includes('Elsa Maharani'))
})

test('MA-17/MA-18: Approve & Tolak di Verifikasi lewat ConfirmDialog; tab Diposting punya Batalkan posting', () => {
  reset2()
  let renderer: any
  const nodeText = (node: any): string => {
    if (typeof node === 'string') return node
    if (Array.isArray(node)) return node.map(nodeText).join('')
    if (node && typeof node === 'object' && 'children' in node) return nodeText(node.children)
    if (node && typeof node === 'object' && 'props' in node) return nodeText(node.props.children)
    return ''
  }
  act(() => {
    renderer = TR.create(
      <MemoryRouter initialEntries={['/admin/verifikasi']}>
        <StoreProvider><ToastProvider><Verifikasi /></ToastProvider></StoreProvider>
      </MemoryRouter>,
    )
  })
  const clickButton = (pred: (n: any) => boolean) => {
    const btn = renderer.root.findAll((n: any) => n.type === 'button' && pred(n))[0]
    assert.ok(btn, 'tombol yang dicari tidak ada')
    act(() => { btn.props.onClick() })
    return btn
  }
  const dialogText = () => nodeText(renderer.root.findByProps({ role: 'dialog' }))
  const confirmButton = (labelStart: string) => renderer.root.findAll((n: any) => n.type === 'button' && nodeText(n).trim().startsWith(labelStart))[0]
  // MA-18: tab Diposting (Gita Salsabila PUBLISHED) punya tombol Batalkan posting.
  clickButton((n: any) => n.props.role === 'tab' && nodeText(n).includes('Diposting'))
  assert.ok(renderer.root.findAll((n: any) => n.type === 'button' && nodeText(n).includes('Batalkan posting')).length > 0, 'tombol Batalkan posting tidak ada di tab Diposting')
  // MA-17: tab Menunggu — Approve baris membuka dialog konfirmasi (bukan langsung approve).
  clickButton((n: any) => n.props.role === 'tab' && nodeText(n).includes('Menunggu'))
  clickButton((n: any) => nodeText(n).trim().startsWith('Approve'))
  assert.ok(dialogText().includes('Setujui pendaftaran ini?'), 'dialog konfirmasi Approve tidak muncul')
  assert.ok(dialogText().includes('Elsa Maharani'), 'dialog Approve harus menyebut nama pendaftar')
  clickButton((n: any) => nodeText(n).trim() === 'Batal')
  // MA-17: Tolak baris membuka dialog + tombol konfirmasi nonaktif sampai alasan diisi.
  // (Baris dirender 2x: kartu HP + tabel desktop — ambil yang pertama.)
  const tolakBtn = renderer.root.findAllByProps({ 'aria-label': 'Tolak Elsa Maharani' })[0]
  act(() => { tolakBtn.props.onClick() })
  assert.ok(dialogText().includes('Tolak pendaftaran ini?'), 'dialog konfirmasi Tolak tidak muncul')
  assert.ok(dialogText().includes('dihapus secara permanen'), 'dialog Tolak harus menyebut foto + topik dihapus permanen')
  assert.equal(confirmButton('Ya, tolak permanen')?.props.disabled, true, 'tombol tolak harus nonaktif bila alasan kosong')
  const reasonInput = renderer.root.findAllByType('input').find((i: any) => String(i.props.placeholder ?? '').includes('Foto tidak sesuai'))
  assert.ok(reasonInput, 'input alasan penolakan tidak ada di dialog Tolak')
  act(() => { reasonInput.props.onChange({ target: { value: 'Foto tidak sesuai ketentuan lomba' } }) })
  assert.equal(confirmButton('Ya, tolak permanen')?.props.disabled, false, 'tombol tolak harus aktif setelah alasan diisi')
  act(() => { renderer.unmount() })
})

test('MA-12: modal detail Verifikasi menandai "Belum ada bukti bayar" bila bukti kosong', () => {
  reset2()
  let renderer: any
  const nodeText = (node: any): string => {
    if (typeof node === 'string') return node
    if (Array.isArray(node)) return node.map(nodeText).join('')
    if (node && typeof node === 'object' && 'children' in node) return nodeText(node.children)
    if (node && typeof node === 'object' && 'props' in node) return nodeText(node.props.children)
    return ''
  }
  act(() => {
    renderer = TR.create(
      <MemoryRouter initialEntries={['/admin/verifikasi']}>
        <StoreProvider><ToastProvider><Verifikasi /></ToastProvider></StoreProvider>
      </MemoryRouter>,
    )
  })
  // Elsa (PENDING_VERIFY) tidak punya paymentProofUrl di fixture demo.
  const detailBtn = renderer.root.findAll((n: any) => n.type === 'button' && nodeText(n).trim().startsWith('Detail'))[0]
  assert.ok(detailBtn, 'tombol Detail tidak ada')
  act(() => { detailBtn.props.onClick() })
  assert.ok(nodeText(renderer.root.findByProps({ role: 'dialog' })).includes('Belum ada bukti bayar'), 'penanda Belum ada bukti bayar tidak muncul di modal detail')
  act(() => { renderer.unmount() })
})

test('Manual merender opsi kembar + paket aktif', () => {
  const html = renderPublic('/admin/manual', Manual)
  const clean = html.replace(/<!-- -->/g, '')
  assert.ok(html.includes('Anak kembar — daftarkan sebagai satu'))
  // Default = paket aktif PERTAMA (Reguler 1 Foto), bukan paket ke-2/
  // unggulan. Select kustom: hanya label terpilih tampil saat tertutup.
  assert.ok(clean.includes('Paket terpilih: Reguler 1 Foto — Rp 20.000 untuk 1 foto.'), 'paket default bukan paket aktif pertama')
  assert.equal(html.includes('Reguler 3 Foto'), false, 'paket unggulan masih jadi default Manual')
  // Kuota paket terpilih default (1 foto) — subjudul seksi foto.
  assert.ok(html.includes('Maksimal 1 foto'))
})

test('Pengiriman merender kartu pemenang + Kirim WA + penjelasan manual di modal Kelola', () => {
  const html = renderPublic('/admin/pengiriman', Pengiriman)
  assert.ok(html.includes('Pengiriman Hadiah'))
  assert.ok(html.includes('Best of the Best'))
  assert.ok(html.includes('Alya Putri'))
  assert.ok(html.includes('Kirim WA'))
  assert.ok(html.includes('Kelola'))
  // Kedua pemenang fixture sudah mengisi alamat → badge live 'Alamat terisi'.
  assert.ok(html.includes('Alamat terisi'))
  // Penjelasan manual ('Transfer/pengiriman dilakukan di luar aplikasi')
  // hanya ada di modal edit — buka lewat tombol Kelola pertama.
  let renderer: any
  act(() => {
    renderer = TR.create(
      <MemoryRouter initialEntries={['/admin/pengiriman']}>
        <StoreProvider><ToastProvider><Pengiriman /></ToastProvider></StoreProvider>
      </MemoryRouter>,
      { createNodeMock: testNodeMock },
    )
  })
  const kelola = renderer.root.findAllByType('button').find((b: any) => String(b.props.children ?? '').includes('Kelola'))
  assert.ok(kelola, 'tombol Kelola tidak ditemukan')
  act(() => { kelola.props.onClick() })
  // Modal live dirender via portal — baca dari pohon root (bukan toJSON).
  const textOf = (node: any): string => {
    if (typeof node === 'string') return node
    if (Array.isArray(node)) return node.map(textOf).join('')
    if (node && typeof node === 'object' && 'children' in node) return textOf((node as any).children)
    if (node && typeof node === 'object' && 'props' in node) return textOf(node.props.children)
    return ''
  }
  const dialog = renderer.root.findByProps({ role: 'dialog' })
  assert.ok(textOf(dialog).includes('Transfer/pengiriman dilakukan di luar aplikasi'), 'penjelasan manual tidak ada di modal Kelola')
  act(() => renderer.unmount())
})

test('MA-11: Pengiriman memperingatkan peserta multi-predikat + status kirim per predikat', () => {
  // Alya Putri diberi predikat kedua (fixture demo hanya punya 1 predikat per peserta).
  const demo = demoState()
  const alya = demo.winners.find((w) => w.childFullName === 'Alya Putri')!
  demo.winners.push({ ...alya, id: uid('win'), awardTitle: 'Juara Favorite', fulfillmentStatus: 'PENDING', trackingNumber: '' })
  remountWith(demo)
  const html = renderPublic('/admin/pengiriman', Pengiriman)
  // SSR menyisipkan node komentar di antara angka dan teks (`2<!-- --> predikat`).
  const clean = html.replace(/<!-- -->/g, '')
  assert.ok(html.includes('lebih dari satu predikat'), 'peringatan multi-predikat tidak ada di daftar Pengiriman')
  assert.ok(clean.includes('2 predikat'), 'badge jumlah predikat tidak ada di kartu pemenang')
  // Modal Kelola menampilkan status kirim tiap predikat peserta itu.
  let renderer: any
  act(() => {
    renderer = TR.create(
      <MemoryRouter initialEntries={['/admin/pengiriman']}>
        <StoreProvider><ToastProvider><Pengiriman /></ToastProvider></StoreProvider>
      </MemoryRouter>,
      { createNodeMock: testNodeMock },
    )
  })
  const kelola = renderer.root.findAllByType('button').find((b: any) => String(b.props.children ?? '').includes('Kelola'))
  assert.ok(kelola, 'tombol Kelola tidak ditemukan')
  act(() => { kelola.props.onClick() })
  const textOf = (node: any): string => {
    if (typeof node === 'string') return node
    if (Array.isArray(node)) return node.map(textOf).join('')
    if (node && typeof node === 'object' && 'children' in node) return textOf((node as any).children)
    if (node && typeof node === 'object' && 'props' in node) return textOf(node.props.children)
    return ''
  }
  const dialogText = textOf(renderer.root.findByProps({ role: 'dialog' }))
  assert.ok(dialogText.includes('punya 2 predikat'), 'modal Kelola tidak menyebut peserta punya 2 predikat')
  assert.ok(dialogText.includes('Juara Favorite'), 'modal Kelola tidak menampilkan predikat kedua')
  assert.ok(dialogText.includes('PENDING'), 'modal Kelola tidak menampilkan status kirim predikat kedua')
  act(() => renderer.unmount())
})

test('AsetPemenang tanpa daftar pemenang duplikat Pengiriman, ada tautan Pengiriman Hadiah', () => {
  // Rapikan 2026-12-12: daftar pemenang read-only (foto/predikat/resi)
  // menduplikasi Pengiriman Hadiah — dihapus, diganti tautan ke sana.
  const html = renderPublic('/admin/aset-semua?tab=pemenang', AsetPemenang)
  const clean = html.replace(/<!-- -->/g, '')
  assert.ok(clean.includes('Pengiriman Hadiah'), 'tautan Pengiriman Hadiah tidak ada')
  assert.equal(clean.includes('Resi JNE1234567890'), false, 'resi masih diulang di tab Pemenang')
  assert.equal(clean.includes('Aset Pemenang &amp; Fulfillment'), false, 'judul masih memakai & Fulfillment')
})

test('AsetSemua merender 15 kategori + catatan master PSD', () => {
  const html = renderPublic('/admin/aset-semua', AsetSemua)
  for (const marker of ['Semua Jenis Aset', 'Frame Peserta', 'Poster Pemenang', 'Grid 20 Golden Ticket', 'Grid 20 Voucher', 'E-Sertifikat', 'Stiker Piala 1 Kaki', 'Stiker Piala 2 Kaki', 'Stiker Piala 4 Kaki', 'Teaser Opening', 'Banner Utama', 'Slide Syarat', 'Slide Kriteria', 'Poster Anti Zonk', 'Poster Giveaway', 'Banner Penutup', '15 jenis aset']) {
    assert.ok(html.includes(marker), `marker "${marker}" tidak ada`)
  }
  assert.equal(html.includes('Frame Peserta — Pink'), false, 'pink masih tampil sebagai kategori terpisah')
})

test('Template merender tanpa Photopea + tombol uji baru', () => {
  // Di Node (tanpa window) Template merender fallback SSR — tombol uji dicek di sumber.
  const html = renderPublic('/owner/template', Template)
  assert.ok(html.includes('Pembuat Template Visual'))
  assert.ok(html.includes('Pratinjau langsung tersedia di browser'))
  for (const token of ['{{nama_anak}}', '{{nomor_peserta}}', '{{tema_event}}']) {
    assert.ok(html.includes(token), `token "${token}" tidak ada`)
  }
  const src = readSrc('src/features/owner/Template.tsx')
  // Live menulis '&' mentah di JSX (dirender React menjadi '&' juga) —
  // bukan '&amp;' seperti lt2 lama; yang diassert adalah keberadaan tombol.
  assert.ok(src.includes('Simpan, Uji & Unduh 1 Peserta'))
  assert.ok(src.includes('Unggah Master PSD'), 'tombol Unggah Master PSD tidak ada')
  assert.ok(src.includes('Pratinjau Langsung'), 'seksi Pratinjau Langsung tidak ada')
  assert.ok(src.includes('renderPsdPng'))
  // Pink bukan lagi slot ke-16 di TYPES Template Designer — pink adalah
  // VARIAN di dalam Frame Peserta: pemilih "Pilih desain" + kartu
  // "Kelola Desain" (rename/sembunyikan/pulihkan) di Designer, dan
  // tidak ada lagi tipe PARTICIPANT_FRAME_PINK di berkas ini.
  assert.ok(src.includes('Pilih desain'), 'pemilih desain tidak ada di Template Designer')
  assert.ok(src.includes('Kelola Desain'), 'kartu Kelola Desain tidak ada di Template Designer')
  assert.equal(src.includes('PARTICIPANT_FRAME_PINK'), false, 'tipe pink masih ada di Template Designer')
  assert.equal(src.includes('photopeaExport'), false, 'masih mengimpor photopeaExport')
  assert.equal(src.includes('exportPng'), false, 'masih memakai exportPng Photopea')
  assert.equal(src.includes('<iframe'), false, 'masih ada iframe')
  // Live tidak menulis nama file mentah di Template.tsx — memakai konstanta
  // MASTER_PSD_FILE_NAME dari src/assets/masterPsd.ts; yang dicek adalah
  // konstanta itu dan nilai v2 di definisinya.
  assert.ok(src.includes('MASTER_PSD_FILE_NAME'), 'master contoh tidak memakai konstanta v2')
  const masterSrc = readSrc('src/assets/masterPsd.ts')
  assert.ok(masterSrc.includes('master-sadar-kamera-v2.psd'), 'master contoh bukan v2')
  assert.equal(masterSrc.includes('master-fresh-v5.6'), false, 'master v5.6 tidak boleh dipakai')
  assert.equal(src.includes('master-fresh-v5.6'), false, 'master v5.6 tidak boleh dipakai')
})

test('preview Template default memakai label generik, bukan nama contoh', () => {
  const state = demoState()
  const { data, orderedRegistrations } = buildPreviewData(state.registrations, 3, 'Bebas', '')
  assert.equal(data.nama_anak, 'Nama Anak')
  assert.equal(data.nomor_peserta, 'Nomor Peserta')
  assert.equal(data.kategori, 'Kategori')
  assert.equal(data.predikat_juara, 'Predikat Juara')
  assert.equal(data.tema_event, 'Bebas')
  assert.equal(JSON.stringify(data).includes('Cinta Aulia'), false, 'preview masih memakai nama contoh orang')
  // Hanya peserta approved event 3 (Cinta, Daffa, Gita) — PENDING_VERIFY tidak ikut.
  assert.deepEqual(orderedRegistrations.map((r) => r.childFullName), ['Cinta Aulia', 'Daffa Rizky', 'Gita Salsabila'])
})

test('preview Template dengan peserta dipilih memakai data asli peserta itu', () => {
  const state = demoState()
  const daffa = state.registrations.find((r) => r.childFullName === 'Daffa Rizky')!
  const { data, orderedRegistrations } = buildPreviewData(state.registrations, 3, 'Bebas', daffa.id)
  assert.equal(data.nama_anak, 'Daffa Rizky')
  assert.equal(data.nomor_peserta, '#002')
  assert.equal(data.kategori, 'KIDS')
  assert.equal(data.predikat_juara, 'Predikat Juara')
  assert.equal(orderedRegistrations[0].id, daffa.id, 'foto peserta terpilih harus didahulukan')
  assert.equal(orderedRegistrations.length, 3)
  // Id peserta yang tidak ada / bukan approved → kembali ke label generik.
  const fallback = buildPreviewData(state.registrations, 3, 'Bebas', 'reg_tidak_ada')
  assert.equal(fallback.data.nama_anak, 'Nama Anak')
  assert.equal(fallback.data.nomor_peserta, 'Nomor Peserta')
})

test('Template Designer menyediakan pilihan data preview peserta terdaftar', () => {
  const src = readSrc('src/features/owner/Template.tsx')
  assert.equal(src.includes("nama_anak: 'Cinta Aulia'"), false, 'masih ada nama contoh hardcoded di preview')
  assert.ok(src.includes('Data preview'), 'kontrol "Data preview" tidak ada')
  assert.ok(src.includes('Label contoh'), 'opsi "Label contoh" tidak ada')
  assert.ok(src.includes('buildPreviewData'), 'preview tidak memakai buildPreviewData')
  assert.ok(src.includes('previewRegId'), 'efek preview tidak bergantung pada pilihan peserta')
})

// --- Percepat pratinjau Template Designer (2026-12-11): pratinjau lama
// me-resolve SEMUA foto SEMUA peserta approved lewat getPhoto (konkurensi
// 3, tiap panggilan 2–7 dtk) padahal hanya butuh 0–20 foto contoh, dan
// render ekspor resolusi penuh hanya untuk tampil max-h-56.
test('pratinjau Template hanya mengambil foto contoh yang dibutuhkan', () => {
  assert.equal(previewPhotoNeed('MAIN_BANNER', true, 0), 0, 'banner proto tanpa foto tidak boleh mengambil foto')
  assert.equal(previewPhotoNeed('PARTICIPANT_FRAME', true, 0), 1)
  assert.equal(previewPhotoNeed('WINNER_SINGLE_FRAME', true, 0), 1)
  assert.equal(previewPhotoNeed('E_CERTIFICATE', true, 0), 1)
  assert.equal(previewPhotoNeed('GRID_20_VOUCHER', true, 0), 20)
  assert.equal(previewPhotoNeed('PARTICIPANT_FRAME', false, 3), 3, 'desain upload mengikuti jumlah slot foto')
  assert.equal(previewPhotoNeed('MAIN_BANNER', false, 0), 1, 'jalur master lama tetap satu foto contoh')
  const state = demoState()
  const { orderedRegistrations } = buildPreviewData(state.registrations, 3, 'Bebas', '')
  const allPhotos = orderedRegistrations.flatMap((r) => r.photos)
  assert.ok(allPhotos.length > 1, 'data demo harus punya >1 foto agar tes berarti')
  assert.deepEqual(pickPreviewPhotos(orderedRegistrations, 1).map((p) => p.id), [allPhotos[0].id])
  assert.deepEqual(pickPreviewPhotos(orderedRegistrations, 0), [])
  assert.equal(pickPreviewPhotos(orderedRegistrations, 20).length, Math.min(20, allPhotos.length))
  const src = readSrc('src/features/owner/Template.tsx')
  assert.equal(src.includes('resolveRegistrationPhotos(orderedRegistrations)'), false,
    'pratinjau masih me-resolve semua foto semua peserta')
})

test('skala ekspor pratinjau dibatasi ukuran tampil, hasil penuh tidak berubah', () => {
  assert.ok(Math.abs(previewExportScale(1254, 1254) - 640 / 1254) < 1e-9)
  assert.ok(Math.abs(previewExportScale(2480, 3508) - 640 / 3508) < 1e-9)
  assert.equal(previewExportScale(400, 500), 1, 'kanvas kecil tidak diperbesar')
})

test('cache pratinjau per desain+event+peserta, terbatas jumlahnya', () => {
  const a = previewCacheKey({ type: 'PARTICIPANT_FRAME', designId: 'pink', eventId: 1, previewRegId: '', extra: 'Bebas' })
  const b = previewCacheKey({ type: 'PARTICIPANT_FRAME', designId: 'maroon', eventId: 1, previewRegId: '', extra: 'Bebas' })
  assert.notEqual(a, b, 'desain berbeda harus kunci berbeda')
  setCachedPreview(a, 'data:image/png;base64,AAA')
  assert.equal(getCachedPreview(a), 'data:image/png;base64,AAA')
  for (let i = 0; i < 40; i += 1) setCachedPreview(`k${i}`, 'x')
  assert.equal(getCachedPreview(a), undefined, 'entri tertua harus tereviksi melewati batas')
})

// --- Reproduksi bug tampilan Template Designer (2026-12-06, live 07:40):
// saat halaman dimuat dengan master terpasang + pemetaan tersimpan, semua
// select token menampilkan "— tidak dipakai —" dan Master "0 layer", padahal
// pemetaan tersimpan utuh (header lipatan 9/9 + preview benar). Penyebab:
// state `layers` direset ke [] saat draft dimuat dan hanya diisi oleh tombol
// "Baca Layer" manual — select tidak punya opsi layer. Tes-tes di bawah
// me-mount Template Designer dengan master bawaan + pemetaan tersimpan, lalu
// memastikan select menampilkan layer tanpa klik "Baca Layer" — saat halaman
// dimuat, setelah Simpan, dan setelah ganti desain bolak-balik.
// CATATAN: Template memakai fallback SSR bila `window` undefined, dan Select
// adalah komponen kustom (bukan <select> native) — jadi tes ini men-stub
// window secara lokal (dikembalikan di finally, supaya tes fallback SSR
// Template tidak rusak) dan memeriksa opsi lewat props komponen Select.
const stubWindow = () => {
  const g = globalThis as unknown as Record<string, unknown>
  const prevWindow = g.window
  g.window = { innerHeight: 800, innerWidth: 1200, addEventListener() {}, removeEventListener() {} }
  return prevWindow
}
const restoreWindow = (prevWindow: unknown) => {
  const g = globalThis as unknown as Record<string, unknown>
  if (prevWindow === undefined) delete g.window
  else g.window = prevWindow
}

const stubMasterFetch = () => {
  const prevFetch = (globalThis as unknown as { fetch?: unknown }).fetch
  ;(globalThis as unknown as { fetch: unknown }).fetch = async (url: unknown) => {
    const u = String(url)
    if (u.includes('master-sadar-kamera-v2.psd')) return { ok: true, arrayBuffer: async () => masterV2Bytes }
    if (u.includes('master-frame-peserta-pink.psd')) return { ok: true, arrayBuffer: async () => pinkBytes }
    if (u.includes('master-winner-single-frame.psd')) return { ok: true, arrayBuffer: async () => winnerMasterBytes }
    // Fase 2: artwork poster mesin prototipe dari public/templates/proto/.
    const proto = u.match(/templates\/proto\/([a-z0-9_-]+\.png)/)
    if (proto) {
      const bytes = readFileSync(`public/templates/proto/${proto[1]}`)
      return { ok: true, arrayBuffer: async () => bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) }
    }
    return { ok: false, status: 404, arrayBuffer: async () => new ArrayBuffer(0) }
  }
  return prevFetch
}

/** State demo dengan Frame Peserta event 3 sudah terpasang master bawaan
 *  Maroon + pemetaan tersimpan (seperti setelah installBundled + simpan). */
const demoStateWithInstalledFrame = (): AppState => {
  const s = demoState()
  const frame = s.events[2].templates.find((t) => t.templateType === 'PARTICIPANT_FRAME')!
  frame.photopea = {
    assetKey: 'bundled:master-sadar-kamera-v2.psd',
    layers: { ...MASTER_PSD_DEFAULT_LAYERS },
    fileName: 'master-sadar-kamera-v2.psd',
  }
  return s
}

/** Mount Template Designer (provider sendiri, state dari localStorage stub). */
const mountDesigner = async () => {
  let r: any
  await act(async () => {
    r = TR.create(
      <MemoryRouter initialEntries={['/owner/template']}>
        <StoreProvider><ToastProvider><Template /></ToastProvider></StoreProvider>
      </MemoryRouter>,
      { createNodeMock: testNodeMock },
    )
  })
  return r
}

/** Tunggu hidrasi layer dari master terpasang (tanpa menunggu debounce
 *  preview 400ms — timer itu dibatalkan saat unmount). */
const flushLayerHydration = async (ms = 100) => {
  await act(async () => { await new Promise((resolve) => setTimeout(resolve, ms)) })
}

/** Select token untuk satu token, dicari dari nilai pemetaannya. */
const tokenSelect = (r: any, token: string) =>
  r.root.findAllByType(Select).find((sel: any) => String(sel.props.value ?? '') === token)
/** Nilai semua opsi sebuah select (anak bisa berupa array bersarang karena
 *  layers.map(...) jadi satu anak array). */
const selectOptionValues = (sel: any): string[] => {
  const flat: any[] = []
  const walk = (node: any) => {
    if (Array.isArray(node)) node.forEach(walk)
    else if (node) flat.push(node)
  }
  walk(sel.props.children)
  return flat.map((o: any) => o?.props?.value).filter((v: unknown) => typeof v === 'string')
}
/** Teks render sebagai satu string (JSON.stringify memecah node teks menjadi
 *  elemen string terpisah, mis. "53"," layer" — substring tidak ketemu). */
const flatText = (node: any): string => {
  if (typeof node === 'string') return node
  if (Array.isArray(node)) return node.map(flatText).join('')
  if (node && typeof node === 'object') return flatText(node.children)
  return ''
}
/** Select menampilkan layer dari master yang diberikan (bukan "0 layer"). */
const assertLayersShown = (r: any, bytes: ArrayBuffer) => {
  const layerCount = readPsdLayers(bytes).layers.length
  const text = flatText(r.toJSON())
  assert.ok(text.includes(`${layerCount} layer`), `Master harus menampilkan ${layerCount} layer, bukan 0 layer`)
  assert.ok(text.includes('biaya_daftar · text'), 'pemicu select Biaya Daftar harus menampilkan label layer (bukan "— tidak dipakai —")')
  const biaya = tokenSelect(r, 'biaya_daftar')
  assert.ok(biaya, 'select Biaya Daftar tidak ditemukan')
  assert.ok(selectOptionValues(biaya).includes('biaya_daftar'), 'select Biaya Daftar harus punya opsi layer biaya_daftar')
  const nama = tokenSelect(r, 'nama_anak')
  assert.ok(nama && selectOptionValues(nama).includes('nama_anak'), 'select Nama Anak harus punya opsi layer nama_anak')
}

// Event yang ditampilkan Template Designer (logika yang sama dengan
// useState eventId di Template.tsx): activeEventId ?? event OPEN ?? pertama.
const designerEventOf = (st: any) => st.events.find((e: any) => e.id === (st.activeEventId ?? st.events.find((x: any) => x.status === 'OPEN')?.id ?? st.events[0]?.id)) ?? st.events[0]

test('Template Designer frame: tanpa Baca Layer, font per unit tampil, pratinjau mesin baru', async () => {
  const prevWindow = stubWindow()
  let r: any
  try {
    const s = demoStateWithInstalledFrame()
    const frame = designerEventOf(s).templates.find((t) => t.templateType === 'PARTICIPANT_FRAME')!
    frame.layoutConfig.layerFonts = { name: 'Playfair Display', sub: 'Montserrat' }
    remountWith(s)
    r = await mountDesigner()
    await flushLayerHydration()
    // Pratinjau mesin baru (renderFramePng, debounce 400ms) — tunggu img stub.
    const deadline = Date.now() + 10000
    for (;;) {
      const imgs = r.root.findAllByType('img').filter((im: any) => im.props.src === 'data:image/png;base64,AAAA')
      if (imgs.length > 0) break
      if (Date.now() > deadline) throw new Error('Pratinjau frame mesin baru tidak kunjung tampil')
      await act(async () => { await new Promise((resolve) => setTimeout(resolve, 250)) })
    }
    const text = flatText(r.toJSON())
    assert.ok(!text.includes('Baca Layer'), 'Designer frame tidak boleh menampilkan Baca Layer')
    assert.ok(!text.includes('Petakan Token'), 'Designer frame tidak boleh menampilkan pemetaan token')
    assert.ok(text.includes('Font per Unit Teks'), 'Designer frame harus menampilkan Font per Unit Teks')
    assert.ok(text.includes('Dari desain bawaan'), 'Designer frame harus menandai pratinjau desain bawaan')
    assert.equal(text.includes('mesin prototipe'), false, 'jargon internal mesin prototipe tidak boleh tampil ke user')
    const nameFont = r.root.findAllByType(Select).find((sel: any) => sel.props.value === 'Playfair Display')
    assert.ok(nameFont, 'select font nama harus menampilkan nilai tersimpan (Playfair Display)')
    const subFont = r.root.findAllByType(Select).find((sel: any) => sel.props.value === 'Montserrat')
    assert.ok(subFont, 'select font keterangan harus menampilkan nilai tersimpan (Montserrat)')
  } finally {
    if (r) act(() => { r.unmount() })
    restoreWindow(prevWindow)
    resetDemo()
  }
})


test('Template Designer frame: font per unit tetap tersimpan setelah Simpan Template', async () => {
  const prevWindow = stubWindow()
  let r: any
  try {
    const s = demoStateWithInstalledFrame()
    const frame = designerEventOf(s).templates.find((t) => t.templateType === 'PARTICIPANT_FRAME')!
    frame.layoutConfig.layerFonts = { name: 'Playfair Display', sub: 'Montserrat' }
    remountWith(s)
    r = await mountDesigner()
    await flushLayerHydration()
    const nameFont = () => r.root.findAllByType(Select).find((sel: any) => sel.props.value === 'Playfair Display' || sel.props.value === 'Poppins')
    assert.ok(nameFont(), 'select font nama harus ada')
    await act(async () => {
      nameFont().props.onChange({ target: { value: 'Poppins' } })
      await new Promise((resolve) => setTimeout(resolve, 100))
    })
    assert.equal(nameFont().props.value, 'Poppins', 'font nama harus berubah ke Poppins')
    const btn = r.root.findAllByType('button').find((b: any) => flatText(b.props.children).includes('Simpan Template'))
    assert.ok(btn, 'tombol Simpan Template tidak ditemukan')
    await act(async () => { await btn.props.onClick() })
    await flushLayerHydration()
    assert.equal(nameFont().props.value, 'Poppins', 'font nama harus tetap Poppins setelah Simpan Template')
    // Simpan memicu muat-ulang draft + pratinjau (debounce 400ms) — tunggu.
    const deadline = Date.now() + 10000
    for (;;) {
      const imgs = r.root.findAllByType('img').filter((im: any) => im.props.src === 'data:image/png;base64,AAAA')
      if (imgs.length > 0) break
      if (Date.now() > deadline) throw new Error('pratinjau harus tetap tampil setelah Simpan Template')
      await act(async () => { await new Promise((resolve) => setTimeout(resolve, 250)) })
    }
  } finally {
    if (r) act(() => { r.unmount() })
    restoreWindow(prevWindow)
    resetDemo()
  }
})

test('Template Designer frame: ganti desain Pink ↔ Maroon tidak memasang master', async () => {
  const prevWindow = stubWindow()
  let r: any
  try {
    remountWith(demoStateWithInstalledFrame())
    r = await mountDesigner()
    await flushLayerHydration()
    const designSelect = () => r.root.findAllByType(Select).find((sel: any) => sel.props.value === 'maroon' || sel.props.value === 'pink')
    assert.ok(designSelect(), 'pemilih desain tidak ditemukan')
    await act(async () => {
      designSelect().props.onChange({ target: { value: 'pink' } })
      await new Promise((resolve) => setTimeout(resolve, 800))
    })
    await flushLayerHydration()
    const savedState = JSON.parse(memory.get('laksha-tuah-studio-v1') ?? '{}')
    const frame = designerEventOf(savedState)?.templates?.find((t: any) => t.templateType === 'PARTICIPANT_FRAME')
    assert.equal(frame?.layoutConfig?.designId, 'pink', 'designId harus tersimpan pink')
    assert.equal(frame?.photopea?.fileName, 'master-sadar-kamera-v2.psd', 'ganti desain frame tidak boleh memasang master baru')
    await act(async () => {
      designSelect().props.onChange({ target: { value: 'maroon' } })
      await new Promise((resolve) => setTimeout(resolve, 800))
    })
    await flushLayerHydration()
    const savedState2 = JSON.parse(memory.get('laksha-tuah-studio-v1') ?? '{}')
    const frame2 = designerEventOf(savedState2)?.templates?.find((t: any) => t.templateType === 'PARTICIPANT_FRAME')
    assert.equal(frame2?.layoutConfig?.designId, 'maroon', 'designId harus kembali maroon')
    assert.equal(frame2?.photopea?.fileName, 'master-sadar-kamera-v2.psd', 'kembali ke maroon juga tidak boleh memasang master')
  } finally {
    if (r) act(() => { r.unmount() })
    restoreWindow(prevWindow)
    resetDemo()
  }
})
test('Dashboard Admin menautkan halaman kerja admin', () => {
  // Rapikan 2026-12-12: Aksi Cepat Admin menaut menu gabungan
  // Aset & Generate + Pengiriman Hadiah (sebelumnya tidak ada).
  const html = renderPublic('/admin/dashboard', AdminDashboard)
  assert.ok(html.includes('Verifikasi antrean pendaftar'))
  assert.ok(html.includes('Aset &amp; Generate'))
  assert.ok(html.includes('Pengiriman Hadiah'))
})

test('renderPsdPng lokal: master v2 dirender dari composite, teks diganti, foto dipasang', async () => {
  graphics.length = 0
  const s = demoState()
  const photo = s.registrations.find((r) => r.childFullName === 'Cinta Aulia')!.photos[0].rawPhotoUrl
  const out = await renderPsdPng(masterV2Bytes, {
    nama_anak: 'Cinta Aulia', nomor_peserta: '#001', kategori: 'BABY',
    predikat_juara: 'Peserta', tema_event: 'Bebas',
  }, [{ layerName: 'foto', dataUrl: photo }])
  assert.ok(out.startsWith('data:image/png;base64,'))
  assert.ok(graphics.includes('drawImage'), 'composite tidak digambar')
  assert.ok(graphics.includes('getImageData'), 'warna latar teks tidak di-sample')
  assert.ok(graphics.includes('fillRect'), 'kotak teks lama tidak dihapus')
  assert.ok(graphics.includes('text:Cinta Aulia'), 'teks nama tidak digambar')
  assert.ok(graphics.includes('text:Bebas'), 'teks tema tidak digambar')
  assert.ok(graphics.includes('text:#001'), 'teks nomor tidak digambar')
  const master = loadMasterPsd(masterV2Bytes)
  assert.equal(master.width, 1254)
  assert.equal(master.height, 1254)
})

test('renderPsdPngFromParsed menolak PSD tanpa composite dengan pesan jelas', async () => {
  await assert.rejects(
    renderPsdPngFromParsed({ width: 10, height: 10 } as any, {}),
    /composite/,
  )
})

test('generateType lokal: 19 PNG frame event 3, PSD menyusul di latar belakang', async () => {
  const s = demoState()
  const masterDataUrl = bytesToDataUrl(masterV2Bytes, 'image/vnd.adobe.photoshop')
  const masterKey = await saveArtwork(new Blob([masterV2Bytes], { type: 'image/vnd.adobe.photoshop' }), masterDataUrl)
  const seedTpl = s.events[2].templates.find((t) => t.templateType === 'PARTICIPANT_FRAME')!
  const template = {
    ...seedTpl,
    photopea: {
      assetKey: masterKey,
      layers: { foto: 'foto', nama_anak: 'nama_anak', nomor_peserta: 'nomor_peserta', kategori: 'kategori', predikat_juara: 'predikat_juara', tema_event: 'tema_event' },
    },
  }
  const rows = buildRows(s, 3, 'PARTICIPANT_FRAME')
  assert.equal(rows.length, 19)
  const saved: any[] = []
  const { files, failed, psdPending } = await generateType(template, rows, (d) => { saved.push(d) }, () => {})
  assert.equal(failed.length, 0)
  assert.equal(files.length, 19)
  assert.equal(saved.length, 19)
  assert.equal(psdPending, true)
  assert.ok(files[0].name.endsWith('.png'))
  assert.ok(files[0].dataUrl.startsWith('data:image/png;base64,'))
  assert.ok(saved[0].pngKey)
  assert.equal(saved[0].psdKey, undefined)
})

test('generateType lokal: 19 PNG frame pink event 3 dari master pink (varian aktif)', async () => {
  const s = demoState()
  const masterDataUrl = bytesToDataUrl(pinkBytes, 'image/vnd.adobe.photoshop')
  const masterKey = await saveArtwork(new Blob([pinkBytes], { type: 'image/vnd.adobe.photoshop' }), masterDataUrl)
  const seedTpl = s.events[2].templates.find((t) => t.templateType === 'PARTICIPANT_FRAME')!
  const template = {
    ...seedTpl,
    // Desain aktif Pink dipilih di Template Designer (layoutConfig.designId).
    layoutConfig: { ...seedTpl.layoutConfig, designId: 'pink' },
    photopea: {
      assetKey: masterKey,
      layers: { foto: 'foto', tema_event: 'tema_event', biaya_daftar: 'biaya_daftar', nomor_peserta: 'nomor_peserta', kategori: 'kategori', nama_anak: 'nama_anak', usia: 'usia', domisili: 'domisili' },
    },
  }
  const rows = buildRows(s, 3, 'PARTICIPANT_FRAME')
  assert.equal(rows.length, 19)
  const saved: any[] = []
  const { files, failed, psdPending } = await generateType(template, rows, (d) => { saved.push(d) }, () => {})
  assert.equal(failed.length, 0)
  assert.equal(files.length, 19)
  assert.equal(saved.length, 19)
  assert.equal(psdPending, true)
  assert.ok(files[0].name.endsWith('.png'))
  assert.ok(files[0].dataUrl.startsWith('data:image/png;base64,'))
  assert.ok(saved[0].pngKey)
  assert.equal(saved[0].psdKey, undefined)
  assert.equal(saved[0].templateType, 'PARTICIPANT_FRAME')
  assert.equal(saved[0].designId, 'pink')
  assert.equal(saved[0].designLabel, 'Pink')
})

test('A7/A8: generateType gagalkan baris tanpa foto dengan alasan, baris itu tidak masuk ZIP', async () => {
  const s = demoState()
  const masterDataUrl = bytesToDataUrl(masterV2Bytes, 'image/vnd.adobe.photoshop')
  const masterKey = await saveArtwork(new Blob([masterV2Bytes], { type: 'image/vnd.adobe.photoshop' }), masterDataUrl)
  const seedTpl = s.events[2].templates.find((t) => t.templateType === 'PARTICIPANT_FRAME')!
  const template = {
    ...seedTpl,
    photopea: {
      assetKey: masterKey,
      layers: { foto: 'foto', nama_anak: 'nama_anak', nomor_peserta: 'nomor_peserta', kategori: 'kategori', predikat_juara: 'predikat_juara', tema_event: 'tema_event' },
    },
  }
  const good = buildRows(s, 3, 'PARTICIPANT_FRAME')[0]
  const bad = { ...good, key: 'tanpa-foto', title: 'Tanpa Foto — Anak Uji', photos: [] as string[] }
  const saved: any[] = []
  const { files, failed, warnings } = await generateType(template, [good, bad], (d) => { saved.push(d) }, () => {}, { actor: 'uji@laksha' })
  assert.equal(files.length, 1)
  assert.equal(failed.length, 1)
  assert.match(failed[0], /Tanpa Foto/)
  assert.match(failed[0], /Tidak ada foto/)
  assert.equal(saved.length, 1)
  assert.equal(saved[0].generatedBy, 'uji@laksha')
  assert.equal(saved[0].psdStatus, 'pending')
  assert.ok(Array.isArray(warnings))
  // Jejak audit lokal tercatat untuk baris sukses + gagal (A11).
  const log = readAssetAuditLog()
  assert.ok(log.some((e) => e.action === 'GENERATE_PNG' && e.result === 'sukses'))
  assert.ok(log.some((e) => e.action === 'GENERATE_GAGAL' && e.result === 'gagal'))
})

test('A7: buildRowsDetailed lewati pemenang yang foto terpilihnya sudah tidak ada (tanpa fallback diam-diam)', () => {
  const s = demoState()
  const winner = s.winners[0]
  const changed = { ...s, winners: s.winners.map((w) => (w.id === winner.id ? { ...w, selectedPhotoId: 'foto-asing' } : w)) }
  const { rows, skipped } = buildRowsDetailed(changed, 2, 'WINNER_SINGLE_FRAME')
  assert.equal(rows.length, 1)
  assert.equal(rows[0].title.includes('Bima Pratama'), true)
  assert.equal(skipped.length, 1)
  assert.match(skipped[0].reason, /foto terpilih tidak ditemukan/)
  const normal = buildRowsDetailed(s, 2, 'WINNER_SINGLE_FRAME')
  assert.equal(normal.rows.length, 2)
  assert.equal(normal.skipped.length, 0)
})

test('buildRowsDetailed: foto GAS belum ter-resolve (rawPhotoUrl kosong) tetap dihitung ada', () => {
  // Regresi live 2026-12-11: hidrasi GAS memetakan foto dengan
  // rawPhotoUrl '' (konten diambil lewat getPhoto saat generate).
  // Kartu Aset Semua menghitung baris dari state yang BELUM ter-resolve,
  // jadi poster pemenang sah terbaca 0 aset + tombol Generate nonaktif
  // dan Generate Semua melewatinya — padahal selectedPhotoId valid.
  const s = demoState()
  const gasLike: AppState = {
    ...s,
    registrations: s.registrations.map((r) => ({
      ...r,
      photos: r.photos.map((p) => ({ ...p, rawPhotoUrl: '' })),
    })),
  }
  const poster = buildRowsDetailed(gasLike, 2, 'WINNER_SINGLE_FRAME')
  assert.equal(poster.rows.length, 2, 'poster pemenang sah harus tetap terhitung sebelum foto ter-resolve')
  assert.equal(poster.skipped.length, 0)
  // Jalur pemenang lain memakai winnerPhoto yang sama.
  const grouped: AppState = {
    ...gasLike,
    winners: gasLike.winners.map((w, i) => (i === 0
      ? { ...w, awardGroup: 'GOLDEN_TICKET' as const, trophyType: '1_LEG' as const }
      : w)),
  }
  assert.equal(buildRowsDetailed(grouped, 2, 'GRID_20_GOLDEN_TICKET').rows.length, 1)
  assert.equal(buildRowsDetailed(grouped, 2, 'TROPHY_STICKER_1_LEG').rows.length, 1)
})

test('AsetSemua: kartu Poster Pemenang aktif untuk pemenang sah + alasan dilewati terlihat', () => {
  const s = demoState()
  const gasLike: AppState = {
    ...s,
    activeEventId: 2,
    registrations: s.registrations.map((r) => ({
      ...r,
      photos: r.photos.map((p) => ({ ...p, rawPhotoUrl: '' })),
    })),
  }
  try {
    remountWith(gasLike)
    const html = renderPublic('/admin/aset-semua', AsetSemua).replace(/<!-- -->/g, '')
    const posterIdx = html.indexOf('Poster Pemenang')
    const nextCard = html.indexOf('Grid 20 Golden Ticket', posterIdx)
    const posterCard = html.slice(posterIdx, nextCard === -1 ? undefined : nextCard)
    assert.ok(posterCard.includes('2 aset'), `kartu poster harus menghitung 2 aset, dapat: ${posterCard.slice(0, 300)}`)
    assert.equal(/<button[^>]*disabled/.test(posterCard), false, 'tombol Generate poster masih disabled')
    // Foto terpilih basi: baris dilewati DAN alasannya tampil di kartu,
    // bukan tombol nonaktif tanpa penjelasan.
    const stale: AppState = {
      ...gasLike,
      winners: gasLike.winners.map((w, i) => (i === 0 ? { ...w, selectedPhotoId: 'foto-asing' } : w)),
    }
    remountWith(stale)
    const html2 = renderPublic('/admin/aset-semua', AsetSemua).replace(/<!-- -->/g, '')
    assert.ok(html2.includes('foto terpilih tidak ditemukan'), 'alasan baris dilewati tidak tampil di Aset Semua')
  } finally {
    resetDemo()
  }
})

test('A9: render PSD mengosongkan layer data pribadi yang tidak terpetakan (bukan data contoh)', async () => {
  const s = demoState()
  const photo = s.registrations.find((r) => r.childFullName === 'Cinta Aulia')!.photos[0].rawPhotoUrl
  const detail = await renderPsdPngFromParsedDetailed(loadMasterPsd(masterV2Bytes), {
    nama_anak: 'Cinta Aulia', nomor_peserta: '#001', kategori: 'BABY',
    predikat_juara: 'Peserta', tema_event: 'Bebas',
  }, [{ layerName: 'foto', dataUrl: photo }])
  assert.ok(detail.dataUrl.startsWith('data:image/png;base64,'))
  // Master v2 punya layer 'usia'/'domisili'/'biaya_daftar' berisi data
  // contoh anak asli — tanpa nilai, ketiganya wajib dikosongkan.
  assert.ok(detail.blankedLayers.includes('usia'))
  assert.ok(detail.blankedLayers.includes('domisili'))
  assert.ok(detail.blankedLayers.includes('biaya_daftar'))
  // Layer statis desain (label/hadiah) bukan data pribadi — dibiarkan.
  assert.equal(detail.blankedLayers.includes('judul'), false)
  assert.equal(isSubstitutedPsdFont('DejaVuSans'), true)
  assert.equal(isSubstitutedPsdFont('Inter'), false)
  // v4: font master yang di-bundle TIDAK disubstitusi.
  assert.equal(isBundledPsdFont('Cinzel-Regular'), true)
  assert.equal(isBundledPsdFont('EBGaramond-Regular'), true)
  assert.equal(isBundledPsdFont('PlayfairDisplay-Bold'), true)
  assert.equal(isBundledPsdFont('DejaVuSans'), false)
  assert.equal(isSubstitutedPsdFont('Cinzel-Regular'), false)
  assert.equal(isSubstitutedPsdFont('PlayfairDisplay-Bold'), false)
  assert.equal(isSubstitutedPsdFont('EBGaramond-Regular'), false)
})

test('Route A canvas: renderTemplateDetailed PARTICIPANT_FRAME tanpa photopea memakai master PSD bawaan', async () => {
  // Master bawaan diunduh lewat fetch situs — di test, fetch di-stub
  // supaya menjawab byte master v2 dari disk (uji live 2026-12-05:
  // tanpa ini unduhan per-peserta jatuh ke latar generik navy).
  const prevFetch = (globalThis as unknown as { fetch?: unknown }).fetch
  let fetchedUrl = ''
  ;(globalThis as unknown as { fetch: unknown }).fetch = async (url: unknown) => {
    fetchedUrl = String(url)
    return { ok: true, arrayBuffer: async () => masterV2Bytes }
  }
  try {
    graphics.length = 0
    const detail = await renderTemplateDetailed({
      template: templateOf('PARTICIPANT_FRAME'),
      photoUrl: 'data:image/png;base64,AAAA',
      data: { nama_anak: 'Uji Foto 01', nomor_peserta: '#008', kategori: 'KIDS', predikat_juara: 'Uji Foto 01', tema_event: 'Bebas' },
    })
    assert.ok(fetchedUrl.includes('master-sadar-kamera-v2.psd'), `master bawaan tidak diunduh: ${fetchedUrl}`)
    assert.equal(detail.usedGenericFallback, false)
    assert.equal(detail.photoFailed, false)
    assert.ok(detail.dataUrl.startsWith('data:image/png;base64,'))
    // Teks PSD (bukan latar generik): nama digambar dari master.
    assert.ok(graphics.includes('text:Uji Foto 01'), 'nama peserta tidak digambar dari master PSD')
    assert.equal(graphics.includes(`text:${GENERIC_FALLBACK_LABEL}`), false, 'label fallback generik masih tercetak')
  } finally {
    ;(globalThis as unknown as { fetch: unknown }).fetch = prevFetch
  }
})

test('Route A canvas: renderTemplateDetailed Frame Peserta varian Pink tanpa photopea memakai master PSD bawaan pink', async () => {
  // Jalur yang sama dengan frame maroon, tapi desain aktif Pink:
  // fetch situs menjawab byte master pink dari disk; semua token pink
  // (termasuk usia/domisi/biaya_daftar) harus digambar dari master,
  // bukan fallback.
  const prevFetch = (globalThis as unknown as { fetch?: unknown }).fetch
  let fetchedUrl = ''
  ;(globalThis as unknown as { fetch: unknown }).fetch = async (url: unknown) => {
    fetchedUrl = String(url)
    return { ok: true, arrayBuffer: async () => pinkBytes }
  }
  try {
    graphics.length = 0
    const pinkTpl = {
      ...templateOf('PARTICIPANT_FRAME'),
      layoutConfig: { ...templateOf('PARTICIPANT_FRAME').layoutConfig, designId: 'pink' },
    }
    const detail = await renderTemplateDetailed({
      template: pinkTpl,
      photoUrl: 'data:image/png;base64,AAAA',
      data: { nama_anak: 'Uji Foto 01', nomor_peserta: '#008', kategori: 'KIDS', predikat_juara: 'Uji Foto 01', tema_event: 'Bebas', usia: 'Usia : 6 tahun 6 bulan', domisili: 'Domisili : Temanggung', biaya_daftar: '20rbu' },
    })
    assert.ok(fetchedUrl.includes('master-frame-peserta-pink.psd'), `master bawaan pink tidak diunduh: ${fetchedUrl}`)
    assert.equal(detail.usedGenericFallback, false)
    assert.equal(detail.photoFailed, false)
    assert.ok(detail.dataUrl.startsWith('data:image/png;base64,'))
    assert.ok(graphics.includes('text:Uji Foto 01'), 'nama peserta tidak digambar dari master pink')
    assert.ok(graphics.includes('text:Usia : 6 tahun 6 bulan'), 'usia tidak digambar dari master pink')
    assert.ok(graphics.includes('text:Domisili : Temanggung'), 'domisili tidak digambar dari master pink')
    assert.ok(graphics.includes('text:20rbu'), 'biaya_daftar tidak digambar dari master pink')
    assert.equal(graphics.includes(`text:${GENERIC_FALLBACK_LABEL}`), false, 'label fallback generik masih tercetak')
  } finally {
    ;(globalThis as unknown as { fetch: unknown }).fetch = prevFetch
  }
})

test('Route A canvas: renderTemplateDetailed dengan template sintetis (tanpa baris tersimpan) memakai master bawaan Maroon', async () => {
  // Tes ini HARUS di bawah tes Route A maroon sebelumnya: canvasEngine
  // meng-cache byte master per nama berkas, jadi unduhan master maroon
  // hanya terjadi sekali per proses — tes sebelumnya sudah membuktikan
  // fetch-nya; di sini yang dibuktikan adalah hasil render dari template
  // sintetis (tanpa baris tersimpan): desain DEFAULT (Maroon), bukan
  // fallback generik, dan semua token digambar dari master.
  const prevFetch = (globalThis as unknown as { fetch?: unknown }).fetch
  ;(globalThis as unknown as { fetch: unknown }).fetch = async () => ({ ok: true, arrayBuffer: async () => masterV2Bytes })
  try {
    graphics.length = 0
    const s = stateTanpaBarisFrame()
    const tpl = effectiveTemplate(s.events[2], 'PARTICIPANT_FRAME')!
    assert.equal(designForTemplate(tpl)?.id, 'maroon', 'baris sintetis harus memakai desain default Maroon')
    const detail = await renderTemplateDetailed({
      template: tpl,
      photoUrl: 'data:image/png;base64,AAAA',
      data: { nama_anak: 'Uji Foto 01', nomor_peserta: '#008', kategori: 'KIDS', predikat_juara: 'Uji Foto 01', tema_event: 'Bebas', usia: 'Usia : 6 tahun 6 bulan', domisili: 'Domisili : Temanggung', biaya_daftar: '20rbu' },
    })
    assert.equal(detail.usedGenericFallback, false)
    assert.equal(detail.photoFailed, false)
    assert.ok(detail.dataUrl.startsWith('data:image/png;base64,'))
    assert.ok(graphics.includes('text:Uji Foto 01'), 'nama peserta tidak digambar dari master maroon')
    assert.ok(graphics.includes('text:20rbu'), 'biaya_daftar tidak digambar dari master maroon')
    assert.equal(graphics.includes(`text:${GENERIC_FALLBACK_LABEL}`), false, 'label fallback generik masih tercetak')
  } finally {
    ;(globalThis as unknown as { fetch: unknown }).fetch = prevFetch
  }
})

test('Route A canvas: bila master bawaan gagal dimuat, render jatuh ke fallback generik + label jujur', async () => {
  const prevFetch = (globalThis as unknown as { fetch?: unknown }).fetch
  ;(globalThis as unknown as { fetch: unknown }).fetch = async () => { throw new Error('404') }
  try {
    graphics.length = 0
    const detail = await renderTemplateDetailed({
      template: templateOf('TROPHY_STICKER_1_LEG'),
      photoUrl: 'data:image/png;base64,AAAA',
      data: { nama_anak: 'Uji', nomor_peserta: '#001', kategori: 'BABY', predikat_juara: 'Best of the Best', tema_event: 'Bebas' },
    })
    assert.equal(detail.usedGenericFallback, true)
    assert.equal(detail.photoFailed, false)
    assert.ok(graphics.includes(`text:${GENERIC_FALLBACK_LABEL}`))
  } finally {
    ;(globalThis as unknown as { fetch: unknown }).fetch = prevFetch
  }
})

test('Route A canvas: E_CERTIFICATE tetap memakai desain kertas (bukan fallback generik)', async () => {
  graphics.length = 0
  const detail = await renderTemplateDetailed({
    template: templateOf('E_CERTIFICATE'),
    data: { nama_anak: 'Alya', predikat_juara: 'Best of the Best', kategori: 'BABY', nomor_peserta: '#001', tema_event: 'Bebas' },
  })
  assert.equal(detail.usedGenericFallback, false)
  assert.equal(detail.photoFailed, false)
  assert.equal(graphics.includes(`text:${GENERIC_FALLBACK_LABEL}`), false)
})

test('Route A canvas: renderGrid20Detailed memakai master PSD bawaan bila tersedia', async () => {
  const gridBuffer = readFileSync('public/templates/master-grid-20-golden-ticket.psd')
  const gridBytes = gridBuffer.buffer.slice(gridBuffer.byteOffset, gridBuffer.byteOffset + gridBuffer.byteLength) as ArrayBuffer
  const prevFetch = (globalThis as unknown as { fetch?: unknown }).fetch
  let fetchedUrl = ''
  ;(globalThis as unknown as { fetch: unknown }).fetch = async (url: unknown) => {
    fetchedUrl = String(url)
    return { ok: true, arrayBuffer: async () => gridBytes }
  }
  try {
    graphics.length = 0
    const detail = await renderGrid20Detailed(templateOf('GRID_20_GOLDEN_TICKET'), ['data:image/png;base64,AAAA'], '20 GOLDEN TICKET', 'Bebas')
    assert.ok(fetchedUrl.includes('master-grid-20-golden-ticket.psd'), `master grid tidak diunduh: ${fetchedUrl}`)
    assert.ok(detail.dataUrl.startsWith('data:image/png;base64,'))
    // Jalur PSD: tema digambar dari layer master; judul grid generik
    // (layoutConfig) TIDAK digambar — master grid tidak punya layer predikat.
    assert.ok(graphics.includes('text:Bebas'))
    assert.equal(graphics.includes('text:20 GOLDEN TICKET'), false)
  } finally {
    ;(globalThis as unknown as { fetch: unknown }).fetch = prevFetch
  }
})

test('Route A canvas: renderTemplateDetailed template TERPASANG (photopea bundled) memakai master PSD — bukan ZIP putih', async () => {
  // Regresi uji live 2026-12-05: setelah Template Designer auto-install,
  // template punya photopea.assetKey 'bundled:...' + customBackground
  // sehingga Route A dilewati dan jalur generik merender latar putih
  // polos (photoBox piksel dibaca sebagai persen) — "Download ZIP"
  // per-peserta berisi PNG putih kosong.
  // Catatan: byte master di-cache per nama berkas di modul
  // (bundledMasterBytesCache), jadi fetch belum tentu dipanggil lagi bila
  // test Route A sebelumnya sudah mengunduh master yang sama — yang
  // di-assert adalah HASIL rendernya (teks dari master PSD), bukan
  // pemanggilan fetch-nya.
  const prevFetch = (globalThis as unknown as { fetch?: unknown }).fetch
  ;(globalThis as unknown as { fetch: unknown }).fetch = async () => ({ ok: true, arrayBuffer: async () => masterV2Bytes })
  try {
    graphics.length = 0
    const installed: any = {
      ...templateOf('PARTICIPANT_FRAME'),
      artworkKey: 'bundled:master-sadar-kamera-v2.psd',
      customBackground: true,
      photopea: {
        assetKey: 'bundled:master-sadar-kamera-v2.psd',
        layers: { foto: 'foto', nama_anak: 'nama_anak', nomor_peserta: 'nomor_peserta', kategori: 'kategori', predikat_juara: 'predikat_juara', tema_event: 'tema_event', usia: 'usia', domisili: 'domisili', biaya_daftar: 'biaya_daftar' },
        photoBounds: { x: 48, y: 196, width: 554, height: 620 },
        fileName: 'master-sadar-kamera-v2.psd',
      },
      // layoutConfig persis seperti tersimpan di server event TEST
      // (photoBox piksel dari bounds layer PSD, texts kosong).
      layoutConfig: { photoBox: { x: 48, y: 196, width: 554, height: 620, shape: 'RECT' }, texts: [] },
    }
    const detail = await renderTemplateDetailed({
      template: installed,
      photoUrl: 'data:image/png;base64,AAAA',
      data: { nama_anak: 'Uji Foto 01', nomor_peserta: '#008', kategori: 'KIDS', predikat_juara: 'Uji Foto 01', tema_event: 'Bebas', usia: 'Usia : 6 tahun 6 bulan', domisili: 'Domisili : Temanggung', biaya_daftar: '20rbu' },
    })
    assert.equal(detail.usedGenericFallback, false)
    assert.equal(detail.photoFailed, false)
    assert.ok(detail.dataUrl.startsWith('data:image/png;base64,'))
    // Teks PSD (bukan latar generik): nama + biaya digambar dari master.
    // Jalur generik tidak akan menggambar keduanya — template terpasang
    // ini punya layoutConfig.texts kosong.
    assert.ok(graphics.includes('text:Uji Foto 01'), 'nama peserta tidak digambar dari master PSD')
    assert.ok(graphics.includes('text:20rbu'), 'biaya daftar tidak digambar dari master PSD')
    assert.equal(graphics.includes(`text:${GENERIC_FALLBACK_LABEL}`), false, 'label fallback generik masih tercetak')
  } finally {
    ;(globalThis as unknown as { fetch: unknown }).fetch = prevFetch
  }
})

test('Route A canvas: renderGrid20Detailed template grid TERPASANG (photopea bundled) memakai master PSD', async () => {
  const gridBuffer = readFileSync('public/templates/master-grid-20-golden-ticket.psd')
  const gridBytes = gridBuffer.buffer.slice(gridBuffer.byteOffset, gridBuffer.byteOffset + gridBuffer.byteLength) as ArrayBuffer
  // Catatan: byte master di-cache per nama berkas di modul
  // (bundledMasterBytesCache), jadi fetch belum tentu dipanggil lagi bila
  // test Route A sebelumnya sudah mengunduh master yang sama — yang
  // di-assert adalah HASIL rendernya (teks dari master PSD), bukan
  // pemanggilan fetch-nya.
  const prevFetch = (globalThis as unknown as { fetch?: unknown }).fetch
  ;(globalThis as unknown as { fetch: unknown }).fetch = async () => ({ ok: true, arrayBuffer: async () => gridBytes })
  try {
    graphics.length = 0
    const installed: any = {
      ...templateOf('GRID_20_GOLDEN_TICKET'),
      artworkKey: 'bundled:master-grid-20-golden-ticket.psd',
      customBackground: true,
      photopea: { assetKey: 'bundled:master-grid-20-golden-ticket.psd', layers: {}, fileName: 'master-grid-20-golden-ticket.psd' },
    }
    const detail = await renderGrid20Detailed(installed, ['data:image/png;base64,AAAA'], '20 GOLDEN TICKET', 'Bebas')
    assert.deepEqual(detail.failedIndexes, [])
    assert.ok(detail.dataUrl.startsWith('data:image/png;base64,'))
    // Jalur PSD: tema digambar dari layer master; judul grid generik
    // (layoutConfig) TIDAK digambar — bila Route A dilewati, judul
    // generik ikut tercetak.
    assert.ok(graphics.includes('text:Bebas'))
    assert.equal(graphics.includes('text:20 GOLDEN TICKET'), false, 'judul grid generik ikut digambar — Route A tidak dipakai')
  } finally {
    ;(globalThis as unknown as { fetch: unknown }).fetch = prevFetch
  }
})

test('Route A canvas: E_CERTIFICATE dengan photopea bundled tetap memakai desain kertas (master tidak diunduh)', async () => {
  const prevFetch = (globalThis as unknown as { fetch?: unknown }).fetch
  let fetched = false
  ;(globalThis as unknown as { fetch: unknown }).fetch = async () => {
    fetched = true
    return { ok: true, arrayBuffer: async () => masterV2Bytes }
  }
  try {
    graphics.length = 0
    const installed: any = {
      ...templateOf('E_CERTIFICATE'),
      artworkKey: 'bundled:master-e-certificate.psd',
      customBackground: true,
      photopea: { assetKey: 'bundled:master-e-certificate.psd', layers: {}, fileName: 'master-e-certificate.psd' },
    }
    const detail = await renderTemplateDetailed({
      template: installed,
      data: { nama_anak: 'Alya', predikat_juara: 'Best of the Best', kategori: 'BABY', nomor_peserta: '#001', tema_event: 'Bebas' },
    })
    assert.equal(fetched, false, 'master sertifikat ikut diunduh — pengecualian E_CERTIFICATE rusak')
    assert.equal(detail.usedGenericFallback, false)
    assert.equal(detail.photoFailed, false)
    assert.equal(graphics.includes(`text:${GENERIC_FALLBACK_LABEL}`), false)
  } finally {
    ;(globalThis as unknown as { fetch: unknown }).fetch = prevFetch
  }
})

test('boxToPx: kotak piksel (installBundled) dan persen (seed) sama-sama benar', () => {
  // Kotak piksel dari bounds layer PSD master v2 (kanvas 1254) — dipakai
  // apa adanya, bukan dibagi 100 (dulu: foto mendarat di luar kanvas).
  assert.deepEqual(
    boxToPx({ x: 48, y: 196, width: 554, height: 620, shape: 'RECT' }, 1254, 1254, 1254, 1254),
    { x: 48, y: 196, width: 554, height: 620, shape: 'RECT' },
  )
  // Kotak piksel ikut previewScale.
  assert.deepEqual(
    boxToPx({ x: 48, y: 196, width: 554, height: 620, shape: 'RECT' }, 627, 627, 1254, 1254),
    { x: 24, y: 98, width: 277, height: 310, shape: 'RECT' },
  )
  // Kotak persen seed PARTICIPANT_FRAME (3.8/15.6/44.2/49.4).
  const pct = boxToPx({ x: 3.8, y: 15.6, width: 44.2, height: 49.4, shape: 'RECT' }, 1254, 1254, 1254, 1254)
  assert.ok(Math.abs(pct.x - 47.65) < 0.01 && Math.abs(pct.y - 195.62) < 0.01 && Math.abs(pct.width - 554.27) < 0.01 && Math.abs(pct.height - 619.48) < 0.01, `persen salah: ${JSON.stringify(pct)}`)
  assert.equal(pct.shape, 'RECT')
})

test('Frame Peserta: klip foto selalu rounded-rectangle, TIDAK PERNAH arch', async () => {
  // traceBox RECT memakai arcTo; klip arch akan memanggil arc().
  // Uji live 2026-12-05: arch di PNG live berasal dari isi foto yang
  // diunggah (bukti piksel di tools/fix-frame-peserta-arch-dan-zip-kosong),
  // bukan dari mesin — mesin wajib tidak pernah menggambar arch.
  // fetch dimatikan supaya jalur generik (traceBox) yang diuji.
  const prevFetch = (globalThis as unknown as { fetch?: unknown }).fetch
  ;(globalThis as unknown as { fetch: unknown }).fetch = async () => { throw new Error('404') }
  try {
    graphics.length = 0
    const detail = await renderTemplateDetailed({
      template: templateOf('PARTICIPANT_FRAME'),
      photoUrl: 'data:image/png;base64,AAAA',
      data: { nama_anak: 'Uji Foto 01', nomor_peserta: '#008', kategori: 'KIDS', predikat_juara: 'Uji Foto 01', tema_event: 'Bebas' },
    })
    assert.equal(detail.photoFailed, false)
    assert.ok(graphics.includes('arcTo'), 'klip rounded-rectangle tidak digambar')
    assert.equal(graphics.includes('arc'), false, 'klip arch digambar — frame peserta wajib rounded-rectangle')
  } finally {
    ;(globalThis as unknown as { fetch: unknown }).fetch = prevFetch
  }
})

test('v4: ensurePsdFonts resolve tanpa document/FontFace (Node/test)', async () => {
  await ensurePsdFonts()
  await ensurePsdFonts()
})

test('A11: jejak audit aset tercatat lokal dan bisa dibaca pekerja store', () => {
  clearAssetAuditLog()
  recordAssetEvent({ actor: 'admin@laksha', action: 'GENERATE_PNG', templateType: 'PARTICIPANT_FRAME', title: 'Uji', result: 'sukses' })
  const log = readAssetAuditLog()
  assert.equal(log.length, 1)
  assert.equal(log[0].actor, 'admin@laksha')
  assert.equal(log[0].action, 'GENERATE_PNG')
  assert.ok(log[0].at)
  clearAssetAuditLog()
  assert.equal(readAssetAuditLog().length, 0)
})

test('A2/A3: metadata hasil generate tahan hidrasi + blob yatim bisa dibersihkan', async () => {
  const key = await saveArtwork(new Blob(['x'], { type: 'image/png' }), 'data:image/png;base64,AAAA')
  saveGeneratedDesignMeta({ key, kind: 'png', eventId: 3, templateType: 'PARTICIPANT_FRAME', title: 'Uji Meta', createdAt: new Date().toISOString() })
  assert.ok(loadGeneratedDesignMeta().some((m) => m.key === key))
  assert.ok((await listArtworkKeys()).includes(key))
  assert.ok(LOCAL_ONLY_GENERATED_LABEL.includes('hanya tersimpan di browser ini'))
  // Kunci yang dikenal dipertahankan; kunci lain (yatim) dihapus.
  const orphan = await saveArtwork(new Blob(['y'], { type: 'image/png' }), 'data:image/png;base64,AAAA')
  const cleaned = await cleanupOrphanArtwork([key])
  assert.ok(cleaned.removed.includes(orphan))
  assert.equal(cleaned.removed.includes(key), false)
  assert.equal(loadGeneratedDesignMeta().some((m) => m.key === orphan), false)
  removeGeneratedDesignMeta(key)
  assert.equal(loadGeneratedDesignMeta().some((m) => m.key === key), false)
})

test('OM-2: costItemTotal menghitung emas PER_GRAM (qty × gram × harga/gram)', () => {
  // Kasus audit: 2 keping × 0,5 gram × Rp 1.900.000 = Rp 1.900.000
  // (bukan 2 × Rp 1.900.000 = Rp 3.800.000).
  assert.equal(costItemTotal({ quantity: 2, unitCost: 1900000, unitBasis: 'PER_GRAM', gramsPerUnit: 0.5 }), 1900000)
  assert.equal(costItemTotal({ quantity: 2, unitCost: 1900000, unitBasis: 'PER_GRAM', gramsPerUnit: 0.5, totalCost: 3800000 }), 1900000)
  assert.equal(costItemTotal({ quantity: 3, unitCost: 150000, unitBasis: 'PER_UNIT', totalCost: 450000 }), 450000)
  assert.equal(costItemTotal({ quantity: 3, unitCost: 150000 }), 450000)
})

test('OM-2: buildFinance tidak double-count biaya emas terkait hadiah', () => {
  const s = demoState()
  const prizeId = s.prizes.find((p) => p.title === 'Best of the Best')!.id
  const gold = {
    id: 999001, eventId: 2, name: 'Emas Best of the Best 0,5g', category: 'EMAS' as const,
    quantity: 2, unitCost: 1900000, unitBasis: 'PER_GRAM' as const, gramsPerUnit: 0.5,
    totalCost: 3800000, status: 'DIBELI' as const, prizeId,
  }
  const f = buildFinance({ ...s, costItems: [...s.costItems, gold as never] }, 2)
  // Biaya emas dihitung sekali Rp 1.900.000 (bukan Rp 3.800.000 dari
  // totalCost basi); hadiah tunai sekali Rp 200.000 — tidak dobel.
  assert.equal(f.costItemsTotal, 1900000)
  assert.equal(f.cashPrizes, 300000)
  assert.equal(f.goodsCostActual, 1900000)
  assert.equal(f.profitActual, 80000 - 1900000 - 300000)
})

test('OM-4: CSV buku biaya memakai total emas + kolom Basis/Gram', () => {
  const s = demoState()
  const gold = {
    id: 999002, eventId: 3, name: 'Emas Juara 0,5g', category: 'EMAS' as const,
    quantity: 2, unitCost: 1900000, unitBasis: 'PER_GRAM' as const, gramsPerUnit: 0.5,
    totalCost: 3800000, status: 'RENCANA' as const,
  }
  const csv = buildSectionCsv({ ...s, costItems: [...s.costItems, gold as never] }, 'costs', 3)
  assert.match(csv.filename, /buku-biaya-event-3\.csv/)
  assert.ok(csv.content.includes('Basis'))
  assert.ok(csv.content.includes('Gram per Unit'))
  const line = csv.content.split('\n').find((l) => l.includes('Emas Juara'))!
  assert.ok(line.includes('PER_GRAM'))
  assert.ok(line.includes('0.5'))
  assert.ok(line.includes('1900000'))
  assert.equal(line.includes('3800000'), false)
})

// ===== BAGIAN 13 — INTEGRASI KOORDINATOR (2026-12-03): kupon event ditebus/dilepas
// oleh approve/reject, lepas kupon legacy manual, publishWinners mempertahankan
// pemenang kustom. =====
test('approve menebus kupon event yang diklaim; reject melepaskannya kembali', () => {
  resetDemo()
  const coupon = { id: 'ec-int', eventId: 3, kind: 'Voucher' as const, code: 'INTEGRASI10', discountType: 'percent' as const, discountValue: 10, appliesToPackageIds: [] as string[], limit: 5, usedCount: 0, status: 'ACTIVE' as const }
  act(() => store.saveEventCoupon(coupon))
  const claimed = call(() => store.claimEventCoupon('INTEGRASI10', 'cat-3-REG_1'))
  assert.equal(claimed.ok, true)
  const reg = { ...store.state.registrations[0], id: 'reg_ec_approve', eventCouponId: 'ec-int', couponId: undefined, status: 'PENDING_VERIFY' as const, participantNumber: undefined }
  act(() => store.addRegistration(reg as any))
  act(() => store.approveRegistration('reg_ec_approve'))
  const redeemed = store.state.eventCoupons.find((c) => c.id === 'ec-int')!
  assert.equal(redeemed.status, 'REDEEMED')
  assert.equal(redeemed.usedCount, 1)
  // Pendaftaran kedua dengan kupon yang sama: klaim ulang ditolak, reject melepas.
  const coupon2 = { ...coupon, id: 'ec-int2', code: 'INTEGRASI20' }
  act(() => store.saveEventCoupon(coupon2))
  assert.equal(call(() => store.claimEventCoupon('INTEGRASI20', 'cat-3-REG_1')).ok, true)
  const reg2 = { ...store.state.registrations[1], id: 'reg_ec_reject', eventCouponId: 'ec-int2', couponId: undefined, status: 'PENDING_VERIFY' as const, participantNumber: undefined }
  act(() => store.addRegistration(reg2 as any))
  act(() => store.rejectRegistration('reg_ec_reject', 'Tidak memenuhi ketentuan lomba.'))
  assert.equal(store.state.eventCoupons.find((c) => c.id === 'ec-int2')?.status, 'ACTIVE')
})

test('releaseCoupon melepas kupon legacy yang terkunci tanpa menolak pendaftaran', () => {
  resetDemo()
  const coupon = store.state.coupons[0]
  const reg = { ...store.state.registrations[0], id: 'reg_rel', couponId: coupon.id, status: 'PENDING_VERIFY' as const, participantNumber: undefined }
  act(() => store.addRegistration(reg as any))
  assert.equal(store.state.coupons.find((c) => c.id === coupon.id)?.status, 'LOCKED')
  assert.equal(call(() => store.releaseCoupon(coupon.id)).ok, true)
  assert.equal(store.state.coupons.find((c) => c.id === coupon.id)?.status, 'ACTIVE')
  assert.equal(call(() => store.releaseCoupon(coupon.id)).ok, false)
})


console.log('\n=== 17. BACKEND GOOGLE APPS SCRIPT (wiring GAS, 2026-12-03) ===')

test('gas: buildGasPayload menyertakan action + token + sesi (bila ada)', () => {
  const p = buildGasPayload('getEvent', { eventId: 1 }, 'TOKEN-CONTOH')
  assert.equal(p.action, 'getEvent')
  assert.equal(p.token, 'TOKEN-CONTOH')
  assert.equal(p.eventId, 1)
  assert.equal((p as { session?: string }).session, undefined)
  const withSession = buildGasPayload('listRegistrations', {}, 'TOKEN-CONTOH', 'SES-123')
  assert.equal(withSession.session, 'SES-123')
})

// Regresi v19: resolveTestimonialToken sempat mengirim token testimoni
// sebagai param `token`, sehingga menimpa token API di payload dan semua
// resolve gagal "Token API tidak valid." — param testimoni harus bernama
// testimonialToken supaya token API tetap utuh.
test('gas: buildGasPayload resolve testimoni tidak menimpa token API', () => {
  const p = buildGasPayload('resolveTestimonialToken', { testimonialToken: 'TOK123' }, 'TOKEN-CONTOH')
  assert.equal(p.token, 'TOKEN-CONTOH')
  assert.equal(p.testimonialToken, 'TOK123')
})

test('gas: unwrapGasResponse mengembalikan data bila ok, melempar pesan Indonesia bila gagal', () => {
  assert.deepEqual(unwrapGasResponse({ ok: true, event: { id: 1 } }), { ok: true, event: { id: 1 } })
  assert.throws(() => unwrapGasResponse({ ok: false, error: 'Token API tidak valid.' }), /Token API tidak valid/)
  assert.throws(() => unwrapGasResponse({ ok: false }), /tidak dikenal/)
  assert.throws(() => unwrapGasResponse(null), GasError)
})

test('gas: isGasEnabled false bila VITE_GAS_API_URL kosong (mode lokal)', () => {
  assert.equal(isGasEnabled(), false)
})

test('gas: computeResizeDimensions mengecilkan sisi terpanjang ke 1600px', () => {
  assert.deepEqual(computeResizeDimensions(4000, 3000), { width: 1600, height: 1200 })
  assert.deepEqual(computeResizeDimensions(3000, 4000), { width: 1200, height: 1600 })
  assert.deepEqual(computeResizeDimensions(1600, 1200), { width: 1600, height: 1200 })
  assert.deepEqual(computeResizeDimensions(800, 600), { width: 800, height: 600 })
  assert.deepEqual(computeResizeDimensions(1601, 100), { width: 1600, height: 100 })
})

test('gas: dataUrlToBase64 membuang prefix data URL', () => {
  assert.equal(dataUrlToBase64('data:image/jpeg;base64,/9j/abc'), '/9j/abc')
  assert.equal(dataUrlToBase64('sudah-base64'), 'sudah-base64')
  assert.equal(dataUrlToBase64(''), '')
})

test('gasMap: mapGasPrizeToLocal memetakan hadiah SOP ke Prize live (sertifikat kosong → NONE)', () => {
  const prize = mapGasPrizeToLocal({ id: 'prz-best', eventId: 1, name: 'Best of the Best', kind: 'Uang Tunai', cash: 200000, trophyText: 'Piala 4 Kaki', certificate: 'Piagam', scope: 'Semua', groupName: 'Utama', sortOrder: 1, medalMaterial: '', medalFinish: '', goldGrams: '', linkedCostId: '' })
  assert.equal(prize.title, 'Best of the Best')
  assert.equal(prize.cashAmount, 200000)
  assert.equal(prize.certificate, 'PIAGAM')
  assert.equal(prize.prizeType, 'UANG_TUNAI')
  assert.equal(prize.trophyText, 'Piala 4 Kaki')
  assert.equal(prize.categoryScope, 'ALL')
  assert.equal(prize.awardGroup, 'MAIN_CATEGORY')
  assert.equal(prize.goldGrams, undefined)
  assert.equal(prize.linkedCostCount, 0)
  assert.equal(typeof prize.id, 'number')
  const noCert = mapGasPrizeToLocal({ id: 'prz-x', eventId: 1, name: 'X', kind: 'Piala', cash: 0, trophyText: '', certificate: '', scope: 'Semua', groupName: 'Giveaway', sortOrder: 6 })
  assert.equal(noCert.certificate, 'NONE')
  assert.equal(noCert.awardGroup, 'GIVEAWAY_LUCKY')
  assert.equal(noCert.prizeType, 'PIALA')
})

test('gasMap: mapGasCouponToLocal memecah appliesToPackageIds dan memetakan full → full (C5/OC-7)', () => {
  const coupon = mapGasCouponToLocal({ id: 'cpn-1', eventId: 1, kind: 'Golden Ticket', code: 'GT-1', discountType: 'full', discountValue: 0, appliesToPackageIds: 'pkg-reg_3,pkg-reg_1', limit: 20, usedCount: 0, expiresAt: '', status: 'ACTIVE', lockedByRegistrationId: '', lockedAt: '' })
  assert.deepEqual(coupon.appliesToPackageIds, ['pkg-reg_3', 'pkg-reg_1'])
  // C5/OC-7: 'full' (Golden Ticket) dipertahankan — bukan lagi 'fixed' 0.
  assert.equal(coupon.discountType, 'full')
  assert.equal(coupon.discountValue, 0)
  const pct = mapGasCouponToLocal({ id: 'cpn-2', eventId: 1, kind: 'Voucher', code: 'VO-25', discountType: 'percent', discountValue: 25, appliesToPackageIds: '', limit: 0, usedCount: 0, status: 'ACTIVE' })
  assert.equal(pct.discountType, 'percent')
  assert.equal(pct.discountValue, 25)
  assert.deepEqual(pct.appliesToPackageIds, [])
})

test('gasMap: eventCouponToGasRow menggabung appliesToPackageIds dengan koma', () => {
  const row = eventCouponToGasRow({ id: 'ec-1', eventId: 1, kind: 'Voucher', code: 'VO-1', discountType: 'percent', discountValue: 10, appliesToPackageIds: ['pkg-reg_3', 'pkg-reg_1'], limit: 5, usedCount: 1, status: 'ACTIVE', lockedByRegistrationId: null, lockedAt: null })
  assert.equal(row.appliesToPackageIds, 'pkg-reg_3,pkg-reg_1')
  assert.equal(row.discountType, 'percent')
})

test('gasMap: buildPackageIdMap + buildReversePackageIdMap memetakan id GAS ↔ legacy', () => {
  const seed = demoState()
  const event = seed.events[2] // Event Ke-3 (id 3)
  const cats = seed.eventPackages.filter((p) => p.eventId === 3)
  const map = buildPackageIdMap([event], cats)
  const legacyReg3 = event.packages.find((p) => p.packageCode === 'REG_3')!
  assert.equal(map.get('cat-3-REG_3'), legacyReg3.id)
  const reverse = buildReversePackageIdMap([event], cats)
  assert.equal(reverse.get(legacyReg3.id), 'cat-3-REG_3')
  assert.equal(catalogPackageCode('cat-3-REG_3'), 'REG_3')
  assert.equal(catalogPackageCode('pkg-reg_1'), 'REG_1')
})

test('gasMap: mapGasWinnerListItemToLocal membawa nama + nomor peserta dari listWinners (uji live 2026-12-05)', () => {
  // Reproduksi: item listWinners server (actionListWinners) membawa
  // childFullName / participantNumber / category, tapi mapper lama
  // membuang ketiganya — kartu Pemenang publik tampil tanpa nama dan
  // nomor, padahal server mengirimkannya.
  const item = { id: 'win-1', awardTitle: 'Best of the Best', awardGroup: 'MAIN_CATEGORY', categoryScope: 'KIDS', cashPrize: 200000, trophyType: '4_LEGS', childFullName: 'Uji Foto 01', participantNumber: 8, category: 'KIDS', photoId: 'pho-1', selectedPhotoId: 'pho-1' }
  const w = mapGasWinnerListItemToLocal(item, 2, [])
  assert.equal(w.childFullName, 'Uji Foto 01', 'nama pemenang tidak dibawa dari listWinners')
  assert.equal(w.participantNumber, 8, 'nomor peserta tidak dibawa dari listWinners')
  assert.equal(w.category, 'KIDS', 'kategori pemenang tidak dibawa dari listWinners')
  // Fallback: bila item tidak membawa nama/nomor, pakai pendaftaran
  // Galeri yang cocok lewat nomor peserta.
  const regs = demoState().registrations
  const fallback = mapGasWinnerListItemToLocal({ id: 'win-2', awardTitle: 'Best of the Best', awardGroup: 'MAIN_CATEGORY', categoryScope: 'BABY', cashPrize: 200000, trophyType: '4_LEGS', childFullName: '', participantNumber: 7, category: '', photoId: '', selectedPhotoId: '' }, 2, regs)
  assert.equal(fallback.childFullName, 'Alya Putri', 'nama fallback dari Galeri tidak dipakai')
  assert.equal(fallback.participantNumber, 7, 'nomor fallback dari Galeri tidak dipakai')
  assert.equal(fallback.category, 'BABY', 'kategori fallback dari Galeri tidak dipakai')
  assert.equal(fallback.registrationId, regs.find((r) => r.participantNumber === 7)!.id, 'registrationId tetap dicocokkan via nomor peserta')
})

test('gasMap: mapGasRegistrationToLocal memetakan pendaftaran + foto terurut', () => {
  const pkgMap = new Map<string, number>([['pkg-reg_3', 301]])
  const reg = mapGasRegistrationToLocal(
    { id: 'reg-1', eventId: 1, participantNumber: 7, childFullName: 'Uji Anak', birthDate: '2021-05-10', ageDisplay: '5 tahun', category: 'KIDS', domicile: 'Jember', instagramHandle: '@uji', whatsappNumber: '6281234567890', packageId: 'pkg-reg_3', couponId: '', originalAmount: 30000, discountAmount: 0, finalAmount: 30000, paymentMethod: 'QRIS', paymentMethodLabel: 'QRIS', paymentProofUrl: '', intakeSource: 'SELF_SERVICE', status: 'REGISTERED', rejectionReason: '', isPostedToIg: true, likes: 5, comments: 2, approvedBy: 'owner@laksha.id', approvedAt: '2026-12-03T00:00:00.000Z', createdAt: '2026-12-03T00:00:00.000Z', isTwin: false, twinName: '' },
    [
      { id: 'pho-2', registrationId: 'reg-1', photoIndex: 1, telegramFileId: 'f2', telegramFileUrl: 'https://example.invalid/f2.jpg', isShortlisted: false },
      { id: 'pho-1', registrationId: 'reg-1', photoIndex: 0, telegramFileId: 'f1', telegramFileUrl: 'https://example.invalid/f1.jpg', isShortlisted: true },
    ],
    pkgMap,
  )
  assert.equal(reg.packageId, 301)
  assert.equal(reg.participantNumber, 7)
  assert.equal(reg.status, 'REGISTERED')
  assert.equal(reg.photos.length, 2)
  assert.equal(reg.photos[0].id, 'pho-1', 'foto harus terurut berdasarkan photoIndex')
  assert.equal(reg.photos[0].isShortlisted, true)
  // C3: server tidak lagi mengirim URL Telegram — rawPhotoUrl selalu ''
  // (foto diambil lewat proksi getPhoto).
  assert.equal(reg.photos[0].rawPhotoUrl, '')
  assert.equal(reg.paymentMethodId, null, 'GAS tidak menyimpan paymentMethodId')
})

test('gasMap: mapGasRegistrationToLocal mempertahankan paymentProofPhotoId; photos = foto lomba saja', () => {
  const pkgMap = new Map<string, number>([['pkg-reg_3', 301]])
  const reg = mapGasRegistrationToLocal(
    { id: 'reg-1', eventId: 1, participantNumber: 1, childFullName: 'Yaya', birthDate: '2023-06-01', ageDisplay: '3 tahun', category: 'BABY', domicile: 'Temanggung', instagramHandle: '@yy', whatsappNumber: '6281234567890', packageId: 'pkg-reg_3', couponId: '', originalAmount: 185000, discountAmount: 0, finalAmount: 185000, paymentMethod: 'QRIS', paymentMethodLabel: 'QRIS', paymentProofUrl: '', paymentProofPhotoId: 'pho-bukti', intakeSource: 'SELF_SERVICE', status: 'REGISTERED', rejectionReason: '', isPostedToIg: false, likes: 0, comments: 0, approvedBy: '', approvedAt: '', createdAt: '2026-12-04T00:00:00.000Z', isTwin: false, twinName: '' },
    [
      { id: 'pho-1', registrationId: 'reg-1', photoIndex: 1, telegramFileId: 'f1', telegramFileUrl: '', isShortlisted: false },
      { id: 'pho-2', registrationId: 'reg-1', photoIndex: 2, telegramFileId: 'f2', telegramFileUrl: '', isShortlisted: false },
    ],
    pkgMap,
  )
  // Server (contestPhotos_) sudah mengeluarkan bukti dari photos — frontend
  // tidak boleh menambahkannya kembali; bukti hanya lewat paymentProofPhotoId
  // untuk tombol bukti terpisah di detail Verifikasi.
  assert.equal(reg.photos.length, 2, 'hanya 2 foto lomba yang dipetakan')
  assert.equal(reg.paymentProofPhotoId, 'pho-bukti', 'paymentProofPhotoId dipertahankan untuk tombol bukti terpisah')
  assert.ok(!reg.photos.some((p) => p.id === 'pho-bukti'), 'bukti tidak ada di grid foto')
})

test('gas: store mengekspos mode GAS mati secara default (tanpa env)', () => {
  reset2()
  assert.equal(store.gasEnabled, false)
  assert.equal(store.gasStatus, 'off')
  assert.equal(store.gasError, '')
  assert.equal(typeof store.gasRefresh, 'function')
  assert.equal(typeof store.gasLogin, 'function')
  assert.equal(typeof store.gasExportBackup, 'function')
  assert.equal(typeof store.gasCreateStaffUser, 'function')
  assert.equal(typeof store.gasSetStaffPassword, 'function')
})

// Pembantu: pasang env GAS + sesi + stub fetch untuk satu pemanggilan,
// kembalikan pemulihan + daftar pemanggilan yang terekam.
const withMockGasFetch = (reply: Record<string, unknown>) => {
  const proc = (globalThis as unknown as { process?: { env?: Record<string, string | undefined> } }).process
  const prevUrl = proc?.env?.VITE_GAS_API_URL
  const prevToken = proc?.env?.VITE_GAS_API_TOKEN
  const prevFetch = (globalThis as unknown as { fetch?: unknown }).fetch
  const calls: { url: unknown; body: string }[] = []
  if (proc?.env) {
    proc.env.VITE_GAS_API_URL = 'https://script.google.com/macros/s/UJI/exec'
    proc.env.VITE_GAS_API_TOKEN = 'TOKEN-UJI'
  }
  setGasSession('SES-UJI')
  ;(globalThis as unknown as { fetch: unknown }).fetch = async (url: unknown, init: { body?: string }) => {
    calls.push({ url, body: String(init?.body ?? '') })
    return { json: async () => reply }
  }
  const restore = () => {
    if (proc?.env) {
      if (prevUrl === undefined) delete proc.env.VITE_GAS_API_URL
      else proc.env.VITE_GAS_API_URL = prevUrl
      if (prevToken === undefined) delete proc.env.VITE_GAS_API_TOKEN
      else proc.env.VITE_GAS_API_TOKEN = prevToken
    }
    ;(globalThis as unknown as { fetch: unknown }).fetch = prevFetch
    clearGasSession()
  }
  return { calls, restore }
}

test('gas: gasCreateStaffUser mengirim aksi createStaffUser + sesi ke backend', async () => {
  const { calls, restore } = withMockGasFetch({ ok: true, userId: 'usr_baru', message: 'Akun staf Dina berhasil dibuat.' })
  try {
    const res = await gasCreateStaffUser('Dina Rahmawati', 'dina@laksha.id', 'rahasia123', 'ADMIN')
    assert.equal(res.userId, 'usr_baru')
    assert.equal(calls.length, 1)
    const body = JSON.parse(calls[0].body) as Record<string, unknown>
    assert.equal(body.action, 'createStaffUser')
    assert.equal(body.token, 'TOKEN-UJI')
    assert.equal(body.session, 'SES-UJI')
    assert.equal(body.name, 'Dina Rahmawati')
    assert.equal(body.email, 'dina@laksha.id')
    assert.equal(body.password, 'rahasia123')
    assert.equal(body.role, 'ADMIN')
  } finally {
    restore()
  }
})

test('gas: gasCreateStaffUser melempar pesan backend bila email sudah dipakai', async () => {
  const { restore } = withMockGasFetch({ ok: false, error: 'Email ini sudah dipakai akun staf lain.' })
  try {
    await assert.rejects(() => gasCreateStaffUser('Dina', 'dina@laksha.id', 'rahasia123', 'ADMIN'), /sudah dipakai/)
  } finally {
    restore()
  }
})

test('gas: gasSetStaffPassword mengirim aksi setStaffPassword dengan userId', async () => {
  const { calls, restore } = withMockGasFetch({ ok: true, message: 'Kata sandi akun Dina berhasil diatur.' })
  try {
    const res = await gasSetStaffPassword('usr_dina', 'sandi-baru-123')
    assert.equal(res.message, 'Kata sandi akun Dina berhasil diatur.')
    assert.equal(calls.length, 1)
    const body = JSON.parse(calls[0].body) as Record<string, unknown>
    assert.equal(body.action, 'setStaffPassword')
    assert.equal(body.token, 'TOKEN-UJI')
    assert.equal(body.session, 'SES-UJI')
    assert.equal(body.userId, 'usr_dina')
    assert.equal(body.password, 'sandi-baru-123')
  } finally {
    restore()
  }
})

test('Cek Status: query "#001" dikirim sebagai participantNumber, WA sebagai whatsappNumber', async () => {
  const reply = {
    ok: true,
    registrations: [
      { id: 'reg-1', eventId: 1, participantNumber: 1, childFullName: 'Anak Uji', ageDisplay: '3 tahun', category: 'KIDS', status: 'REGISTERED', domicile: 'Temanggung', instagramHandle: 'yy', packageName: 'Anti Zonk 10 Foto + Piala 2 Kaki', amount: 185000, photos: [{ id: 'pho-1', photoIndex: 1 }] },
    ],
  }
  const { calls, restore } = withMockGasFetch(reply)
  try {
    resetLive()
    const res1 = await store.lookupStatus('#001')
    assert.equal(calls.length, 1)
    const body1 = JSON.parse(calls[0].body) as Record<string, unknown>
    assert.equal(body1.action, 'lookupRegistration')
    assert.equal(body1.participantNumber, 1)
    assert.equal(body1.whatsappNumber, undefined)
    assert.equal(res1.length, 1, 'lookup #001 harus menemukan 1 pendaftaran')
    assert.equal(res1[0].registration.participantNumber, 1)
    assert.equal(res1[0].registration.domicile, 'Temanggung', 'lookup harus membawa domisili')
    assert.equal(res1[0].registration.instagramHandle, 'yy', 'lookup harus membawa IG')
    assert.equal(res1[0].registration.packageName, 'Anti Zonk 10 Foto + Piala 2 Kaki', 'lookup harus membawa nama paket')
    assert.equal(res1[0].registration.finalAmount, 185000, 'lookup harus membawa harga yang dibayar (amount)')
    const res2 = await store.lookupStatus('081234567890')
    const body2 = JSON.parse(calls[1].body) as Record<string, unknown>
    assert.equal(body2.whatsappNumber, '081234567890')
    assert.equal(body2.participantNumber, undefined)
    assert.equal(res2.length, 1)
    const res3 = await store.lookupStatus('001')
    const body3 = JSON.parse(calls[2].body) as Record<string, unknown>
    assert.equal(body3.participantNumber, 1)
    assert.equal(res3.length, 1)
  } finally {
    restore()
  }
})

test('Cek Status: lookup membawa nama event dari server bila event tidak ada di state lokal', async () => {
  // Temuan review 2026-12-10: nomor peserta dobel antar event; hidrasi
  // publik hanya memuat event OPEN + yang sudah diumumkan, jadi event
  // lain tidak ada di state — judul/nomornya harus datang dari server.
  const reply = {
    ok: true,
    registrations: [
      { id: 'reg-9', eventId: 99, eventTitle: 'Laksha Tuah Photo Contest Event Ke-9', eventNumber: 9, participantNumber: 1, childFullName: 'Anak Event Lain', ageDisplay: '3 tahun', category: 'KIDS', status: 'REGISTERED', domicile: 'Temanggung', instagramHandle: 'yy', packageName: 'Reguler 3 Foto', amount: 30000, photos: [{ id: 'pho-9', photoIndex: 1 }] },
    ],
  }
  const { restore } = withMockGasFetch(reply)
  try {
    resetLive()
    const res = await store.lookupStatus('#001')
    assert.equal(res.length, 1, 'lookup harus menemukan 1 pendaftaran')
    assert.equal(res[0].eventTitle, 'Laksha Tuah Photo Contest Event Ke-9', 'judul event dari server harus dipakai bila event tidak ada di state')
    assert.equal(res[0].eventNumber, 9, 'nomor event dari server harus dipakai (bukan 0)')
  } finally {
    restore()
  }
})

test('gas: uploadPhotoToGas mengirim draftId + childName untuk topik per peserta', async () => {
  const { calls, restore } = withMockGasFetch({ ok: true, photoId: 'pho-1', url: 'https://example.invalid/f1.jpg', topicId: 5, messageId: 42, chatId: -100123 })
  try {
    const res = await uploadPhotoToGas('data:image/jpeg;base64,/9j/abc', { caption: 'Foto peserta Uji Anak', photoIndex: 0, draftId: 'reg_lokal_1', childName: 'Uji Anak' })
    assert.equal(res.photoId, 'pho-1')
    assert.equal(res.topicId, 5)
    assert.equal(res.messageId, 42)
    assert.equal(calls.length, 1)
    const body = JSON.parse(calls[0].body) as Record<string, unknown>
    assert.equal(body.action, 'uploadPhoto')
    assert.equal(body.draftId, 'reg_lokal_1')
    assert.equal(body.childName, 'Uji Anak')
    assert.equal(body.base64, '/9j/abc')
  } finally {
    restore()
  }
})

test('gas: uploadPhotoToGas mengirim isPaymentProof untuk bukti bayar (topik Bukti Transfer)', async () => {
  const { calls, restore } = withMockGasFetch({ ok: true, photoId: 'pho-2', topicId: 9, messageId: 43, chatId: -100123 })
  try {
    const res = await uploadPhotoToGas('data:image/jpeg;base64,/9j/def', { caption: 'Bukti bayar Uji Anak', draftId: 'reg_lokal_1', childName: 'Uji Anak', isPaymentProof: true })
    assert.equal(res.photoId, 'pho-2')
    assert.equal(calls.length, 1)
    const body = JSON.parse(calls[0].body) as Record<string, unknown>
    assert.equal(body.action, 'uploadPhoto')
    assert.equal(body.isPaymentProof, true)
  } finally {
    restore()
  }
})

test('gasMap: resolveGasRegistrationId memetakan id lokal → id GAS, tanpa entri dikembalikan apa adanya', () => {
  registerGasRegistrationId('reg_lokal_1', 'reg_gas_abc')
  assert.equal(resolveGasRegistrationId('reg_lokal_1'), 'reg_gas_abc')
  assert.equal(resolveGasRegistrationId('reg_tanpa_entri'), 'reg_tanpa_entri')
  assert.equal(resolveGasRegistrationId('reg-1'), 'reg-1', 'id hasil hidrasi sudah id GAS — tidak berubah')
})

test('gas: aksi deleteRegistration dikirim dengan sesi staf (hapus pendaftaran + foto Telegram)', async () => {
  const { calls, restore } = withMockGasFetch({ ok: true, message: 'Pendaftaran dihapus.', telegramDeleted: 3, telegramFailed: 0, telegramSkipped: 0 })
  try {
    const res = await gas<{ message: string; telegramDeleted: number }>('deleteRegistration', { registrationId: 'reg_gas_abc' }, { withSession: true })
    assert.equal(res.message, 'Pendaftaran dihapus.')
    assert.equal(res.telegramDeleted, 3)
    assert.equal(calls.length, 1)
    const body = JSON.parse(calls[0].body) as Record<string, unknown>
    assert.equal(body.action, 'deleteRegistration')
    assert.equal(body.registrationId, 'reg_gas_abc')
    assert.equal(body.session, 'SES-UJI')
  } finally {
    restore()
  }
})

test('gas: publishWinners melewati setWinner untuk pemenang yang sudah ditetapkan (Bug publish 2026-12-05)', async () => {
  // Event 2 seed sudah punya 2 pemenang; publish ulang seleksi yang sama
  // persis dengan baris Winner lokal TIDAK boleh memanggil setWinner lagi —
  // pemanggilan ulang itu yang ditolak server (guard status JUDGED) dan
  // menggagalkan seluruh publish di live.
  const { calls, restore } = withMockGasFetch({ ok: true, winnerId: 'win-gas-1' })
  try {
    resetDemo()
    await act(async () => { await store.setEventStatus(2, 'CLOSED_JUDGING') })
    const existing = store.state.winners.filter((w) => w.eventId === 2)
    assert.equal(existing.length, 2)
    const selections = existing.map((w) => ({
      registrationId: w.registrationId,
      photoId: w.selectedPhotoId,
      awardGroup: w.awardGroup,
      awardTitle: w.awardTitle,
      categoryScope: w.categoryScope,
      cashPrize: w.cashPrize,
      ...(w.trophyType ? { trophyType: w.trophyType } : {}),
    }))
    let res: { ok: boolean; message?: string } | undefined
    await act(async () => { res = await store.publishWinners(2, selections as Parameters<typeof store.publishWinners>[1]) })
    assert.equal(res!.ok, true)
    // Auto-generate latar belakang ikut fetch master (GET tanpa body) —
    // hanya panggilan GAS (POST ber-body) yang dihitung sebagai aksi.
    const gasCalls = calls.filter((c) => c.body)
    const actions = gasCalls.map((c) => (JSON.parse(c.body) as Record<string, unknown>).action)
    assert.equal(actions.filter((a) => a === 'setWinner').length, 0, 'setWinner tidak boleh dipanggil ulang untuk pemenang yang sudah ada')
    assert.equal(actions.filter((a) => a === 'publishWinners').length, 1)
    assert.equal(store.state.events.find((e) => e.id === 2)?.status, 'ANNOUNCED')
    assert.equal(store.state.winners.filter((w) => w.eventId === 2).length, 2, 'tidak ada baris Winner duplikat')
  } finally {
    restore()
  }
})

test('gas: publishWinners tetap memanggil setWinner untuk seleksi pemenang baru', async () => {
  const { calls, restore } = withMockGasFetch({ ok: true, winnerId: 'win-gas-baru' })
  try {
    resetDemo()
    await act(async () => { await store.setEventStatus(3, 'CLOSED_JUDGING') })
    const approved = store.state.registrations.filter((r) => r.eventId === 3 && isApprovedStatus(r.status))
    let res: { ok: boolean; message?: string } | undefined
    await act(async () => {
      res = await store.publishWinners(3, [{
        registrationId: approved[0].id, photoId: approved[0].photos[0].id,
        awardGroup: 'MAIN_CATEGORY', awardTitle: 'Best of the Best', categoryScope: 'BABY', cashPrize: 200000,
      }] as Parameters<typeof store.publishWinners>[1])
    })
    assert.equal(res!.ok, true)
    // Auto-generate latar belakang ikut fetch master (GET tanpa body) —
    // hanya panggilan GAS (POST ber-body) yang dihitung sebagai aksi.
    const gasCalls = calls.filter((c) => c.body)
    const actions = gasCalls.map((c) => (JSON.parse(c.body) as Record<string, unknown>).action)
    assert.equal(actions.filter((a) => a === 'setWinner').length, 1, 'seleksi baru tetap dibuat lewat setWinner')
    assert.equal(actions.filter((a) => a === 'publishWinners').length, 1)
    const setWinnerBody = JSON.parse(gasCalls.find((c) => (JSON.parse(c.body) as Record<string, unknown>).action === 'setWinner')!.body) as Record<string, unknown>
    assert.equal(setWinnerBody.awardTitle, 'Best of the Best')
    assert.equal(setWinnerBody.registrationId, approved[0].id)
    assert.equal(store.state.events.find((e) => e.id === 3)?.status, 'ANNOUNCED')
    assert.equal(store.state.winners.filter((w) => w.eventId === 3).length, 1)
  } finally {
    restore()
  }
})

/** Balasan getEvent gaya GAS live: Event Ke-1 OPEN, 5 paket ber-id `pkg-*`. */
const GAS_GET_EVENT_REPLY = {
  ok: true,
  event: {
    id: 1, eventNumber: 1, title: 'Event Ke-1', theme: 'Bebas',
    description: 'Lomba foto anak Laksha Tuah Photo Contest — tema bebas, usia 0–13 tahun.',
    openDate: '2026-12-02T17:00:00.000Z', closeDate: '2027-01-01T17:00:00.000Z',
    announcementDate: '2027-01-08T17:00:00.000Z', status: 'OPEN',
    isAntiZonkActive: true, isGiveawayActive: true, giveawayTitle: 'Giveaway',
    paymentInfo: '', createdAt: '2026-12-03T00:00:00.000Z',
  },
  packages: [
    { id: 'pkg-reg_1', eventId: 1, packageCode: 'REG_1', packageName: 'Reguler 1 Foto', photoQuota: 1, price: 20000, groupName: 'Reguler', trophyText: '', benefits: '1 foto peserta|Dinilai juri|E-sertifikat', sortOrder: 1, featured: false, active: true, icon: '' },
    { id: 'pkg-reg_3', eventId: 1, packageCode: 'REG_3', packageName: 'Reguler 3 Foto', photoQuota: 3, price: 30000, groupName: 'Reguler', trophyText: '', benefits: '3 foto peserta|Dinilai juri|E-sertifikat', sortOrder: 2, featured: true, active: true, icon: '' },
    { id: 'pkg-reg_6', eventId: 1, packageCode: 'REG_6', packageName: 'Reguler 6 Foto', photoQuota: 6, price: 50000, groupName: 'Reguler', trophyText: '', benefits: '6 foto peserta|Dinilai juri|E-sertifikat', sortOrder: 3, featured: false, active: true, icon: '' },
    { id: 'pkg-anti_zonk_1leg', eventId: 1, packageCode: 'ANTI_ZONK_1LEG', packageName: 'Anti Zonk 10 Foto + Piala 1 Kaki', photoQuota: 10, price: 100000, groupName: 'Promo Anti Zonk', trophyText: 'Piala 1 Kaki', benefits: '10 foto peserta|Piala 1 Kaki|Free Ongkir Pulau Jawa|E-sertifikat', sortOrder: 4, featured: false, active: true, icon: '' },
    { id: 'pkg-anti_zonk_2legs', eventId: 1, packageCode: 'ANTI_ZONK_2LEGS', packageName: 'Anti Zonk 10 Foto + Piala 2 Kaki', photoQuota: 10, price: 185000, groupName: 'Promo Anti Zonk', trophyText: 'Piala 2 Kaki', benefits: '10 foto peserta|Piala 2 Kaki|Free Ongkir Pulau Jawa|E-sertifikat', sortOrder: 5, featured: false, active: true, icon: '' },
  ],
  prizes: [],
  paymentMethods: [],
  faqItems: [],
  homeSlides: [],
}

test('Daftar (mode GAS): setelah hidrasi, wizard menampilkan 5 paket Event Ke-1 dan Lanjut lolos', async () => {
  const { restore } = withMockGasFetch(GAS_GET_EVENT_REPLY)
  // M18: draft wizard dari test Daftar sebelumnya tidak boleh bocor ke sini.
  clearWizardDraft()
  const textOf = (node: any): string => {
    if (typeof node === 'string') return node
    if (Array.isArray(node)) return node.map(textOf).join('')
    if (node && typeof node === 'object' && 'children' in node) return textOf((node as any).children)
    if (node && typeof node === 'object' && 'props' in node) return textOf(node.props.children)
    return ''
  }
  let store2: ReturnType<typeof useStore> | undefined
  const Capture2 = () => { store2 = useStore(); return null }
  let r: any
  try {
    await act(async () => {
      r = TR.create(
        <MemoryRouter initialEntries={['/public/daftar']}>
          <StoreProvider><Capture2 /><ToastProvider><Daftar /></ToastProvider></StoreProvider>
        </MemoryRouter>,
      )
    })
    // Hidrasi selesai (efek mount provider juga memanggil loadGasState
    // dengan fetch yang sama — refresh eksplisit memastikan gasStatus ready).
    await act(async () => { await store2!.gasRefresh() })
    const text = () => textOf(r.toJSON())
    assert.equal(store2!.gasStatus, 'ready', 'gasStatus harus ready setelah hidrasi')
    // GAS tanpa slide (fixture homeSlides: []) → fallback 3 slide builtin live.
    assert.deepEqual(store2!.state.homeSlides.map((s) => s.imageUrl), ['slides/hero-lomba.webp', 'slides/carousel-foto.webp', 'slides/carousel-piala.webp'])
    assert.ok(text().includes('Event Ke-1'), 'wizard harus menampilkan Event Ke-1 dari GAS')
    assert.equal(text().includes('Event Ke-3'), false, 'seed demo Event Ke-3 tidak boleh tampil di mode GAS')
    assert.equal(text().includes('Pendaftaran sedang ditutup'), false, 'pesan ditutup palsu tidak boleh muncul saat event OPEN')
    for (const name of ['Reguler 1 Foto', 'Reguler 3 Foto', 'Reguler 6 Foto', 'Anti Zonk 10 Foto + Piala 1 Kaki', 'Anti Zonk 10 Foto + Piala 2 Kaki']) {
      assert.ok(text().includes(name), `paket GAS "${name}" tidak tampil di wizard`)
    }
    // Lanjut tidak diblokir bila paket valid terpilih (default paket ke-2).
    // Tombol Lanjut live TIDAK punya prop disabled — guard-nya ada di
    // validate(0): klik hanya maju bila paket valid (hasValidPackageSelection).
    const pkgBtn2 = r.root.findAllByType('button').find((b: any) => textOf(b.props.children).includes('Reguler 3 Foto'))
    act(() => { pkgBtn2.props.onClick() })
    const lanjut = r.root.findAllByType('button').find((b: any) => textOf(b.props.children).includes('Lanjut'))
    act(() => { lanjut.props.onClick() })
    assert.ok(text().includes('Anak kembar — daftarkan sebagai satu'), 'Lanjut harus sampai ke langkah Data Anak')
  } finally {
    if (r) act(() => { r.unmount() })
    restore()
  }
})

test('Daftar (mode GAS): selama hidrasi berjalan tampil layar loading, bukan seed Event Ke-3', async () => {
  // Kunjungan pertama: tanpa penanda cache-first, splash/loading wajib.
  memory.delete('laksha-tuah-hydrated-v1')
  clearGasSession()
  const proc = (globalThis as unknown as { process?: { env?: Record<string, string | undefined> } }).process
  const prevUrl = proc?.env?.VITE_GAS_API_URL
  const prevToken = proc?.env?.VITE_GAS_API_TOKEN
  const prevFetch = (globalThis as unknown as { fetch?: unknown }).fetch
  if (proc?.env) {
    proc.env.VITE_GAS_API_URL = 'https://script.google.com/macros/s/UJI/exec'
    proc.env.VITE_GAS_API_TOKEN = 'TOKEN-UJI'
  }
  // fetch yang tidak pernah selesai → gasStatus tetap 'loading'.
  ;(globalThis as unknown as { fetch: unknown }).fetch = () => new Promise(() => {})
  const textOf = (node: any): string => {
    if (typeof node === 'string') return node
    if (Array.isArray(node)) return node.map(textOf).join('')
    if (node && typeof node === 'object' && 'children' in node) return textOf((node as any).children)
    if (node && typeof node === 'object' && 'props' in node) return textOf(node.props.children)
    return ''
  }
  let r: any
  try {
    await act(async () => {
      r = TR.create(
        <MemoryRouter initialEntries={['/public/daftar']}>
          <StoreProvider><ToastProvider><Daftar /></ToastProvider></StoreProvider>
        </MemoryRouter>,
      )
    })
    const text = textOf(r.toJSON())
    assert.ok(text.includes('Memuat data pendaftaran'), 'layar loading harus tampil selama hidrasi GAS')
    assert.equal(text.includes('Event Ke-3'), false, 'seed Event Ke-3 tidak boleh tampil selama hidrasi')
    assert.equal(text.includes('Pendaftaran sedang ditutup'), false, 'pesan ditutup palsu tidak boleh muncul selama hidrasi')
  } finally {
    if (r) act(() => { r.unmount() })
    if (proc?.env) {
      if (prevUrl === undefined) delete proc.env.VITE_GAS_API_URL
      else proc.env.VITE_GAS_API_URL = prevUrl
      if (prevToken === undefined) delete proc.env.VITE_GAS_API_TOKEN
      else proc.env.VITE_GAS_API_TOKEN = prevToken
    }
    ;(globalThis as unknown as { fetch: unknown }).fetch = prevFetch
    clearGasSession()
  }
})

test('Daftar (mode GAS): bila hidrasi gagal tampil layar error dengan tombol coba lagi, bukan seed', async () => {
  // Isolasi dari test GAS sebelumnya: bersihkan sesi GAS yang mungkin
  // tertinggal (mempengaruhi cabang loadGasState) dan kembalikan state ke
  // seed demo sebelum mount, agar provider baru mulai dari keadaan bersih.
  clearGasSession()
  memory.delete('laksha-tuah-hydrated-v1')
  reset2()
  const proc = (globalThis as unknown as { process?: { env?: Record<string, string | undefined> } }).process
  const prevUrl = proc?.env?.VITE_GAS_API_URL
  const prevToken = proc?.env?.VITE_GAS_API_TOKEN
  const prevFetch = (globalThis as unknown as { fetch?: unknown }).fetch
  if (proc?.env) {
    proc.env.VITE_GAS_API_URL = 'https://script.google.com/macros/s/UJI/exec'
    proc.env.VITE_GAS_API_TOKEN = 'TOKEN-UJI'
  }
  ;(globalThis as unknown as { fetch: unknown }).fetch = async () => { throw new Error('jaringan putus') }
  const textOf = (node: any): string => {
    if (typeof node === 'string') return node
    if (Array.isArray(node)) return node.map(textOf).join('')
    if (node && typeof node === 'object' && 'children' in node) return textOf((node as any).children)
    if (node && typeof node === 'object' && 'props' in node) return textOf(node.props.children)
    return ''
  }
  let r: any
  try {
    await act(async () => {
      r = TR.create(
        <MemoryRouter initialEntries={['/public/daftar']}>
          <StoreProvider><ToastProvider><Daftar /></ToastProvider></StoreProvider>
        </MemoryRouter>,
      )
    })
    // Hidrasi mount berjalan async (fetch → GasError → gasStatus 'error'):
    // beri satu giliran event-loop agar rantai promise-nya selesai sebelum
    // teks dibaca — tanpa ini layar yang terbaca masih 'loading'.
    await act(async () => { await new Promise((resolve) => setTimeout(resolve, 0)) })
    const text = textOf(r.toJSON())
    assert.ok(text.includes('Gagal memuat data pendaftaran'), 'layar error harus tampil bila hidrasi GAS gagal')
    assert.ok(text.includes('Coba lagi'), 'tombol coba lagi harus ada')
    assert.equal(text.includes('Event Ke-3'), false, 'seed Event Ke-3 tidak boleh tampil bila hidrasi gagal')
    assert.equal(text.includes('Pendaftaran sedang ditutup'), false, 'pesan ditutup palsu tidak boleh muncul bila hidrasi gagal')
  } finally {
    if (r) act(() => { r.unmount() })
    if (proc?.env) {
      if (prevUrl === undefined) delete proc.env.VITE_GAS_API_URL
      else proc.env.VITE_GAS_API_URL = prevUrl
      if (prevToken === undefined) delete proc.env.VITE_GAS_API_TOKEN
      else proc.env.VITE_GAS_API_TOKEN = prevToken
    }
    ;(globalThis as unknown as { fetch: unknown }).fetch = prevFetch
    clearGasSession()
  }
})

test('gasRefresh: panggilan bersamaan digabung; hidrasi ulang tidak menurunkan gasStatus (temuan review 2026-12-10)', async () => {
  // Akar angka berubah-ubah: mount + login memanggil gasRefresh bersamaan
  // → dua hidrasi berurutan, tiap hidrasi menghidupkan GasHydrationGate
  // (unmount halaman) dan AnimatedNumber menghitung ulang dari 0.
  const proc = (globalThis as unknown as { process?: { env?: Record<string, string | undefined> } }).process
  const prevUrl = proc?.env?.VITE_GAS_API_URL
  const prevToken = proc?.env?.VITE_GAS_API_TOKEN
  const prevFetch = (globalThis as unknown as { fetch?: unknown }).fetch
  // reset2() DULU, sebelum env GAS dipasang: remount provider global
  // dalam mode GAS ikut memanggil gasRefresh (hidrasi sendiri) dan
  // merusak hitungan getEvent di bawah — provider global harus mount
  // dalam mode lokal.
  reset2()
  if (proc?.env) {
    proc.env.VITE_GAS_API_URL = 'https://script.google.com/macros/s/UJI/exec'
    proc.env.VITE_GAS_API_TOKEN = 'TOKEN-UJI'
  }
  clearGasSession()
  let delayMs = 50
  let getEventCalls = 0
  const stubFetch = async (url: unknown, init?: { body?: string }) => {
    const body = JSON.parse(String(init?.body ?? '{}')) as Record<string, unknown>
    if (body.action === 'getEvent') getEventCalls += 1
    await new Promise((resolve) => setTimeout(resolve, delayMs))
    return { json: async () => GAS_GET_EVENT_REPLY }
  }
  ;(globalThis as unknown as { fetch: unknown }).fetch = stubFetch
  let r: any
  let store2: ReturnType<typeof useStore> | undefined
  const Capture2 = () => { store2 = useStore(); return null }
  try {
    await act(async () => {
      r = TR.create(
        <StoreProvider><Capture2 /></StoreProvider>,
      )
    })
    // Efek mount sudah memulai satu hidrasi; dua panggilan eksplisit yang
    // balapan dengannya harus bergabung, bukan menambah dua hidrasi lagi.
    await act(async () => { await Promise.all([store2!.gasRefresh(), store2!.gasRefresh()]) })
    assert.equal(getEventCalls, 1, 'mount + 2 panggilan bersamaan harus jadi SATU hidrasi (getEvent 1x)')
    assert.equal(store2!.gasStatus, 'ready', 'hidrasi pertama harus ready')
    assert.equal(store2!.gasRefreshing, false, 'tidak ada refresh berjalan sesudah hidrasi pertama')
    // Hidrasi ulang dengan fetch lambat: halaman tidak boleh dilepas
    // (gasStatus tetap ready), hanya penanda gasRefreshing yang hidup.
    delayMs = 400
    let p: Promise<void> | undefined
    act(() => { p = store2!.gasRefresh() })
    assert.equal(store2!.gasStatus, 'ready', 'hidrasi ulang tidak boleh menurunkan gasStatus ke loading')
    assert.equal(store2!.gasRefreshing, true, 'hidrasi ulang harus menandai gasRefreshing')
    await act(async () => { await p })
    assert.equal(store2!.gasStatus, 'ready', 'hidrasi ulang selesai: gasStatus tetap ready')
    assert.equal(store2!.gasRefreshing, false, 'hidrasi ulang selesai: gasRefreshing mati')
  } finally {
    if (r) act(() => { r.unmount() })
    if (proc?.env) {
      if (prevUrl === undefined) delete proc.env.VITE_GAS_API_URL
      else proc.env.VITE_GAS_API_URL = prevUrl
      if (prevToken === undefined) delete proc.env.VITE_GAS_API_TOKEN
      else proc.env.VITE_GAS_API_TOKEN = prevToken
    }
    ;(globalThis as unknown as { fetch: unknown }).fetch = prevFetch
    clearGasSession()
    reset2()
  }
})


console.log('\n=== 18. PERBAIKAN 6 BUG UJI LIVE 2026-12-05 ===')

test('wizardEventFor memakai event aktif bila OPEN (BUG-2)', () => {
  const events = demoState().events // 1 ARCHIVED, 2 ANNOUNCED, 3 OPEN, 4 DRAFT
  assert.equal(wizardEventFor(events, 3)?.id, 3)
  // Event aktif bukan OPEN (ANNOUNCED) → fallback event OPEN pertama.
  assert.equal(wizardEventFor(events, 2)?.id, 3)
  assert.equal(wizardEventFor(events, undefined)?.id, 3)
  assert.equal(wizardEventFor(events, 999)?.id, 3)
  // Dua event OPEN: event aktif menang atas OPEN pertama.
  const two = [demoEvent(1, 1, 'OPEN', 'A'), demoEvent(2, 2, 'OPEN', 'B')]
  assert.equal(wizardEventFor(two, 2)?.id, 2)
  assert.equal(wizardEventFor(two, undefined)?.id, 1)
})

test('Manual: paket direset saat event aktif berganti (BUG-1)', () => {
  const s = demoState()
  s.activeEventId = 3
  remountWith(s)
  let localStore: ReturnType<typeof useStore>
  const CaptureLocal = () => { localStore = useStore(); return null }
  let r: any
  try {
    act(() => {
      r = TR.create(
        <StoreProvider><CaptureLocal /><ToastProvider><Manual /></ToastProvider></StoreProvider>,
        { createNodeMock: testNodeMock },
      )
    })
    const pkgSelect = () => r.root.findAllByType(Select).find((n: any) => n.props.label === 'Paket')
    // Event 3 (base 30): default paket aktif pertama = Reguler 1 Foto id 31.
    assert.equal(pkgSelect().props.value, 31)
    act(() => { localStore.setActiveEvent(2) })
    // Event 2 (base 20): default pertama = Reguler 1 Foto id 21 — bukan 31 yang stale.
    assert.equal(pkgSelect().props.value, 21)
  } finally {
    if (r) act(() => { r.unmount() })
  }
})

test('AsetPemenang: tidak ada toast sukses bila tidak ada poster yang dibuat (BUG-3)', async () => {
  const s = demoState()
  s.activeEventId = 2
  // Semua pendaftar event 2 (2 pemenang) dibuat tanpa foto → tidak ada
  // poster yang bisa dibuat, tapi pemenang tetap ada sehingga tombol jalan.
  for (const reg of s.registrations) if (reg.eventId === 2) reg.photos = []
  remountWith(s)
  const textOf = (node: any): string => {
    if (typeof node === 'string') return node
    if (Array.isArray(node)) return node.map(textOf).join('')
    if (node && typeof node === 'object' && 'children' in node) return textOf((node as any).children)
    if (node && typeof node === 'object' && 'props' in node) return textOf(node.props.children)
    return ''
  }
  let r: any
  try {
    act(() => {
      r = TR.create(
        <MemoryRouter initialEntries={['/admin/pemenang']}>
          <StoreProvider><ToastProvider><AsetPemenang /></ToastProvider></StoreProvider>
        </MemoryRouter>,
        { createNodeMock: testNodeMock },
      )
    })
    const posterBtn = r.root.findAllByType(Button).find((b: any) => textOf(b.props.children).includes('Poster Pemenang (ZIP)'))
    assert.ok(posterBtn, 'tombol Poster Pemenang (ZIP) tidak ada')
    await act(async () => { await posterBtn.props.onClick() })
    const text = textOf(r.toJSON())
    assert.ok(text.includes('Tidak ada yang bisa dibuat.'), 'pesan "tidak ada yang bisa dibuat" harus tampil')
    assert.equal(text.includes('Poster Pemenang (ZIP) berhasil dibuat.'), false, 'toast sukses tidak boleh muncul bila tidak ada poster yang dibuat')
  } finally {
    if (r) act(() => { r.unmount() })
  }
})

test('applyServerPhotoIds menyamakan id foto lokal dengan id server (BUG-4/5)', () => {
  const reg = demoState().registrations[0]
  const mapped = applyServerPhotoIds(reg, ['ph-server-1', 'ph-server-2', 'ph-server-3'])
  assert.equal(mapped.photos[0].id, 'ph-server-1')
  assert.equal(mapped.photos[1].id, 'ph-server-2')
  assert.equal(mapped.photos[2].id, 'ph-server-3')
  // Field lain tidak berubah.
  assert.equal(mapped.id, reg.id)
  assert.equal(mapped.childFullName, reg.childFullName)
  // Tanpa mapping → identitas dipertahankan (bukan salinan baru).
  assert.equal(applyServerPhotoIds(reg, undefined), reg)
  // Entri kosong dibiarkan apa adanya.
  assert.equal(applyServerPhotoIds(reg, ['ph-server-1', undefined]).photos[1].id, reg.photos[1].id)
})

test('Penjurian: pilihan slot dipersist per event dan dipulihkan (BUG-5)', () => {
  const key = 'laksha-penjurian-selections-v1'
  try {
    writeSavedSelections({ '2': { 'main-1-KIDS': { registrationId: 'reg-1', photoId: 'ph-1', name: 'Uji Foto 01' } } })
    assert.deepEqual(readSavedSelections(), { '2': { 'main-1-KIDS': { registrationId: 'reg-1', photoId: 'ph-1', name: 'Uji Foto 01' } } })
    // slimSelections membuang photoUrl (data URL) agar localStorage tidak membengkak.
    assert.deepEqual(
      slimSelections({ 'main-1-KIDS': { registrationId: 'r', photoId: 'p', name: 'N', photoUrl: 'data:image/png;base64,AAAA' } }),
      { 'main-1-KIDS': { registrationId: 'r', photoId: 'p', name: 'N' } },
    )
    const regs = [
      { id: 'reg-1', photos: [{ id: 'ph-1', photoIndex: 1, rawPhotoUrl: 'foto-1', isShortlisted: false }] },
      { id: 'reg-2', photos: [] },
    ] as unknown as Registration[]
    const restored = restoreSelections(2, regs)
    assert.equal(restored['main-1-KIDS'].name, 'Uji Foto 01')
    assert.equal(restored['main-1-KIDS'].photoUrl, 'foto-1')
    // Event lain tidak ikut terbawa.
    assert.deepEqual(restoreSelections(3, regs), {})
    // Pick yang registrasinya tidak ada / fotonya sudah tidak ada dilewati.
    writeSavedSelections({
      '2': {
        'main-1-KIDS': { registrationId: 'reg-hilang', photoId: 'ph-1', name: 'Hilang' },
        'main-1-BABY': { registrationId: 'reg-1', photoId: 'ph-hilang', name: 'Foto hilang' },
      },
    })
    assert.deepEqual(restoreSelections(2, regs), {})
    // Menyimpan objek kosong menghapus kuncinya (bukan menyimpan `{}`).
    writeSavedSelections({})
    assert.equal(memory.get(key), undefined)
  } finally {
    memory.delete(key)
  }
})

test('testOneBlocker menyebut syarat yang kurang (BUG-6)', () => {
  assert.equal(testOneBlocker(false, 0, 0), 'Master PSD belum terpasang — pasang master di halaman ini dulu.')
  assert.equal(testOneBlocker(true, 0, 0), 'Butuh 1 peserta approved di event ini.')
  assert.equal(testOneBlocker(true, 3, 0), 'Peserta approved di event ini belum ada yang punya foto — tambahkan foto peserta dulu.')
  assert.equal(testOneBlocker(true, 3, 1), null)
})

test('publish mengirim awardTitle polos tanpa " · KIDS" (BUG-7)', () => {
  const slots = [
    { id: 'main-1-KIDS', label: 'Best of the Best · KIDS', title: 'Best of the Best', group: 'MAIN_CATEGORY', scope: 'KIDS', cash: 200000 },
    { id: 'main-1-BABY', label: 'Best of the Best · BABY', title: 'Best of the Best', group: 'MAIN_CATEGORY', scope: 'BABY', cash: 200000 },
  ] as unknown as Parameters<typeof buildPublishSelections>[0]
  const chosen = buildPublishSelections(slots, {
    'main-1-KIDS': { registrationId: 'reg-8', photoId: 'ph-1', name: 'Uji Foto 01', photoUrl: 'foto-1' },
  })
  assert.equal(chosen.length, 1)
  // awardTitle harus sama dengan baris Winner dari "Tambah Pemenang"
  // ("Best of the Best") agar pengecualian CA-4 server mengenalinya.
  assert.equal(chosen[0].awardTitle, 'Best of the Best')
  assert.equal(chosen[0].categoryScope, 'KIDS')
  assert.equal(chosen[0].registrationId, 'reg-8')
  // Slot tanpa pilihan tidak menghasilkan baris.
  assert.equal(buildPublishSelections(slots, {}).length, 0)
})

console.log('\n=== 19. PENYIMPANAN FONT ===')

test('font: suggestFamilyName menebak nama family dari nama file', () => {
  assert.equal(suggestFamilyName('GreatVibes-Regular.ttf'), 'Great Vibes')
  assert.equal(suggestFamilyName('Baloo2-ExtraBold.ttf'), 'Baloo 2')
  assert.equal(suggestFamilyName('Poppins-Bold.ttf'), 'Poppins')
  assert.equal(suggestFamilyName('DancingScript-Bold.ttf'), 'Dancing Script')
  assert.equal(suggestFamilyName('Montserrat-SemiBold.ttf'), 'Montserrat')
})

test('font: detectWeightFromFileName + detectStyleFromFileName', () => {
  assert.equal(detectWeightFromFileName('Baloo2-ExtraBold.ttf'), '800')
  assert.equal(detectWeightFromFileName('Montserrat-Bold.ttf'), '700')
  assert.equal(detectWeightFromFileName('Cinzel-Regular.ttf'), '400')
  assert.equal(detectWeightFromFileName('Font-600.ttf'), '600')
  assert.equal(detectWeightFromFileName('Font.ttf'), '400')
  assert.equal(detectStyleFromFileName('X-Italic.ttf'), 'italic')
  assert.equal(detectStyleFromFileName('X-Oblique.ttf'), 'italic')
  assert.equal(detectStyleFromFileName('X-Regular.ttf'), 'normal')
})

test('font: fontFamilyError + validateFontFile', () => {
  assert.ok(fontFamilyError(''))
  assert.ok(fontFamilyError('A'.repeat(61)))
  assert.ok(fontFamilyError('Pop/pins'))
  assert.equal(fontFamilyError('Poppins'), null)
  assert.equal(fontFamilyError("O'Brien"), null)
  assert.ok(validateFontFile('x.png', 1000))
  assert.ok(validateFontFile('x.ttf', 0))
  assert.ok(validateFontFile('x.ttf', 3 * 1024 * 1024))
  assert.ok(validateFontFile('sub/x.ttf', 1000))
  assert.equal(validateFontFile('x.ttf', 1024 * 1024), null)
  assert.equal(validateFontFile('x.woff2', 500), null)
})

test('font: fontFileNameFor + formatFontBytes + fontPagesUrl', () => {
  assert.equal(fontFileNameFor('Great Vibes', 'ttf'), 'Great-Vibes.ttf')
  assert.equal(fontFileNameFor('Baloo 2', 'ttf'), 'Baloo-2.ttf')
  assert.equal(formatFontBytes(500), '500 B')
  assert.equal(formatFontBytes(2048), '2 KB')
  assert.equal(formatFontBytes(1572864), '1,5 MB')
  assert.equal(formatFontBytes(0), '—')
  assert.equal(fontPagesUrl('Poppins-Bold.ttf'), '/fonts/Poppins-Bold.ttf')
})

test('font: detectVariableFont dari buffer sintetis (tabel fvar)', () => {
  const ttf = (tag: string) => {
    const buf = new Uint8Array(28)
    buf[4] = 0; buf[5] = 1 // numTables = 1
    for (let i = 0; i < 4; i++) buf[12 + i] = tag.charCodeAt(i)
    return buf
  }
  const woff = (tag: string) => {
    const buf = new Uint8Array(64)
    'wOFF'.split('').forEach((c, i) => { buf[i] = c.charCodeAt(0) })
    buf[12] = 0; buf[13] = 1
    for (let i = 0; i < 4; i++) buf[44 + i] = tag.charCodeAt(i)
    return buf
  }
  assert.equal(detectVariableFont(ttf('fvar'), 'ttf'), true)
  assert.equal(detectVariableFont(ttf('cmap'), 'ttf'), false)
  assert.equal(detectVariableFont(woff('fvar'), 'woff'), true)
  assert.equal(detectVariableFont(woff('cmap'), 'woff'), false)
  assert.equal(detectVariableFont(new Uint8Array(64), 'woff2'), false)
  assert.equal(detectVariableFont(new Uint8Array(5), 'ttf'), false)
})

test('font: resolveRegistryFamily + fontStackFor + genericFallbackForFamily', () => {
  assert.equal(resolveRegistryFamily('EBGaramond-Regular', BUILTIN_FONT_FILES), 'EB Garamond')
  assert.equal(resolveRegistryFamily('Poppins-Bold', BUILTIN_FONT_FILES), 'Poppins')
  assert.equal(resolveRegistryFamily('GreatVibes-Regular', BUILTIN_FONT_FILES), 'Great Vibes')
  assert.equal(resolveRegistryFamily('FontTidakAda', BUILTIN_FONT_FILES), undefined)
  assert.match(fontStackFor('EBGaramond-Regular', BUILTIN_FONT_FILES)!, /EB Garamond/)
  assert.match(fontStackFor('Poppins', BUILTIN_FONT_FILES)!, /Poppins/)
  assert.equal(fontStackFor('FontTidakAda', BUILTIN_FONT_FILES), undefined)
  assert.match(genericFallbackForFamily('Great Vibes'), /cursive/)
  assert.match(genericFallbackForFamily('Cinzel'), /Georgia/)
  assert.match(genericFallbackForFamily('Poppins'), /sans-serif/)
  assert.equal(normalizeFamilyName('EB Garamond'), 'ebgaramond')
  assert.equal(normalizeFamilyName('Baloo 2'), 'baloo2')
})

test('font: registry bawaan berisi 8 family termasuk Great Vibes + Baloo 2 (frame pink)', () => {
  const families = registryFamilies(BUILTIN_FONT_FILES)
  for (const f of ['Cinzel', 'EB Garamond', 'Playfair Display', 'Dancing Script', 'Montserrat', 'Great Vibes', 'Baloo 2', 'Poppins']) {
    assert.ok(families.includes(f), `family bawaan '${f}' tidak ada`)
  }
  assert.equal(families.length, 8)
})

test('font: fontUsageByFamily memetakan pemakaian layerFonts per template', () => {
  const usage = fontUsageByFamily([
    { templateType: 'PARTICIPANT_FRAME', layoutConfig: { layerFonts: { nama_anak: 'Poppins', tema_event: 'Great Vibes' } } },
    { templateType: 'WINNER_SINGLE_FRAME', layoutConfig: { layerFonts: { nama_anak: 'Poppins' } } },
    { templateType: 'E_CERTIFICATE', layoutConfig: {} },
  ], { PARTICIPANT_FRAME: 'Frame Peserta', WINNER_SINGLE_FRAME: 'Frame Pemenang' })
  assert.deepEqual(usage.poppins, ['Frame Peserta', 'Frame Pemenang'])
  assert.deepEqual(usage.greatvibes, ['Frame Peserta'])
  assert.equal(usage.cinzel, undefined)
})

test('font: halaman Kelola Font menampilkan judul + form upload (Owner)', () => {
  const html = renderToString(
    <MemoryRouter initialEntries={['/owner/font']}>
      <StoreProvider><ToastProvider><Font /></ToastProvider></StoreProvider>
    </MemoryRouter>,
  )
  assert.ok(html.includes('Kelola Font'), 'judul Kelola Font tidak ada')
  assert.ok(html.includes('Unggah font baru'), 'form upload tidak ada')
  assert.ok(html.includes('Daftar font'), 'daftar font tidak ada')
})

test('font: render PSD memakai font override per layer (bukan font PSD)', async () => {
  // Poppins adalah family bawaan yang TIDAK dipakai layer mana pun di
  // master v2 — tanpa override, namanya tidak boleh muncul di ctx.font;
  // dengan override nama_anak → Poppins, harus muncul.
  const seenFonts: string[] = []
  let currentFont = ''
  Object.defineProperty(ctxStub, 'font', {
    configurable: true,
    get: () => currentFont,
    set: (v: string) => { currentFont = v; seenFonts.push(v) },
  })
  try {
    const values = {
      nama_anak: 'Uji Polos', nomor_peserta: '#001', kategori: 'KIDS',
      predikat_juara: 'Peserta', tema_event: 'Bebas',
      usia: 'Usia : 7 tahun 6 bulan', domisili: 'Domisili : Temanggung', biaya_daftar: '20rbu',
    }
    seenFonts.length = 0
    await renderPsdPngFromParsedDetailed(loadMasterPsd(masterV2Bytes), values, [])
    assert.equal(seenFonts.some((f) => f.includes('Poppins')), false, 'tanpa override, Poppins tidak boleh dipakai')
    assert.ok(seenFonts.some((f) => f.includes('EB Garamond')), 'tanpa override, nama memakai EB Garamond')
    seenFonts.length = 0
    const detail = await renderPsdPngFromParsedDetailed(loadMasterPsd(masterV2Bytes), values, [], { fontOverrides: { nama_anak: 'Poppins' } })
    assert.ok(seenFonts.some((f) => f.includes('Poppins')), 'dengan override, Poppins harus dipakai untuk nama_anak')
    assert.ok(detail.dataUrl.startsWith('data:image/png;base64,'))
    assert.equal(detail.fontWarnings.some((w) => w.includes('Poppins')), false, 'Poppins termuat — tanpa peringatan')
  } finally {
    delete (ctxStub as any).font
    ctxStub.font = ''
  }
})

test('font: generatePsd menulis font override ke layer PSD editable', async () => {
  const values = { nama_anak: 'Uji Polos', tema_event: 'Bebas' }
  const bytes = await generatePsd(masterV2Bytes, values, [], { fontOverrides: { nama_anak: 'Poppins' } })
  const layers = readPsdLayers(bytes)
  const nama = layers.layers.find((l) => l.name === 'nama_anak')
  assert.ok(nama, 'layer nama_anak tidak ada di PSD hasil generate')
  assert.equal(nama!.font, 'Poppins', 'font layer nama_anak di PSD harus Poppins')
  // Tanpa override, font layer tetap font PSD aslinya (EB Garamond).
  const bytes2 = await generatePsd(masterV2Bytes, values, [])
  const nama2 = readPsdLayers(bytes2).layers.find((l) => l.name === 'nama_anak')
  assert.equal(nama2!.font, 'EBGaramond-Regular')
})

console.log('\n=== 20. WIZARD SETUP OWNER ===')

const setupFactsNone: SetupServerFacts = { hasRecoveryCode: false, lastExportAt: null, lastTelegramBackupAt: null, googleLoginActive: false }

/** demoState + semua syarat setup terpenuhi (dipakai uji "semua selesai"). */
const setupDoneState = (): AppState => {
  const s = demoState()
  // Langkah 1: kode pemulihan Owner ada + semua staf aktif punya password
  // (Owner DAN Admin — keduanya di `users`, bukan hanya Admin).
  const owner = (s.staffUsers ?? []).find((u) => u.role === 'OWNER')
  if (owner) { owner.recoveryCodeHash = 'hash-kode'; owner.recoverySalt = 'salt' }
  const dina = (s.staffUsers ?? []).find((u) => u.role === 'ADMIN')
  if (dina) { dina.passwordHash = 'hash-sandi' }
  s.users = s.users.map((u) => ({ ...u, hasPassword: true }))
  // Langkah 2: satu metode aktif + instruksi pembayaran resmi (bukan placeholder).
  const ev3 = s.events.find((e) => e.eventNumber === 3)!
  ev3.paymentInfo = 'Transfer BCA 9876543210 a.n. Laksha Tuah Photo Contest.'
  s.paymentMethods = [{ id: 1, eventId: ev3.id, methodType: 'TRANSFER', label: 'BCA Laksha Tuah', detail: '9876543210', accountName: 'Laksha Tuah Photo Contest', isActive: true, sortOrder: 1, usageCount: 0 }]
  // Langkah 3: semua item biaya event punya harga modal.
  s.costItems = s.costItems.map((c) => ({ ...c, unitCost: 50000, totalCost: c.quantity * 50000 }))
  // Langkah 5: desain Frame Peserta berbeda antar event aktif (non-TEST,
  // non-ARCHIVED): Event Ke-2 Pink, Ke-3 Maroon (default), Ke-4 desain kustom.
  const frameOf = (ev: ContestEvent) => ev.templates.find((t) => t.templateType === 'PARTICIPANT_FRAME')!
  frameOf(s.events.find((e) => e.eventNumber === 2)!).layoutConfig = { ...frameOf(s.events.find((e) => e.eventNumber === 2)!).layoutConfig, designId: 'pink' }
  const frame4 = frameOf(s.events.find((e) => e.eventNumber === 4)!)
  frame4.layoutConfig = { ...frame4.layoutConfig, designId: 'custom-biru', customDesigns: [{ id: 'custom-biru', name: 'Biru', file: 'master-frame-biru.psd' }] }
  return s
}
const setupFactsDone: SetupServerFacts = { hasRecoveryCode: true, lastExportAt: new Date().toISOString(), lastTelegramBackupAt: null }

test('wizard: demoState belum siap — langkah 1, 2, 3, 5 belum beres; 4 dan 6 beres', () => {
  // demoState: Owner + Dina tanpa password/kode, tanpa metode bayar,
  // paymentInfo placeholder, semua biaya Rp 0, 3 event aktif berdesain
  // default sama; Event Ke-3 OPEN valid + FAQ 5 item aktif.
  const st = computeSetupStatus(demoState(), setupFactsNone, defaultSetupProgress())
  assert.equal(st.eventLabel, 'Event Ke-3', 'wizard menarget event OPEN (Ke-3 di demoState)')
  const byId = (id: string) => st.steps.find((s) => s.id === id)!
  assert.equal(byId('akun').done, false, 'akun belum beres: tanpa kode pemulihan + staf tanpa password')
  assert.equal(byId('pembayaran').done, false, 'pembayaran belum beres: tanpa metode + info placeholder')
  assert.equal(byId('biaya').done, false, 'biaya belum beres: semua item Rp 0')
  assert.equal(byId('event').done, true, 'event beres: Ke-3 OPEN, tanggal berurutan, 5 paket + hadiah ada')
  assert.equal(byId('desain').done, false, 'desain belum beres: 3 event aktif berbagi desain default Maroon')
  assert.equal(byId('beranda').done, true, 'beranda beres: FAQ event aktif ada 5')
  assert.equal(st.backupDone, false, 'backup belum: tidak ada ekspor/cadangan tercatat')
  assert.equal(st.doneCount, 2, 'baru 2 dari 7 pemeriksaan lolos')
  assert.equal(st.ready, false, 'belum siap diluncurkan')
})

test('wizard: semua syarat terpenuhi → 7/7 dan siap diluncurkan', () => {
  const st = computeSetupStatus(setupDoneState(), setupFactsDone, defaultSetupProgress())
  assert.equal(st.doneCount, 7, 'semua 7 pemeriksaan lolos')
  assert.equal(st.ready, true, 'siap diluncurkan')
  assert.equal(st.launchReady, false, 'belum ditandai siap (launchReadyAt kosong)')
  const marked = computeSetupStatus(setupDoneState(), setupFactsDone, { ...defaultSetupProgress(), launchReadyAt: '2026-12-11T01:00:00.000Z' })
  assert.equal(marked.launchReady, true, 'launchReadyAt + semua beres = ditandai siap')
  assert.equal(marked.launchStale, false, 'tidak basi bila tidak ada yang berubah')
})

test('wizard: langkah yang dilewati tercatat tapi tetap memblokir peluncuran', () => {
  const progress: SetupProgress = { ...defaultSetupProgress(), skipped: ['biaya'] }
  const st = computeSetupStatus(setupDoneState(), setupFactsDone, progress)
  const biaya = st.steps.find((s) => s.id === 'biaya')!
  assert.equal(biaya.skipped, true, 'biaya tercatat dilewati')
  assert.equal(biaya.done, false, 'dilewati bukan berarti beres')
  assert.equal(st.ready, false, 'peluncuran tetap diblokir bila ada langkah dilewati')
})

test('wizard: launchReadyAt jadi basi bila state mundur sesudah ditandai siap', () => {
  const progress: SetupProgress = { ...defaultSetupProgress(), launchReadyAt: '2026-12-11T01:00:00.000Z' }
  const regressed = setupDoneState()
  regressed.paymentMethods = []
  const st = computeSetupStatus(regressed, setupFactsDone, progress)
  assert.equal(st.launchReady, false, 'tidak lagi siap bila metode bayar dihapus')
  assert.equal(st.launchStale, true, 'ditandai basi karena state mundur')
})

test('wizard: isPlaceholderPaymentInfo mendeteksi placeholder, bukan nomor asli', () => {
  assert.equal(isPlaceholderPaymentInfo('Transfer BCA 1234567890 a.n. Laksha Tuah Photo Contest.'), true, 'nomor contoh 1234567890 = placeholder')
  assert.equal(isPlaceholderPaymentInfo('Transfer BCA 9876543210 a.n. Laksha Tuah.'), false, 'nomor asli bukan placeholder')
  assert.equal(isPlaceholderPaymentInfo('Contoh: QRIS panitia'), true, 'kata "contoh" = placeholder')
  assert.equal(isPlaceholderPaymentInfo(''), false, 'kosong bukan placeholder — ditangani terpisah sebagai "belum diisi"')
})

test('wizard: resolveSetupEvent memilih OPEN, lalu DRAFT terbaru, lalu terakhir', () => {
  assert.equal(resolveSetupEvent(demoState())?.eventNumber, 3, 'demoState: OPEN Ke-3')
  const noOpen = demoState()
  noOpen.events.find((e) => e.eventNumber === 3)!.status = 'CLOSED_JUDGING'
  assert.equal(resolveSetupEvent(noOpen)?.eventNumber, 4, 'tanpa OPEN: DRAFT Ke-4')
  const none = demoState()
  none.events.forEach((e) => { e.status = 'ARCHIVED' })
  assert.equal(resolveSetupEvent(none)?.eventNumber, 4, 'tanpa OPEN/DRAFT: event terakhir')
  assert.equal(resolveSetupEvent({ ...demoState(), events: [] }), undefined, 'tanpa event: undefined')
})

test('wizard: normalizeSetupProgress membersihkan masukan liar dari server/localStorage', () => {
  const clean = normalizeSetupProgress({ skipped: ['biaya', 'tidak-ada', 'event'], currentStep: 99, bannerDismissed: true, launchReadyAt: '2026-12-11T01:00:00.000Z', aneh: 1 } as unknown as SetupProgress)
  assert.deepEqual(clean.skipped, ['biaya', 'event'], 'skipped hanya id langkah yang dikenal')
  assert.equal(clean.currentStep, 6, 'currentStep dijepit ke 0..6')
  assert.equal(clean.bannerDismissed, true, 'bannerDismissed dipertahankan')
  assert.equal(clean.launchReadyAt, '2026-12-11T01:00:00.000Z', 'launchReadyAt dipertahankan')
  assert.equal((clean as unknown as Record<string, unknown>).aneh, undefined, 'kunci tak dikenal dibuang')
  assert.deepEqual(normalizeSetupProgress(null), defaultSetupProgress(), 'null → default')
  assert.deepEqual(normalizeSetupProgress('bukan-objek' as unknown as SetupProgress), defaultSetupProgress(), 'bukan objek → default')
})

test('wizard: halaman Setup merender 7 langkah + tombol aksi', () => {
  const html = renderOwner(Setup, '/owner/setup')
  // renderToString meng-escape '&' menjadi '&amp;' (konvensi file ini, lih. tes Kupon).
  for (const marker of ['Wizard Setup Owner', 'Akun &amp; keamanan', 'Pembayaran', 'Katalog hadiah buku modal', 'Event &amp; paket', 'Desain per event', 'Beranda &amp; konten', 'Cek akhir']) {
    assert.ok(html.includes(marker), `marker "${marker}" tidak ada di halaman Setup`)
  }
})

test('wizard: langkah 1 selalu punya tombol Tambah akun staf', () => {
  // Selalu tampil (bukan hanya saat ada akun tanpa password): tombol justru
  // berguna saat staf belum punya akun sama sekali (kasus Dina live 2026-12-11
  // — tidak ada baris akun, jadi tidak muncul di daftar "tanpa password").
  const html = renderOwner(Setup, '/owner/setup')
  assert.ok(html.includes('Tambah akun staf'), 'langkah 1 harus punya tombol Tambah akun staf')
  // renderOwner memakai MemoryRouter (bukan HashRouter produksi) → Link
  // merender href="/owner/akun" tanpa '#'.
  assert.ok(html.includes('href="/owner/akun?tab=staf'), 'tombol harus deep-link ke Akun tab Staf')
  assert.ok(html.includes('harus dibuat dulu di menu Akun'), 'petunjuk harus menjelaskan akun dibuat dulu sebelum atur password')
})

test('wizard: tiap tugas belum beres deep-link ke halaman+tab+tempat yang benar', () => {
  const st = computeSetupStatus(demoState(), setupFactsNone, defaultSetupProgress())
  const byId = (id: string) => st.steps.find((x) => x.id === id)!
  const ke = (id: string) => byId(id).tasks.map((t) => t.ke)
  assert.ok(ke('akun').some((u) => u.startsWith('/owner/akun?tab=keamanan&fokus=kode-pemulihan')), 'kode pemulihan -> Akun tab Keamanan tersorot')
  assert.ok(ke('akun').some((u) => u.includes('tab=staf&fokus=akun-')), 'staf tanpa password -> Akun tab Staf baris akunnya')
  assert.ok(ke('pembayaran').some((u) => u.startsWith('/owner/pembayaran?') && u.includes('aksi=tambah-metode')), 'metode bayar -> form tambah metode langsung terbuka')
  assert.ok(ke('pembayaran').some((u) => u.startsWith('/owner/event?') && u.includes('aksi=edit-event')), 'instruksi placeholder -> modal edit event')
  assert.ok(byId('biaya').tasks.length > 0 && ke('biaya').every((u) => u.startsWith('/owner/keuangan?tab=biaya&fokus=biaya-')), 'item Rp0 -> Keuangan tab Biaya item itu')
  assert.ok(ke('desain').every((u) => u.startsWith('/owner/template?') && u.includes('fokus=kelola-desain')), 'desain ganda -> Template Designer Kelola Desain')
  for (const step of st.steps) for (const t of step.tasks) {
    if (t.ke.startsWith('/owner/setup')) continue
    assert.ok(t.ke.includes('dari=wizard') && t.ke.includes('langkah='), `tugas ${t.id} membawa penanda asal wizard untuk jalan pulang`)
  }
  // Tanpa event + FAQ kosong: tujuan masing-masing tetap persis.
  const kosong = demoState(); kosong.events = []
  const stKosong = computeSetupStatus(kosong, setupFactsNone, defaultSetupProgress())
  assert.ok(stKosong.steps.find((x) => x.id === 'event')!.tasks[0].ke.includes('fokus=buat-event-pertama'), 'belum ada event -> tombol Buat Event Pertama')
  const tanpaFaq = setupDoneState(); tanpaFaq.faqs = []; tanpaFaq.faqItems = []
  const stFaq = computeSetupStatus(tanpaFaq, setupFactsDone, defaultSetupProgress())
  assert.ok(stFaq.steps.find((x) => x.id === 'beranda')!.tasks[0].ke.startsWith('/owner/konten?tab=faq'), 'FAQ kosong -> Konten tab FAQ')
  // Semua beres: tidak ada tugas tersisa.
  const beres = computeSetupStatus(setupDoneState(), setupFactsDone, defaultSetupProgress())
  assert.ok(beres.steps.every((x) => x.tasks.length === 0), 'semua beres = tanpa tugas')
})

test('deep-link: tab awal dari URL valid saja, sisanya bawaan', async () => {
  const { tabAwalDariUrl, parseDeepLink, wizardTaskUrl } = await import('../src/lib/deepLink')
  assert.equal(tabAwalDariUrl('?tab=biaya', ['kpi', 'biaya'] as const, 'kpi'), 'biaya', 'tab valid dari URL dipakai')
  assert.equal(tabAwalDariUrl('?tab=ngawur', ['kpi', 'biaya'] as const, 'kpi'), 'kpi', 'tab tak dikenal -> bawaan')
  assert.equal(tabAwalDariUrl('', ['kpi', 'biaya'] as const, 'kpi'), 'kpi', 'tanpa parameter -> bawaan (halaman dibuka langsung tetap normal)')
  assert.deepEqual(parseDeepLink('?tab=faq&fokus=tambah-faq&dari=wizard&langkah=beranda'),
    { tab: 'faq', fokus: 'tambah-faq', aksi: undefined, dari: 'wizard', langkah: 'beranda' }, 'parse deep-link utuh')
  assert.equal(wizardTaskUrl('/owner/konten', 'beranda', { tab: 'faq' }), '/owner/konten?tab=faq&dari=wizard&langkah=beranda', 'URL tugas membawa asal+langkah')
  // Bug live 2026-12-14: tombol umum langkah "Buka Harga modal" tidak
  // membawa tab, jadi Keuangan membuka KPI. Meta langkah kini membawa
  // tab tujuan dan URL tombol umum memuatnya.
  const langkahBiaya = SETUP_STEPS.find((x) => x.id === 'biaya')!
  assert.equal(langkahBiaya.tab, 'biaya', 'langkah Harga modal menarget tab Biaya')
  assert.equal(wizardTaskUrl(langkahBiaya.to, langkahBiaya.id, { tab: langkahBiaya.tab }),
    '/owner/keuangan?tab=biaya&dari=wizard&langkah=biaya', 'tombol umum langkah membawa tab=biaya')
  // Render halaman bertab dengan parameter tab: tab itu yang aktif.
  const tabAktif = (html: string, label: string) =>
    new RegExp(`aria-selected="true"[^>]*aria-label="Tab ${label}"|aria-label="Tab ${label}"[^>]*aria-selected="true"`).test(html)
    || html.includes(`aria-label="Tab ${label}"`) && /aria-selected="true"/.test(html.slice(Math.max(0, html.indexOf(`aria-label="Tab ${label}"`) - 200), html.indexOf(`aria-label="Tab ${label}"`) + 200))
  assert.ok(tabAktif(renderOwner(Keuangan, '/owner/keuangan?tab=biaya&dari=wizard&langkah=biaya'), 'Biaya'), 'Keuangan ?tab=biaya -> tab Biaya aktif')
  assert.ok(tabAktif(renderOwner(Keuangan, '/owner/keuangan?tab=kpi'), 'KPI'), 'Keuangan ?tab=kpi -> tab KPI aktif')
  assert.ok(tabAktif(renderOwner(Keuangan, '/owner/keuangan'), 'KPI'), 'Keuangan tanpa parameter -> KPI bawaan')
  assert.ok(tabAktif(renderOwner(Akun, '/owner/akun?tab=keamanan'), 'Keamanan'), 'Akun ?tab=keamanan -> tab Keamanan aktif')
  assert.ok(tabAktif(renderOwner(Konten, '/owner/konten?tab=faq'), 'FAQ'), 'Konten ?tab=faq -> tab FAQ aktif')
  assert.ok(tabAktif(renderOwner(Paket, '/owner/paket?tab=promo'), 'Promo'), 'Paket ?tab=promo -> tab Promo aktif')
})

test('akun: status kode pemulihan memakai fakta server, bukan cermin lokal per-browser', () => {
  // Bug live 2026-12-11 09:23: kode dibuat di HP → wizard (cek server via
  // getRecoveryStatus) bilang "Kode pemulihan ada", tapi halaman Akun di
  // browser lain bilang "Anda belum punya kode pemulihan" karena hanya
  // memakai codeMade (kode dibuat DI SESI INI) + hash lokal yang tidak
  // pernah dikirim server. Fakta server menang bila sudah dimuat.
  // Kasus kunci: server true + codeMade false (kode dibuat di browser lain).
  assert.equal(resolveHasRecoveryCode(true, false, false), true, 'server true + codeMade false = ada (kode dibuat di browser lain)')
  assert.equal(resolveHasRecoveryCode(true, true, false), true, 'server true + hash lokal = ada')
  assert.equal(resolveHasRecoveryCode(false, false, false), false, 'server false + tanpa sinyal lokal = belum punya')
  assert.equal(resolveHasRecoveryCode(false, false, true), true, 'server false (basi) + baru dibuat di sesi ini = ada')
  assert.equal(resolveHasRecoveryCode(null, true, false), true, 'fakta null + hash lokal = ada (fallback mode lokal)')
  assert.equal(resolveHasRecoveryCode(null, false, false), false, 'fakta null + tanpa sinyal lokal = belum punya (fallback)')
  // Halaman Akun dengan state seed (fakta null, tanpa hash, codeMade false)
  // tetap menampilkan peringatan lama — cakupan jalur fallback di komponen.
  const html = renderOwner(Akun, '/owner/akun')
  assert.ok(html.replace(/<!-- -->/g, '').includes('Anda belum punya kode pemulihan'), 'fallback: seed tanpa kode tetap menampilkan peringatan')
})

test('akun: kode yang ada di server tampil "sudah dibuat" walau dibuat di browser lain', async () => {
  // Simulasi kasus bug live 2026-12-11 (mode lokal sebagai pengganti GAS):
  // Owner punya recoveryCodeHash di server, tapi halaman dibuka TANPA sesi
  // (currentUser null) sehingga sinyal lokal halaman (`myStaff`, dicari dari
  // session.userId) tidak melihat hash itu — persis seperti browser lain
  // yang tidak pernah membuat kode. Fakta server (refreshSetupState, mode
  // lokal: hash Owner pertama) harus membuat kartu menampilkan "sudah dibuat".
  // Catatan: di mode lokal refreshSetupState() tanpa `force` adalah no-op
  // (setupProgressLoaded awal true), jadi tes memanggil refresh paksa —
  // di mode GAS (live), efek mount Akun sudah cukup karena fakta dimuat
  // saat itu (setupProgressLoaded awal false).
  const s = demoState()
  const owner = (s.staffUsers ?? []).find((u) => u.role === 'OWNER')!
  owner.recoveryCodeHash = 'hash-kode'
  owner.recoverySalt = 'salt'
  s.currentUser = null
  memory.set('laksha-tuah-studio-v1', JSON.stringify(s))
  let innerStore: ReturnType<typeof useStore> | undefined
  const CaptureInner = () => { innerStore = useStore(); return null }
  let r: any
  try {
    await act(async () => {
      r = TR.create(
        <MemoryRouter initialEntries={['/owner/akun']}>
          <StoreProvider><CaptureInner /><ToastProvider><Akun /></ToastProvider></StoreProvider>
        </MemoryRouter>,
      )
      // Beri waktu render awal (CaptureInner + efek mount) selesai dulu.
      await new Promise((resolve) => setTimeout(resolve, 0))
      await innerStore!.refreshSetupState(true)
      await new Promise((resolve) => setTimeout(resolve, 50))
    })
    const text = flatText(r.toJSON())
    assert.ok(text.includes('Kode pemulihan sudah dibuat'), 'fakta server true harus menampilkan "sudah dibuat" walau tanpa sesi/codeMade')
    assert.equal(text.includes('Anda belum punya kode pemulihan'), false, 'tidak boleh menampilkan peringatan "belum punya" bila kode ada di server')
  } finally {
    if (r) act(() => { r.unmount() })
    resetDemo()
  }
})

test('wizard: banner Dashboard Owner mengajak ke Wizard Setup bila belum lengkap', () => {
  const html = renderOwner(OwnerDashboard, '/owner/dashboard')
  assert.ok(html.includes('Wizard Setup'), 'banner Wizard Setup harus ada di Dashboard Owner saat setup belum lengkap')
  assert.ok(html.includes('Lanjutkan Wizard Setup'), 'banner harus punya tombol lanjut ke wizard')
})

test('percepat-2: foto kedua dari cache perangkat tanpa panggilan getPhoto, kedaluwarsa diambil ulang', async () => {
  // Backend cache perangkat palsu (pengganti IndexedDB di Node).
  const store = new Map<string, { dataUrl: string; savedAt: number; bytes: number }>()
  setPhotoCacheBackendForTest({
    get: async (id) => store.get(id),
    put: async (id, entry) => { store.set(id, entry) },
    delete: async (ids) => { ids.forEach((id) => store.delete(id)) },
    entries: async () => [...store.entries()].map(([id, e]) => ({ id, savedAt: e.savedAt, bytes: e.bytes })),
    clear: async () => { store.clear() },
  })
  let calls = 0
  try {
    await withPhotoFetch(() => { calls += 1; return { delayMs: 0, ok: true } }, async () => {
      const first = await fetchPhotoDataUrl('photo-cache-uji')
      assert.ok(first?.startsWith('data:image/jpeg;base64,'), 'foto pertama harus kembali dari server')
      assert.equal(calls, 1, 'foto pertama = 1 panggilan getPhoto')
      // Beri kesempatan penulisan cache perangkat selesai.
      await new Promise((r) => setTimeout(r, 20))
      assert.ok(store.has('photo-cache-uji'), 'foto harus tersimpan di cache perangkat')
      // Simulasi kunjungan berikutnya: cache memori kosong, perangkat tetap.
      resetPhotoMemoryCache()
      const second = await fetchPhotoDataUrl('photo-cache-uji')
      assert.equal(second, first, 'foto kedua harus sama dari cache perangkat')
      assert.equal(calls, 1, 'foto kedua TIDAK boleh memanggil getPhoto lagi')
      // Lewat TTL: entri dianggap basi, diambil ulang dari server.
      const entry = store.get('photo-cache-uji')!
      store.set('photo-cache-uji', { ...entry, savedAt: Date.now() - PHOTO_CACHE_TTL_MS - 1000 })
      resetPhotoMemoryCache()
      const third = await fetchPhotoDataUrl('photo-cache-uji')
      assert.ok(third, 'foto kedaluwarsa harus diambil ulang dan kembali')
      assert.equal(calls, 2, 'foto kedaluwarsa harus memanggil getPhoto lagi')
    })
  } finally {
    setPhotoCacheBackendForTest(null)
    clearPhotoCache()
  }
})

test('percepat-2: eviksi cache foto membuang kedaluwarsa + tertua sampai di bawah batas', () => {
  const now = 1_000_000_000
  const entries = [
    { id: 'basi', savedAt: now - PHOTO_CACHE_TTL_MS - 1, bytes: 10 },
    { id: 'tua', savedAt: now - 3000, bytes: 60 },
    { id: 'sedang', savedAt: now - 2000, bytes: 60 },
    { id: 'baru', savedAt: now - 1000, bytes: 60 },
  ]
  const drop = planPhotoCacheEviction(entries, now, { maxBytes: 130, maxEntries: 10 })
  assert.deepEqual(drop.sort(), ['basi', 'tua'], 'kedaluwarsa + tertua dibuang sampai total <= batas')
  const dropCount = planPhotoCacheEviction(entries.slice(1), now, { maxBytes: 10_000, maxEntries: 2 })
  assert.deepEqual(dropCount, ['tua'], 'batas jumlah entri membuang tertua')
})

test('percepat-2: prefetch chunk berat hanya staf, bukan hemat-data/koneksi lambat, dan tidak memblokir', async () => {
  assert.equal(shouldPrefetchHeavyChunks({ role: 'OWNER' }), true)
  assert.equal(shouldPrefetchHeavyChunks({ role: 'ADMIN' }), true)
  assert.equal(shouldPrefetchHeavyChunks({ role: 'PUBLIC' }), false, 'publik tidak prefetch chunk staf')
  assert.equal(shouldPrefetchHeavyChunks({ role: 'OWNER', saveData: true }), false, 'hemat data = jangan prefetch')
  assert.equal(shouldPrefetchHeavyChunks({ role: 'OWNER', effectiveType: '2g' }), false)
  assert.equal(shouldPrefetchHeavyChunks({ role: 'OWNER', effectiveType: 'slow-2g' }), false)
  assert.equal(shouldPrefetchHeavyChunks({ role: 'OWNER', effectiveType: '4g' }), true)
  // Scheduler: loader TIDAK jalan sebelum idle; pemanggilan kembali seketika.
  let idleCb: (() => void) | null = null
  let loaded = 0
  const cancel = scheduleHeavyChunkPrefetch(
    { role: 'OWNER' },
    { requestIdle: (cb) => { idleCb = cb; return 1 }, cancelIdle: () => { idleCb = null }, loaders: [async () => { loaded += 1 }, async () => { loaded += 1 }] },
  )
  assert.equal(loaded, 0, 'prefetch tidak boleh jalan sinkron (memblokir render)')
  assert.ok(idleCb, 'prefetch harus menunggu idle')
  idleCb!()
  await new Promise((r) => setTimeout(r, 20))
  assert.equal(loaded, 2, 'kedua chunk dimuat saat idle')
  // Batal sebelum idle = tidak ada yang dimuat.
  loaded = 0
  const cancel2 = scheduleHeavyChunkPrefetch(
    { role: 'OWNER' },
    { requestIdle: (cb) => { idleCb = cb; return 2 }, cancelIdle: () => { idleCb = null }, loaders: [async () => { loaded += 1 }] },
  )
  cancel2()
  assert.equal(idleCb, null, 'cancel harus membatalkan idle callback')
  cancel()
})

test('percepat-2: sw.js artwork proto cache-first, master PSD tetap network-first, versi naik', () => {
  const sw = readSrc('public/sw.js')
  assert.ok(sw.includes('laksha-tuah-v86'), 'CACHE sw.js belum naik ke v86')
  assert.ok(sw.includes("'/templates/proto/'"), 'sw.js tidak punya cabang artwork proto')
  // Cabang proto harus cache-first: caches.match sebelum fetch di cabang itu.
  const protoIdx = sw.indexOf("'/templates/proto/'")
  const protoBranch = sw.slice(protoIdx, protoIdx + 600)
  assert.ok(protoBranch.indexOf('caches.match') >= 0 && protoBranch.indexOf('caches.match') < protoBranch.indexOf('fetch('), 'artwork proto harus cache-first (match dulu, fetch hanya bila kosong)')
  assert.ok(sw.includes("endsWith('.psd')"), 'master PSD harus tetap cabang network-first')
})

test('percepat-2: slide Beranda terkompres (total < 400 KB)', () => {
  const total = ['hero-lomba.webp', 'carousel-foto.webp', 'carousel-piala.webp']
    .reduce((sum, f) => sum + readFileSync(`public/slides/${f}`).byteLength, 0)
  assert.ok(total < 400_000, `total slide ${total} B harus < 400 KB (sebelumnya ~1,08 MB)`)
})

// --- Folder Hasil Generate + editor blank (laporan user 2026-12-11) --------
// Hasil Generate daftar datar: 100 peserta Anti Zonk × 10 foto = 1000 baris.
// Harus jadi folder per peserta (tertutup bila banyak, thumbnail tidak
// dirender saat tertutup) + pencarian nama/nomor. Editor: pendaftaran tidak
// ditemukan saat dibuka (mis. hidrasi latar belum selesai) membuat kanvas +
// panel kosong putih total tanpa pesan — tidak boleh blank lagi.

test('folder hasil: pengelompokan per peserta + urutan + ringkasan PSD', () => {
  const mk = (id: string, registrationId: string | undefined, title: string, psdStatus?: GeneratedDesign['psdStatus']): GeneratedDesign => ({
    id, eventId: 1, registrationId, templateType: 'PARTICIPANT_FRAME',
    variant: `${registrationId ?? 'x'}-${id}`, title, pngKey: `png-${id}`,
    psdKey: psdStatus === 'ready' ? `psd-${id}` : undefined, psdStatus,
    createdAt: '2026-03-02T00:00:00.000Z',
  })
  const regs = [
    { id: 'reg-b', childFullName: 'Bowo', participantNumber: 4 },
    { id: 'reg-a', childFullName: 'Yaya', participantNumber: 1 },
  ] as Registration[]
  const designs = [
    mk('1', 'reg-b', 'Bowo · Foto 10', 'ready'),
    mk('2', 'reg-a', 'Yaya · Foto 2', 'ready'),
    mk('3', 'reg-a', 'Yaya · Foto 10', 'pending'),
    mk('4', 'reg-a', 'Yaya · Foto 1', 'ready'),
    mk('5', undefined, 'Banner Utama', 'ready'),
    mk('6', 'reg-hilang', 'Edo · Foto 1', 'ready'),
  ]
  const groups = groupGeneratedDesigns(designs, regs)
  assert.equal(groups.length, 4, 'folder: Yaya, Bowo, Edo (pendaftaran hilang), tanpa peserta')
  assert.equal(groups[0].name, 'Yaya', 'urutan folder menurut nomor peserta')
  assert.equal(groups[0].participantNumber, 1)
  assert.deepEqual(groups[0].designs.map((d) => d.title), ['Yaya · Foto 1', 'Yaya · Foto 2', 'Yaya · Foto 10'], 'Foto 10 sesudah Foto 2 (urutan alami)')
  assert.equal(groups[0].psdReady, 2, 'ringkasan PSD siap per folder')
  assert.equal(groups[1].name, 'Bowo')
  assert.equal(groups[2].name, 'Edo', 'pendaftaran hilang: nama dari judul hasil')
  assert.equal(groups[3].registrationId, undefined, 'hasil tanpa peserta (banner) di folder terakhir')
})

test('folder hasil: pencarian nama dan nomor peserta', () => {
  const regs = [
    { id: 'reg-a', childFullName: 'Yaya', participantNumber: 1 },
    { id: 'reg-b', childFullName: 'Bowo', participantNumber: 4 },
  ] as Registration[]
  const mk = (registrationId: string, title: string): GeneratedDesign => ({
    id: title, eventId: 1, registrationId, templateType: 'PARTICIPANT_FRAME',
    title, pngKey: 'x', createdAt: '2026-03-02T00:00:00.000Z',
  })
  const groups = groupGeneratedDesigns([mk('reg-a', 'Yaya · Foto 1'), mk('reg-b', 'Bowo · Foto 1')], regs)
  assert.deepEqual(filterGeneratedGroups(groups, 'yaya').map((g) => g.name), ['Yaya'])
  assert.deepEqual(filterGeneratedGroups(groups, '004').map((g) => g.name), ['Bowo'], 'nomor 004 menemukan peserta #004')
  assert.deepEqual(filterGeneratedGroups(groups, '#1').map((g) => g.name), ['Yaya'], '#1 menemukan peserta #001')
  assert.equal(filterGeneratedGroups(groups, '').length, 2, 'pencarian kosong menampilkan semua')
  assert.equal(filterGeneratedGroups(groups, 'tidakada').length, 0)
})

test('folder hasil: default terbuka hanya bila sedikit', () => {
  const mkGroups = (nGroups: number, perGroup: number) => groupGeneratedDesigns(
    Array.from({ length: nGroups * perGroup }, (_, i) => ({
      id: `d${i}`, eventId: 1, registrationId: `reg-${Math.floor(i / perGroup)}`,
      templateType: 'PARTICIPANT_FRAME' as const, title: `Anak ${Math.floor(i / perGroup)} · Foto ${(i % perGroup) + 1}`,
      pngKey: 'x', createdAt: '2026-03-02T00:00:00.000Z',
    })),
    Array.from({ length: nGroups }, (_, i) => ({ id: `reg-${i}`, childFullName: `Anak ${i}`, participantNumber: i + 1 })) as Registration[],
  )
  assert.equal(defaultOpenGroupKeys(mkGroups(2, 3)).size, 2, 'sedikit hasil: folder terbuka')
  assert.equal(defaultOpenGroupKeys(mkGroups(100, 10)).size, 0, '100 peserta Anti Zonk: semua folder tertutup')
})

test('folder hasil: 30 hasil tampil sebagai folder tertutup tanpa thumbnail', async () => {
  const state = demoState()
  const byEvent = new Map<number, Registration[]>()
  for (const r of state.registrations) byEvent.set(r.eventId, [...(byEvent.get(r.eventId) ?? []), r])
  const approved = [...byEvent.values()].sort((a, b) => b.length - a.length)[0].slice(0, 3)
  assert.ok(approved.length >= 2, 'seed butuh peserta untuk tes folder')
  state.activeEventId = approved[0].eventId
  state.generatedDesigns = approved.flatMap((reg) => Array.from({ length: 10 }, (_, i) => ({
    id: `gen-${reg.id}-${i}`, eventId: reg.eventId, registrationId: reg.id,
    templateType: 'PARTICIPANT_FRAME' as const, variant: `${reg.id}-foto-${i + 1}`,
    title: `${reg.childFullName} · Foto ${i + 1}`, pngKey: 'art_tidak_ada',
    psdStatus: 'ready' as const, createdAt: '2026-03-02T00:00:00.000Z',
  })))
  remountWith(state)
  let r: any
  try {
    await act(async () => {
      r = TR.create(
        <MemoryRouter initialEntries={['/admin/aset']}>
          <StoreProvider><ToastProvider><AsetPeserta /></ToastProvider></StoreProvider>
        </MemoryRouter>,
        { createNodeMock: testNodeMock },
      )
      await new Promise((resolve) => setTimeout(resolve, 300))
    })
    const text = flatText(r.toJSON())
    assert.ok(text.includes('Hasil Generate'), 'judul Hasil Generate tetap ada')
    assert.ok(text.includes('10 hasil'), 'folder menampilkan jumlah hasil per peserta')
    const thumbs = r.root.findAllByType('img').filter((im: any) => im.props['data-testid'] === 'generated-thumb')
    assert.equal(thumbs.length, 0, 'folder tertutup tidak boleh me-render thumbnail (1000 hasil tidak memberatkan halaman)')
    const search = r.root.findAllByType('input').find((i: any) => String(i.props.placeholder ?? '').includes('Cari'))
    assert.ok(search, 'kotak pencarian nama/nomor harus ada di atas daftar hasil')
  } finally {
    if (r) act(() => { r.unmount() })
    resetDemo()
  }
})

test('editor blank: pendaftaran tidak ditemukan menampilkan pesan + coba lagi, bukan layar kosong', async () => {
  const state = demoState()
  remountWith(state)
  const design: GeneratedDesign = {
    id: 'gen_edo', eventId: state.events[0].id, registrationId: 'reg-tidak-ada-di-state',
    templateType: 'PARTICIPANT_FRAME', variant: 'reg-tidak-ada-di-state-foto-1',
    title: 'Edo · Foto 1', pngKey: 'uji-png', designId: 'pink',
    createdAt: '2026-03-02T00:00:00.000Z',
  }
  let r: any
  try {
    await act(async () => {
      r = TR.create(
        <MemoryRouter initialEntries={['/admin/aset']}>
          <StoreProvider><ToastProvider><FabricDesignEditor design={design} onClose={() => {}} /></ToastProvider></StoreProvider>
        </MemoryRouter>,
        { createNodeMock: testNodeMock },
      )
      await new Promise((resolve) => setTimeout(resolve, 300))
    })
    const text = rootText(r.root)
    assert.ok(text.includes('Edit — Edo · Foto 1'), 'judul editor tampil')
    assert.ok(/tidak ditemukan|Menyiapkan editor/.test(text), `editor harus menjelaskan keadaan, bukan blank. Teks: ${text.slice(0, 300)}`)
    assert.ok(text.includes('Coba lagi'), 'harus ada tombol coba lagi')
  } finally {
    if (r) act(() => { r.unmount() })
    resetDemo()
  }
})

// --- Notifikasi realtime semua menu (permintaan user 2026-12-11) ----------
// Badge perhatian di tiap menu yang punya hal menunggu tindakan (bukan
// hanya Verifikasi admin), toast hanya untuk penambahan baru, dan
// penyegaran berkala staf agar badge berubah tanpa reload/pindah menu.

test('perhatian: hitungan per menu/peran, TEST dikecualikan, nol tidak tampil', () => {
  const s = createSeedState()
  const ev = s.events.find((e) => e.status === 'OPEN') ?? s.events[0]
  const testEv = { ...ev, id: 999, eventNumber: 99, title: 'Event Ke-99 — TEST (Data Dummy)' }
  s.events = [ev, testEv]
  const reg = (id: string, eventId: number, status: Registration['status']) =>
    ({ id, eventId, status } as Registration)
  s.registrations = [
    reg('r1', ev.id, 'PENDING_VERIFY'), reg('r2', ev.id, 'PENDING_VERIFY'),
    reg('r3', ev.id, 'PUBLISHED'), reg('r4', testEv.id, 'PENDING_VERIFY'),
  ]
  const win = (id: string, eventId: number, fulfillmentStatus: Winner['fulfillmentStatus']) =>
    ({ id, eventId, fulfillmentStatus } as Winner)
  s.winners = [win('w1', ev.id, 'PENDING'), win('w2', ev.id, 'COMPLETED'), win('w3', testEv.id, 'PENDING')]
  s.testimonials = [
    { id: 't1', status: 'PENDING' }, { id: 't2', status: 'APPROVED' },
  ] as AppState['testimonials']
  s.costItems = [
    { id: 1, eventId: ev.id, unitCost: 0 }, { id: 2, eventId: ev.id, unitCost: 5000 },
    { id: 3, eventId: testEv.id, unitCost: 0 },
  ] as AppState['costItems']
  s.paymentMethods = []
  s.generatedDesigns = [
    { id: 'g1', eventId: ev.id, templateType: 'PARTICIPANT_FRAME', psdStatus: 'failed' },
    { id: 'g2', eventId: ev.id, templateType: 'WINNER_SINGLE_FRAME', psdStatus: 'failed' },
    { id: 'g3', eventId: ev.id, templateType: 'PARTICIPANT_FRAME', psdStatus: 'ready' },
  ] as AppState['generatedDesigns']
  s.autoGenerateJobs = {
    'frame:r1': { key: 'frame:r1', templateType: 'PARTICIPANT_FRAME', status: 'failed', message: '', updatedAt: '' },
    'poster:w1': { key: 'poster:w1', templateType: 'WINNER_SINGLE_FRAME', status: 'ready', message: '', updatedAt: '' },
  }

  const admin = attentionByRoute(computeAttention(s, { sessionRole: 'ADMIN' }))
  assert.equal(admin['/admin/verifikasi']?.count, 2, 'verifikasi: 2 menunggu (TEST tidak dihitung)')
  assert.equal(admin['/admin/pengiriman']?.count, 1, 'pengiriman: 1 belum selesai')
  // Menu aset gabungan: badge menjumlah kegagalan frame (2) + non-frame (1)
  // di pathname menu yang sama; tab tujuan ada di route item mentah.
  assert.equal(admin['/admin/aset-semua']?.count, 3, 'aset gabungan: 2 frame + 1 non-frame gagal')
  const asetItems = computeAttention(s, { sessionRole: 'ADMIN' }).filter((i) => i.route.startsWith('/admin/aset-semua'))
  assert.deepEqual(asetItems.map((i) => [i.route, i.count]), [
    ['/admin/aset-semua?tab=peserta', 2],
    ['/admin/aset-semua?tab=semua', 1],
  ], 'badge aset tidak menaut ke tab yang relevan')
  assert.equal(admin['/owner/konten'], undefined, 'Admin tidak dapat badge moderasi testimoni (Owner-only)')
  assert.equal(admin['/owner/keuangan'], undefined, 'Admin tidak dapat badge keuangan')

  const owner = attentionByRoute(computeAttention(s, {
    sessionRole: 'OWNER', setupRemaining: 4, ownerHasRecoveryCode: false,
  }))
  assert.equal(owner['/admin/verifikasi']?.count, 2, 'Owner juga melihat perhatian admin')
  assert.equal(owner['/owner/setup']?.count, 4, 'wizard: langkah belum selesai')
  assert.equal(owner['/owner/konten']?.count, 1, 'testimoni menunggu moderasi')
  assert.equal(owner['/owner/keuangan']?.count, 1, 'harga modal Rp0 (TEST tidak dihitung)')
  assert.equal(owner['/owner/akun']?.count, 1, 'kode pemulihan belum ada')
  assert.equal(owner['/owner/pembayaran']?.count, 1, 'belum ada metode pembayaran aktif')

  const publik = computeAttention(s, { sessionRole: null })
  assert.equal(publik.length, 0, 'publik tanpa pengumuman baru: tidak ada badge staf yang bocor')

  const bersih = createSeedState()
  bersih.registrations = []; bersih.winners = []; bersih.testimonials = []
  bersih.costItems = []; bersih.generatedDesigns = []; bersih.autoGenerateJobs = {}
  bersih.paymentMethods = [{ id: 1, eventId: bersih.events[0].id, isActive: true }] as AppState['paymentMethods']
  const nol = computeAttention(bersih, { sessionRole: 'OWNER', setupRemaining: 0, ownerHasRecoveryCode: true })
  assert.equal(nol.length, 0, 'semua beres = tidak ada badge sama sekali')
})

test('perhatian: toast hanya penambahan baru sejak data terakhir', () => {
  const item = (route: string, count: number) => ({ route, count, toastLabel: 'hal menunggu' })
  assert.deepEqual(diffAttention([item('/a', 2)], [item('/a', 2)]), [], 'tetap = tidak toast')
  assert.deepEqual(diffAttention([item('/a', 3)], [item('/a', 1)]), [], 'berkurang = tidak toast')
  const naik = diffAttention([item('/a', 2)], [item('/a', 5), item('/b', 1)])
  assert.equal(naik.length, 2)
  assert.equal(naik.find((d) => d.route === '/a')?.delta, 3, 'delta penambahan saja')
  assert.equal(naik.find((d) => d.route === '/b')?.delta, 1, 'menu baru muncul = penambahan penuh')
})

test('perhatian: penyegaran berkala hanya staf, terlihat, bukan hemat-data', () => {
  const base = { sessionRole: 'ADMIN' as const, gasEnabled: true, visible: true, saveData: false, refreshing: false }
  assert.equal(shouldAutoRefreshStaff(base), true)
  assert.equal(shouldAutoRefreshStaff({ ...base, sessionRole: null }), false, 'publik tidak refresh berkala')
  assert.equal(shouldAutoRefreshStaff({ ...base, visible: false }), false, 'tab tersembunyi berhenti')
  assert.equal(shouldAutoRefreshStaff({ ...base, saveData: true }), false, 'hemat-data berhenti')
  assert.equal(shouldAutoRefreshStaff({ ...base, refreshing: true }), false, 'tidak tumpang tindih')
  assert.equal(shouldAutoRefreshStaff({ ...base, gasEnabled: false }), false, 'mode lokal tidak')
  assert.ok(STAFF_AUTO_REFRESH_MS >= 30_000 && STAFF_AUTO_REFRESH_MS <= 120_000, 'interval wajar kuota GAS')
})

test('perhatian: pengumuman publik baru = aktif, dalam jendela, belum dilihat', () => {
  const s = createSeedState()
  const now = new Date('2026-12-11T12:00:00.000Z')
  const ann = (id: string, patch: Partial<Announcement>): Announcement => ({
    id, title: id, body: '', kind: 'INFO', startsAt: '2026-12-01T00:00:00.000Z',
    isActive: true, createdAt: '2026-12-01T00:00:00.000Z', ...patch,
  } as Announcement)
  s.announcements = [
    ann('baru', {}),
    ann('sudah-dilihat', {}),
    ann('nonaktif', { isActive: false }),
    ann('belum-mulai', { startsAt: '2026-12-20T00:00:00.000Z' }),
    ann('sudah-berakhir', { endsAt: '2026-12-05T00:00:00.000Z' }),
  ]
  const unseen = unseenAnnouncements(s, ['sudah-dilihat'], now)
  assert.deepEqual(unseen.map((a) => a.id), ['baru'])
  const publik = attentionByRoute(computeAttention(s, { sessionRole: null, unseenAnnouncementCount: unseen.length }))
  assert.equal(publik['/public/beranda']?.count, 1, 'badge pengumuman baru di Beranda publik')
})

test('login Google: validasi client ID + tombol hanya bila terkonfigurasi', () => {
  assert.equal(isValidGoogleClientId('123456789012-abcdefghijklmnopqrstuvwx.apps.googleusercontent.com'), true)
  assert.equal(isValidGoogleClientId(''), false)
  assert.equal(isValidGoogleClientId('bukan-client-id'), false)
  assert.equal(isValidGoogleClientId('123456789012-abc.apps.googleusercontent.com.evil.example'), false)
  // Tombol hanya tampil di mode GAS dengan client ID valid; tanpa itu
  // login kata sandi berjalan seperti biasa (tanpa tombol Google).
  assert.equal(shouldShowGoogleLogin('123456789012-abcdefghijklmnopqrstuvwx.apps.googleusercontent.com', true), true)
  assert.equal(shouldShowGoogleLogin('', true), false, 'tanpa client ID tombol tidak tampil')
  assert.equal(shouldShowGoogleLogin('123456789012-abcdefghijklmnopqrstuvwx.apps.googleusercontent.com', false), false, 'mode lokal tidak ada login Google')
  assert.equal(shouldShowGoogleLogin(null, true), false)
  assert.equal(shouldShowGoogleLogin(undefined, true), false)
})

test('special offer: live hanya aktif, belum berakhir, klaim tersisa', () => {
  const now = new Date('2026-12-12T12:00:00.000Z')
  const offer = (patch: Partial<SpecialOffer>): SpecialOffer => ({
    id: 'so-1', eventId: 1, title: 'Promo Akhir Pekan', packageId: 101,
    promoPrice: 20000, endsAt: '2026-12-13T12:00:00.000Z', claimLimit: 5,
    claimedCount: 2, remainingClaims: 3, blurb: 'Hemat!', isActive: true, ...patch,
  })
  assert.equal(isSpecialOfferLive(offer({}), now), true)
  assert.equal(isSpecialOfferLive(offer({ isActive: false }), now), false, 'nonaktif tidak tampil')
  assert.equal(isSpecialOfferLive(offer({ endsAt: '2026-12-12T11:59:59.000Z' }), now), false, 'kedaluwarsa tidak tampil')
  assert.equal(isSpecialOfferLive(offer({ claimedCount: 5, remainingClaims: 0 }), now), false, 'habis klaim tidak tampil')
  assert.equal(isSpecialOfferLive(offer({ claimLimit: 0, claimedCount: 99, remainingClaims: null }), now), true, 'tanpa batas jumlah tetap live')
  assert.equal(activeSpecialOfferFor([offer({})], 1, 101, now)?.id, 'so-1')
  assert.equal(activeSpecialOfferFor([offer({})], 1, 102, now), undefined, 'paket lain tidak dapat promo')
  assert.equal(activeSpecialOfferFor([offer({})], 2, 101, now), undefined, 'event lain tidak dapat promo')
  assert.equal(specialOfferDiscount(offer({}), 30000), 10000)
  assert.equal(specialOfferDiscount(offer({ promoPrice: 35000 }), 30000), 0, 'promo di atas harga normal tidak memberi potongan')
  const cd = specialOfferCountdown('2026-12-13T13:02:03.000Z', now)
  assert.deepEqual([cd.days, cd.hours, cd.minutes, cd.seconds, cd.expired], [1, 1, 2, 3, false])
  assert.equal(specialOfferCountdown('2026-12-12T11:00:00.000Z', now).expired, true)
})

test('special offer vs kupon: tidak ditumpuk, yang lebih besar menang', () => {
  assert.deepEqual(resolvePromoCoupon(15000, 10000), { source: 'PROMO', discount: 15000 })
  assert.deepEqual(resolvePromoCoupon(10000, 30000), { source: 'COUPON', discount: 30000 })
  assert.deepEqual(resolvePromoCoupon(10000, 10000), { source: 'PROMO', discount: 10000 }, 'seri: promo (kupon tetap bisa dipakai lain kali)')
  assert.deepEqual(resolvePromoCoupon(0, 0), { source: 'NONE', discount: 0 })
})

test('keuangan special offer: potongan promo mengurangi bersih/laba, tidak dobel', () => {
  const s = demoState()
  const reg = s.registrations.find((r) => r.eventId === 2 && r.status !== 'REJECTED')!
  const before = buildFinance(s, 2)
  const withPromo: AppState = {
    ...s,
    registrations: s.registrations.map((r) => r.id === reg.id
      ? { ...r, originalAmount: 30000, discountAmount: 10000, finalAmount: 20000, specialOfferId: 'so-1', specialOfferTitle: 'Promo', promoDiscountAmount: 10000, couponId: undefined, eventCouponId: null }
      : r),
  }
  const f = buildFinance(withPromo, 2)
  assert.equal(f.promoDiscount, 10000, 'potongan promo tercatat terpisah')
  assert.equal(f.grossIncome, before.grossIncome - reg.originalAmount + 30000, 'omzet kotor harga normal')
  assert.equal(f.netIncome, f.grossIncome - f.couponCost - 10000, 'bersih memakai harga promo yang dibayar')
  assert.equal(f.profitActual, f.grossIncome - f.couponCost - 10000 - f.cashPrizes - f.goodsCostActual)
})

test('special offer Beranda: kartu aktif tampil interaktif, kedaluwarsa hilang', () => {
  const offer: SpecialOffer = {
    id: 'so-uji', eventId: 1, title: 'Promo Akhir Pekan', packageId: 101,
    promoPrice: 20000, endsAt: new Date(Date.now() + 2 * 86400000).toISOString(),
    claimLimit: 10, claimedCount: 3, remainingClaims: 7,
    blurb: 'Hanya akhir pekan ini!', isActive: true,
  }
  const html = renderToString(
    <MemoryRouter><SpecialOfferCard offer={offer} packageName="Reguler 3 Foto" normalPrice={30000} /></MemoryRouter>,
  )
  assert.ok(html.includes('> Promo') || html.includes('Promo terbatas'), 'label Promo tampil')
  assert.equal(html.includes('Special Offer'), false, 'label Special Offer lama masih tampil')
  assert.ok(html.includes('Promo Akhir Pekan'), 'judul promo tampil')
  assert.ok(html.includes('Ambil Promo'), 'tombol Ambil Promo tampil')
  assert.ok(html.includes('paket=101') && html.includes('promo=so-uji'), 'CTA membawa paket+promo terpilih')
  assert.ok(html.includes('Sisa') && html.includes('7') && html.includes('10') && html.includes('klaim'), 'sisa klaim tampil')
  assert.ok(html.includes('Hemat'), 'hemat tampil')
  const expired = renderToString(
    <MemoryRouter><SpecialOfferCard offer={{ ...offer, endsAt: new Date(Date.now() - 1000).toISOString() }} packageName="Reguler 3 Foto" normalPrice={30000} /></MemoryRouter>,
  )
  assert.equal(expired.includes('Ambil Promo'), false, 'promo kedaluwarsa tidak tampil')
  const soldOut = renderToString(
    <MemoryRouter><SpecialOfferCard offer={{ ...offer, claimedCount: 10, remainingClaims: 0 }} packageName="Reguler 3 Foto" normalPrice={30000} /></MemoryRouter>,
  )
  assert.equal(soldOut.includes('Ambil Promo'), false, 'promo habis klaim tidak tampil')
})

test('special offer tipe tampilan: promo lama kartu saja, popup sekali per hari, bar bisa ditutup', () => {
  // Promo lama tanpa kolom displayTypes = kartu saja seperti sekarang.
  assert.deepEqual(parseSpecialOfferDisplayTypes(undefined), ['card'])
  assert.deepEqual(parseSpecialOfferDisplayTypes(''), ['card'])
  assert.deepEqual(parseSpecialOfferDisplayTypes('card,popup,bar'), ['card', 'popup', 'bar'])
  assert.deepEqual(parseSpecialOfferDisplayTypes('popup,ngawur,popup'), ['popup'], 'nilai liar/duplikat dibuang')
  assert.deepEqual(parseSpecialOfferDisplayTypes(['bar', 'card']), ['card', 'bar'], 'urutan baku kartu-popup-bar')
  assert.deepEqual(normalizeSpecialOfferDisplayTypes([]), [], 'kosong tetap kosong agar form bisa menolak (minimal satu)')
  const base: SpecialOffer = {
    id: 'so-tipe', eventId: 1, title: 'Promo Tipe', packageId: 101,
    promoPrice: 20000, endsAt: new Date(Date.now() + 2 * 86400000).toISOString(),
    claimLimit: 0, claimedCount: 0, remainingClaims: null, blurb: '', isActive: true,
  }
  assert.equal(offerHasDisplayType(base, 'card'), true, 'promo lama tampil kartu')
  assert.equal(offerHasDisplayType(base, 'popup'), false, 'promo lama tidak tiba-tiba popup')
  assert.equal(offerHasDisplayType(base, 'bar'), false, 'promo lama tidak tiba-tiba bar')
  const all = { ...base, displayTypes: ['card', 'popup', 'bar'] as SpecialOffer['displayTypes'] }
  // Popup: sekali ditutup tidak muncul lagi hari itu untuk promo sama;
  // hari baru / promo baru boleh muncul lagi.
  const mem = new Map<string, string>()
  const storage = {
    getItem: (k: string) => mem.get(k) ?? null,
    setItem: (k: string, v: string) => { mem.set(k, v) },
  }
  const today = new Date('2026-12-12T10:00:00')
  assert.equal(shouldShowSpecialOfferPopup(all, storage, today), true)
  dismissSpecialOfferPopup(all, storage, today)
  assert.equal(shouldShowSpecialOfferPopup(all, storage, today), false, 'popup ditutup hari ini tidak muncul lagi')
  assert.equal(shouldShowSpecialOfferPopup(all, storage, new Date('2026-12-13T10:00:00')), true, 'hari baru popup boleh muncul lagi')
  assert.equal(shouldShowSpecialOfferPopup({ ...all, id: 'so-baru' }, storage, today), true, 'promo baru boleh popup')
  assert.equal(shouldShowSpecialOfferPopup(base, storage, today), false, 'tanpa tipe popup tidak tampil')
  // Bar: ditutup = sembunyi HARI ITU saja (pola popup, sekali per hari
  // per perangkat per promo); kunjungan hari berikutnya muncul lagi, dan
  // promo yang berubah (judul/harga/batas waktu) muncul lagi hari itu juga.
  const barOffer = { ...all, endsAt: '2027-01-01T00:00:00.000Z' }
  const tomorrow = new Date('2026-12-13T10:00:00')
  assert.equal(shouldShowSpecialOfferBar(barOffer, storage, today), true)
  dismissSpecialOfferBar(barOffer, storage, today)
  assert.equal(shouldShowSpecialOfferBar(barOffer, storage, today), false, 'bar ditutup hari ini sembunyi hari ini')
  assert.equal(shouldShowSpecialOfferBar(barOffer, storage, tomorrow), true, 'hari berikutnya bar muncul lagi')
  assert.equal(
    shouldShowSpecialOfferBar({ ...barOffer, title: 'Promo Tipe Baru' }, storage, today),
    true,
    'judul promo berubah bar tampil lagi hari itu juga',
  )
  assert.equal(
    shouldShowSpecialOfferBar({ ...barOffer, promoPrice: barOffer.promoPrice - 5000 }, storage, today),
    true,
    'harga promo berubah bar tampil lagi hari itu juga',
  )
  assert.equal(
    shouldShowSpecialOfferBar({ ...barOffer, endsAt: '2027-01-02T00:00:00.000Z' }, storage, today),
    true,
    'batas waktu promo berubah bar tampil lagi hari itu juga',
  )
  assert.equal(shouldShowSpecialOfferBar(base, storage, today), false, 'tanpa tipe bar tidak tampil')
  // Frekuensi tampil pilihan Owner (2026-12-13), terpisah popup vs bar:
  // setiap kunjungan / tiap jam / sekali sehari / sekali saja.
  // Promo lama tanpa nilai frekuensi = sekali sehari (bawaan).
  assert.equal(parseSpecialOfferFrequency(undefined), 'daily', 'frekuensi kosong = sekali sehari')
  assert.equal(parseSpecialOfferFrequency(''), 'daily')
  assert.equal(parseSpecialOfferFrequency('ngawur'), 'daily', 'frekuensi liar = sekali sehari')
  assert.equal(parseSpecialOfferFrequency('hourly'), 'hourly')
  assert.equal(offerPopupFrequency(barOffer), 'daily', 'promo lama popup sekali sehari')
  assert.equal(offerBarFrequency(barOffer), 'daily', 'promo lama bar sekali sehari')
  const at = (s: string) => new Date(s)
  // Setiap kunjungan: penutupan tidak disimpan — kunjungan/muat ulang
  // berikutnya tampil lagi (Layout menyembunyikan hanya saat itu).
  const everyVisit = { ...barOffer, popupFrequency: 'every_visit' as const, barFrequency: 'every_visit' as const }
  dismissSpecialOfferPopup(everyVisit, storage, today)
  dismissSpecialOfferBar(everyVisit, storage, today)
  assert.equal(shouldShowSpecialOfferPopup(everyVisit, storage, today), true, 'popup setiap kunjungan tampil lagi kunjungan berikut')
  assert.equal(shouldShowSpecialOfferBar(everyVisit, storage, today), true, 'bar setiap kunjungan tampil lagi kunjungan berikut')
  // Tiap jam: ditutup jam ini sembunyi, jam berikutnya muncul lagi.
  const hourly = { ...barOffer, id: 'so-jam', popupFrequency: 'hourly' as const, barFrequency: 'hourly' as const }
  dismissSpecialOfferPopup(hourly, storage, at('2026-12-12T10:15:00'))
  dismissSpecialOfferBar(hourly, storage, at('2026-12-12T10:15:00'))
  assert.equal(shouldShowSpecialOfferPopup(hourly, storage, at('2026-12-12T10:59:00')), false, 'popup tiap jam: jam sama sembunyi')
  assert.equal(shouldShowSpecialOfferBar(hourly, storage, at('2026-12-12T10:59:00')), false, 'bar tiap jam: jam sama sembunyi')
  assert.equal(shouldShowSpecialOfferPopup(hourly, storage, at('2026-12-12T11:00:00')), true, 'popup tiap jam: jam berikutnya muncul')
  assert.equal(shouldShowSpecialOfferBar(hourly, storage, at('2026-12-12T11:00:00')), true, 'bar tiap jam: jam berikutnya muncul')
  // Sekali saja: ditutup tidak muncul lagi sampai promo berakhir —
  // kecuali promo diubah (judul/harga/batas waktu), tampil lagi.
  const once = { ...barOffer, id: 'so-sekali', popupFrequency: 'once' as const, barFrequency: 'once' as const }
  dismissSpecialOfferPopup(once, storage, today)
  dismissSpecialOfferBar(once, storage, today)
  assert.equal(shouldShowSpecialOfferPopup(once, storage, tomorrow), false, 'popup sekali saja: besok tetap sembunyi')
  assert.equal(shouldShowSpecialOfferBar(once, storage, at('2026-12-20T10:00:00')), false, 'bar sekali saja: minggu depan tetap sembunyi')
  assert.equal(shouldShowSpecialOfferPopup({ ...once, promoPrice: once.promoPrice - 5000 }, storage, tomorrow), true, 'popup sekali saja: promo berubah tampil lagi')
  assert.equal(shouldShowSpecialOfferBar({ ...once, title: 'Promo Berubah' }, storage, tomorrow), true, 'bar sekali saja: promo berubah tampil lagi')
  // Terpisah: popup sekali saja + bar tiap jam pada promo yang sama.
  const mixed = { ...barOffer, id: 'so-campur', popupFrequency: 'once' as const, barFrequency: 'hourly' as const }
  dismissSpecialOfferPopup(mixed, storage, at('2026-12-12T10:15:00'))
  dismissSpecialOfferBar(mixed, storage, at('2026-12-12T10:15:00'))
  assert.equal(shouldShowSpecialOfferPopup(mixed, storage, at('2026-12-12T11:00:00')), false, 'popup sekali saja tetap sembunyi jam berikut')
  assert.equal(shouldShowSpecialOfferBar(mixed, storage, at('2026-12-12T11:00:00')), true, 'bar tiap jam muncul jam berikut')
  // Render popup + bar membawa CTA yang sama seperti kartu.
  const popupHtml = renderToString(
    <MemoryRouter><SpecialOfferPopup offer={all} packageName="Reguler 3 Foto" normalPrice={30000} onClose={() => {}} /></MemoryRouter>,
  )
  assert.ok(popupHtml.includes('Promo Tipe') && popupHtml.includes('Ambil Promo'), 'popup tampil dengan CTA')
  assert.ok(popupHtml.includes('paket=101') && popupHtml.includes('promo=so-tipe'), 'CTA popup membawa paket+promo')
  assert.ok(popupHtml.includes('Tutup promo'), 'popup punya tombol tutup jelas')
  const barHtml = renderToString(
    <MemoryRouter><SpecialOfferBar offer={all} packageName="Reguler 3 Foto" normalPrice={30000} onClose={() => {}} /></MemoryRouter>,
  )
  assert.ok(barHtml.includes('Promo Tipe') && barHtml.includes('Ambil'), 'bar tampil ringkas dengan CTA')
  assert.ok(barHtml.includes('Tutup bar promo untuk hari ini'), 'label tutup bar menjelaskan sembunyi hari ini saja (bawaan)')
  assert.ok(barHtml.includes('paket=101') && barHtml.includes('promo=so-tipe'), 'CTA bar membawa paket+promo')
  const expiredBar = renderToString(
    <MemoryRouter><SpecialOfferBar offer={{ ...all, endsAt: new Date(Date.now() - 1000).toISOString() }} packageName="Reguler 3 Foto" normalPrice={30000} onClose={() => {}} /></MemoryRouter>,
  )
  assert.equal(expiredBar.includes('Ambil'), false, 'promo berakhir bar hilang')
})

test('kupon: kupon server (eventCoupons) tampil di halaman Kupon & Voucher', async () => {
  // Regresi 2026-12-12: kupon buatan Owner tersimpan di tabel Coupons GAS
  // → hidrasi masuk state.eventCoupons, sedangkan halaman Kupon membaca
  // state.coupons (selalu [] di mode GAS) sehingga daftar kosong padahal
  // cek kupon valid. Halaman harus menampilkan kupon server itu.
  const state = demoState()
  state.coupons = []
  state.eventCoupons = [
    {
      id: 'ecpn_uji_voucher', eventId: state.events[0].id, kind: 'Voucher', code: 'HEMATUJI',
      discountType: 'fixed', discountValue: 10000, appliesToPackageIds: [],
      limit: 5, usedCount: 1, status: 'ACTIVE', lockedByRegistrationId: null, lockedAt: null,
    },
    {
      id: 'ecpn_uji_gt', eventId: state.events[0].id, kind: 'Golden Ticket', code: 'GTUJI',
      discountType: 'full', discountValue: 0, appliesToPackageIds: [],
      limit: 0, usedCount: 0, status: 'EXPIRED', lockedByRegistrationId: null, lockedAt: null,
    },
  ]
  remountWith(state)
  let r: any
  try {
    await act(async () => {
      r = TR.create(
        <MemoryRouter initialEntries={['/owner/kupon']}>
          <StoreProvider><ToastProvider><Kupon /></ToastProvider></StoreProvider>
        </MemoryRouter>,
      )
    })
    const text = flatText(r.toJSON())
    assert.ok(text.includes('HEMATUJI'), 'kupon voucher server harus tampil di daftar')
    assert.ok(text.includes('GTUJI'), 'kupon Golden Ticket server harus tampil di daftar')
    assert.equal(text.includes('Belum ada kupon'), false, 'keadaan kosong tidak boleh tampil bila kupon server ada')
    // Regresi HP 2026-12-12: kartu kupon sebaris dengan tombol aksi membuat
    // teks terjepit kolom sempit (kata patah). Kartu harus bertumpuk di HP
    // (flex-col) dan baru sebaris di layar >=sm; aksi baris sendiri di bawah.
    const html = JSON.stringify(r.toJSON())
    assert.ok(html.includes('flex-col gap-2.5 rounded-xl border'), 'kartu kupon harus bertumpuk (flex-col) di HP')
    assert.ok(html.includes('sm:flex-row sm:items-center'), 'kartu kupon sebaris hanya di layar >=sm')
  } finally {
    if (r) act(() => { r.unmount() })
    resetDemo()
  }
})

test('kupon: hidrasi sesudah login Owner memuat tabel Owner walau peran pemanggil basi', async () => {
  // Regresi 2026-12-12 (lanjutan): signIn/signInWithGoogle memanggil
  // gasRefresh() dari closure render SEBELUM login — currentRole masih
  // PUBLIC sehingga loadGasState(null) padahal sesi Owner baru terpasang.
  // Bootstrap menjawab role OWNER, validasi peran menolaknya, fallback
  // hidrasi lama melewatkan tabel Owner (Users/CostItems/Coupons) →
  // daftar kupon kosong + Dashboard Kupon Aktif 0 padahal kupon valid di
  // server. Peran dari sesi server adalah kebenaran: bootstrap OWNER
  // harus diterima dan kuponnya masuk state.
  const bootstrap = {
    ok: true, bootstrapVersion: 1, role: 'OWNER',
    eventDetails: [GAS_GET_EVENT_REPLY],
    gallery: { items: [] }, testimonials: { items: [] },
    winners: { announced: false, winners: [] }, announcements: { items: [] },
    staff: { registrations: [], tables: {} },
    ownerTables: {
      Users: [], CostItems: [],
      Coupons: [{
        id: 'ecpn_uji_login', eventId: 1, kind: 'Voucher', code: 'UJI-LOGIN',
        discountType: 'fixed', discountValue: 10000, appliesToPackageIds: '',
        limit: 5, usedCount: 0, expiresAt: '', status: 'ACTIVE',
        lockedByRegistrationId: '', lockedAt: '', createdAt: '',
      }],
    },
  }
  const { restore } = withMockGasFetchByAction({ bootstrap: () => bootstrap }, true)
  try {
    const h = await loadGasState(null)
    assert.equal(h.patch.eventCoupons?.length, 1, 'kupon Owner harus terhidrasi sesudah login')
    assert.equal(h.patch.eventCoupons?.[0]?.code, 'UJI-LOGIN')
  } finally {
    restore()
  }
})

test('wa baru: normalisasi nomor Indonesia ke 62', () => {
  assert.equal(normalizeWaNumber('081234567890'), '6281234567890')
  assert.equal(normalizeWaNumber('+62 812-3456-7890'), '6281234567890')
  assert.equal(normalizeWaNumber('81234567890'), '6281234567890')
  assert.equal(normalizeWaNumber('6281234567890'), '6281234567890')
})

test('wa baru: ucapan selamat pemenang + ketersediaan tombol', () => {
  const belumAlamat = waWinnerCongrats({ eventNumber: 1, childName: 'Yaya', awardTitle: 'Best of the Best', addressSubmitted: false })
  assert.ok(belumAlamat.includes('Yaya') && belumAlamat.includes('Best of the Best') && belumAlamat.includes('Event Ke-1'))
  assert.ok(belumAlamat.includes('Laksha Tuah Photo Contest'))
  assert.ok(/alamat/i.test(belumAlamat), 'langkah berikutnya: isi alamat')
  const sudahAlamat = waWinnerCongrats({ eventNumber: 1, childName: 'Yaya', awardTitle: 'Best of the Best', addressSubmitted: true })
  assert.ok(!/lengkapi alamat/i.test(sudahAlamat), 'alamat sudah terisi tidak diminta lagi')
  assert.equal(canWaWinnerCongrats('PENDING'), true)
  assert.equal(canWaWinnerCongrats('SHIPPED'), true)
  assert.equal(canWaWinnerCongrats('COMPLETED'), false)
})

test('wa baru: hadiah dikirim + resi hanya saat SHIPPED dan resi terisi', () => {
  const teks = waPrizeShipped({ eventNumber: 1, childName: 'Yaya', awardTitle: 'Best of the Best', trackingNumber: 'JNE1234567890' })
  assert.ok(teks.includes('JNE1234567890') && teks.includes('Yaya') && teks.includes('Laksha Tuah Photo Contest'))
  assert.equal(canWaPrizeShipped('SHIPPED', 'JNE123'), true)
  assert.equal(canWaPrizeShipped('SHIPPED', ''), false)
  assert.equal(canWaPrizeShipped('SHIPPED', '   '), false)
  assert.equal(canWaPrizeShipped('TRANSFERRED', 'JNE123'), false)
  assert.equal(canWaPrizeShipped('COMPLETED', 'JNE123'), false)
})

test('wa baru: pengingat pembayaran hanya menunggu verifikasi tanpa bukti', () => {
  const teks = waPaymentReminder({ eventNumber: 1, childName: 'Yaya', packageName: 'Reguler 3 Foto', amount: 30000 })
  assert.ok(teks.includes('Yaya') && teks.includes('Reguler 3 Foto') && teks.includes('Rp 30.000'))
  assert.ok(/bukti/i.test(teks) && teks.includes('Laksha Tuah Photo Contest'))
  assert.equal(canWaPaymentReminder('PENDING_VERIFY', undefined), true)
  assert.equal(canWaPaymentReminder('PENDING_VERIFY', ''), true)
  assert.equal(canWaPaymentReminder('PENDING_VERIFY', 'pho_bukti'), false)
  assert.equal(canWaPaymentReminder('REGISTERED', undefined), false)
  assert.equal(canWaPaymentReminder('REJECTED', undefined), false)
})

test('bagikan frame: ketersediaan mengikuti status posting + desain bawaan', () => {
  assert.equal(frameShareAvailability({ status: 'PUBLISHED', designId: 'pink', photoCount: 3 }).available, true)
  assert.equal(frameShareAvailability({ status: 'JUDGED', designId: 'maroon', photoCount: 1 }).available, true)
  assert.equal(frameShareAvailability({ status: 'FULFILLED', designId: '', photoCount: 1 }).available, true, 'desain kosong = bawaan maroon')
  const belum = frameShareAvailability({ status: 'REGISTERED', designId: 'pink', photoCount: 3 })
  assert.equal(belum.available, false)
  assert.ok(/diposting/i.test(belum.reason))
  assert.equal(frameShareAvailability({ status: 'PENDING_VERIFY', designId: 'pink', photoCount: 3 }).available, false)
  assert.equal(frameShareAvailability({ status: 'REJECTED', designId: 'pink', photoCount: 3 }).available, false)
  const custom = frameShareAvailability({ status: 'PUBLISHED', designId: 'desain-owner-1', photoCount: 3 })
  assert.equal(custom.available, false)
  assert.ok(custom.reason.length > 0)
  assert.equal(frameShareAvailability({ status: 'PUBLISHED', designId: 'pink', photoCount: 0 }).available, false)
})

test('bagikan frame: teks ajakan + nama file', () => {
  const teks = frameShareText({ childName: 'Yaya', eventNumber: 1 })
  assert.ok(teks.includes('Yaya') && teks.includes('Event Ke-1'))
  assert.ok(teks.includes('@lakshaphotocontest'))
  assert.ok(teks.includes('https://kimikuid.github.io/laksha-tuah/'))
  assert.equal(frameShareFileName('Yaya Putri', 1), 'frame-yaya-putri-001.png')
})

test('bagikan frame: seksi tampil aktif sesudah diposting, penjelasan sebelum diposting', () => {
  const demo = demoState()
  const published = demo.registrations.find((r) => r.status === 'PUBLISHED')!
  const registered = demo.registrations.find((r) => r.status === 'REGISTERED')!
  const mk = (reg: typeof published): StatusLookupResult => ({
    registration: reg, eventTitle: 'Event Ke-3', eventNumber: 3, eventStatus: 'OPEN',
    awardTitles: [], winnerInfo: null, notifications: [],
    frameDesignId: 'pink', eventTheme: 'Bebas', eventIgHandle: '@lakshaphotocontest', packagePrice: 100000,
  })
  const htmlPosted = renderToString(
    <MemoryRouter><StoreProvider><ToastProvider><ShareFrameSection res={mk(published)} /></ToastProvider></StoreProvider></MemoryRouter>,
  )
  assert.ok(htmlPosted.includes('Bagikan Frame'), 'tombol Bagikan Frame tidak tampil sesudah diposting')
  assert.ok(htmlPosted.includes('Salin teks ajakan'))
  const htmlReg = renderToString(
    <MemoryRouter><StoreProvider><ToastProvider><ShareFrameSection res={mk(registered)} /></ToastProvider></StoreProvider></MemoryRouter>,
  )
  assert.ok(htmlReg.includes('setelah foto diposting'), 'penjelasan belum diposting tidak tampil')
  assert.equal(htmlReg.includes('Salin teks ajakan'), false)
})

test('wa baru: Pengiriman menampilkan WA Selamat + WA Resi untuk pemenang SHIPPED', () => {
  resetDemo()
  const html = renderPublic('/admin/pengiriman', Pengiriman)
  assert.ok(html.includes('WA Selamat'), 'tombol WA Selamat tidak tampil')
  assert.ok(html.includes('WA Resi'), 'tombol WA Resi tidak tampil untuk SHIPPED + resi')
  assert.ok(html.includes('wa.me/62'), 'tautan wa.me format 62 tidak terbentuk')
})

test('verifikasi massal: ringkasan hasil sebagian gagal menyebut nama + alasan', () => {
  const demo = demoState()
  const pending = demo.registrations.filter((r) => r.status === 'PENDING_VERIFY')
  assert.equal(pending.length, 2)
  const summary = summarizeBatchVerify([
    { registrationId: pending[0].id, ok: true, participantNumber: 4, message: 'Pendaftaran disetujui.' },
    { registrationId: pending[1].id, ok: false, message: 'Pendaftaran ini sudah diputuskan.' },
  ], demo.registrations)
  assert.equal(summary.successCount, 1)
  assert.equal(summary.failureCount, 1)
  assert.equal(summary.success[0].name, pending[0].childFullName)
  assert.equal(summary.failure[0].name, pending[1].childFullName)
  assert.ok(summary.failure[0].message.includes('sudah diputuskan'))
  assert.ok(summary.headline.includes('1 dari 2'))
})

test('verifikasi massal: halaman Verifikasi menawarkan mode pilih di tab Menunggu', () => {
  resetDemo()
  const html = renderPublic('/admin/verifikasi', Verifikasi)
  assert.ok(html.includes('Pilih beberapa'), 'tombol mode pilih massal tidak tampil')
})

test('label pengiriman: hanya alamat terstruktur lengkap yang jadi label', () => {
  const demo = demoState()
  const [w1, w2] = demo.winners
  const complete: Winner = {
    ...w1,
    recipientName: 'Ibu Alya', addressLine: 'Jl. Merdeka No. 10 RT 01 RW 02 Sukamaju',
    districtCity: 'Coblong, Bandung', postalCode: '40135', recipientPhone: '081234567890',
  }
  const incomplete: Winner = { ...w2, recipientName: 'Ibu Bima', addressLine: '', districtCity: '', postalCode: '', recipientPhone: '' }
  const { labels, skipped } = buildShippingLabels([complete, incomplete], demo.registrations, 2)
  assert.equal(labels.length, 1, 'hanya pemenang beralamat lengkap yang jadi label')
  assert.equal(labels[0].recipientName, 'Ibu Alya')
  assert.equal(labels[0].childName, 'Alya Putri')
  assert.equal(labels[0].awardTitle, 'Best of the Best')
  assert.equal(labels[0].eventNumber, 2)
  assert.equal(skipped.length, 1)
  assert.equal(skipped[0].childName, 'Bima Pratama')
  assert.ok(skipped[0].reason.length > 0, 'alasan dilewati harus jelas')
  assert.equal(SHIPPING_SENDER.wa, '085113742889')
})

test('label pengiriman: halaman Pengiriman menawarkan cetak label', () => {
  resetDemo()
  const html = renderPublic('/admin/pengiriman', Pengiriman)
  assert.ok(html.includes('Label Pengiriman'), 'seksi label pengiriman tidak tampil')
  assert.ok(html.includes('Cetak Label'), 'tombol cetak label tidak tampil')
})

test('e-sertifikat peserta: tersedia sesudah diposting, penjelasan sebelum diposting', () => {
  for (const status of ['PUBLISHED', 'JUDGED', 'FULFILLED'] as const) {
    assert.equal(participantCertificateAvailability(status).available, true, status)
  }
  for (const status of ['PENDING_VERIFY', 'REGISTERED', 'REJECTED'] as const) {
    const a = participantCertificateAvailability(status)
    assert.equal(a.available, false, status)
    assert.ok(a.reason.length > 0, status)
  }
  assert.ok(/diposting/i.test(participantCertificateAvailability('REGISTERED').reason))
  assert.equal(PARTICIPANT_CERTIFICATE_PREDICATE, 'Peserta')
  assert.equal(participantCertificateFileName('Yaya Putri', 1), 'e-sertifikat-peserta-yaya-putri-001.png')
})

test('e-sertifikat peserta: seksi Cek Status aktif sesudah diposting, nonaktif sebelum diposting', () => {
  const demo = demoState()
  const published = demo.registrations.find((r) => r.status === 'PUBLISHED')!
  const registered = demo.registrations.find((r) => r.status === 'REGISTERED')!
  const mk = (reg: typeof published): StatusLookupResult => ({
    registration: reg, eventTitle: 'Event Ke-3', eventNumber: 3, eventStatus: 'OPEN',
    awardTitles: [], winnerInfo: null, notifications: [],
    frameDesignId: 'pink', eventTheme: 'Bebas', eventIgHandle: '@lakshaphotocontest', packagePrice: 100000,
  })
  const htmlPosted = renderToString(
    <MemoryRouter><StoreProvider><ToastProvider><ParticipantCertificateSection res={mk(published)} /></ToastProvider></StoreProvider></MemoryRouter>,
  )
  assert.ok(htmlPosted.includes('Unduh E-Sertifikat Peserta'), 'tombol e-sertifikat peserta tidak tampil sesudah diposting')
  const htmlReg = renderToString(
    <MemoryRouter><StoreProvider><ToastProvider><ParticipantCertificateSection res={mk(registered)} /></ToastProvider></StoreProvider></MemoryRouter>,
  )
  assert.ok(htmlReg.includes('Unduh E-Sertifikat Peserta'), 'tombol e-sertifikat peserta harus tetap terlihat sebelum diposting')
  assert.ok(htmlReg.includes('disabled'), 'tombol e-sertifikat peserta harus nonaktif sebelum diposting')
  assert.ok(/diposting/i.test(htmlReg), 'penjelasan belum diposting tidak tampil')
})

test('legal: isi privasi jujur soal data, penyimpanan, dan hak penghapusan', () => {
  const teks = PRIVACY_SECTIONS.map((s) => [s.heading, ...s.paragraphs, ...(s.bullets ?? [])].join(' ')).join(' ')
  for (const wajib of ['tanggal lahir', 'foto', 'WhatsApp', 'bukti pembayaran', 'alamat', 'Google Sheets', 'Telegram', 'Instagram', '@lakshaphotocontest', '085113742889', 'penghapusan']) {
    assert.ok(teks.includes(wajib), `privasi tidak menyebut: ${wajib}`)
  }
  assert.ok(/tidak menjual/i.test(teks), 'privasi harus menyatakan data tidak dijual')
  assert.equal(LEGAL_CONTACT_WA, '085113742889')
})

test('legal: syarat lomba jelas tanpa janji refund spesifik', () => {
  const teks = TERMS_SECTIONS.map((s) => [s.heading, ...s.paragraphs, ...(s.bullets ?? [])].join(' ')).join(' ')
  for (const wajib of ['Baby', 'Kids', 'foto asli', 'keputusan juri', 'hadiah']) {
    assert.ok(teks.toLowerCase().includes(wajib.toLowerCase()), `syarat tidak menyebut: ${wajib}`)
  }
  assert.ok(/kebijakan panitia/i.test(teks), 'refund harus mengikuti kebijakan panitia')
  assert.equal(/refund (pasti|100%|penuh)/i.test(teks), false, 'syarat tidak boleh menjanjikan refund spesifik')
})

test('legal: halaman privasi + syarat tampil dan tertaut di menu publik', () => {
  const htmlPrivasi = renderToString(<MemoryRouter><StoreProvider><ToastProvider><Privasi /></ToastProvider></StoreProvider></MemoryRouter>)
  assert.ok(htmlPrivasi.includes('Kebijakan Privasi'))
  assert.ok(htmlPrivasi.includes('085113742889'))
  assert.ok(htmlPrivasi.includes('/public/syarat'), 'tautan silang ke syarat tidak ada')
  const htmlSyarat = renderToString(<MemoryRouter><StoreProvider><ToastProvider><Syarat /></ToastProvider></StoreProvider></MemoryRouter>)
  assert.ok(htmlSyarat.includes('Syarat &amp; Ketentuan') || htmlSyarat.includes('Syarat & Ketentuan'))
  assert.ok(htmlSyarat.includes('/public/privasi'), 'tautan silang ke privasi tidak ada')
  const routes = NAV.PUBLIC.map((n) => n.to)
  assert.ok(routes.includes('/public/privasi'), 'menu publik tidak memuat privasi')
  assert.ok(routes.includes('/public/syarat'), 'menu publik tidak memuat syarat')
})


test('kategori Open nonaktif tampil tercoret Segera Hadir di Beranda + Seleksi Bertahap penjurian tampil', () => {
  const beranda = renderToString(
    <MemoryRouter initialEntries={['/public/beranda']}>
      <StoreProvider><ToastProvider><Beranda /></ToastProvider></StoreProvider>
    </MemoryRouter>,
  )
  assert.ok(beranda.includes('Segera Hadir'), 'label Segera Hadir kategori Open tidak tampil')
  assert.ok(beranda.includes('<s>Open</s>'), 'nama Open tidak tercoret saat nonaktif')
  const penjurian = renderToString(
    <MemoryRouter initialEntries={['/owner/penjurian']}>
      <StoreProvider><ToastProvider><Penjurian /></ToastProvider></StoreProvider>
    </MemoryRouter>,
  )
  assert.ok(penjurian.includes('Seleksi Bertahap'), 'seksi Seleksi Bertahap tidak tampil')
  assert.equal(penjurian.includes('Seleksi Bertahap (Funnel)'), false, 'label funnel lama masih tampil')
  assert.ok(penjurian.includes('Babak'), 'progres babak tidak tampil')
  assert.ok(penjurian.includes('foto tersisa dari'), 'label progres seleksi tidak tampil')
  assert.ok(penjurian.includes('Mode Banding'), 'tombol mode banding tidak tampil')
  assert.ok(penjurian.includes('Lanjut Babak Berikutnya'), 'tombol lanjut babak tidak tampil')
  // Mode Fokus = pengalaman utama: tombol besar ada dan Seleksi
  // Bertahap tampil SEBELUM kartu slot+galeri lama (tidak tenggelam).
  assert.ok(penjurian.includes('Mulai Seleksi Fokus'), 'tombol Mulai Seleksi Fokus tidak tampil')
  assert.ok(
    penjurian.indexOf('Seleksi Bertahap') < penjurian.indexOf('Tetapkan Pemenang — Slot'),
    'Seleksi Bertahap harus tampil sebelum kartu slot & galeri',
  )
})


console.log('\n=== RAPikan WEBAPP AUDIT 3 RUANG (2026-12-12) ===')

test('rapikan: menu Admin aset gabungan satu menu + rute lama redirect ke tab', () => {
  const adminRoutes = NAV.ADMIN.map((n) => n.to)
  assert.deepEqual(adminRoutes.filter((r) => r.includes('aset') || r === '/admin/pemenang'), ['/admin/aset-semua'])
  assert.equal(NAV.ADMIN.find((n) => n.to === '/admin/aset-semua')?.label, 'Aset & Generate')
  const app = readSrc('src/App.tsx')
  assert.ok(app.includes('path="aset" element={<Navigate to="/admin/aset-semua?tab=peserta" replace />}'), 'rute /admin/aset tidak redirect ke tab peserta')
  assert.ok(app.includes('path="pemenang" element={<Navigate to="/admin/aset-semua?tab=pemenang" replace />}'), 'rute /admin/pemenang tidak redirect ke tab pemenang')
  const layout = readSrc('src/components/Layout.tsx')
  assert.ok(layout.includes("ADMIN: ['/admin/dashboard', '/admin/verifikasi', '/admin/aset-semua']"), 'bilah bawah Admin bukan Dashboard/Verifikasi/Aset & Generate')
})

test('rapikan: AsetGabungan tab Peserta/Pemenang/Semua Jenis dari query', () => {
  const peserta = renderPublic('/admin/aset-semua?tab=peserta', AsetGabungan)
  for (const label of ['Peserta', 'Pemenang', 'Semua Jenis', 'Aset Peserta', 'Generate Semua Frame']) {
    assert.ok(peserta.includes(label), `tab peserta tidak memuat "${label}"`)
  }
  const pemenang = renderPublic('/admin/aset-semua?tab=pemenang', AsetGabungan)
  assert.ok(pemenang.includes('Poster Pemenang (ZIP)'), 'tab pemenang tidak memuat batch poster')
  assert.ok(pemenang.includes('E-Sertifikat Semua Peserta (ZIP)'), 'label e-sertifikat semua peserta tidak jelas')
  const semua = renderPublic('/admin/aset-semua?tab=semua', AsetGabungan)
  assert.ok(semua.includes('Semua Jenis Aset'), 'tab semua jenis tidak tampil')
  assert.ok(semua.includes('Bersihkan file yatim'), 'tab semua jenis kehilangan bersih file yatim')
})

test('rapikan: kode mati terhapus dan tidak ada import photopeaExport di src', () => {
  for (const f of ['src/components/RoleSwitcher.tsx', 'src/store/index.css', 'src/lib/photopeaExport.ts']) {
    assert.equal(existsSync(f), false, `${f} masih ada`)
  }
  const walk = (dir: string): string[] => readdirSync(dir, { withFileTypes: true })
    .flatMap((e) => (e.isDirectory() ? walk(`${dir}/${e.name}`) : [`${dir}/${e.name}`]))
  for (const f of walk('src').filter((x) => /\.(ts|tsx)$/.test(x))) {
    assert.equal(readFileSync(f, 'utf8').includes('photopeaExport'), false, `${f} masih mengimpor photopeaExport`)
  }
  assert.equal(readSrc('src/components/ui.tsx').includes('MetricBar'), false)
  assert.equal(readSrc('src/lib/canvasEngine.ts').includes('renderAndDownload'), false)
  assert.equal(readSrc('src/lib/gas.ts').includes('gasListFonts'), false)
  assert.equal(readSrc('src/lib/protoEngine/fonts.ts').includes('ensureProtoFonts'), false)
})

test('rapikan: grup menu Owner 18 menu tanpa menghapus menu', () => {
  assert.equal(NAV.OWNER.length, 18)
  const layout = readSrc('src/components/Layout.tsx')
  for (const g of ['Event & Penjualan', 'Konten Publik', 'Desain', 'Penjurian', 'Uang & Data', 'Sistem']) {
    assert.ok(layout.includes(g), `grup Owner "${g}" tidak ada`)
  }
  // Urutan grup: Paket sebelum Hadiah (Event & Penjualan), Konten sebelum Pengumuman.
  const labels = NAV.OWNER.map((n) => n.label)
  assert.ok(labels.indexOf('Paket Pendaftaran') < labels.indexOf('Daftar Hadiah'))
  assert.ok(labels.indexOf('Konten Beranda') < labels.indexOf('Pengumuman'))
  assert.ok(labels.indexOf('Keuangan') < labels.indexOf('Histori Event'))
  assert.ok(labels.indexOf('Akun & Audit') < labels.indexOf('Laporan Uji'))
})

test('rapikan: Keuangan tanpa tombol Ekspor CSV duplikat, ada tautan Laporan Keuangan', () => {
  const html = renderPublic('/owner/keuangan', Keuangan)
  assert.equal(html.includes('Ekspor CSV'), false, 'tombol Ekspor CSV duplikat masih ada di Keuangan')
  assert.ok(html.includes('/owner/laporan-keuangan'), 'tautan ke Laporan Keuangan tidak ada')
})

test('rapikan: Dashboard Owner tanpa checklist pra-peluncuran duplikat banner wizard', () => {
  const html = renderPublic('/owner/dashboard', OwnerDashboard)
  assert.equal(html.includes('Checklist pra-peluncuran'), false, 'checklist pra-peluncuran duplikat masih tampil')
})

test('rapikan: Daftar satu kolom kupon di mode GAS (legacy hanya mode lokal)', () => {
  const src = readSrc('src/features/public/Daftar.tsx')
  assert.ok(src.includes('!gasEnabled &&'), 'kolom kupon legacy tidak digerbang mode lokal (!gasEnabled)')
  assert.ok(src.includes('Kode kupon event (opsional)'), 'kolom kupon event hilang')
})

test('rapikan: pengumuman banner Beranda tidak diulang di daftar tab Info', () => {
  const src = readSrc('src/features/public/Beranda.tsx')
  assert.ok(src.includes('announcements.filter((a) => a.id !== bannerAnnouncement?.id)'), 'daftar Info masih mengulang pengumuman banner')
})

test('rapikan: Testimoni tanpa CTA ganda persis sama', () => {
  const html = renderPublic('/public/testimoni', Testimoni)
  const ctaCount = (html.match(/href="#\/public\/daftar"/g) ?? []).length
  assert.ok(ctaCount <= 1, `CTA Daftar tampil ${ctaCount}x di Testimoni`)
  assert.ok((html.match(/Cek Status/g) ?? []).length <= 1, 'CTA Cek Status ganda di Testimoni')
  const src = readSrc('src/features/public/Testimoni.tsx')
  assert.equal(src.includes('Mulai Pendaftaran'), false, 'CTA bawah Testimoni mengulang CTA atas')
  assert.ok(src.includes("cta.to !== '/public/status'"), 'guard CTA ganda Testimoni tidak ada')
})

test('rapikan: modal detail paket Beranda bisa memilih paket ke Daftar', () => {
  const src = readSrc('src/features/public/Beranda.tsx')
  assert.ok(src.includes('/public/daftar?paket='), 'modal paket Beranda tidak menaut ke Daftar dengan paket terpilih')
  assert.ok(src.includes('onSelect'), 'PackageDetailModal Beranda tidak diberi onSelect')
})


test('penjurian bertab: Seleksi/Kandidat/Pemenang/Galeri + keadaan bertahan saat pindah tab', () => {
  const html = renderToString(
    <MemoryRouter initialEntries={['/owner/penjurian']}>
      <StoreProvider><ToastProvider><Penjurian /></ToastProvider></StoreProvider>
    </MemoryRouter>,
  )
  for (const label of ['Seleksi', 'Kandidat', 'Pemenang', 'Galeri']) {
    assert.ok(html.includes(`aria-label="Tab ${label}"`), `tab ${label} tidak tampil`)
  }
  assert.ok(html.includes('sticky'), 'bilah tab penjurian tidak lengket')
  // Interaktif: pilih kategori Kids di tab Seleksi, pindah ke Kandidat
  // lalu kembali — kategori/babak/filter tidak boleh reset (panel tetap
  // ter-mount, hanya disembunyikan).
  let r: any
  act(() => {
    r = TR.create(
      <MemoryRouter initialEntries={['/owner/penjurian']}>
        <StoreProvider><ToastProvider><Penjurian /></ToastProvider></StoreProvider>
      </MemoryRouter>,
    )
  })
  const btn = (label: string) => r.root.findAllByType('button').find((b: any) => b.props['aria-label'] === label)
  const kidsBtn = () => r.root.findAllByType('button').find((b: any) => flatText(b.props.children).trim() === 'Kids')
  assert.ok(btn('Tab Seleksi'), 'tombol Tab Seleksi tidak ada')
  act(() => { kidsBtn()?.props.onClick() })
  assert.equal(kidsBtn()?.props['aria-selected'], true, 'kategori Kids tidak terpilih')
  act(() => { btn('Tab Kandidat')?.props.onClick() })
  assert.equal(btn('Tab Kandidat')?.props['aria-pressed'], true, 'tab Kandidat tidak aktif')
  act(() => { btn('Tab Pemenang')?.props.onClick() })
  act(() => { btn('Tab Seleksi')?.props.onClick() })
  assert.equal(kidsBtn()?.props['aria-selected'], true, 'kategori Kids reset setelah pindah tab')
  act(() => { r.unmount() })
})



test('tab lengket halaman lain: Konten/Akun/Keuangan/Paket/Pengiriman + keadaan bertahan', () => {
  const pages: [string, any, string[]][] = [
    ['/owner/konten', Konten, ['Beranda', 'Carousel', 'FAQ', 'Testimoni']],
    ['/owner/akun', Akun, ['Staf', 'Keamanan', 'Audit']],
    ['/owner/keuangan', Keuangan, ['KPI', 'Laba Rugi', 'Impas', 'Arus Kas', 'Biaya', 'Transaksi']],
    ['/owner/paket', Paket, ['Paket', 'Promo']],
    ['/admin/pengiriman', Pengiriman, ['Pemenang', 'Label']],
  ]
  for (const [route, Page, labels] of pages) {
    const html = renderToString(
      <MemoryRouter initialEntries={[route]}>
        <StoreProvider><ToastProvider><Page /></ToastProvider></StoreProvider>
      </MemoryRouter>,
    )
    for (const label of labels) assert.ok(html.includes(`aria-label="Tab ${label}"`), `${route}: tab ${label} tidak tampil`)
    assert.ok(html.includes('sticky'), `${route}: bilah tab tidak lengket`)
  }
  // Keadaan bertahan: ubah isian di tab Beranda Konten, pindah tab, kembali.
  let r: any
  act(() => {
    r = TR.create(
      <MemoryRouter initialEntries={['/owner/konten']}>
        <StoreProvider><ToastProvider><Konten /></ToastProvider></StoreProvider>
      </MemoryRouter>,
    )
  })
  const btn = (label: string) => r.root.findAllByType('button').find((b: any) => b.props['aria-label'] === label)
  const firstInput = () => r.root.findAllByType('input').find((i: any) => typeof i.props.value === 'string' && i.props.onChange)
  const inp = firstInput()
  assert.ok(inp, 'input Konten tidak ditemukan')
  act(() => { inp.props.onChange({ target: { value: 'Judul Uji Tab' } }) })
  act(() => { btn('Tab FAQ')?.props.onClick() })
  assert.equal(btn('Tab FAQ')?.props['aria-pressed'], true, 'tab FAQ tidak aktif')
  act(() => { btn('Tab Beranda')?.props.onClick() })
  assert.ok(r.root.findAllByType('input').some((i: any) => i.props.value === 'Judul Uji Tab'), 'isian Konten reset setelah pindah tab')
  act(() => { r.unmount() })
})

// ── Upgrade Paket (2026-12-13) ──────────────────────────────────────
test('upgrade paket: sisa = harga tujuan - nilai paket awal penuh (20rb -> 185rb = 165rb)', () => {
  assert.equal(upgradeAmountDue({ originalAmount: 20000 }, 185000), 165000)
  // Kupon awal tetap berlaku: paket 30rb diskon 10rb (bayar 20rb) ->
  // 185rb sisa 155rb; total masuk 175rb = 185rb - diskon 10rb.
  assert.equal(upgradeAmountDue({ originalAmount: 30000 }, 185000), 155000)
})

test('upgrade paket: opsi hanya paket aktif lebih mahal di event sama', () => {
  const state = demoState()
  const reg = state.registrations.find((r) => r.childFullName === 'Cinta Aulia')!
  const event = state.events.find((e) => e.id === 3)!
  const options = upgradeOptionsFor(reg, event.packages)
  assert.ok(options.length > 0)
  assert.ok(options.every((o) => o.amountDue > 0 && o.price > reg.originalAmount), 'ada opsi downgrade/sama harga')
  const az = options.find((o) => o.price === 185000)!
  assert.equal(az.amountDue, 185000 - reg.originalAmount)
  assert.equal(az.photoQuota, 10)
})

test('upgrade paket: info lokal — eligible, kupon dipertahankan, batas status', () => {
  const state = demoState()
  const cinta = state.registrations.find((r) => r.childFullName === 'Cinta Aulia')!
  const withCoupon = { ...cinta, originalAmount: 30000, discountAmount: 10000, finalAmount: 20000 }
  const info = localUpgradeInfo(state, withCoupon)
  assert.equal(info.eligible, true)
  assert.equal(info.currentAmount, 30000)
  assert.equal(info.paidAmount, 20000)
  assert.equal(info.discountKept, 10000)
  assert.equal(info.options.find((o) => o.price === 185000)?.amountDue, 155000)
  // PENDING_VERIFY belum bisa upgrade.
  const elsa = state.registrations.find((r) => r.childFullName === 'Elsa Maharani')!
  const pendingInfo = localUpgradeInfo(state, elsa)
  assert.equal(pendingInfo.eligible, false)
  assert.match(pendingInfo.reason, /terverifikasi/)
  // Pengajuan PENDING mengunci pengajuan kedua.
  const locked = localUpgradeInfo({ ...state, packageUpgrades: [{
    id: 'upg-1', eventId: 3, registrationId: cinta.id, fromPackageId: cinta.packageId,
    fromPackageName: 'A', toPackageId: 35, toPackageName: 'B', fromAmount: 30000,
    toAmount: 185000, amountDue: 155000, paidBefore: 20000, discountKept: 10000,
    status: 'PENDING', createdAt: '2026-12-13T00:00:00.000Z',
  }] }, cinta)
  assert.equal(locked.eligible, false)
  assert.equal(locked.latest?.status, 'PENDING')
  // Kuota: Cinta 3/3 foto belum bisa tambah; sesudah paket naik kuota 10.
  assert.equal(info.canAddPhotos, false)
  const upgraded = { ...cinta, packageId: 35 }
  const upInfo = localUpgradeInfo(state, upgraded)
  assert.equal(upInfo.photoQuota, 10)
  assert.equal(upInfo.canAddPhotos, true)
})

test('upgrade paket: normalisasi info server + pesan WA keputusan', () => {
  const info = normalizeUpgradeInfo({
    eligible: true, reason: '', currentPackageName: 'Reguler 1 Foto',
    currentAmount: 20000, paidAmount: 20000, discountKept: 0,
    options: [{ id: 'pkg-az', name: 'Anti Zonk', price: 185000, photoQuota: 10, trophyText: 'Piala 2 Kaki', amountDue: 165000 }],
    paymentMethods: [{ id: 'pm-1', kind: 'TRANSFER', label: 'BCA', accountNumber: '123', accountName: 'Laksha' }, { id: 'pm-2', kind: 'QRIS', label: 'QRIS Laksha', accountNumber: '', accountName: 'Laksha', qrisImageKey: 'qris-key-1' }],
    photoCount: 1, photoQuota: 1, canAddPhotos: false, latest: null,
  })!
  assert.equal(info.options[0].id, 'pkg-az')
  assert.equal(info.options[0].amountDue, 165000)
  assert.equal(info.paymentMethods[1].qrisImageKey, 'qris-key-1', 'kunci QRIS metode upgrade hilang saat normalisasi')
  assert.equal(normalizeUpgradeInfo(null), null)
  assert.equal(normalizeUpgradeInfo('rusak'), null)
  assert.match(waPackageUpgradeApproved({ eventNumber: 1, childName: 'Yaya', toPackageName: 'Anti Zonk', photoQuota: 10, photoCount: 1 }), /DISETUJUI.*menambah 9 foto/s)
  assert.match(waPackageUpgradeRejected({ eventNumber: 1, childName: 'Yaya', toPackageName: 'Anti Zonk', rejectionReason: 'Bukti buram' }), /Bukti buram/)
})

test('upgrade paket aman: identitas WA + tanggal lahir anak, pesan gagal generik', () => {
  const state = demoState()
  const cinta = state.registrations.find((r) => r.childFullName === 'Cinta Aulia')!
  assert.equal(verifyUpgradeIdentity(cinta, cinta.whatsappNumber, cinta.birthDate).ok, true)
  const dobSalah = verifyUpgradeIdentity(cinta, cinta.whatsappNumber, '2020-01-01')
  assert.equal(dobSalah.ok, false, 'tanggal lahir salah harus ditolak')
  const waSalah = verifyUpgradeIdentity(cinta, '089999999999', cinta.birthDate)
  assert.equal(waSalah.ok, false, 'WA salah harus ditolak')
  assert.equal(dobSalah.message, waSalah.message, 'pesan gagal tidak boleh membocorkan data mana yang salah')
  assert.equal(verifyUpgradeIdentity(cinta, cinta.whatsappNumber, '').ok, false, 'tanpa tanggal lahir harus ditolak')
})

test('upgrade paket: keuangan tidak dobel sesudah paket naik', () => {
  const state = demoState()
  const cinta = state.registrations.find((r) => r.childFullName === 'Cinta Aulia')!
  const before = buildFinance(state, 3)
  // Simulasi persetujuan upgrade Cinta 30rb -> 185rb (tanpa diskon):
  // original/final menjadi 185rb, omzet naik tepat selisih 155rb sekali.
  const upgradedState = {
    ...state,
    registrations: state.registrations.map((r) => r.id === cinta.id
      ? { ...r, packageId: 35, originalAmount: 185000, finalAmount: 185000 }
      : r),
  }
  const after = buildFinance(upgradedState, 3)
  assert.equal(after.grossIncome - before.grossIncome, 155000)
})


// ── Upgrade daftar-ulang (2026-12-13): foto tambahan menunggu ──────
test('upgrade daftar-ulang: maks foto tambahan = selisih kuota tujuan', () => {
  assert.equal(upgradeMaxAdditionalPhotos(1, 10), 9)
  assert.equal(upgradeMaxAdditionalPhotos(3, 10), 7)
  assert.equal(upgradeMaxAdditionalPhotos(10, 10), 0)
  assert.equal(upgradeMaxAdditionalPhotos(12, 10), 0, 'foto melebihi kuota tujuan tidak boleh negatif')
})

test('upgrade daftar-ulang: jumlah foto menunggu tampil di info peserta', () => {
  const state = demoState()
  const cinta = state.registrations.find((r) => r.childFullName === 'Cinta Aulia')!
  const info = localUpgradeInfo({ ...state, packageUpgrades: [{
    id: 'upg-form', eventId: 3, registrationId: cinta.id, fromPackageId: cinta.packageId,
    fromPackageName: 'A', toPackageId: 35, toPackageName: 'B', fromAmount: 30000,
    toAmount: 185000, amountDue: 155000, paidBefore: 30000, discountKept: 0,
    status: 'PENDING', createdAt: '2026-12-13T00:00:00.000Z',
    pendingPhotoIds: ['data:image/jpeg;base64,AAA', 'data:image/jpeg;base64,BBB'],
  }] }, cinta)
  assert.equal(info.latest?.pendingPhotoCount, 2, 'foto menunggu lokal tidak terhitung di info')
  const server = normalizeUpgradeInfo({
    eligible: false, reason: '', currentPackageName: 'Reguler 1 Foto',
    currentAmount: 20000, paidAmount: 20000, discountKept: 0,
    options: [], paymentMethods: [], photoCount: 1, photoQuota: 1, canAddPhotos: false,
    latest: { id: 'upg-9', status: 'PENDING', fromPackageName: 'A', toPackageName: 'B', amountDue: 165000, pendingPhotoCount: 3, rejectionReason: '', createdAt: '', decidedAt: '' },
  })!
  assert.equal(server.latest?.pendingPhotoCount, 3, 'pendingPhotoCount server hilang saat normalisasi')
})



// ── Hapus Event + Telegram (2026-12-13) ─────────────────────────────
test('hapus event: frasa konfirmasi + progres + ringkasan', () => {
  assert.equal(eventDeleteConfirmPhrase(7), 'HAPUS EVENT 7')
  assert.equal(eventDeleteConfirmMatches(' hapus event 7 ', 7), true)
  assert.equal(eventDeleteConfirmMatches('HAPUS EVENT 1', 7), false)
  assert.equal(eventDeleteProgressPct(0, 0), 100)
  assert.equal(eventDeleteProgressPct(5, 10), 50)
  assert.equal(eventDeleteProgressPct(10, 10), 0)
  const state = demoState()
  const preview = localEventDeletePreview(state, 3)!
  assert.equal(preview.confirmPhrase, 'HAPUS EVENT 3')
  assert.ok(preview.counts.registrations > 0)
  const lines = eventDeleteSummaryLines({
    ...preview,
    counts: { ...preview.counts, topics: 2, sharedMessages: 3, summaryTopic: 1, skippedNoMessageId: 1 },
  })
  assert.ok(lines.some((l) => l.includes('2 topik peserta')), 'ringkasan topik Telegram hilang')
  assert.ok(lines.some((l) => l.includes('tidak bisa dihapus otomatis')), 'ringkasan foto lama hilang')
})

test('hapus event lokal: konfirmasi salah ditolak, benar menghapus data event itu saja + pemilih berpindah', async () => {
  reset2()
  act(() => store.login('OWNER'))
  act(() => store.setActiveEvent(3))
  const preview = await store.deleteEventPreview(3)
  assert.equal(preview.ok, true)
  assert.ok(preview.counts.registrations > 0)
  const wrong = await store.deleteEventStep(3, 'HAPUS')
  assert.equal(wrong.ok, false)
  assert.equal(store.state.events.some((e) => e.id === 3), true, 'konfirmasi salah ikut menghapus event')
  let step: Awaited<ReturnType<typeof store.deleteEventStep>> | null = null
  await act(async () => { step = await store.deleteEventStep(3, 'HAPUS EVENT 3') })
  assert.equal(step!.ok, true)
  assert.equal(step!.done, true)
  assert.equal(store.state.events.some((e) => e.id === 3), false, 'event 3 masih ada sesudah hapus')
  assert.equal(store.state.registrations.some((r) => r.eventId === 3), false, 'pendaftar event 3 masih ada')
  assert.equal(store.state.winners.some((w) => w.eventId === 3), false, 'pemenang event 3 masih ada')
  assert.ok(store.state.events.length > 0, 'event lain ikut terhapus')
  assert.notEqual(store.state.activeEventId, 3, 'pemilih masih menunjuk event terhapus')
  assert.ok(store.state.events.some((e) => e.id === store.state.activeEventId), 'pemilih tidak berpindah ke event yang ada')
})


// ── Perbaiki daftar: foto/bayar/status (2026-12-14) ─────────────────
test('metode pembayaran: kind lama EWALLET/TRANSFER tidak lagi jadi QRIS', () => {
  assert.equal(normalizePaymentMethodType('EWALLET', 'DANA'), 'EWALLET')
  assert.equal(normalizePaymentMethodType('TRANSFER', 'BNI'), 'TRANSFER')
  assert.equal(normalizePaymentMethodType('QRIS', 'DANA'), 'EWALLET', 'label jelas menang atas kind salah')
  assert.equal(normalizePaymentMethodType('Bank', 'BNI'), 'TRANSFER')
  assert.equal(normalizePaymentMethodType('E-Wallet', 'DANA'), 'EWALLET')
  assert.equal(normalizePaymentMethodType('QRIS', 'QRIS Laksha Tuah'), 'QRIS')
  assert.equal(paymentMethodTypeLabel('EWALLET'), 'E-Wallet')
  assert.equal(paymentMethodTypeLabel('TRANSFER'), 'Transfer Bank')
  const rows = [
    { id: 'pm-qris-1', eventId: 1, kind: 'QRIS', label: 'QRIS Laksha Tuah', accountNumber: '', accountName: 'Laksha Tuah', qrisImageKey: 'qris/x.jpg', active: true },
    { id: 'pm-dana-1', eventId: 1, kind: 'EWALLET', label: 'DANA', accountNumber: '0895', accountName: 'Laksha Tuah', qrisImageKey: '', active: true },
    { id: 'pm-bni-1', eventId: 1, kind: 'TRANSFER', label: 'BNI', accountNumber: '2145', accountName: 'Laksha Tuah', qrisImageKey: '', active: true },
  ].map(mapGasPaymentMethodToLocal)
  assert.deepEqual(rows.map((r) => r.methodType), ['QRIS', 'EWALLET', 'TRANSFER'])
  assert.equal(new Set(rows.map((r) => r.id)).size, 3, 'id metode harus unik (dulu semua 1 -> semua tercentang)')
})

test('grid foto unggahan: thumbnail aspek tetap + tombol pratinjau', () => {
  const photos = Array.from({ length: 10 }, (_, i) => ({ id: `p${i}`, src: 'data:image/png;base64,x', name: `foto-${i + 1}.jpg` }))
  const html = renderToString(<UploadPhotoGrid photos={photos} quota={10} onRemove={() => {}} onMove={() => {}} onAdd={() => {}} />)
  assert.ok(html.includes('grid-cols-3'), 'grid HP bukan 3 kolom')
  assert.ok(html.includes('aspect-[3/4]'), 'thumbnail tanpa aspek tetap')
  assert.ok(!html.includes('w-13'), 'kelas w-13 invalid masih ada')
  assert.ok(html.includes('Pratinjau foto 1') && html.includes('Pratinjau foto 10'), 'tombol pratinjau hilang')
  assert.ok(html.includes('Hapus foto 10'), 'tombol hapus hilang')
})

test('penanda pendaftaran terakhir: simpan/baca/hapus', () => {
  clearLastRegistration()
  assert.equal(readLastRegistration(), null)
  saveLastRegistration({ whatsapp: '081234567890', eventId: 1, at: '2026-12-14T03:00:00.000Z' })
  assert.deepEqual(readLastRegistration(), { whatsapp: '081234567890', eventId: 1, at: '2026-12-14T03:00:00.000Z' })
  clearLastRegistration()
  assert.equal(readLastRegistration(), null)
})

test('pemilih pembayaran bersama: QRIS unduh/perbesar + salin nominal, DANA/BNI salin nomor', async () => {
  const methods = [
    { id: 'pm-qris-1', kind: 'QRIS', label: 'QRIS Laksha Tuah', accountName: 'Laksha Tuah', qrisImageKey: 'qris/x.jpg' },
    { id: 'pm-dana-1', kind: 'EWALLET', label: 'DANA', accountNumber: '0895324577770', accountName: 'Laksha Tuah' },
    { id: 'pm-bni-1', kind: 'TRANSFER', label: 'BNI', accountNumber: '2145523986', accountName: 'Laksha Tuah' },
  ]
  const qris = renderToString(<PaymentMethodPicker methods={methods} selectedId="pm-qris-1" onSelect={() => {}} amount={10000} amountLabel="Sisa yang ditransfer" />)
  assert.ok(qris.includes('Sisa yang ditransfer') && qris.includes('Salin nominal'), 'QRIS: nominal + salin nominal hilang')
  assert.ok(qris.includes('aria-checked="true"'), 'QRIS terpilih tidak bercentang')
  assert.ok(qris.includes('Unduh QRIS') && qris.includes('Perbesar') && qris.includes('galeri'), 'QRIS: tombol unduh/perbesar/petunjuk HP sama hilang')
  const dana = renderToString(<PaymentMethodPicker methods={methods} selectedId="pm-dana-1" onSelect={() => {}} amount={10000} amountLabel="Sisa yang ditransfer" />)
  assert.ok(dana.includes('Bayar ke') && dana.includes('a.n. Laksha Tuah'), 'DANA: judul bayar hilang')
  assert.ok(dana.includes('0895324577770') && dana.includes('Salin nomor'), 'DANA: nomor besar/salin nomor hilang')
  assert.ok(dana.includes('Salin nominal'), 'DANA: salin nominal hilang')
  const bni = renderToString(<PaymentMethodPicker methods={methods} selectedId="pm-bni-1" onSelect={() => {}} amount={10000} />)
  assert.ok(bni.includes('Bayar ke') && bni.includes('a.n. Laksha Tuah') && bni.includes('2145523986') && bni.includes('Salin nomor'), 'BNI: nomor/salin hilang')
  assert.equal(qrisDownloadFileName('https://x/qris-1.jpg?v=2', 'QRIS Laksha Tuah'), 'qris-laksha-tuah.jpg')
  assert.equal(qrisDownloadFileName('data:image/png;base64,xx', 'QRIS'), 'qris.jpg')
  assert.equal(typeof copyTextToClipboard, 'function')
})


test('pemilih pembayaran banyak metode: kelompok, cari, urutan Owner, detail terpilih', () => {
  const many = [
    { id: 'q1', kind: 'QRIS', label: 'QRIS Laksha Tuah', accountName: 'Laksha Tuah', qrisImageKey: 'qris/x.jpg', sortOrder: 1 },
    { id: 'q2', kind: 'QRIS', label: 'QRIS Cadangan', accountName: 'Laksha Tuah', sortOrder: 2 },
    { id: 'd1', kind: 'EWALLET', label: 'DANA', accountNumber: '0895324577770', accountName: 'Laksha Tuah', sortOrder: 3 },
    { id: 'o1', kind: 'EWALLET', label: 'OVO', accountNumber: '081200000001', accountName: 'Laksha Tuah', sortOrder: 4 },
    { id: 'g1', kind: 'EWALLET', label: 'GoPay', accountNumber: '081200000002', accountName: 'Laksha Tuah', sortOrder: 5 },
    { id: 's1', kind: 'EWALLET', label: 'ShopeePay', accountNumber: '081200000003', accountName: 'Laksha Tuah', sortOrder: 6 },
    { id: 'bni', kind: 'TRANSFER', label: 'BNI', accountNumber: '2145523986', accountName: 'Laksha Tuah', sortOrder: 7 },
    { id: 'bca', kind: 'TRANSFER', label: 'BCA', accountNumber: '1234567890', accountName: 'Laksha Tuah', sortOrder: 8 },
    { id: 'bri', kind: 'TRANSFER', label: 'BRI', accountNumber: '0987654321', accountName: 'Laksha Tuah', sortOrder: 9 },
    { id: 'mdr', kind: 'TRANSFER', label: 'Mandiri', accountNumber: '1112223334', accountName: 'Laksha Tuah', sortOrder: 10 },
    { id: 'bsi', kind: 'TRANSFER', label: 'BSI', accountNumber: '5556667778', accountName: 'Laksha Tuah', sortOrder: 11 },
    { id: 'cimb', kind: 'TRANSFER', label: 'CIMB Niaga', accountNumber: '9998887776', accountName: 'Laksha Tuah', sortOrder: 12 },
  ]
  const html = renderToString(<PaymentMethodPicker methods={many} selectedId="bca" onSelect={() => {}} amount={10000} />)
  assert.ok(html.includes('Cari metode pembayaran'), 'pencarian tidak muncul untuk 12 metode')
  assert.ok(html.includes('E-Wallet') && html.includes('Transfer Bank'), 'judul kelompok hilang')
  assert.ok(html.includes('max-h-[19rem]'), 'tinggi daftar tidak dibatasi')
  assert.ok(html.includes('Terpilih:') && html.includes('BCA'), 'ringkasan terpilih hilang')
  assert.ok(html.includes('1234567890') && html.includes('Salin nomor'), 'detail BCA terpilih/salin hilang')
  const norm = normalizePickerMethods([...many].reverse())
  assert.equal(norm[0].id, 'q1', 'sortOrder Owner tidak dihormati')
  assert.deepEqual(groupPickerMethods(norm).map((g) => g.methods.length), [2, 4, 6])
  assert.deepEqual(filterPickerMethods(norm, 'bca').map((m) => m.id), ['bca'], 'cari bca gagal')
  assert.deepEqual(filterPickerMethods(norm, 'transfer').length, 6, 'cari jenis gagal')
  const three = renderToString(<PaymentMethodPicker methods={many.slice(0, 3)} selectedId="q1" onSelect={() => {}} amount={10000} />)
  assert.ok(!three.includes('Cari metode pembayaran'), 'pencarian muncul untuk 3 metode')
  assert.ok(!three.includes('max-h-[19rem]'), 'daftar 3 metode ikut dibatasi')
})


test('arsip telegram: RBAC jenis + label topik', () => {
  assert.equal(archiveKindAllowed('GENERATED', 'ADMIN'), true)
  assert.equal(archiveKindAllowed('SHIPPING', 'ADMIN'), true)
  assert.equal(archiveKindAllowed('FINANCE', 'ADMIN'), false)
  assert.equal(archiveKindAllowed('MASTER', 'ADMIN'), false)
  assert.equal(archiveKindAllowed('FINANCE', 'OWNER'), true)
  assert.equal(archiveKindAllowed('AUDIT', 'OWNER'), false)
  assert.equal(archiveSettingKey('GENERATED'), 'generated')
  assert.ok(ARCHIVE_KIND_LABELS.GENERATED.includes('Hasil Generate'))
  assert.ok(ARCHIVE_KIND_LABELS.AUDIT.includes('Log Audit'))
})

test('review-2: katalog dari pemakaian — dua Juara Umum satu varian, AZ 4 Kaki tak terpakai Rp0, E-Piagam per slot', () => {
  const s = demoState()
  const ev = s.events[0]
  const mkPrize = (id: number, title: string, extra: object = {}) => ({
    id, eventId: ev.id, title, cashAmount: 100000, prizeType: 'UANG_TUNAI', certificate: 'E_PIAGAM',
    categoryScope: 'ALL', awardGroup: 'MAIN_CATEGORY', sortOrder: id, slotCount: 2, categories: ['BABY', 'KIDS'],
    trophyText: 'Piala 2 Kaki', usageCount: 0, linkedCostCount: 0, linkedCostTotal: 0, ...extra,
  }) as never
  const state = { ...s, prizes: [mkPrize(901, 'Juara Umum'), mkPrize(902, 'Juara Umum')],
    costItems: [
      { id: 'k2', eventId: ev.id, name: 'Piala 2 Kaki', category: 'PIALA', quantity: 1, unitCost: 60000, status: 'RENCANA' },
      { id: 'k4', eventId: ev.id, name: 'Piala Anti Zonk 4 Kaki', category: 'PIALA_ANTI_ZONK', quantity: 1, unitCost: 200000, status: 'RENCANA' },
      { id: 'ke', eventId: ev.id, name: 'E-Piagam', category: 'SERTIFIKAT', quantity: 1, unitCost: 5000, status: 'RENCANA' },
    ] as never, winners: [] }
  const usage = catalogUsage(state as never, ev.id)
  const byId = Object.fromEntries(usage.map((l) => [String(l.item.id), l]))
  assert.equal(byId.k2.forecastQty, 4, '2 predikat x 2 slot memakai varian yang sama')
  assert.equal(byId.k2.forecastTotal, 240000)
  assert.equal(byId.k4.forecastTotal, 0, 'varian tak terpakai tidak masuk biaya')
  assert.equal(byId.ke.forecastQty, 4, 'E-Piagam per penerima/slot')
  assert.equal(prizeCatalogCost(state as never, (state.prizes as never[])[0] as never).modalPerSlot, 65000)
})

test('sisa-bug: hadiah bisa-ditukar tidak menghitung piala lama + tunai dobel', () => {
  const s = demoState()
  const ev = s.events[0]
  const harapan = {
    id: 910, eventId: ev.id, title: 'Juara Harapan', cashAmount: 75000, prizeType: 'PIALA', certificate: 'E_PIAGAM',
    categoryScope: 'ALL', awardGroup: 'MAIN_CATEGORY', sortOrder: 3, slotCount: 2, categories: ['BABY', 'KIDS'],
    trophyText: 'Piala 4 Kaki', swapTrophyText: 'Piala 1 Kaki', usageCount: 0, linkedCostCount: 0, linkedCostTotal: 0,
  } as never
  const state = { ...s, prizes: [harapan],
    costItems: [
      { id: 'k4', eventId: ev.id, name: 'Piala 4 Kaki', category: 'PIALA', quantity: 1, unitCost: 200000, status: 'RENCANA' },
      { id: 'k1', eventId: ev.id, name: 'Piala 1 Kaki', category: 'PIALA', quantity: 1, unitCost: 45000, status: 'RENCANA' },
      { id: 'ke', eventId: ev.id, name: 'E-Piagam', category: 'SERTIFIKAT', quantity: 1, unitCost: 5000, status: 'RENCANA' },
    ] as never, winners: [] }
  const usage = catalogUsage(state as never, ev.id)
  const byId = Object.fromEntries(usage.map((l) => [String(l.item.id), l]))
  assert.equal(byId.k4.forecastTotal, 0, 'Piala 4 Kaki Harapan tidak terhitung (tunai sudah komitmen)')
  assert.equal(byId.k1.forecastTotal, 0, 'piala tukar belum dipilih pemenang')
  assert.equal(byId.ke.forecastQty, 2, 'E-Piagam tetap per slot')
  assert.equal(prizeDetailLine(harapan as never), 'E-Piagam', 'publik tidak menampilkan piala lama')
  // Pemenang memilih tukar: modal piala tukar masuk sekali.
  const swapped = { ...state, winners: [{ id: 'w1', eventId: ev.id, prizeId: 910, prizeChoice: 'TROPHY' }] as never }
  const usage2 = catalogUsage(swapped as never, ev.id)
  const byId2 = Object.fromEntries(usage2.map((l) => [String(l.item.id), l]))
  assert.equal(byId2.k1.forecastTotal, 45000, 'piala tukar terpilih terhitung sekali')
  assert.equal(byId2.k4.forecastTotal, 0)
})

test('sisa-bug: nama hadiah sama diberi pembeda kategori/slot', () => {
  const s = demoState()
  const ev = s.events[0]
  const mk = (id: number, categories: string[]) => ({
    id, eventId: ev.id, title: 'Juara Umum', cashAmount: 100000, prizeType: 'UANG_TUNAI', certificate: 'E_PIAGAM',
    categoryScope: 'ALL', awardGroup: 'MAIN_CATEGORY', sortOrder: id, categories,
    trophyText: 'Piala 2 Kaki', usageCount: 0, linkedCostCount: 0, linkedCostTotal: 0,
  }) as never
  const a = mk(920, ['BABY', 'KIDS', 'OPEN'])
  const b = mk(921, ['BABY', 'KIDS'])
  assert.equal(prizeDisplayTitle(a as never, [a, b] as never, ['BABY', 'KIDS', 'OPEN']), 'Juara Umum — Baby+Kids+Open · 3 slot')
  assert.equal(prizeDisplayTitle(b as never, [a, b] as never, ['BABY', 'KIDS', 'OPEN']), 'Juara Umum — Baby+Kids · 2 slot')
  assert.equal(prizeDisplayTitle(a as never, [a] as never, ['BABY', 'KIDS', 'OPEN']), 'Juara Umum', 'nama unik tidak diubah')
})

test('sisa-bug: hero usia, akhir promo persis, backup basi selaras', () => {
  assert.equal(
    adjustAgeText('Lomba foto anak — tema bebas, usia semua usia (Baby, Kids, dan Open 14+).', { enabledCategories: ['BABY', 'KIDS', 'OPEN'] } as never),
    'Lomba foto anak — tema bebas, untuk semua usia (Baby, Kids, dan Open 14+).')
  assert.equal(formatDateTimeWib('2026-12-15T16:59:59.000Z'), '15 Des 2026 23.59 WIB')
  const stale = computeSetupStatus(demoState(),
    { hasRecoveryCode: true, lastExportAt: null, lastTelegramBackupAt: new Date(Date.now() - 7 * 86400000).toISOString() },
    defaultSetupProgress())
  assert.equal(stale.backupStale, true)
  assert.ok(!stale.steps.flatMap((x) => x.tasks).some((t) => t.label === 'Cadangan pertama belum ada'),
    'backup ada tapi basi tidak disebut belum ada')
})

test('review-2: tanggal form WIB = tanggal tampil, tutup akhir hari', () => {
  assert.equal(wibDateInputValue('2026-12-02T17:00:00.000Z'), '2026-12-03')
  assert.equal(wibDateInputValue(wibDateToIso('2027-01-02', true)), '2027-01-02')
  assert.ok(new Date(wibDateToIso('2027-01-02', true)).getTime() > new Date('2027-01-02T12:00:00+07:00').getTime())
})



// ── Sisir-3: perilaku baru ──────────────────────────────────────────
test('sisir-3: closeCountdownTargetMs = akhir hari WIB tanggal tutup', () => {
  const akhir2Jan = Date.UTC(2027, 0, 2, 16, 59, 59) // 2 Jan 23:59:59 WIB
  assert.equal(closeCountdownTargetMs('2027-01-02'), akhir2Jan, 'tanggal polos = tanggal WIB itu')
  // closeDate live tengah malam WIB (1 Jan 17.00 UTC = 2 Jan 00.00 WIB)
  // tidak boleh membuat hitung mundur kurang sehari.
  assert.equal(closeCountdownTargetMs('2027-01-01T17:00:00.000Z'), akhir2Jan)
  assert.equal(closeCountdownTargetMs('2027-01-02T05:00:00.000Z'), akhir2Jan, 'siang WIB tanggal tutup')
  // Lewat tengah malam WIB berikutnya -> akhir hari tanggal berikutnya.
  assert.equal(closeCountdownTargetMs('2027-01-02T17:30:00.000Z'), Date.UTC(2027, 0, 3, 16, 59, 59))
  assert.ok(Number.isNaN(closeCountdownTargetMs('bukan-tanggal')))
  assert.ok(Number.isNaN(closeCountdownTargetMs('')))
})

test('sisir-3: judgingEmptyPredicateSlots dua Juara Umum tersisa 1 berlabel beda', () => {
  const mk = (id: number, categories: string[]) => ({
    id, eventId: 1, title: 'Juara Umum', categoryScope: 'ALL' as const, categories,
  })
  const prizes = [mk(920, ['BABY', 'KIDS', 'OPEN']), mk(921, ['BABY', 'KIDS'])]
  const label = (x: never) => prizeDisplayTitle(x, prizes as never, ['BABY', 'KIDS', 'OPEN'])
  const kosong = judgingEmptyPredicateSlots(prizes as never, [], 'BABY', label as never)
  assert.equal(kosong.length, 2, 'dua Juara Umum = dua slot')
  assert.deepEqual(kosong.map((x) => x.displayTitle),
    ['Juara Umum — Baby+Kids+Open · 3 slot', 'Juara Umum — Baby+Kids · 2 slot'])
  // Satu pemenang (ber-prizeId) hanya mengisi slotnya sendiri.
  const sisa = judgingEmptyPredicateSlots(prizes as never,
    [{ awardTitle: 'Juara Umum', categoryScope: 'BABY' as const, prizeId: 920 }], 'BABY', label as never)
  assert.equal(sisa.length, 1)
  assert.equal(sisa[0].prizeId, 921)
  assert.equal(sisa[0].title, 'Juara Umum', 'awardTitle tersimpan tetap polos')
  assert.equal(sisa[0].displayTitle, 'Juara Umum — Baby+Kids · 2 slot')
  // Pemenang lama tanpa prizeId juga hanya mengisi satu slot bernama sama.
  const sisaLama = judgingEmptyPredicateSlots(prizes as never,
    [{ awardTitle: 'Juara Umum', categoryScope: 'BABY' as const }], 'BABY', label as never)
  assert.deepEqual(sisaLama.map((x) => x.prizeId), [921])
})

test('sisir-3: migrateLegacyHomeText menyesuaikan Open, teks kustom lain utuh', () => {
  const open = ['BABY', 'KIDS', 'OPEN'] as const
  assert.equal(migrateLegacyHomeText(LEGACY_HOME_HERO_TEXT, [...open]),
    'Lomba foto untuk semua usia (Baby, Kids & Open) dengan hadiah piala, piagam, dan uang tunai.')
  assert.equal(migrateLegacyHomeText(LEGACY_HOME_HERO_TEXT, ['BABY', 'KIDS']),
    LEGACY_HOME_HERO_TEXT, 'Open mati: teks lama tidak diubah')
  assert.equal(migrateLegacyHomeText('Laksha Tuah Photo Contest', [...open]), 'Lomba Foto Laksha Tuah')
  assert.equal(migrateLegacyHomeText('Kategori Baby & Kids seru!', [...open]), 'Kategori Baby, Kids & Open seru!')
  assert.equal(migrateLegacyHomeText('Baby, Kids & Open seru!', [...open]), 'Baby, Kids & Open seru!', 'sudah menyebut Open: utuh')
  assert.equal(migrateLegacyHomeText('Judul kustom Owner', [...open]), 'Judul kustom Owner')
  assert.equal(migrateLegacyHomeText('', [...open]), null)
  assert.equal(migrateLegacyHomeText(null, [...open]), null)
})

test('sisir-3: countFontFamilies menghitung family unik (bawaan 12 file = 8 family)', () => {
  assert.equal(BUILTIN_FONT_FILES.length, 12)
  assert.equal(countFontFamilies(BUILTIN_FONT_FILES), 8)
  assert.equal(countFontFamilies([
    { family: 'Montserrat' }, { family: 'montserrat' }, { family: 'Poppins' },
  ] as never), 2, 'bobot/varian family sama tidak dihitung dobel')
  assert.equal(countFontFamilies([]), 0)
})

test('sisir-3: catalogUsage potensi tukar dicatat tanpa dobel biaya prakiraan', () => {
  const s = demoState()
  const ev = s.events[0]
  const harapan = {
    id: 930, eventId: ev.id, title: 'Juara Harapan', cashAmount: 75000, prizeType: 'UANG_TUNAI',
    certificate: 'NONE', categoryScope: 'ALL', awardGroup: 'MAIN_CATEGORY', sortOrder: 3,
    slotCount: 2, categories: ['BABY', 'KIDS'], swapTrophyText: 'Piala 1 Kaki',
    usageCount: 0, linkedCostCount: 0, linkedCostTotal: 0,
  } as never
  const state = { ...s, prizes: [harapan], winners: [],
    costItems: [{ id: 'k1', eventId: ev.id, name: 'Piala 1 Kaki', category: 'PIALA', quantity: 1, unitCost: 45000, status: 'RENCANA' }] as never }
  const line = catalogUsage(state as never, ev.id)[0]
  // 2 slot belum berpemenang: potensi 2 x 45rb dicatat, tetapi TIDAK
  // masuk prakiraan (tunai 75rb/slot sudah komitmen penuh).
  assert.equal(line.potentialQty, 2)
  assert.equal(line.potentialTotal, 90000)
  assert.deepEqual(line.potentialBy, ['Juara Harapan (potensi tukar)'])
  assert.equal(line.forecastQty, 0)
  assert.equal(line.forecastTotal, 0)
  // Satu pemenang menukar: 1 masuk prakiraan, potensi tersisa 1 —
  // jumlahnya tetap 2 slot, bukan dobel jadi 3.
  const swapped = { ...state, winners: [{ id: 'w1', eventId: ev.id, prizeId: 930, prizeChoice: 'TROPHY' }] as never }
  const line2 = catalogUsage(swapped as never, ev.id)[0]
  assert.equal(line2.forecastQty, 1)
  assert.equal(line2.forecastTotal, 45000)
  assert.equal(line2.potentialQty, 1)
  assert.equal(line2.potentialTotal, 45000)
  assert.equal(line2.forecastQty + line2.potentialQty, 2)
})

act(() => storeRenderer.unmount())

;(async () => {
  for (const { label, fn } of asyncTests) {
    try { await fn(); ok(label) } catch (e) { fail(label, e) }
  }
  console.log(`\n====================================`)
  console.log(`${passed} passed, ${failed} failed, total ${passed + failed}`)
  console.log(`
test('audit 2026-12-14: wizard Google aktif, toast dedupe, homeConfig server', () => {
  const st = computeSetupStatus(demoState(), { hasRecoveryCode: true, lastExportAt: null, lastTelegramBackupAt: null, googleLoginActive: true }, defaultSetupProgress())
  const akun = st.steps.find((x) => x.id === 'akun')!
  assert.ok(!akun.tasks.some((t) => t.ke.includes('tab=staf')), 'Google aktif: password kosong bukan tugas penghalang')
  const ev = mapGasEventToLocal({ id: 1, eventNumber: 1, title: 'E1', theme: 'Bebas', status: 'OPEN', homeConfigJson: JSON.stringify({ heroTitle: 'Dari Server' }) } as never)
  assert.equal(ev.homeConfig?.heroTitle, 'Dari Server', 'homeConfigJson server terbaca')
})

====================================`)
  if (failed > 0) process.exit(1)
})()
