import { NextResponse } from 'next/server'
import { requireShiftSessionUser } from '@/lib/catha-shift-service'
import { getDatabase } from '@/lib/mongodb'
import { listStaffSmsLogs } from '@/lib/catha-staff-sms-log'

const KINDS = new Set([
  'online_order',
  'menu_order',
  'shift',
  'shift_user',
  'security',
  'manual_mpesa_approval',
])

export async function GET(request: Request) {
  const auth = await requireShiftSessionUser()
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status })
  if (!['ADMIN', 'SUPER_ADMIN'].includes(auth.role)) {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
  }

  const url = new URL(request.url)
  const limit = Math.max(1, Math.min(300, Number(url.searchParams.get('limit') || 200)))
  const kind = String(url.searchParams.get('kind') || 'all')
  const db = await getDatabase('infusion_jaba')
  const rows = await listStaffSmsLogs(db, limit)
  const filtered = rows.filter((row) => {
    if (kind !== 'all' && String(row.kind) !== kind) return false
    return KINDS.has(String(row.kind))
  })

  return NextResponse.json({
    ok: true,
    rows: filtered.map((row) => ({
      id: row._id?.toString(),
      kind: row.kind,
      phones: Array.isArray(row.phones) ? row.phones : [],
      message: String(row.message || ''),
      status: row.status === 'failed' ? 'failed' : 'sent',
      error: row.error || null,
      orderId: row.orderId || null,
      createdAt: row.createdAt,
    })),
  })
}
