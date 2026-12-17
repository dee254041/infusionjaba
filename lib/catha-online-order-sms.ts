import type { Db } from "mongodb"
import { sendJabaSmsStrict } from "@/lib/jaba-sms"
import { getCathaNotificationSettings } from "@/lib/catha-notification-settings"
import { buildOnlineOrderSmsMessage } from "@/lib/catha-online-order-sms-message"
import { recordStaffSms } from "@/lib/catha-staff-sms-log"

export { buildOnlineOrderSmsMessage } from "@/lib/catha-online-order-sms-message"

export async function maybeSendOnlineOrderSms(
  db: Db,
  order: Record<string, unknown>
): Promise<{ sent: boolean; reason?: string }> {
  try {
    if (order.onlineOrderStaffSmsSentAt) return { sent: false, reason: "already_sent" }
    const notifications = await getCathaNotificationSettings(db, String(order.shopId || "") || null)
    const phones = notifications.onlineOrderSmsPhones
    if (!phones.length) {
      console.warn("[online-order-sms] No online shop SMS numbers saved")
      return { sent: false, reason: "no_recipients" }
    }
    const message = buildOnlineOrderSmsMessage(order)
    const orderId = String(order.id || order.orderId || "").trim()
    try {
      await sendJabaSmsStrict(message, phones)
    } catch (error) {
      const reason = error instanceof Error ? error.message : "sms_send_failed"
      await recordStaffSms({
        kind: "online_order",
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
      kind: "online_order",
      phones,
      message,
      status: "sent",
      shopId: String(order.shopId || "") || null,
      orderId,
    })
    if (orderId) {
      await db.collection("orders").updateOne(
        { id: orderId },
        { $set: { onlineOrderStaffSmsSentAt: new Date() } }
      )
    }
    return { sent: true }
  } catch (error) {
    const reason = error instanceof Error ? error.message : 'sms_send_failed'
    console.error("[online-order-sms] Failed to send SMS:", error)
    return { sent: false, reason }
  }
}
