
import { useEffect, useState } from 'react'
import type { FormEvent } from 'react'

import { apiFetch } from '../lib/api'

type Apartment = {
  id: number
  name: string
  location: string
  price: number
  capacity: number
}

type Reservation = {
  id: string
  apartmentId: number
  guestName: string
  checkIn: string
  checkOut: string
  status: 'Confirmed' | 'Cancelled'
  nightlyPrice: number
  totalPrice: number
  guestPhone: string | null
  guestEmail: string | null
  amountPaid: number
  remainingBalance: number
  paymentStatus: 'Unpaid' | 'Partial' | 'Paid'
}

function getNights(checkIn: string, checkOut: string) {
  if (!checkIn || !checkOut) return 0

  const start = Date.parse(`${checkIn}T00:00:00Z`)
  const end = Date.parse(`${checkOut}T00:00:00Z`)

  if (!Number.isFinite(start) || !Number.isFinite(end)) {
    return 0
  }

  return Math.round((end - start) / 86400000)
}

function formatMoney(value: number) {
  return `${value.toLocaleString('tr-TR', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2
  })} ₺`
}

async function getApiError(response: Response): Promise<string> {
  try {
    const data = await response.json()

    if (typeof data.detail === 'string') {
      return data.detail
    }
  } catch {
    // The response may not be JSON.
  }

  return `Request failed (${response.status})`
}

