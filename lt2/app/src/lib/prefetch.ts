/**
 * Prefetch chunk berat saat idle (percepat muat paket 2, 2026-12-11).
 *
 * Chunk Template Designer + mesin desain/Aset (±286 KB gzip) baru
 * diunduh saat halaman pertama kali dibuka — klik pertama terasa
 * menunggu. Untuk staf yang sudah masuk, chunk itu diunduh diam-diam
 * SETELAH aplikasi tampil dan browser menganggur, jadi klik pertama
 * seketika. Pengunjung publik tidak pernah prefetch (chunk staf bukan
 * untuk mereka, dan Beranda tidak boleh bersaing bandwidth), begitu
 * pula mode hemat data / koneksi 2g.
 */

export interface PrefetchContext {
  role: string
  saveData?: boolean
  effectiveType?: string
}

export const shouldPrefetchHeavyChunks = (ctx: PrefetchContext): boolean => {
  if (ctx.role !== 'OWNER' && ctx.role !== 'ADMIN') return false
  if (ctx.saveData) return false
  if (ctx.effectiveType === '2g' || ctx.effectiveType === 'slow-2g') return false
  return true
}

export interface PrefetchDeps {
  requestIdle: (cb: () => void) => number
  cancelIdle: (id: number) => void
  loaders: Array<() => Promise<unknown>>
}

const defaultRequestIdle = (cb: () => void): number => {
  const w = globalThis as unknown as {
    requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => number
    setTimeout: (cb: () => void, ms: number) => number
  }
  if (typeof w.requestIdleCallback === 'function') return w.requestIdleCallback(cb, { timeout: 5000 })
  return w.setTimeout(cb, 2000)
}

const defaultCancelIdle = (id: number): void => {
  const w = globalThis as unknown as {
    cancelIdleCallback?: (id: number) => void
    clearTimeout: (id: number) => void
  }
  if (typeof w.cancelIdleCallback === 'function') w.cancelIdleCallback(id)
  else w.clearTimeout(id)
}

/** Jadwalkan prefetch; mengembalikan fungsi batal. Tidak pernah
 *  menjalankan loader sinkron — render tidak terblokir. Kegagalan
 *  unduh chunk diabaikan (klik sungguhan akan mencoba lagi). */
export const scheduleHeavyChunkPrefetch = (
  ctx: PrefetchContext,
  deps: Partial<PrefetchDeps> & { loaders: PrefetchDeps['loaders'] },
): (() => void) => {
  if (!shouldPrefetchHeavyChunks(ctx)) return () => {}
  const requestIdle = deps.requestIdle ?? defaultRequestIdle
  const cancelIdle = deps.cancelIdle ?? defaultCancelIdle
  let cancelled = false
  const id = requestIdle(() => {
    if (cancelled) return
    for (const load of deps.loaders) {
      void load().catch(() => { /* prefetch gagal = abaikan */ })
    }
  })
  return () => {
    cancelled = true
    cancelIdle(id)
  }
}

/** Konteks prefetch dari navigator (hemat data / jenis koneksi). */
export const prefetchContextFromNavigator = (role: string): PrefetchContext => {
  const nav = (globalThis as unknown as {
    navigator?: { connection?: { saveData?: boolean; effectiveType?: string } }
  }).navigator
  return {
    role,
    saveData: nav?.connection?.saveData,
    effectiveType: nav?.connection?.effectiveType,
  }
}
