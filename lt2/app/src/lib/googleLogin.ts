/**
 * Login dengan Google (Google Identity Services) untuk staf.
 *
 * Alur: halaman login memuat script resmi Google
 * (https://accounts.google.com/gsi/client), tombol resmi GIS
 * menerbitkan ID token (credential JWT) setelah staf memilih akun
 * Google-nya, lalu credential dikirim ke backend GAS (aksi
 * `loginGoogle`, parameter `googleCredential`) yang memverifikasinya
 * ke Google dan mencocokkan email ke tabel Users aktif. Frontend
 * TIDAK pernah memutuskan sendiri siapa yang boleh masuk.
 *
 * Client ID bukan rahasia — Owner mengisinya dari menu Akun (tersimpan
 * di AppMeta server) dan halaman login menerimanya lewat aksi publik
 * getAuthStatus. Selama client ID kosong, tombol tidak ditampilkan
 * dan login email + kata sandi berjalan seperti biasa.
 */

export const GOOGLE_GSI_SCRIPT_URL = 'https://accounts.google.com/gsi/client'

const GOOGLE_CLIENT_ID_RE = /^[0-9]+-[a-z0-9]+\.apps\.googleusercontent\.com$/

/** Format OAuth Client ID web Google (cermin validasi server). */
export const isValidGoogleClientId = (value: unknown): boolean =>
  typeof value === 'string' && GOOGLE_CLIENT_ID_RE.test(value.trim())

/** Tombol Google hanya tampil di mode GAS dengan client ID valid. */
export const shouldShowGoogleLogin = (
  clientId: string | null | undefined,
  gasEnabled: boolean,
): boolean => gasEnabled && isValidGoogleClientId(clientId ?? '')

interface GoogleCredentialResponse {
  credential?: string
}

interface GoogleAccountsId {
  initialize: (config: {
    client_id: string
    callback: (response: GoogleCredentialResponse) => void
    auto_select?: boolean
    cancel_on_tap_outside?: boolean
  }) => void
  renderButton: (
    parent: HTMLElement,
    options: {
      type?: 'standard' | 'icon'
      theme?: 'outline' | 'filled_blue' | 'filled_black'
      size?: 'large' | 'medium' | 'small'
      text?: 'signin_with' | 'signup_with' | 'continue_with' | 'signin'
      shape?: 'rectangular' | 'pill' | 'circle' | 'square'
      logo_alignment?: 'left' | 'center'
      width?: number
      locale?: string
    },
  ) => void
}

declare global {
  interface Window {
    google?: { accounts?: { id?: GoogleAccountsId } }
  }
}

let gsiLoadPromise: Promise<GoogleAccountsId> | null = null

/** Muat script GIS sekali saja; gagal → promise ditolak (tombol disembunyikan). */
export const loadGoogleIdentity = (): Promise<GoogleAccountsId> => {
  if (typeof window === 'undefined' || typeof document === 'undefined') {
    return Promise.reject(new Error('Google Identity Services hanya tersedia di browser.'))
  }
  const existing = window.google?.accounts?.id
  if (existing) return Promise.resolve(existing)
  if (gsiLoadPromise) return gsiLoadPromise
  gsiLoadPromise = new Promise<GoogleAccountsId>((resolve, reject) => {
    const script = document.createElement('script')
    script.src = GOOGLE_GSI_SCRIPT_URL
    script.async = true
    script.defer = true
    script.onload = () => {
      const id = window.google?.accounts?.id
      if (id) resolve(id)
      else {
        gsiLoadPromise = null
        reject(new Error('Google Identity Services tidak termuat.'))
      }
    }
    script.onerror = () => {
      gsiLoadPromise = null
      reject(new Error('Google Identity Services gagal dimuat.'))
    }
    document.head.appendChild(script)
  })
  return gsiLoadPromise
}

/**
 * Render tombol resmi "Lanjutkan dengan Google" ke dalam `parent`.
 * `onCredential` dipanggil dengan ID token setelah staf memilih akun.
 * Mengembalikan fungsi batal (membersihkan isi wadah).
 */
export const renderGoogleLoginButton = async (
  parent: HTMLElement,
  clientId: string,
  onCredential: (credential: string) => void,
): Promise<() => void> => {
  const id = await loadGoogleIdentity()
  id.initialize({
    client_id: clientId.trim(),
    callback: (response) => {
      if (response?.credential) onCredential(response.credential)
    },
    auto_select: false,
    cancel_on_tap_outside: true,
  })
  parent.innerHTML = ''
  id.renderButton(parent, {
    type: 'standard',
    theme: 'outline',
    size: 'large',
    text: 'continue_with',
    shape: 'pill',
    logo_alignment: 'left',
    width: Math.min(400, Math.max(240, parent.clientWidth || 320)),
    locale: 'id',
  })
  return () => { parent.innerHTML = '' }
}
