/**
 * A stolen zip or GitHub copy has no runtime key, so the app refuses to run.
 * The key itself is never stored in the repository. Only its hash is.
 */
const EXPECTED_SHA256 = '564a462d79ba711ddfbb9883db8ca9debc7d7bda853b1679de408c59a39ac43f'

export async function runtimeLicenseOk(): Promise<boolean> {
  const key = process.env.INFUSION_RUNTIME_KEY || ''
  if (key.length < 32) return false
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(key))
  const hex = Array.from(new Uint8Array(digest))
    .map((byte) => byte.toString(16).padStart(2, '0'))
    .join('')
  if (hex.length !== EXPECTED_SHA256.length) return false
  let difference = 0
  for (let i = 0; i < hex.length; i += 1) {
    difference |= hex.charCodeAt(i) ^ EXPECTED_SHA256.charCodeAt(i)
  }
  return difference === 0
}
