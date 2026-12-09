/**
 * The Orders "Link existing" list is the Nairobi calendar day.
 * Midnight to midnight, whether or not a shift is open.
 */

import { getEatBusinessDate } from "@/lib/catha-shift-time"

const NAIROBI_OFFSET_MS = 3 * 60 * 60 * 1000

export type LinkablePaymentDay = {
  start: Date
  end: Date
  dateLabel: string
}

export function linkablePaymentDay(now: Date = new Date()): LinkablePaymentDay {
  const dateLabel = getEatBusinessDate(now)
  const [year, month, day] = dateLabel.split("-").map(Number)
  const startMs = Date.UTC(year, month - 1, day) - NAIROBI_OFFSET_MS
  return {
    start: new Date(startMs),
    end: new Date(startMs + 24 * 60 * 60 * 1000),
    dateLabel,
  }
}

export type LinkablePaymentSortInput = {
  amount?: number | string | null
  allocatedTotal?: number | string | null
  linkedOrderIds?: string[] | null
  linkedOrderId?: string | null
}

export function isUnlinkedPayment(tx: LinkablePaymentSortInput): boolean {
  const allocated = Number(tx.allocatedTotal ?? 0)
  if (Number.isFinite(allocated) && allocated > 0.005) return false
  const ids = Array.isArray(tx.linkedOrderIds) ? tx.linkedOrderIds.filter((id) => String(id).trim()) : []
  if (ids.length > 0) return false
  if (tx.linkedOrderId != null && String(tx.linkedOrderId).trim()) return false
  return true
}

export function partitionLinkablePayments<T extends LinkablePaymentSortInput>(
  txs: T[],
  exactAmount: number | null
): { exactUnlinked: T[]; others: T[] } {
  const exactUnlinked: T[] = []
  const others: T[] = []
  const hasExact = exactAmount != null && Number.isFinite(exactAmount)
  for (const tx of txs) {
    const amount = Number(tx.amount)
    const matches =
      hasExact && Number.isFinite(amount) && Math.abs(amount - (exactAmount as number)) <= 0.005
    if (matches && isUnlinkedPayment(tx)) exactUnlinked.push(tx)
    else others.push(tx)
  }
  return { exactUnlinked, others }
}
