import { describe, expect, it } from "vitest"
import {
  linkablePaymentDay,
  partitionLinkablePayments,
} from "@/lib/catha-linkable-payment-window"

describe("linkablePaymentDay", () => {
  it("covers the Nairobi calendar day from midnight to the next midnight", () => {
    const day = linkablePaymentDay(new Date("2026-12-09T10:00:00.000Z"))
    expect(day.dateLabel).toBe("2026-12-09")
    expect(day.start.toISOString()).toBe("2026-12-08T21:00:00.000Z")
    expect(day.end.toISOString()).toBe("2026-12-09T21:00:00.000Z")
  })

  it("keeps a payment made after a shift close inside the same day", () => {
    const day = linkablePaymentDay(new Date("2026-12-09T15:00:00.000Z"))
    const paidAt = new Date("2026-12-09T08:00:00.000Z")
    expect(paidAt >= day.start && paidAt < day.end).toBe(true)
  })
})

describe("partitionLinkablePayments", () => {
  it("puts unused exact-amount payments ahead of the rest of the day", () => {
    const rows = [
      { id: "newer-other", amount: 2000, allocatedTotal: 0, linkedOrderIds: [] },
      { id: "exact-open", amount: 150, allocatedTotal: 0, linkedOrderIds: [] },
      { id: "exact-used", amount: 150, allocatedTotal: 150, linkedOrderIds: ["P1"] },
      { id: "exact-partial", amount: 150, allocatedTotal: 50, linkedOrderIds: ["P2"] },
      { id: "older-other", amount: 500, allocatedTotal: 0, linkedOrderIds: [], linkedOrderId: "" },
    ]
    const { exactUnlinked, others } = partitionLinkablePayments(rows, 150)
    expect(exactUnlinked.map((row) => row.id)).toEqual(["exact-open"])
    expect(others.map((row) => row.id)).toEqual(["newer-other", "exact-used", "exact-partial", "older-other"])
  })

  it("leaves order unchanged when no exact amount is supplied", () => {
    const rows = [
      { id: "a", amount: 150, allocatedTotal: 0, linkedOrderIds: [] },
      { id: "b", amount: 80, allocatedTotal: 0, linkedOrderIds: [] },
    ]
    const { exactUnlinked, others } = partitionLinkablePayments(rows, null)
    expect(exactUnlinked).toEqual([])
    expect(others.map((row) => row.id)).toEqual(["a", "b"])
  })
})
