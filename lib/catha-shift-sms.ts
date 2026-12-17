import { sendJabaSmsStrict } from '@/lib/jaba-sms'
import { createShiftNotificationLog, ShiftNotificationType } from '@/lib/models/shift-notification-log'
import { getShiftNotificationSettings } from '@/lib/models/shift-notification-settings'
import { getDatabase } from '@/lib/mongodb'
import { normalizePhoneNumbers } from '@/lib/jaba-sms'
import { getCathaNotificationSettings } from '@/lib/catha-notification-settings'
import { recordStaffSms } from '@/lib/catha-staff-sms-log'
import { findRecentSuccessfulShiftNotificationByDedupeKey } from '@/lib/models/shift-notification-log'

function shouldSend(type: ShiftNotificationType, settings: Awaited<ReturnType<typeof getShiftNotificationSettings>>) {
  if (!settings.enabled) return false
  if (type === 'CLOCK_IN') return settings.clockIn
  if (type === 'CLOCK_OUT') return settings.clockOut
  if (type === 'SUSPICIOUS') return settings.suspicious
  if (type === 'CASH_VARIANCE') return settings.cashVariance
  return false
}

export async function sendShiftNotification(
  type: ShiftNotificationType,
  message: string,
  shiftId?: string,
  options?: { dedupeKey?: string; dedupeWindowMinutes?: number; throwOnError?: boolean }
) {
  const settings = await getShiftNotificationSettings()
  const db = await getDatabase('infusion_jaba')
  const cathaSettings = await getCathaNotificationSettings(db)
  const settingsPhones = cathaSettings.shiftNotificationPhones
  const recipients = normalizePhoneNumbers([...settings.numbers, ...settingsPhones])
  console.log('[Shift SMS] dispatch request', {
    shiftId,
    type,
    dedupeKey: options?.dedupeKey,
    recipientCount: recipients.length,
  })
  const isShiftOpenOrClose = type === 'CLOCK_IN' || type === 'CLOCK_OUT'
  const settingsPhonesOptIn = isShiftOpenOrClose && settingsPhones.length > 0
  const canSend = shouldSend(type, settings) || settingsPhonesOptIn
  if (!canSend || recipients.length === 0) {
    await createShiftNotificationLog({
      shiftId,
      type,
      dedupeKey: options?.dedupeKey,
      recipients,
      message,
      success: false,
      error: 'disabled_or_no_numbers',
    })
    console.warn('[Shift SMS] skipped', {
      shiftId,
      type,
      canSend,
      recipientCount: recipients.length,
      reason: 'disabled_or_no_numbers',
    })
    return
  }
  if (options?.dedupeKey) {
    const existing = await findRecentSuccessfulShiftNotificationByDedupeKey(
      options.dedupeKey,
      options.dedupeWindowMinutes ?? 30
    )
    if (existing) {
      await createShiftNotificationLog({
        shiftId,
        type,
        dedupeKey: options.dedupeKey,
        recipients,
        message,
        success: false,
        error: 'duplicate_suppressed',
      })
      return
    }
  }
  try {
    console.log('[Shift SMS] sending payload', {
      shiftId,
      type,
      recipients,
      messagePreview: message.slice(0, 120),
    })
    try {
      await sendJabaSmsStrict(message, recipients)
    } catch (error: any) {
      await recordStaffSms({
        kind: 'shift',
        phones: recipients,
        message,
        status: 'failed',
        error: error?.message || 'send_failed',
        orderId: shiftId || null,
      })
      throw error
    }
    await recordStaffSms({
      kind: 'shift',
      phones: recipients,
      message,
      status: 'sent',
      orderId: shiftId || null,
    })
    await createShiftNotificationLog({
      shiftId,
      type,
      dedupeKey: options?.dedupeKey,
      recipients,
      message,
      success: true,
    })
  } catch (error: any) {
    await createShiftNotificationLog({
      shiftId,
      type,
      dedupeKey: options?.dedupeKey,
      recipients,
      message,
      success: false,
      error: error?.message || 'send_failed',
    })
    console.error('[Shift SMS] failed', {
      shiftId,
      type,
      dedupeKey: options?.dedupeKey,
      error: error?.message || error,
    })
    if (options?.throwOnError) {
      throw error
    }
    return
  }
}