function Reservations() {
  const [apartments, setApartments] = useState<Apartment[]>([])
  const [reservations, setReservations] = useState<Reservation[]>([])

  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [cancellingId, setCancellingId] = useState<string | null>(null)

  const [editingId, setEditingId] = useState<string | null>(null)

  const [apartmentId, setApartmentId] = useState('')
  const [guestName, setGuestName] = useState('')
  const [guestPhone, setGuestPhone] = useState('')
  const [guestEmail, setGuestEmail] = useState('')
  const [checkIn, setCheckIn] = useState('')
  const [checkOut, setCheckOut] = useState('')
  const [amountPaid, setAmountPaid] = useState('0')

  const [message, setMessage] = useState('')
  const [error, setError] = useState('')

  useEffect(() => {
    const controller = new AbortController()

    async function loadData() {
      try {
        setLoading(true)
        setError('')

        const [apartmentsResponse, reservationsResponse] =
          await Promise.all([
            apiFetch('/api/apartments', {
              signal: controller.signal
            }),
            apiFetch('/api/reservations', {
              signal: controller.signal
            })
          ])

        if (!apartmentsResponse.ok) {
          throw new Error(await getApiError(apartmentsResponse))
        }

        if (!reservationsResponse.ok) {
          throw new Error(await getApiError(reservationsResponse))
        }

        const apartmentData: Apartment[] =
          await apartmentsResponse.json()

        const reservationData: Reservation[] =
          await reservationsResponse.json()

        if (controller.signal.aborted) return

        setApartments(apartmentData)
        setReservations(reservationData)
      } catch (err) {
        if (controller.signal.aborted) return

        setError(
          err instanceof Error
            ? `Could not load reservations: ${err.message}`
            : 'Could not connect to the backend.'
        )
      } finally {
        if (!controller.signal.aborted) {
          setLoading(false)
        }
      }
    }

    void loadData()

    return () => controller.abort()
  }, [])

  const selectedApartment = apartments.find(
    (apartment) => apartment.id === Number(apartmentId)
  )

  const nights = Math.max(0, getNights(checkIn, checkOut))
  const totalPrice = nights * (selectedApartment?.price ?? 0)
  const paidValue = Number(amountPaid)

  const validPaidValue =
    amountPaid.trim() !== '' &&
    Number.isFinite(paidValue) &&
    paidValue >= 0

  const remainingBalance = Math.max(
    0,
    totalPrice - (validPaidValue ? paidValue : 0)
  )

  function resetForm() {
    setEditingId(null)
    setApartmentId('')
    setGuestName('')
    setGuestPhone('')
    setGuestEmail('')
    setCheckIn('')
    setCheckOut('')
    setAmountPaid('0')
  }

  function editReservation(reservation: Reservation) {
    if (reservation.status !== 'Confirmed') return

    setEditingId(reservation.id)
    setApartmentId(String(reservation.apartmentId))
    setGuestName(reservation.guestName)
    setGuestPhone(reservation.guestPhone ?? '')
    setGuestEmail(reservation.guestEmail ?? '')
    setCheckIn(reservation.checkIn)
    setCheckOut(reservation.checkOut)
    setAmountPaid(String(reservation.amountPaid ?? 0))

    setError('')
    setMessage('')

    window.scrollTo({
      top: 0,
      behavior: 'smooth'
    })
  }

  async function saveReservation(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()

    if (saving || loading || cancellingId !== null) return

    setError('')
    setMessage('')

    if (!selectedApartment) {
      setError('Please select an apartment.')
      return
    }

    if (!guestName.trim() || !checkIn || !checkOut) {
      setError('Please complete all required fields.')
      return
    }

    if (nights <= 0) {
      setError('Check-out must be after check-in.')
      return
    }

    if (
      !validPaidValue ||
      paidValue > totalPrice ||
      !/^\d+(\.\d{1,2})?$/.test(amountPaid.trim())
    ) {
      setError(
        'Amount paid must be between zero and the total price, with at most two decimal places.'
      )
      return
    }

    const hasConflict = reservations.some(
      (reservation) =>
        reservation.id !== editingId &&
        reservation.status === 'Confirmed' &&
        reservation.apartmentId === selectedApartment.id &&
        checkIn < reservation.checkOut &&
        checkOut > reservation.checkIn
    )

    if (hasConflict) {
      setError(
        'This apartment is already reserved for these dates.'
      )
      return
    }

    const isEditing = editingId !== null

    const endpoint = isEditing
      ? `/api/reservations/${editingId}`
      : '/api/reservations'

    try {
      setSaving(true)

      const response = await apiFetch(endpoint, {
        method: isEditing ? 'PUT' : 'POST',
        headers: {
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({
          apartmentId: selectedApartment.id,
          guestName: guestName.trim(),
          guestPhone: guestPhone.trim() || null,
          guestEmail: guestEmail.trim() || null,
          checkIn,
          checkOut,
          amountPaid: paidValue
        })
      })

      if (!response.ok) {
        throw new Error(await getApiError(response))
      }

      const savedReservation: Reservation =
        await response.json()

      if (isEditing) {
        setReservations((current) =>
          current.map((reservation) =>
            reservation.id === savedReservation.id
              ? savedReservation
              : reservation
          )
        )

        setMessage('Reservation updated successfully!')
      } else {
        setReservations((current) => [
          savedReservation,
          ...current
        ])

        setMessage('Reservation created successfully!')
      }

      resetForm()
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Could not save reservation.'
      )
    } finally {
      setSaving(false)
    }
  }

  async function cancelReservation(id: string) {
    if (cancellingId !== null || saving) return

    if (!window.confirm('Cancel this reservation?')) {
      return
    }

    setError('')
    setMessage('')

    try {
      setCancellingId(id)

      const response = await apiFetch(
        `/api/reservations/${id}/cancel`,
        { method: 'PATCH' }
      )

      if (!response.ok) {
        throw new Error(await getApiError(response))
      }

      const updatedReservation: Reservation =
        await response.json()

      setReservations((current) =>
        current.map((reservation) =>
          reservation.id === updatedReservation.id
            ? updatedReservation
            : reservation
        )
      )

      if (editingId === id) {
        resetForm()
      }

      setMessage('Reservation cancelled successfully!')
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Could not cancel reservation.'
      )
    } finally {
      setCancellingId(null)
    }
  }

  function getApartmentName(id: number) {
    return (
      apartments.find((item) => item.id === id)?.name ??
      'Deleted Apartment'
    )
  }

  function paymentColor(status: Reservation['paymentStatus']) {
    if (status === 'Paid') return '#15803d'
    if (status === 'Partial') return '#b45309'
    return '#dc2626'
  }

  return (
    <div className="reservations-page">
      <h1>Reservation Management</h1>

      <p>
        Manage reservations, guest contacts and payment tracking
        with PostgreSQL.
      </p>

      <section className="apartment-form-section">
        <h2>
          {editingId !== null
            ? 'Edit Reservation'
            : 'New Reservation'}
        </h2>

        <form
          className="apartment-form"
          onSubmit={saveReservation}
        >
          <select
            value={apartmentId}
            aria-label="Select apartment"
            onChange={(event) =>
              setApartmentId(event.target.value)
            }
            disabled={loading || saving}
            required
          >
            <option value="">Select Apartment</option>

            {apartments.map((apartment) => (
              <option
                key={apartment.id}
                value={apartment.id}
              >
                {apartment.name}
              </option>
            ))}
          </select>

          <input
            type="text"
            placeholder="Guest Full Name"
            aria-label="Guest Full Name"
            value={guestName}
            maxLength={150}
            onChange={(event) =>
              setGuestName(event.target.value)
            }
            disabled={saving}
            required
          />

          <input
            type="tel"
            placeholder="Guest Phone (optional)"
            aria-label="Guest Phone"
            value={guestPhone}
            maxLength={30}
            onChange={(event) =>
              setGuestPhone(event.target.value)
            }
            disabled={saving}
          />

          <input
            type="email"
            placeholder="Guest Email (optional)"
            aria-label="Guest Email"
            value={guestEmail}
            maxLength={254}
            onChange={(event) =>
              setGuestEmail(event.target.value)
            }
            disabled={saving}
          />

          <label>
            Check-in Date
            <input
              type="date"
              value={checkIn}
              onChange={(event) =>
                setCheckIn(event.target.value)
              }
              disabled={saving}
              required
            />
          </label>

          <label>
            Check-out Date
            <input
              type="date"
              value={checkOut}
              min={checkIn || undefined}
              onChange={(event) =>
                setCheckOut(event.target.value)
              }
              disabled={saving}
              required
            />
          </label>

          <label>
            Amount Paid (TRY)
            <input
              type="number"
              value={amountPaid}
              min="0"
              max={totalPrice}
              step="0.01"
              onChange={(event) =>
                setAmountPaid(event.target.value)
              }
              disabled={saving}
              required
            />
          </label>

          {selectedApartment && (
            <div className="stat-card">
              <p>
                Nightly Price: {formatMoney(selectedApartment.price)}
              </p>
              <p>Total Nights: {nights}</p>
              <p>
                Total Price: <strong>{formatMoney(totalPrice)}</strong>
              </p>
              <p>
                Amount Paid:{' '}
                <strong>
                  {formatMoney(validPaidValue ? paidValue : 0)}
                </strong>
              </p>
              <p>
                Remaining Balance:{' '}
                <strong>{formatMoney(remainingBalance)}</strong>
              </p>
            </div>
          )}

          <button
            type="submit"
            disabled={
              loading ||
              saving ||
              cancellingId !== null ||
              apartments.length === 0
            }
          >
            {saving
              ? 'Saving...'
              : editingId !== null
                ? 'Save Changes'
                : 'Create Reservation'}
          </button>

          {editingId !== null && (
            <button
              type="button"
              disabled={saving}
              onClick={() => {
                resetForm()
                setError('')
                setMessage('')
              }}
            >
              Cancel Editing
            </button>
          )}
        </form>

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
      </section>

      <section className="reservation-section">
        <div className="section-heading">
          <h2>All Reservations ({reservations.length})</h2>
        </div>

        {loading && (
          <p role="status">Loading reservations...</p>
        )}

        <div className="table-wrapper">
          <table className="reservation-table">
            <thead>
              <tr>
                <th>Guest</th>
                <th>Contact</th>
                <th>Apartment</th>
                <th>Check-in</th>
                <th>Check-out</th>
                <th>Nights</th>
                <th>Total</th>
                <th>Paid</th>
                <th>Balance</th>
                <th>Payment Status</th>
                <th>Reservation</th>
                <th>Actions</th>
              </tr>
            </thead>

            <tbody>
              {reservations.map((reservation) => (
                <tr key={reservation.id}>
                  <td>{reservation.guestName}</td>

                  <td>
                    <div style={{ minWidth: '140px' }}>
                      <div>{reservation.guestPhone || '—'}</div>
                      <div
                        style={{
                          fontSize: '12px',
                          color: '#64748b',
                          overflowWrap: 'anywhere'
                        }}
                      >
                        {reservation.guestEmail || '—'}
                      </div>
                    </div>
                  </td>

                  <td>
                    {getApartmentName(reservation.apartmentId)}
                  </td>

                  <td>{reservation.checkIn}</td>
                  <td>{reservation.checkOut}</td>

                  <td>
                    {getNights(
                      reservation.checkIn,
                      reservation.checkOut
                    )}
                  </td>

                  <td>{formatMoney(reservation.totalPrice)}</td>
                  <td>
                    {formatMoney(reservation.amountPaid ?? 0)}
                  </td>
                  <td>
                    {formatMoney(
                      reservation.remainingBalance ??
                      Math.max(
                        0,
                        reservation.totalPrice -
                          (reservation.amountPaid ?? 0)
                      )
                    )}
                  </td>

                  <td>
                    <strong
                      style={{
                        color: paymentColor(
                          reservation.paymentStatus ?? 'Unpaid'
                        )
                      }}
                    >
                      {reservation.paymentStatus ?? 'Unpaid'}
                    </strong>
                  </td>

                  <td>
                    <span
                      className={`status-badge ${
                        reservation.status.toLowerCase()
                      }`}
                    >
                      {reservation.status}
                    </span>
                  </td>

                  <td>
                    {reservation.status === 'Confirmed' && (
                      <div
                        style={{
                          display: 'flex',
                          gap: '8px',
                          flexWrap: 'wrap'
                        }}
                      >
                        <button
                          type="button"
                          disabled={saving || cancellingId !== null}
                          onClick={() =>
                            editReservation(reservation)
                          }
                          style={{
                            padding: '8px 12px',
                            border: 'none',
                            borderRadius: '8px',
                            background: '#2563eb',
                            color: 'white',
                            cursor: 'pointer'
                          }}
                        >
                          Edit
                        </button>

                        <button
                          type="button"
                          className="delete-button"
                          disabled={saving || cancellingId !== null}
                          onClick={() =>
                            void cancelReservation(reservation.id)
                          }
                        >
                          {cancellingId === reservation.id
                            ? 'Cancelling...'
                            : 'Cancel'}
                        </button>
                      </div>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>

          {!loading &&
            reservations.length === 0 &&
            !error && (
              <p>No reservations yet.</p>
            )}
        </div>
      </section>
    </div>
  )
}

export default Reservations
