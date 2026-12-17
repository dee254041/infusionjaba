'use client'

import { useEffect, useState } from 'react'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'

type StaffSmsRow = {
  id: string
  kind: string
  phones: string[]
  message: string
  status: 'sent' | 'failed'
  error: string | null
  orderId: string | null
  createdAt: string
}

const KIND_LABEL: Record<string, string> = {
  online_order: 'Online order',
  menu_order: 'Menu order',
  shift: 'Shift alert',
  shift_user: 'Staff shift',
  security: 'Security alert',
  manual_mpesa_approval: 'M-Pesa approval',
}

const FILTERS = ['all', ...Object.keys(KIND_LABEL)]

export default function StaffSmsLogsPage() {
  const [rows, setRows] = useState<StaffSmsRow[]>([])
  const [loading, setLoading] = useState(true)
  const [kind, setKind] = useState('all')
  const [error, setError] = useState('')

  useEffect(() => {
    let mounted = true
    setLoading(true)
    setError('')
    fetch(`/api/catha/staff-sms-logs?kind=${encodeURIComponent(kind)}&limit=200`, { cache: 'no-store' })
      .then(async (res) => {
        const data = await res.json().catch(() => ({}))
        if (!res.ok) throw new Error(data?.error || 'Could not load SMS logs')
        if (!mounted) return
        setRows(Array.isArray(data?.rows) ? data.rows : [])
      })
      .catch((err: Error) => {
        if (mounted) setError(err.message || 'Could not load SMS logs')
      })
      .finally(() => {
        if (mounted) setLoading(false)
      })
    return () => {
      mounted = false
    }
  }, [kind])

  return (
    <div className="p-4 sm:p-6">
      <Card>
        <CardHeader>
          <CardTitle>Staff SMS logs</CardTitle>
          <p className="text-sm text-muted-foreground">
            Messages sent to the shop numbers. Customer receipt texts are not listed here.
          </p>
        </CardHeader>
        <CardContent>
          <div className="mb-4 flex flex-wrap gap-2">
            {FILTERS.map((item) => (
              <Button
                key={item}
                size="sm"
                variant={kind === item ? 'default' : 'outline'}
                onClick={() => setKind(item)}
              >
                {item === 'all' ? 'All' : KIND_LABEL[item]}
              </Button>
            ))}
          </div>
          {loading ? <p className="text-sm text-muted-foreground">Loading...</p> : null}
          {error ? <p className="text-sm text-red-600">{error}</p> : null}
          {!loading && !error && rows.length === 0 ? (
            <p className="text-sm text-muted-foreground">No staff SMS yet.</p>
          ) : null}
          <div className="space-y-2">
            {rows.map((row) => (
              <div key={row.id} className="rounded-md border p-3">
                <div className="flex flex-wrap items-center gap-2">
                  <Badge variant={row.status === 'sent' ? 'outline' : 'destructive'}>{row.status}</Badge>
                  <span className="text-xs font-medium">{KIND_LABEL[row.kind] || row.kind}</span>
                  {row.orderId ? <span className="text-xs text-muted-foreground">{row.orderId}</span> : null}
                </div>
                <p className="mt-1 text-sm">{row.phones.join(', ') || 'No number'}</p>
                <p className="mt-1 whitespace-pre-wrap text-xs text-muted-foreground">{row.message}</p>
                {row.error ? <p className="mt-1 text-xs text-red-600">{row.error}</p> : null}
                <p className="mt-1 text-xs text-muted-foreground">
                  {row.createdAt ? new Date(row.createdAt).toLocaleString('en-KE', { timeZone: 'Africa/Nairobi' }) : ''}
                </p>
              </div>
            ))}
          </div>
        </CardContent>
      </Card>
    </div>
  )
}
