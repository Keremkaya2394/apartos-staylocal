
import { useEffect, useState } from 'react'
import StatCard from '../components/StatCard'
import { apiFetch } from '../lib/api'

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

type Guest = {
  key: string
  name: string
  reservations: Reservation[]
}

function normalizeGuestName(name: string) {
  return name
    .trim()
    .replace(/\s+/g, ' ')
    .toLocaleLowerCase('tr-TR')
}

function formatMoney(value: number) {
  return `${value.toLocaleString('tr-TR', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2
  })} ₺`
}

function Guests() {
  const [reservations, setReservations] = useState<Reservation[]>([])
  const [search, setSearch] = useState('')
  const [selectedGuest, setSelectedGuest] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  useEffect(() => {
    const controller = new AbortController()

    async function loadGuests() {
      try {
        setLoading(true)
        setError('')

        const response = await apiFetch('/api/reservations', {
          signal: controller.signal
        })

        if (!response.ok) {
          throw new Error(
            `Reservations API returned ${response.status}`
          )
        }

        const data: Reservation[] = await response.json()

        if (!controller.signal.aborted) {
          setReservations(data)
        }
      } catch (err) {
        if (!controller.signal.aborted) {
          console.error('Guests API error:', err)

          setError(
            err instanceof Error
              ? `Could not load guests: ${err.message}`
              : 'Could not load guests from PostgreSQL.'
          )
        }
      } finally {
        if (!controller.signal.aborted) {
          setLoading(false)
        }
      }
    }

    void loadGuests()

    return () => controller.abort()
  }, [])

  // Names are used to group reservations until a
  // dedicated guest ID is implemented.
  const guestMap = new Map<string, Guest>()

  reservations.forEach((reservation) => {
    const key = normalizeGuestName(reservation.guestName)
    if (!key) return

    const existingGuest = guestMap.get(key)

    if (existingGuest) {
      existingGuest.reservations.push(reservation)
    } else {
      guestMap.set(key, {
        key,
        name: reservation.guestName.trim(),
        reservations: [reservation]
      })
    }
  })

  const guests = Array.from(guestMap.values()).sort(
    (a, b) => a.name.localeCompare(b.name, 'tr-TR')
  )

  const filteredGuests = guests.filter((guest) => {
    const searchable = [
      guest.name,
      ...guest.reservations.flatMap((reservation) => [
        reservation.guestPhone ?? '',
        reservation.guestEmail ?? ''
      ])
    ]
      .join(' ')
      .toLocaleLowerCase('tr-TR')

    return searchable.includes(
      search.trim().toLocaleLowerCase('tr-TR')
    )
  })

  function confirmedReservations(guest: Guest) {
    return guest.reservations.filter(
      (reservation) => reservation.status === 'Confirmed'
    )
  }

  function totalBookingValue(guest: Guest) {
    return confirmedReservations(guest).reduce(
      (total, reservation) => total + reservation.totalPrice,
      0
    )
  }

  function totalPaid(guest: Guest) {
    return confirmedReservations(guest).reduce(
      (total, reservation) =>
        total + (reservation.amountPaid ?? 0),
      0
    )
  }

  function totalBalance(guest: Guest) {
    return confirmedReservations(guest).reduce(
      (total, reservation) =>
        total +
        (reservation.remainingBalance ??
          Math.max(
            0,
            reservation.totalPrice - (reservation.amountPaid ?? 0)
          )),
      0
    )
  }

  function latestContact(guest: Guest) {
    const sorted = [...guest.reservations].sort(
      (a, b) => b.checkIn.localeCompare(a.checkIn)
    )

    return {
      phone:
        sorted.find((item) => item.guestPhone)?.guestPhone ?? '',
      email:
        sorted.find((item) => item.guestEmail)?.guestEmail ?? ''
    }
  }

  const confirmedGuests = guests.filter(
    (guest) => confirmedReservations(guest).length > 0
  ).length

  const returningGuests = guests.filter(
    (guest) => confirmedReservations(guest).length > 1
  ).length

  const totalReceived = reservations
    .filter((reservation) => reservation.status === 'Confirmed')
    .reduce(
      (total, reservation) =>
        total + (reservation.amountPaid ?? 0),
      0
    )

  const totalOutstanding = guests.reduce(
    (total, guest) => total + totalBalance(guest),
    0
  )

  const selectedGuestData = guests.find(
    (guest) => guest.key === selectedGuest
  )

  return (
    <div className="guests-page">
      <h1>Guest Management</h1>

      <p>
        View guest contacts, payment summaries and reservation
        history from PostgreSQL.
      </p>

      {loading && (
        <p role="status" style={{ marginTop: '20px' }}>
          Loading guests from PostgreSQL...
        </p>
      )}

      {error && (
        <p
          role="alert"
          style={{ color: '#dc2626', marginTop: '20px' }}
        >
          {error}
        </p>
      )}

      {!loading && !error && (
        <>
          <div className="stats">
            <StatCard
              title="Total Guests"
              value={guests.length}
              icon="👥"
            />

            <StatCard
              title="Confirmed Guests"
              value={confirmedGuests}
              icon="✅"
            />

            <StatCard
              title="Returning Guests"
              value={returningGuests}
              icon="🔄"
            />

            <StatCard
              title="Total Reservations"
              value={reservations.length}
              icon="📅"
            />
          </div>

          <section className="apartment-form-section">
            <h2>Payment Summary</h2>

            <div
              style={{
                display: 'flex',
                flexWrap: 'wrap',
                gap: '28px'
              }}
            >
              <div>
                <p>Total Recorded Payments</p>
                <h3 style={{ color: '#15803d' }}>
                  {formatMoney(totalReceived)}
                </h3>
              </div>

              <div>
                <p>Total Outstanding Balance</p>
                <h3 style={{ color: '#b45309' }}>
                  {formatMoney(totalOutstanding)}
                </h3>
              </div>
            </div>

            <p className="muted-text">
              Based on confirmed reservations only.
              Recorded payments are not bank-verified.
            </p>
          </section>

          <section className="apartment-form-section">
            <h2>Search Guests</h2>

            <div className="apartment-form">
              <input
                type="text"
                placeholder="Search by name, phone or email..."
                aria-label="Search guests"
                value={search}
                onChange={(event) =>
                  setSearch(event.target.value)
                }
              />
            </div>
          </section>

          <section className="reservation-section">
            <div className="section-heading">
              <h2>All Guests ({filteredGuests.length})</h2>
            </div>

            <div className="table-wrapper">
              <table className="reservation-table">
                <thead>
                  <tr>
                    <th>Guest</th>
                    <th>Phone</th>
                    <th>Email</th>
                    <th>Reservations</th>
                    <th>Confirmed</th>
                    <th>Cancelled</th>
                    <th>Booking Value</th>
                    <th>Paid</th>
                    <th>Balance</th>
                    <th>Action</th>
                  </tr>
                </thead>

                <tbody>
                  {filteredGuests.map((guest) => {
                    const confirmed =
                      confirmedReservations(guest).length

                    const cancelled =
                      guest.reservations.filter(
                        (item) => item.status === 'Cancelled'
                      ).length

                    const contact = latestContact(guest)

                    return (
                      <tr key={guest.key}>
                        <td>{guest.name}</td>
                        <td>{contact.phone || '—'}</td>
                        <td>{contact.email || '—'}</td>
                        <td>{guest.reservations.length}</td>
                        <td>{confirmed}</td>
                        <td>{cancelled}</td>
                        <td>
                          {formatMoney(totalBookingValue(guest))}
                        </td>
                        <td>
                          {formatMoney(totalPaid(guest))}
                        </td>
                        <td>
                          {formatMoney(totalBalance(guest))}
                        </td>
                        <td>
                          <button
                            type="button"
                            onClick={() =>
                              setSelectedGuest(
                                selectedGuest === guest.key
                                  ? null
                                  : guest.key
                              )
                            }
                            style={{
                              background: '#2563eb',
                              color: 'white',
                              border: 'none',
                              borderRadius: '8px',
                              padding: '8px 14px',
                              cursor: 'pointer'
                            }}
                          >
                            {selectedGuest === guest.key
                              ? 'Close'
                              : 'View History'}
                          </button>
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>

              {filteredGuests.length === 0 && (
                <p>
                  {search
                    ? 'No matching guests found.'
                    : 'No guests found. Create a reservation first.'}
                </p>
              )}
            </div>
          </section>

          {selectedGuestData && (
            <section className="reservation-section">
              <div className="section-heading">
                <h2>
                  {selectedGuestData.name}
                  {' — '}Reservation History
                </h2>
              </div>

              <div className="table-wrapper">
                <table className="reservation-table">
                  <thead>
                    <tr>
                      <th>Check-in</th>
                      <th>Check-out</th>
                      <th>Phone</th>
                      <th>Email</th>
                      <th>Total</th>
                      <th>Paid</th>
                      <th>Balance</th>
                      <th>Payment</th>
                      <th>Reservation</th>
                    </tr>
                  </thead>

                  <tbody>
                    {[...selectedGuestData.reservations]
                      .sort(
                        (a, b) =>
                          b.checkIn.localeCompare(a.checkIn)
                      )
                      .map((reservation) => (
                        <tr key={reservation.id}>
                          <td>{reservation.checkIn}</td>
                          <td>{reservation.checkOut}</td>
                          <td>{reservation.guestPhone || '—'}</td>
                          <td>{reservation.guestEmail || '—'}</td>
                          <td>
                            {formatMoney(reservation.totalPrice)}
                          </td>
                          <td>
                            {formatMoney(reservation.amountPaid ?? 0)}
                          </td>
                          <td>
                            {formatMoney(
                              reservation.remainingBalance ?? 0
                            )}
                          </td>
                          <td>
                            {reservation.paymentStatus ?? 'Unpaid'}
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
                        </tr>
                      ))}
                  </tbody>
                </table>
              </div>
            </section>
          )}
        </>
      )}
    </div>
  )
}

export default Guests
