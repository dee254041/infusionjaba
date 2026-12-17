import type { Db } from 'mongodb'
import { normalizePhoneNumbers } from '@/lib/phone-normalize'
import { readShopStore, runWithoutShopScope } from '@/lib/shops/als'
import { CATHA_LOUNGE_SHOP_ID } from '@/lib/shops/constants'

export type CathaNotificationSettings = {
  lowStockAlerts: boolean
  dailySalesSummary: boolean
  newOrderNotifications: boolean
  supplierDeliveryReminders: boolean
  securitySmsAlertsEnabled: boolean
  securityAlertNumbers: string[]
  shiftNotificationPhones: string[]
  onlineOrderSmsPhones: string[]
  menuOrderSmsPhones: string[]
  securityDeniedBurstThreshold: number
  manualMpesaApprovalSmsEnabled: boolean
  manualMpesaApprovalPhones: string[]
  manualMpesaApprovalLinkExpiryMinutes: number
  mpesaIntegrationPhone?: string
}

export const DEFAULT_CATHA_NOTIFICATIONS: CathaNotificationSettings = {
  lowStockAlerts: true,
  dailySalesSummary: true,
  newOrderNotifications: false,
  supplierDeliveryReminders: true,
  securitySmsAlertsEnabled: false,
  securityAlertNumbers: [],
  shiftNotificationPhones: [],
  onlineOrderSmsPhones: [],
  menuOrderSmsPhones: [],
  securityDeniedBurstThreshold: 10,
  manualMpesaApprovalSmsEnabled: false,
  manualMpesaApprovalPhones: [],
  manualMpesaApprovalLinkExpiryMinutes: 60,
}

export function normalizeCathaSmsRecipients(input: unknown): string[] {
  return normalizePhoneNumbers(input)
}

function fromStored(stored?: Partial<CathaNotificationSettings> | null): CathaNotificationSettings {
  return {
    ...DEFAULT_CATHA_NOTIFICATIONS,
    ...(stored ?? {}),
    securityAlertNumbers: normalizeCathaSmsRecipients(stored?.securityAlertNumbers ?? []),
    shiftNotificationPhones: normalizeCathaSmsRecipients(stored?.shiftNotificationPhones ?? []),
    onlineOrderSmsPhones: normalizeCathaSmsRecipients(stored?.onlineOrderSmsPhones ?? []),
    menuOrderSmsPhones: normalizeCathaSmsRecipients(stored?.menuOrderSmsPhones ?? []),
    manualMpesaApprovalPhones: normalizeCathaSmsRecipients(stored?.manualMpesaApprovalPhones ?? []),
    manualMpesaApprovalSmsEnabled: Boolean(stored?.manualMpesaApprovalSmsEnabled),
    manualMpesaApprovalLinkExpiryMinutes: Math.max(
      15,
      Math.min(
        24 * 60,
        Math.round(Number(stored?.manualMpesaApprovalLinkExpiryMinutes) || 60)
      )
    ),
  }
}

function savedPhoneCount(settings: CathaNotificationSettings): number {
  return (
    settings.onlineOrderSmsPhones.length +
    settings.menuOrderSmsPhones.length +
    settings.shiftNotificationPhones.length +
    settings.manualMpesaApprovalPhones.length +
    settings.securityAlertNumbers.length
  )
}

function shopKey(shopId: unknown): string {
  if (shopId == null || shopId === '') return CATHA_LOUNGE_SHOP_ID
  return String(shopId)
}

/**
 * Staff save these numbers on the shop settings page. Order callbacks often
 * run without that shop selected, so a plain find can hit an empty settings
 * document and skip the text. Prefer this shop, then Catha Lounge, then any
 * document that actually has numbers.
 */
export async function getCathaNotificationSettings(
  db: Db,
  shopId?: string | null
): Promise<CathaNotificationSettings> {
  const wanted = shopKey(shopId || readShopStore()?.shopId)
  return runWithoutShopScope(async () => {
    const docs = await db
      .collection('catha_settings')
      .find({}, { projection: { notifications: 1, shopId: 1 } })
      .limit(50)
      .toArray()
    const rows = docs.map((doc) => ({
      shopId: shopKey((doc as { shopId?: unknown }).shopId),
      settings: fromStored((doc as { notifications?: Partial<CathaNotificationSettings> }).notifications),
    }))
    const best = (list: typeof rows) =>
      [...list].sort((a, b) => savedPhoneCount(b.settings) - savedPhoneCount(a.settings))[0]
    const forShop = best(rows.filter((row) => row.shopId === wanted))
    const forCatha = best(rows.filter((row) => row.shopId === CATHA_LOUNGE_SHOP_ID))
    const any = best(rows)
    if (forShop && savedPhoneCount(forShop.settings) > 0) return forShop.settings
    if (forCatha && savedPhoneCount(forCatha.settings) > 0) return forCatha.settings
    if (any && savedPhoneCount(any.settings) > 0) return any.settings
    return forShop?.settings || forCatha?.settings || fromStored(null)
  })
}
