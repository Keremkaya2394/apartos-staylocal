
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

        const response = await apiFetch(
          '/api/reservations',
          { signal: controller.signal }
        )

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

  // Build guest summaries from reservation records.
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

  const filteredGuests = guests.filter((guest) =>
    normalizeGuestName(guest.name).includes(
      normalizeGuestName(search)
    )
  )

  const confirmedGuests = guests.filter((guest) =>
    guest.reservations.some(
      (reservation) => reservation.status === 'Confirmed'
    )
  ).length

  const returningGuests = guests.filter((guest) =>
    guest.reservations.filter(
      (reservation) => reservation.status === 'Confirmed'
    ).length > 1
  ).length

  function getTotalSpent(guest: Guest) {
    return guest.reservations
      .filter(
        (reservation) => reservation.status === 'Confirmed'
      )
      .reduce(
        (total, reservation) =>
          total + reservation.totalPrice,
        0
      )
  }

  const selectedGuestData = guests.find(
    (guest) => guest.key === selectedGuest
  )

  return (
    <div className="guests-page">
      <h1>Guest Management</h1>

      <p>
        View guest summaries and reservation history
        from PostgreSQL.
      </p>

      {loading && (
        <p role="status" style={{ marginTop: '20px' }}>
          Loading guests from PostgreSQL...
        </p>
      )}

      {error && (
        <p
          role="alert"
          style={{
            color: '#dc2626',
            marginTop: '20px'
          }}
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
            <h2>Search Guests</h2>

            <div className="apartment-form">
              <input
                type="text"
                placeholder="Search by guest name..."
                aria-label="Search by guest name"
                value={search}
                onChange={(event) =>
                  setSearch(event.target.value)
                }
              />
            </div>
          </section>

          <section className="reservation-section">
            <div className="section-heading">
              <h2>
                All Guests ({filteredGuests.length})
              </h2>
            </div>

            <div className="table-wrapper">
              <table className="reservation-table">
                <thead>
                  <tr>
                    <th>Guest Name</th>
                    <th>Reservations</th>
                    <th>Confirmed</th>
                    <th>Cancelled</th>
                    <th>Booking Value</th>
                    <th>Action</th>
                  </tr>
                </thead>

                <tbody>
                  {filteredGuests.map((guest) => {
                    const confirmed = guest.reservations.filter(
                      (item) => item.status === 'Confirmed'
                    ).length

                    const cancelled = guest.reservations.filter(
                      (item) => item.status === 'Cancelled'
                    ).length

                    return (
                      <tr key={guest.key}>
                        <td>{guest.name}</td>
                        <td>{guest.reservations.length}</td>
                        <td>{confirmed}</td>
                        <td>{cancelled}</td>

                        <td>
                          {getTotalSpent(guest).toLocaleString(
                            'tr-TR'
                          )} ₺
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
                      <th>Total Price</th>
                      <th>Status</th>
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
