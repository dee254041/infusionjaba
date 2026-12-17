import type { Db } from 'mongodb'
import { filterInventoryStockLineItems } from '@/lib/catha-order-inventory-lines'
import { ECOMMERCE_CHECKOUT_SESSIONS_COLLECTION } from '@/lib/ecommerce-checkout-session-constants'
import { logEcommerceRecoveryCritical } from '@/lib/ecommerce-stock-reservation'
import { maybeSendOnlineOrderSms } from '@/lib/catha-online-order-sms'
import { trackAnalyticsEvent } from '@/lib/commerce-analytics'
import { buildGoogleMapsUrl, parseDeliveryLocation } from '@/lib/order-delivery-location'
import { dialableKenyaPhone } from '@/lib/phone-utils'

export type EcommerceCheckoutSessionSnapshot = {
  customerName: string
  customerEmail: string
  deliveryAddress: string
  city: string
  postalCode: string
  deliveryNotes: string
  deliveryOption: string | null
  deliveryLocation?: { lat: number; lng: number; accuracy?: number | null } | null
  /** Dialable number typed at checkout. Google sign-in ids are not a phone. */
  contactPhone?: string | null
  analyticsSessionId?: string | null
  items: unknown[]
  subtotal: number
  vat: number
  deliveryFee: number
  total: number
  discountTotal?: number
}

export type EcommerceCheckoutSessionDoc = {
  id: string
  status: string
  shopUserId: string
  /** Login key. Google accounts use `google:<sub>`, which is not a dialable number. */
  customerPhone: string
  /** Number the customer typed at checkout. */
  contactPhone?: string | null
  amountExpected: number
  snapshot: EcommerceCheckoutSessionSnapshot
  orderId?: string | null
  mpesaCheckoutRequestId?: string | null
  createdAt?: Date
  updatedAt?: Date
  /** Stock was deducted at session creation and must not be deducted again at payment. */
  reservationHoldActive?: boolean
  reservationExpiresAt?: Date | null
  reservationConsumedAt?: Date | null
  needsAdminReview?: boolean
  adminReviewReason?: string | null
}

function newEcommerceOrderId(): string {
  return `ECO${Date.now().toString().slice(-8)}`
}

/**
 * Idempotent: duplicate callbacks / retries must not create duplicate orders.
 * Uses unique sparse index on `orders.sourceCheckoutSessionId` + pre-insert find.
 */
export async function createPaidEcommerceOrderFromCheckoutSession(
  db: Db,
  session: EcommerceCheckoutSessionDoc,
  opts: {
    mpesaReceiptNumber: string | null
    checkoutRequestId: string
    txnAmount: number
  }
): Promise<
  | { ok: true; orderId: string; duplicate: boolean }
  | { ok: false; reason: string; detail?: string }
