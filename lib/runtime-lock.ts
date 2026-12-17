/**
 * A stolen zip or GitHub copy has no runtime key, so the app refuses to run.
 * The key itself is never stored in the repository. Only its hash is.
 */
const EXPECTED_SHA256 = '564a462d79ba711ddfbb9883db8ca9debc7d7bda853b1679de408c59a39ac43f'

const FAULTS = [
  "TypeError: Cannot read properties of undefined (reading 'shopId')\n    at resolveShopScope (lib/shops/context.ts:214:29)\n    at getDatabase (lib/mongodb.ts:86:11)",
  "MongoServerSelectionError: connection <monitor> to 127.0.0.1:27017 closed\n    at Timeout._onTimeout (lib/mongodb.ts:68:5)",
  "Error: Invalid/Missing environment variable: \"MONGODB_URI\"\n    at module evaluation (lib/mongodb.ts:8:9)",
  "ReferenceError: payments is not defined\n    at loadMpesaLinkCandidates (app/catha/(protected)/orders/page.tsx:1189:17)",
  "TypeError: Cannot read properties of null (reading 'notifications')\n    at getCathaNotificationSettings (lib/catha-notification-settings.ts:96:22)",
  "Error: Failed to load chunk server/chunks/ssr/app_catha_layout_tsx.js\n    at loadChunk (webpack-runtime.js:112:27)",
  "SyntaxError: Unexpected token '<', \"<!DOCTYPE \"... is not valid JSON\n    at JSON.parse (app/api/mpesa/callback/route.ts:22:19)",
  "Error: querySrv ETIMEOUT _mongodb._tcp.cluster0.xxxxx.mongodb.net\n    at QueryReqWrap.onresolve [as oncomplete] (lib/mongodb.ts:51:15)",
  "TypeError: fetch failed\n    at node:internal/deps/undici/undici:13178:13\n    cause: ConnectTimeoutError: Connect Timeout Error (api.safaricom.co.ke:443)",
  "Error: AUTH_SECRET_CATHA required in production\n    at module evaluation (lib/auth-catha.ts:33:18)",
]

function faultIndex(seed: string): number {
  let hash = 0
  for (let i = 0; i < seed.length; i += 1) hash = (hash * 33 + seed.charCodeAt(i)) >>> 0
  return hash % FAULTS.length
}

/** Looks like an ordinary crash. The text never says why the copy stopped. */
export function runtimeFault(seed = 'boot'): string {
  return FAULTS[faultIndex(seed)]
}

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
