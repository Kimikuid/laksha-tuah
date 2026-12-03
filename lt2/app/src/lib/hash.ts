/**
 * Hashing sinkron murni TypeScript (SHA-256) + generator kode pemulihan.
 *
 * Dipakai di browser, jadi tidak boleh memakai `node:crypto` dan tidak boleh
 * memakai `crypto.subtle` (async). Implementasi SHA-256 di bawah ini adalah
 * implementasi standar FIPS 180-4 (bukan wrapper library).
 *
 * Kode pemulihan: 16 karakter, 4 grup @ 4 karakter, alfabet tanpa karakter
 * ambigu (tanpa 0/O, 1/I/l). Yang disimpan HANYA hash bersalt
 * `sha256Hex(salt + ':' + kodeNormalisasi)` — kode plaintext tidak pernah
 * disimpan di state/localStorage.
 */

const K = [
  0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
  0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
  0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
  0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
  0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
  0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
  0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
  0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
]

const rotr = (x: number, n: number) => (x >>> n) | (x << (32 - n))

/** SHA-256 (hex lowercase) dari string UTF-8. */
export const sha256Hex = (input: string): string => {
  const bytes: number[] = []
  for (let i = 0; i < input.length; i++) {
    const code = input.charCodeAt(i)
    if (code < 0x80) {
      bytes.push(code)
    } else if (code < 0x800) {
      bytes.push(0xc0 | (code >> 6), 0x80 | (code & 0x3f))
    } else if (code >= 0xd800 && code < 0xdc00) {
      // Surrogate pair → code point 4-byte.
      const next = input.charCodeAt(++i)
      const cp = 0x10000 + ((code - 0xd800) << 10) + (next - 0xdc00)
      bytes.push(0xf0 | (cp >> 18), 0x80 | ((cp >> 12) & 0x3f), 0x80 | ((cp >> 6) & 0x3f), 0x80 | (cp & 0x3f))
    } else {
      bytes.push(0xe0 | (code >> 12), 0x80 | ((code >> 6) & 0x3f), 0x80 | (code & 0x3f))
    }
  }
  const bitLen = bytes.length * 8
  bytes.push(0x80)
  while (bytes.length % 64 !== 56) bytes.push(0)
  for (let i = 7; i >= 0; i--) bytes.push((bitLen / Math.pow(2, i * 8)) & 0xff)

  let h0 = 0x6a09e667, h1 = 0xbb67ae85, h2 = 0x3c6ef372, h3 = 0xa54ff53a
  let h4 = 0x510e527f, h5 = 0x9b05688c, h6 = 0x1f83d9ab, h7 = 0x5be0cd19

  const w = new Array<number>(64)
  for (let block = 0; block < bytes.length; block += 64) {
    for (let t = 0; t < 16; t++) {
      w[t] = ((bytes[block + t * 4] << 24) | (bytes[block + t * 4 + 1] << 16) | (bytes[block + t * 4 + 2] << 8) | bytes[block + t * 4 + 3]) | 0
    }
    for (let t = 16; t < 64; t++) {
      const s0 = rotr(w[t - 15], 7) ^ rotr(w[t - 15], 18) ^ (w[t - 15] >>> 3)
      const s1 = rotr(w[t - 2], 17) ^ rotr(w[t - 2], 19) ^ (w[t - 2] >>> 10)
      w[t] = (w[t - 16] + s0 + w[t - 7] + s1) | 0
    }
    let a = h0, b = h1, c = h2, d = h3, e = h4, f = h5, g = h6, h = h7
    for (let t = 0; t < 64; t++) {
      const S1 = rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25)
      const ch = (e & f) ^ (~e & g)
      const temp1 = (h + S1 + ch + K[t] + w[t]) | 0
      const S0 = rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22)
      const maj = (a & b) ^ (a & c) ^ (b & c)
      const temp2 = (S0 + maj) | 0
      h = g; g = f; f = e; e = (d + temp1) | 0; d = c; c = b; b = a; a = (temp1 + temp2) | 0
    }
    h0 = (h0 + a) | 0; h1 = (h1 + b) | 0; h2 = (h2 + c) | 0; h3 = (h3 + d) | 0
    h4 = (h4 + e) | 0; h5 = (h5 + f) | 0; h6 = (h6 + g) | 0; h7 = (h7 + h) | 0
  }
  return [h0, h1, h2, h3, h4, h5, h6, h7].map((x) => (x >>> 0).toString(16).padStart(8, '0')).join('')
}

/** Alfabet kode pemulihan: tanpa 0/O, 1/I/l (tidak ambigu saat dibaca/diketik). */
export const RECOVERY_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'

const randomFromAlphabet = (alphabet: string, length: number): string => {
  let out = ''
  const cryptoObj = typeof globalThis !== 'undefined' ? (globalThis as { crypto?: { getRandomValues?: (a: Uint8Array) => Uint8Array } }).crypto : undefined
  if (cryptoObj?.getRandomValues) {
    const buf = new Uint8Array(length)
    cryptoObj.getRandomValues(buf)
    for (let i = 0; i < length; i++) out += alphabet[buf[i] % alphabet.length]
    return out
  }
  for (let i = 0; i < length; i++) out += alphabet[Math.floor(Math.random() * alphabet.length)]
  return out
}

/** Kode pemulihan baru: `XXXX-XXXX-XXXX-XXXX` (16 karakter acak). */
export const randomRecoveryCode = (): string => {
  const raw = randomFromAlphabet(RECOVERY_ALPHABET, 16)
  return `${raw.slice(0, 4)}-${raw.slice(4, 8)}-${raw.slice(8, 12)}-${raw.slice(12, 16)}`
}

/** Normalisasi input kode pemulihan (hapus strip/spasi, huruf besar). */
export const normalizeRecoveryCode = (code: string): string =>
  code.trim().toUpperCase().replace(/[^A-Z0-9]/g, '')

/** Salt acak untuk hash kode pemulihan / kata sandi. */
export const randomSalt = (): string => randomFromAlphabet(RECOVERY_ALPHABET, 16)

/** Hash bersalt kode pemulihan — satu-satunya bentuk yang disimpan. */
export const hashRecoveryCode = (code: string, salt: string): string =>
  sha256Hex(`${salt}:${normalizeRecoveryCode(code)}`)

/**
 * Hash kata sandi staf: format penyimpanan `salt$hex` (salt tertanam di nilai,
 * jadi tidak butuh kolom salt terpisah). Verifikasi memakai `verifyPassword`.
 */
export const hashPassword = (password: string): string => {
  const salt = randomSalt()
  return `${salt}$${sha256Hex(`${salt}:${password}`)}`
}

export const verifyPassword = (password: string, stored: string | null | undefined): boolean => {
  if (!stored) return false
  const [salt, hex] = stored.split('$')
  if (!salt || !hex) return false
  return sha256Hex(`${salt}:${password}`) === hex
}

/** Kata sandi acak gaya server (12 karakter, huruf+angka, tanpa karakter ambigu). */
export const randomPassword = (length = 12): string =>
  randomFromAlphabet('ABCDEFGHJKLMNPQRSTUVWXYZabcdefghjkmnpqrstuvwxyz23456789', length)
