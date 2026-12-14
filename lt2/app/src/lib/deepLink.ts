/**
 * Deep-link antar halaman Owner (dipakai Wizard Setup): tujuan persis
 * berupa rute + tab + bagian yang disorot + aksi yang dibuka, supaya
 * Owner langsung sampai di tempat yang benar dan tidak tersesat.
 *
 * Parameter URL:
 * - `tab`    : tab PanelTabs yang dibuka halaman tujuan
 * - `fokus`  : id elemen `data-fokus="..."` yang di-scroll + disorot
 * - `aksi`   : aksi yang dijalankan halaman tujuan saat dibuka
 *              (mis. `tambah-metode`, `edit-event`, `tambah-faq`)
 * - `dari`   : `wizard` bila datang dari Wizard Setup (tombol kembali)
 * - `langkah`: id langkah wizard asal, untuk jalan pulang yang tepat
 */

export interface DeepLinkParams {
  tab?: string
  fokus?: string
  aksi?: string
  dari?: string
  langkah?: string
}

export const parseDeepLink = (search: string): DeepLinkParams => {
  const q = new URLSearchParams(search.startsWith('?') ? search.slice(1) : search)
  const get = (k: string) => q.get(k) || undefined
  return { tab: get('tab'), fokus: get('fokus'), aksi: get('aksi'), dari: get('dari'), langkah: get('langkah') }
}

/** URL tugas wizard: rute tujuan + parameter deep-link + penanda asal. */
export const wizardTaskUrl = (
  path: string,
  langkah: string,
  opts: { tab?: string; fokus?: string; aksi?: string } = {},
): string => {
  const q = new URLSearchParams()
  if (opts.tab) q.set('tab', opts.tab)
  if (opts.fokus) q.set('fokus', opts.fokus)
  if (opts.aksi) q.set('aksi', opts.aksi)
  q.set('dari', 'wizard')
  q.set('langkah', langkah)
  return `${path}?${q.toString()}`
}

/** Tab awal dari URL bila valid, selain itu tab bawaan halaman. */
export const tabAwalDariUrl = <T extends string>(search: string, valid: readonly T[], fallback: T): T => {
  const tab = parseDeepLink(search).tab
  return tab && (valid as readonly string[]).includes(tab) ? (tab as T) : fallback
}
