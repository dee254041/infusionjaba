import type { Db } from 'mongodb'
import { getDatabase } from '@/lib/mongodb'
import { readShopStore } from '@/lib/shops/als'
import { CATHA_LOUNGE_SHOP_ID } from '@/lib/shops/constants'

export const STAFF_SMS_LOG_COLLECTION = 'catha_staff_sms_logs'

export type StaffSmsKind =
  | 'online_order'
  | 'menu_order'
  | 'shift'
  | 'shift_user'
  | 'security'
  | 'manual_mpesa_approval'

export async function recordStaffSms(entry: {
  kind: StaffSmsKind
  phones: string[]
  message: string
  status: 'sent' | 'failed'
  error?: string | null
  shopId?: string | null
  orderId?: string | null
}): Promise<void> {
  try {
    const db = await getDatabase('infusion_jaba')
    const shopId = String(entry.shopId || readShopStore()?.shopId || CATHA_LOUNGE_SHOP_ID)
    await db.collection(STAFF_SMS_LOG_COLLECTION).insertOne({
      kind: entry.kind,
      phones: entry.phones.filter(Boolean),
      message: entry.message,
      status: entry.status,
      error: entry.error || null,
      shopId,
      orderId: entry.orderId || null,
      audience: 'staff',
      createdAt: new Date(),
    })
  } catch (error) {
    console.error('[staff-sms-log] Could not save log:', error)
  }
}

export async function listStaffSmsLogs(db: Db, limit = 200) {
  return db
    .collection(STAFF_SMS_LOG_COLLECTION)
    .find({ audience: 'staff' })
    .sort({ createdAt: -1 })
    .limit(limit)
    .toArray()
}
