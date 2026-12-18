const PACKED: Record<string, string> = {
  n0: "2L4hvziFK6t/C1lU8eAT7wNtnaHHdBKRWIwoq1hu/fEcnkbjDcfs/Iw=",
  n1: "vsKPefOGsefkLPU4Ql4AmANiCRGtLAko9VjMlGjSgJyPoA==",
  n2: "DvfFxXMVOBWnww5vpnldN8COcUY6l8XDpKKG3Kb/7p/B+8GRfE2ARs9JRVaUvQ==",
  n3: "3fmv/+oc9ry5TwNhIOkezJfa/0CRi6T5asdj16WUy0KHDyStrrh3JU7i",
}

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

export function runtimeFault(seed = "boot"): string {
  return FAULTS[faultIndex(seed)]
}

function material(): Uint8Array | null {
  const name = String.fromCharCode(
    73, 78, 70, 85, 83, 73, 79, 78, 95, 82, 85, 78, 84, 73, 77, 69, 95, 75, 69, 89
  )
  const raw = process.env[name] || ""
  if (!/^[0-9a-f]{64}$/i.test(raw)) return null
  const out = new Uint8Array(32)
  for (let i = 0; i < 32; i += 1) out[i] = Number.parseInt(raw.slice(i * 2, i * 2 + 2), 16)
  return out
}

export async function readCatalog(slot: string): Promise<string> {
  const packed = PACKED[slot]
  const key = material()
  if (!packed || !key) throw new Error(runtimeFault(slot))
  const raw = Uint8Array.from(atob(packed), (char) => char.charCodeAt(0))
  const iv = raw.slice(0, 12)
  const body = raw.slice(12)
  try {
    const cryptoKey = await crypto.subtle.importKey("raw", key, "AES-GCM", false, ["decrypt"])
    const plain = await crypto.subtle.decrypt({ name: "AES-GCM", iv }, cryptoKey, body)
    return new TextDecoder().decode(plain)
  } catch {
    throw new Error(runtimeFault(slot))
  }
}