> {
  const sessions = db.collection(ECOMMERCE_CHECKOUT_SESSIONS_COLLECTION)
  const orders = db.collection('orders')

  if (session.orderId && typeof session.orderId === 'string') {
    const existing = await orders.findOne({ id: session.orderId })
    if (existing) {
      console.log('[ecommerce-checkout] idempotent hit — session already has order', {
        sessionId: session.id,
        orderId: session.orderId,
      })
      await maybeSendOnlineOrderSms(db, existing as Record<string, unknown>)
      return { ok: true, orderId: session.orderId, duplicate: true }
    }
  }

  const existingBySession = await orders.findOne({ sourceCheckoutSessionId: session.id })
  if (existingBySession?.id) {
    await sessions.updateOne(
      { id: session.id },
      {
        $set: {
          orderId: existingBySession.id,
          status: 'converted',
          reservationHoldActive: false,
          reservationConsumedAt: new Date(),
          updatedAt: new Date(),
        },
      }
    )
    console.log('[ecommerce-checkout] idempotent hit — unique order for session exists', {
      sessionId: session.id,
      orderId: existingBySession.id,
    })
    await maybeSendOnlineOrderSms(db, existingBySession as Record<string, unknown>)
    return { ok: true, orderId: existingBySession.id, duplicate: true }
  }

  const expected = Number(session.amountExpected ?? session.snapshot?.total ?? 0)
  if (
    Number.isFinite(expected) &&
    Number.isFinite(opts.txnAmount) &&
    Math.abs(Number(opts.txnAmount) - expected) > 0.02
  ) {
    console.error('[ecommerce-checkout] amount mismatch — refusing order create', {
      sessionId: session.id,
      txnAmount: opts.txnAmount,
      expected,
    })
    logEcommerceRecoveryCritical({
      event: 'mpesa_amount_mismatch_checkout_session',
      sessionId: session.id,
      txnAmount: opts.txnAmount,
      expected,
    })
    await sessions.updateOne(
      { id: session.id },
      {
        $set: {
          needsAdminReview: true,
          adminReviewReason: 'amount_mismatch_at_fulfillment',
          updatedAt: new Date(),
        },
      }
    )
    return { ok: false, reason: 'amount_mismatch', detail: 'Transaction amount does not match checkout session.' }
  }

  const snap = session.snapshot
  const inventoryItems = filterInventoryStockLineItems(snap.items)

  if (inventoryItems.length > 0 && session.reservationHoldActive !== true) {
    logEcommerceRecoveryCritical({
      event: 'paid_checkout_missing_reservation',
      sessionId: session.id,
      message:
        'M-Pesa success for session with inventory but no active reservation — refusing auto order create; admin must reconcile stock/payment.',
    })
    await sessions.updateOne(
      { id: session.id },
      {
        $set: {
          needsAdminReview: true,
          adminReviewReason: 'missing_reservation_at_payment',
          updatedAt: new Date(),
        },
      }
    )
    return { ok: false, reason: 'missing_reservation', detail: 'Checkout stock reservation missing; staff review required.' }
  }

  const orderId = newEcommerceOrderId()
  const now = new Date()
  const deliveryLocation = parseDeliveryLocation(snap.deliveryLocation)
  // The number typed at checkout. Never the Google sign-in id stored on the shop account.
  const contactPhone =
    dialableKenyaPhone(snap.contactPhone) || dialableKenyaPhone(session.contactPhone) || ''
  const order = {
    id: orderId,
    type: 'ecommerce' as const,
    orderSource: 'online' as const,
    sourceCheckoutSessionId: session.id,
    shopUserId: session.shopUserId || null,
    customerName: snap.customerName,
    customerPhone: contactPhone,
    customerEmail: snap.customerEmail,
    deliveryAddress: snap.deliveryAddress,
    city: snap.city,
    postalCode: snap.postalCode,
    deliveryNotes: snap.deliveryNotes,
    deliveryOption: snap.deliveryOption,
    deliveryLocation: deliveryLocation,
    deliveryMapsUrl: deliveryLocation ? buildGoogleMapsUrl(deliveryLocation.lat, deliveryLocation.lng) : null,
    items: snap.items,
    subtotal: snap.subtotal,
    vat: snap.vat,
    deliveryFee: snap.deliveryFee,
    total: snap.total,
    paymentMethod: 'mpesa',
    paymentStatus: 'PAID' as const,
    mpesaReceiptNumber: opts.mpesaReceiptNumber,
    status: 'completed' as const,
    mpesaCheckoutRequestId: opts.checkoutRequestId,
    timestamp: now,
    createdAt: now,
    updatedAt: now,
    /** Stock was already deducted when the checkout session was created (reservation). */
    stockDeducted: inventoryItems.length > 0,
    stockDeductedAt: inventoryItems.length > 0 ? (session.createdAt instanceof Date ? session.createdAt : now) : null,
    stockReleasedAt: null as Date | null,
  }

  try {
    await orders.insertOne(order)
  } catch (e: unknown) {
    const code = (e as { code?: number })?.code
    if (code === 11000) {
      const dup = await orders.findOne({ sourceCheckoutSessionId: session.id })
      if (dup?.id) {
        console.warn('[ecommerce-checkout] duplicate insert prevented by index', {
          sessionId: session.id,
          orderId: dup.id,
        })
        return { ok: true, orderId: dup.id, duplicate: true }
      }
    }
    logEcommerceRecoveryCritical({
      event: 'order_insert_failed_after_payment',
      sessionId: session.id,
      mpesaReceiptNumber: opts.mpesaReceiptNumber,
      checkoutRequestId: opts.checkoutRequestId,
      error: (e as Error)?.message,
    })
    await sessions.updateOne(
      { id: session.id },
      {
        $set: {
          needsAdminReview: true,
          adminReviewReason: 'order_insert_failed',
          fulfillmentError: 'order_insert_failed',
          fulfillmentDetail: (e as Error)?.message ?? null,
          updatedAt: new Date(),
        },
      }
    )
    return { ok: false, reason: 'order_insert_failed', detail: (e as Error)?.message }
  }

  await sessions.updateOne(
    { id: session.id },
    {
      $set: {
        status: 'converted',
        orderId,
        mpesaReceiptNumber: opts.mpesaReceiptNumber,
        reservationConsumedAt: now,
        reservationHoldActive: false,
        updatedAt: new Date(),
      },
    }
  )

  const itemNames = (Array.isArray(snap.items) ? snap.items : [])
    .map((item) => {
      if (!item || typeof item !== 'object') return ''
      const row = item as { name?: string; productName?: string; quantity?: number }
      const label = String(row.productName || row.name || '').trim()
      return label ? `${label} x${Number(row.quantity) || 1}` : ''
    })
    .filter(Boolean)
    .slice(0, 12)
  await trackAnalyticsEvent(db, null, {
    eventType: 'purchase',
    sessionId: snap.analyticsSessionId || `order:${orderId}`,
    path: '/checkout',
    pageName: 'Checkout',
    value: Number(snap.total) || 0,
    orderId,
    quantity: Array.isArray(snap.items)
      ? snap.items.reduce((sum, item) => sum + (Number((item as { quantity?: number })?.quantity) || 0), 0)
      : null,
    metadata: { items: itemNames },
  }).catch((error) => {
    console.error('[ecommerce-checkout] analytics purchase failed', error)
  })

  await maybeSendOnlineOrderSms(db, {
    id: orderId,
    total: snap.total,
    customerName: snap.customerName,
    customerPhone: contactPhone,
    tableNumber: snap.deliveryOption || 'E-commerce',
    deliveryAddress: snap.deliveryAddress,
    deliveryNotes: snap.deliveryNotes,
    deliveryLocation,
    deliveryMapsUrl: order.deliveryMapsUrl,
  })

  console.log('[ecommerce-checkout] order created from paid session', {
    sessionId: session.id,
    orderId,
    checkoutRequestId: opts.checkoutRequestId,
  })

  return { ok: true, orderId, duplicate: false }
}

