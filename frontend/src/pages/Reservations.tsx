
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

async function getApiError(response: Response): Promise<string> {
  try {
    const data = await response.json()

    if (typeof data.detail === 'string') {
      return data.detail
    }
  } catch {
    // The backend may return a non-JSON response.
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
  const [checkIn, setCheckIn] = useState('')
  const [checkOut, setCheckOut] = useState('')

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

  function resetForm() {
    setEditingId(null)
    setApartmentId('')
    setGuestName('')
    setCheckIn('')
    setCheckOut('')
  }

  function editReservation(reservation: Reservation) {
    if (reservation.status !== 'Confirmed') return

    setEditingId(reservation.id)
    setApartmentId(String(reservation.apartmentId))
    setGuestName(reservation.guestName)
    setCheckIn(reservation.checkIn)
    setCheckOut(reservation.checkOut)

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
      setError('Please complete all fields.')
      return
    }

    if (nights <= 0) {
      setError('Check-out must be after check-in.')
      return
    }

    // The current reservation must not conflict with itself.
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
          checkIn,
          checkOut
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
        {
          method: 'PATCH'
        }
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

  return (
    <div className="reservations-page">
      <h1>Reservation Management</h1>

      <p>
        Create, edit and manage reservations stored in PostgreSQL.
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

          {selectedApartment && (
            <div className="stat-card">
              <p>
                Nightly Price:{' '}
                {selectedApartment.price.toLocaleString('tr-TR')} ₺
              </p>

              <p>Total Nights: {nights}</p>

              <strong>
                Total Price: {totalPrice.toLocaleString('tr-TR')} ₺
              </strong>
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
              style={{
                padding: '10px 16px',
                border: '1px solid #cbd5e1',
                borderRadius: '8px',
                background: '#f1f5f9',
                cursor: 'pointer'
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
                <th>Apartment</th>
                <th>Check-in</th>
                <th>Check-out</th>
                <th>Nights</th>
                <th>Total Price</th>
                <th>Status</th>
                <th>Actions</th>
              </tr>
            </thead>

            <tbody>
              {reservations.map((reservation) => (
                <tr key={reservation.id}>
                  <td>{reservation.guestName}</td>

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

                  <td>
                    {reservation.totalPrice.toLocaleString(
                      'tr-TR'
                    )} ₺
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
