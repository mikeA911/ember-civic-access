import type { OrfReceipt, ReceiptPublicKey, ReceiptVerification } from './types.js'

// Offline receipt verification, matching Ember's signing (ADR-0011,
// "Receipts"): canonical JSON of the receipt without `trust` (keys sorted, no
// whitespace), SHA-256, Ed25519 signature over the raw digest. Uses Web
// Crypto, so it runs in Node 20+, browsers, Deno and edge runtimes.

/** Canonical JSON as Ember hashes it: keys sorted, no whitespace, undefined dropped. */
export function canonicalJson(value: unknown): string {
  if (value === null || typeof value !== 'object') {
    if (typeof value === 'number' && !Number.isFinite(value)) throw new Error('Receipts cannot contain non-finite numbers')
    return JSON.stringify(value)
  }
  if (Array.isArray(value)) return `[${value.map((v) => canonicalJson(v === undefined ? null : v)).join(',')}]`
  const entries = Object.entries(value as Record<string, unknown>)
    .filter(([, v]) => v !== undefined)
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
  return `{${entries.map(([k, v]) => `${JSON.stringify(k)}:${canonicalJson(v)}`).join(',')}}`
}

function fromBase64Url(text: string): Uint8Array {
  const b64 = text.replace(/-/g, '+').replace(/_/g, '/').padEnd(Math.ceil(text.length / 4) * 4, '=')
  const binary = atob(b64)
  return Uint8Array.from(binary, (c) => c.charCodeAt(0))
}

function toHex(bytes: ArrayBuffer): string {
  return Array.from(new Uint8Array(bytes), (b) => b.toString(16).padStart(2, '0')).join('')
}

/**
 * Checks a receipt against public keys you trust (from the issuing instance's
 * /api/v1/receipts/keys, fetched once and kept). No network call.
 */
export async function verifyReceiptOffline(receipt: OrfReceipt, keys: ReceiptPublicKey[]): Promise<ReceiptVerification> {
  const trust = receipt?.trust
  if (!trust?.hash || !trust.signature || !trust.signed_by) return { valid: false, reason: 'receipt is not signed' }
  if (trust.hash_algorithm !== 'sha256') return { valid: false, reason: `unsupported hash algorithm ${trust.hash_algorithm ?? '(none)'}` }

  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  const { trust: _trust, ...content } = receipt
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(canonicalJson(content)))
  if (toHex(digest) !== trust.hash.toLowerCase()) return { valid: false, reason: 'receipt content does not match its hash' }

  const jwk = keys.find((k) => k.kid === trust.signed_by)
  if (!jwk) return { valid: false, reason: `signed by an unknown key (${trust.signed_by})` }
  const key = await crypto.subtle.importKey('jwk', { kty: 'OKP', crv: 'Ed25519', x: jwk.x }, { name: 'Ed25519' }, false, ['verify'])
  const signature = fromBase64Url(trust.signature)
  if (signature.length !== 64) return { valid: false, reason: 'malformed signature' }
  const ok = await crypto.subtle.verify({ name: 'Ed25519' }, key, signature as BufferSource, digest)
  return ok ? { valid: true, keyId: jwk.kid, hash: trust.hash.toLowerCase() } : { valid: false, reason: 'bad signature' }
}
