

import { useEffect, useState } from 'react'
import type { FormEvent } from 'react'
import { apiFetch } from '../lib/api'

type Payment = {
  id: string
  reservationId: string
  amount: number
  paidAt: string | null
  method: string
  note: string | null
  isLegacy: boolean
}

type PaymentCreated = {
  payment: Payment
  amountPaid: number
  remainingBalance: number
  paymentStatus: 'Unpaid' | 'Partial' | 'Paid'
}

type Props = {
  reservationId: string
  guestName: string
  totalPrice: number
  amountPaid: number
  remainingBalance: number
  status: 'Confirmed' | 'Cancelled'
  onPaymentAdded: (
    result: PaymentCreated
  ) => void
}

const methods = [
  'Cash',
  'Bank Transfer',
  'Credit Card',
  'Other'
] as const

type PaymentMethod = typeof methods[number]

function formatMoney(value: number) {
  return `${value.toLocaleString('tr-TR', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2
  })} ₺`
}

function getToday() {
  const now = new Date()

  return [
    now.getFullYear(),
    String(now.getMonth() + 1).padStart(2, '0'),
    String(now.getDate()).padStart(2, '0')
  ].join('-')
}

async function getError(response: Response) {
  try {
    const data = await response.json()

    if (typeof data.detail === 'string') {
      return data.detail
    }
  } catch {
    // Response may not be JSON.
  }

  return `Request failed: ${response.status}`
}

export default function PaymentHistory({
  reservationId,
  guestName,
  totalPrice,
  amountPaid,
  remainingBalance,
  status,
  onPaymentAdded
}: Props) {
  const [payments, setPayments] = useState<Payment[]>([])
  const [amount, setAmount] = useState('')
  const [paidAt, setPaidAt] = useState(getToday())
  const [method, setMethod] = useState<PaymentMethod>('Cash')
  const [note, setNote] = useState('')

  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [message, setMessage] = useState('')

  useEffect(() => {
    const controller = new AbortController()

    async function loadPayments() {
      try {
        setLoading(true)
        setError('')

        const response = await apiFetch(
          `/api/reservations/${reservationId}/payments`,
          { signal: controller.signal }
        )

        if (!response.ok) {
          throw new Error(await getError(response))
        }

        const data: Payment[] = await response.json()

        if (!controller.signal.aborted) {
          setPayments(data)
        }
      } catch (err) {
        if (!controller.signal.aborted) {
          setError(
            err instanceof Error
              ? err.message
              : 'Could not load payments.'
          )
        }
      } finally {
        if (!controller.signal.aborted) {
          setLoading(false)
        }
      }
    }

    void loadPayments()

    return () => controller.abort()
  }, [reservationId])

  async function savePayment(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()

    if (saving || loading) return

    setError('')
    setMessage('')

    const paymentAmount = Number(amount)

    if (
      !/^\d+(\.\d{1,2})?$/.test(amount.trim()) ||
      !Number.isFinite(paymentAmount) ||
      paymentAmount <= 0 ||
      paymentAmount > remainingBalance
    ) {
      setError(
        'Payment must be greater than zero and cannot exceed the remaining balance.'
      )
      return
    }

    if (!paidAt) {
      setError('Please select a payment date.')
      return
    }

    try {
      setSaving(true)

      const response = await apiFetch(
        `/api/reservations/${reservationId}/payments`,
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json'
          },
          body: JSON.stringify({
            amount: paymentAmount,
            paidAt,
            method,
            note: note.trim() || null
          })
        }
      )

      if (!response.ok) {
        throw new Error(await getError(response))
      }

      const result: PaymentCreated = await response.json()

      setPayments((current) => [
        ...current,
        result.payment
      ])

      onPaymentAdded(result)

      setAmount('')
      setNote('')

      setMessage('Payment recorded successfully!')
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Could not record payment.'
      )
    } finally {
      setSaving(false)
    }
  }

  return (
    <section className="reservation-section">
      <h2>Payment History — {guestName}</h2>

      <div
        style={{
          display: 'flex',
          flexWrap: 'wrap',
          gap: '24px',
          marginBottom: '24px'
        }}
      >
        <div className="stat-card">
          <p>Total Booking Value</p>
          <h3>{formatMoney(totalPrice)}</h3>
        </div>

        <div className="stat-card">
          <p>Recorded Payments</p>
          <h3>{formatMoney(amountPaid)}</h3>
        </div>

        <div className="stat-card">
          <p>Outstanding Balance</p>
          <h3>{formatMoney(remainingBalance)}</h3>
        </div>
      </div>

      {loading && <p>Loading payment history...</p>}

      {error && (
        <p role="alert" style={{ color: '#dc2626' }}>
          {error}
        </p>
      )}

      {message && (
        <p role="status" style={{ color: '#15803d' }}>
          {message}
        </p>
      )}

      <div className="table-wrapper">
        <table className="reservation-table">
          <thead>
            <tr>
              <th>Payment Date</th>
              <th>Amount</th>
              <th>Method</th>
              <th>Note</th>
            </tr>
          </thead>

          <tbody>
            {payments.map((payment) => (
              <tr key={payment.id}>
                <td>
                  {payment.isLegacy
                    ? 'Date unknown (previous balance)'
                    : payment.paidAt ?? '—'}
                </td>

                <td>{formatMoney(payment.amount)}</td>
                <td>{payment.method}</td>
                <td>{payment.note || '—'}</td>
              </tr>
            ))}
          </tbody>
        </table>

        {!loading && !error && payments.length === 0 && (
          <p>No payments recorded yet.</p>
        )}
      </div>

      {status === 'Confirmed' && remainingBalance > 0 && (
        <div className="apartment-form-section">
          <h3>Add New Payment</h3>

          <p>
            Remaining amount: {formatMoney(remainingBalance)}
          </p>

          <form
            className="apartment-form"
            onSubmit={savePayment}
          >
            <label>
              Payment Amount (TRY)
              <input
                type="number"
                min="0.01"
                max={remainingBalance}
                step="0.01"
                value={amount}
                onChange={(event) =>
                  setAmount(event.target.value)
                }
                disabled={saving || loading || !!error}
                required
              />
            </label>

            <label>
              Payment Date
              <input
                type="date"
                value={paidAt}
                onChange={(event) =>
                  setPaidAt(event.target.value)
                }
                disabled={saving || loading || !!error}
                required
              />
            </label>

            <label>
              Payment Method
              <select
                value={method}
                onChange={(event) =>
                  setMethod(event.target.value as PaymentMethod)
                }
                disabled={saving || loading || !!error}
              >
                {methods.map((item) => (
                  <option key={item} value={item}>
                    {item}
                  </option>
                ))}
              </select>
            </label>

            <input
              type="text"
              placeholder="Payment note (optional)"
              maxLength={2000}
              value={note}
              onChange={(event) =>
                setNote(event.target.value)
              }
              disabled={saving || loading || !!error}
            />

            <button
              type="submit"
              disabled={saving || loading || !!error}
            >
              {saving ? 'Saving...' : 'Record Payment'}
            </button>
          </form>
        </div>
      )}

      {status === 'Cancelled' && (
        <p>
          Cancelled reservations cannot receive new payments.
        </p>
      )}
    </section>
  )
}