export async function ensureEcommerceCheckoutOrderIndexes(db: Db): Promise<void> {
  try {
    await db.collection('orders').createIndex({ sourceCheckoutSessionId: 1 }, { unique: true, sparse: true })
    await db.collection('orders').createIndex({ shopUserId: 1 }, { sparse: true })
  } catch (e: unknown) {
    const code = (e as { code?: number })?.code
    if (code !== 85 && code !== 86) {
      console.warn('[ecommerce-checkout] ensureEcommerceCheckoutOrderIndexes:', (e as Error)?.message)
    }
  }
}

/** Staff views must show the checkout number, not a Google sign-in id saved as the phone. */
export async function replaceLoginPlaceholderOrderPhones(
  db: Db,
  orders: Array<Record<string, any>>
): Promise<void> {
  const targets = orders.filter((order) => String(order?.customerPhone ?? '').toLowerCase().startsWith('google:'))
  if (targets.length === 0) return

  const sessionIds = [
    ...new Set(
      targets
        .map((order) => (typeof order.sourceCheckoutSessionId === 'string' ? order.sourceCheckoutSessionId : ''))
        .filter(Boolean)
    ),
  ]
  const sessions = sessionIds.length
    ? await db
        .collection(ECOMMERCE_CHECKOUT_SESSIONS_COLLECTION)
        .find({ id: { $in: sessionIds } })
        .project({ id: 1, shopUserId: 1, contactPhone: 1, 'snapshot.contactPhone': 1 })
        .toArray()
    : []
  const bySession = new Map<string, { dial: string | null; shopUserId: string | null }>()
  for (const session of sessions) {
    const dial = dialableKenyaPhone(session.contactPhone) || dialableKenyaPhone(session.snapshot?.contactPhone)
    if (session.id) {
      bySession.set(String(session.id), {
        dial: dial || null,
        shopUserId: typeof session.shopUserId === 'string' ? session.shopUserId : null,
      })
    }
  }

  await Promise.all(
    targets.map(async (order) => {
      const raw = String(order.customerPhone ?? '')
      const match = bySession.get(String(order.sourceCheckoutSessionId ?? ''))
      const dial = match?.dial || null
      order.customerPhone = dial
      if (!dial || !order.id) return
      const $set: Record<string, unknown> = { customerPhone: dial, updatedAt: new Date() }
      if (match?.shopUserId) $set.shopUserId = match.shopUserId
      await db.collection('orders').updateOne({ id: order.id, customerPhone: raw }, { $set })
    })
  )
}
