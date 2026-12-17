import type { Db } from "mongodb"
import { sendJabaSmsStrict } from "@/lib/jaba-sms"
import { getCathaNotificationSettings } from "@/lib/catha-notification-settings"
import {
  buildMenuOrderSmsMessage,
  shouldNotifyMenuOrder,
} from "@/lib/catha-menu-order-sms-message"
import { recordStaffSms } from "@/lib/catha-staff-sms-log"

export { buildMenuOrderSmsMessage, shouldNotifyMenuOrder } from "@/lib/catha-menu-order-sms-message"

export async function maybeSendMenuOrderStaffSms(
  db: Db,
  order: Record<string, unknown> | null | undefined,
  previous?: Record<string, unknown> | null
): Promise<{ sent: boolean; reason?: string }> {
  try {
    if (!order || !shouldNotifyMenuOrder(previous, order)) {
      return { sent: false, reason: "not_eligible" }
    }
    const notifications = await getCathaNotificationSettings(db, String(order.shopId || "") || null)
    const phones =
      notifications.menuOrderSmsPhones.length > 0
        ? notifications.menuOrderSmsPhones
        : notifications.onlineOrderSmsPhones
    if (!phones.length) {
      console.warn("[menu-order-sms] No menu or online shop SMS numbers saved")
      return { sent: false, reason: "no_recipients" }
    }

    const message = buildMenuOrderSmsMessage(order)
    const orderId = String(order.orderId || "").trim()
    try {
      await sendJabaSmsStrict(message, phones)
    } catch (error) {
      const reason = error instanceof Error ? error.message : "sms_send_failed"
      await recordStaffSms({
        kind: "menu_order",
        phones,
        message,
        status: "failed",
        error: reason,
        shopId: String(order.shopId || "") || null,
        orderId,
      })
      throw error
    }
    await recordStaffSms({
      kind: "menu_order",
      phones,
      message,
      status: "sent",
      shopId: String(order.shopId || "") || null,
      orderId,
    })

    if (orderId) {
      await db.collection("menu_orders").updateOne(
        { orderId },
        { $set: { menuOrderStaffSmsSentAt: new Date() } }
      )
    }
    return { sent: true }
  } catch (error) {
    const reason = error instanceof Error ? error.message : "sms_send_failed"
    console.error("[menu-order-sms] Failed to send SMS:", error)
    return { sent: false, reason }
  }
}
