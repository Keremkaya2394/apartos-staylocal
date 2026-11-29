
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
  return Math.round(
    (Date.parse(checkOut) - Date.parse(checkIn)) / 86400000
  )
}

async function getApiError(response: Response) {
  try {
    const data = await response.json()

    if (typeof data.detail === 'string') {
      return data.detail
    }
  } catch {
    // The response might not contain JSON.
  }

  return `Request failed (${response.status})`
}

function Reservations() {
  const [apartments, setApartments] = useState<Apartment[]>([])
  const [reservations, setReservations] = useState<Reservation[]>([])

  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [cancellingId, setCancellingId] = useState<string | null>(null)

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
          throw new Error(
            await getApiError(apartmentsResponse)
          )
        }

        if (!reservationsResponse.ok) {
          throw new Error(
            await getApiError(reservationsResponse)
          )
        }

        const apartmentData: Apartment[] =
          await apartmentsResponse.json()

        const reservationData: Reservation[] =
          await reservationsResponse.json()

        if (!controller.signal.aborted) {
          setApartments(apartmentData)
          setReservations(reservationData)
        }
      } catch (err) {
        if (!controller.signal.aborted) {
          setError(
            err instanceof Error
              ? `Could not load data: ${err.message}`
              : 'Could not connect to the backend.'
          )
        }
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

  const nights =
    checkIn && checkOut
      ? Math.max(0, getNights(checkIn, checkOut))
      : 0

  const totalPrice =
    nights * (selectedApartment?.price ?? 0)

  async function addReservation(
    event: FormEvent<HTMLFormElement>
  ) {
    event.preventDefault()

    if (saving || loading) return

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

    if (!Number.isFinite(nights) || nights <= 0) {
      setError('Check-out must be after check-in.')
      return
    }

    const hasConflict = reservations.some(
      (reservation) =>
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

    try {
      setSaving(true)

      const response = await apiFetch(
        '/api/reservations',
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json'
          },
          body: JSON.stringify({
            apartmentId: selectedApartment.id,
            guestName: guestName.trim(),
            checkIn,
            checkOut
          })
        }
      )

      if (!response.ok) {
        throw new Error(
          await getApiError(response)
        )
      }

      const newReservation: Reservation =
        await response.json()

      setReservations((current) => [
        newReservation,
        ...current
      ])

      setApartmentId('')
      setGuestName('')
      setCheckIn('')
      setCheckOut('')

      setMessage(
        'Reservation created successfully!'
      )
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Could not create reservation.'
      )
    } finally {
      setSaving(false)
    }
  }

  async function cancelReservation(id: string) {
    if (cancellingId !== null) return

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
        throw new Error(
          await getApiError(response)
        )
      }

      const updatedReservation: Reservation =
        await response.json()

      setReservations((current) =>
        current.map((reservation) =>
          reservation.id === id
            ? updatedReservation
            : reservation
        )
      )

      setMessage(
        'Reservation cancelled successfully!'
      )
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
        Create and manage reservations stored in PostgreSQL.
      </p>

      <section className="apartment-form-section">
        <h2>New Reservation</h2>

        <form
          className="apartment-form"
          onSubmit={addReservation}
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
                {selectedApartment.price.toLocaleString(
                  'tr-TR'
                )} ₺
              </p>

              <p>Total Nights: {nights}</p>

              <strong>
                {totalPrice.toLocaleString('tr-TR')} ₺
              </strong>
            </div>
          )}

          <button
            type="submit"
            disabled={
              loading ||
              saving ||
              apartments.length === 0
            }
          >
            {saving
              ? 'Saving Reservation...'
              : 'Create Reservation'}
          </button>
        </form>

        {error && (
          <p
            role="alert"
            style={{ color: '#dc2626' }}
          >
            {error}
          </p>
        )}

        {message && (
          <p
            role="status"
            style={{ color: '#15803d' }}
          >
            {message}
          </p>
        )}
      </section>

      <section className="reservation-section">
        <div className="section-heading">
          <h2>
            All Reservations ({reservations.length})
          </h2>
        </div>

        {loading && (
          <p role="status">
            Loading reservations...
          </p>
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
                <th>Action</th>
              </tr>
            </thead>

            <tbody>
              {reservations.map((reservation) => (
                <tr key={reservation.id}>
                  <td>{reservation.guestName}</td>

                  <td>
                    {getApartmentName(
                      reservation.apartmentId
                    )}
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
                      <button
                        type="button"
                        className="delete-button"
                        disabled={cancellingId !== null}
                        onClick={() =>
                          void cancelReservation(
                            reservation.id
                          )
                        }
                      >
                        {cancellingId === reservation.id
                          ? 'Cancelling...'
                          : 'Cancel'}
                      </button>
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


