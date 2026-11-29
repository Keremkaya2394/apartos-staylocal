
import { useEffect, useState } from 'react'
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

const weekDays = [
  'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'
]

function Calendar() {
  const [apartments, setApartments] = useState<Apartment[]>([])
  const [reservations, setReservations] = useState<Reservation[]>([])

  const [selectedApartment, setSelectedApartment] =
    useState('')

  const [currentDate, setCurrentDate] = useState(
    () => new Date()
  )

  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  useEffect(() => {
    const controller = new AbortController()

    async function loadCalendarData() {
      try {
        setLoading(true)
        setError('')

        const [
          apartmentsResponse,
          reservationsResponse
        ] = await Promise.all([
          apiFetch('/api/apartments', {
            signal: controller.signal
          }),
          apiFetch('/api/reservations', {
            signal: controller.signal
          })
        ])

        if (!apartmentsResponse.ok) {
          throw new Error(
            `Apartments API: ${apartmentsResponse.status}`
          )
        }

        if (!reservationsResponse.ok) {
          throw new Error(
            `Reservations API: ${reservationsResponse.status}`
          )
        }

        const apartmentData: Apartment[] =
          await apartmentsResponse.json()

        const reservationData: Reservation[] =
          await reservationsResponse.json()

        if (controller.signal.aborted) return

        setApartments(apartmentData)
        setReservations(reservationData)

        setSelectedApartment((current) => {
          const stillExists = apartmentData.some(
            (apartment) =>
              String(apartment.id) === current
          )

          if (stillExists) {
            return current
          }

          return apartmentData.length > 0
            ? String(apartmentData[0].id)
            : ''
        })
      } catch (err) {
        if (controller.signal.aborted) return

        console.error('Calendar API error:', err)

        setError(
          err instanceof Error
            ? `Could not load calendar: ${err.message}`
            : 'Could not load calendar.'
        )
      } finally {
        if (!controller.signal.aborted) {
          setLoading(false)
        }
      }
    }

    void loadCalendarData()

    return () => controller.abort()
  }, [])

  const year = currentDate.getFullYear()
  const month = currentDate.getMonth()

  const firstDay = (
    new Date(year, month, 1).getDay() + 6
  ) % 7

  const daysInMonth = new Date(
    year,
    month + 1,
    0
  ).getDate()

  const totalCells = Math.ceil(
    (firstDay + daysInMonth) / 7
  ) * 7

  function changeMonth(direction: number) {
    setCurrentDate(
      new Date(year, month + direction, 1)
    )
  }

  function getDateString(day: number) {
    return [
      year,
      String(month + 1).padStart(2, '0'),
      String(day).padStart(2, '0')
    ].join('-')
  }

  function getReservation(day: number) {
    const date = getDateString(day)

    return reservations.find(
      (reservation) =>
        reservation.apartmentId ===
          Number(selectedApartment) &&
        reservation.status === 'Confirmed' &&
        date >= reservation.checkIn &&
        date < reservation.checkOut
    )
  }

  const reservedDays = Array.from(
    { length: daysInMonth },
    (_, index) => index + 1
  ).filter(
    (day) => getReservation(day) !== undefined
  ).length

  const availableDays = daysInMonth - reservedDays

  const occupancyRate = daysInMonth > 0
    ? Math.round(
        (reservedDays / daysInMonth) * 100
      )
    : 0

  return (
    <div>
      <h1>Availability Calendar</h1>

      <p>
        Track apartment availability using
        PostgreSQL reservations.
      </p>

      {loading && (
        <p role="status" style={{ marginTop: '20px' }}>
          Loading calendar data...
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
          <section className="apartment-form-section">
            <div className="apartment-form">
              <label>
                Select Apartment

                <select
                  value={selectedApartment}
                  onChange={(event) =>
                    setSelectedApartment(
                      event.target.value
                    )
                  }
                >
                  {apartments.length === 0 && (
                    <option value="">
                      No apartments available
                    </option>
                  )}

                  {apartments.map((apartment) => (
                    <option
                      key={apartment.id}
                      value={apartment.id}
                    >
                      {apartment.name}
                    </option>
                  ))}
                </select>
              </label>
            </div>
          </section>

          {apartments.length > 0 && selectedApartment ? (
            <>
              <div className="stats">
                <div className="stat-card">
                  <h3>Available Days</h3>
                  <strong>{availableDays}</strong>
                </div>

                <div className="stat-card">
                  <h3>Reserved Days</h3>
                  <strong>{reservedDays}</strong>
                </div>

                <div className="stat-card">
                  <h3>Occupancy Rate</h3>
                  <strong>{occupancyRate}%</strong>
                </div>
              </div>

              <section
                className="apartment-list-section"
                style={{ marginBottom: '30px' }}
              >
                <div
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    gap: '10px',
                    marginBottom: '25px'
                  }}
                >
                  <button
                    type="button"
                    onClick={() => changeMonth(-1)}
                    style={navigationButton}
                    aria-label="Previous month"
                  >
                    ←
                  </button>

                  <h2
                    style={{
                      margin: 0,
                      textAlign: 'center'
                    }}
                  >
                    {currentDate.toLocaleDateString(
                      'en-US',
                      {
                        month: 'long',
                        year: 'numeric'
                      }
                    )}
                  </h2>

                  <button
                    type="button"
                    onClick={() => changeMonth(1)}
                    style={navigationButton}
                    aria-label="Next month"
                  >
                    →
                  </button>
                </div>

                <div
                  style={{
                    display: 'grid',
                    gridTemplateColumns:
                      'repeat(7, minmax(0, 1fr))',
                    gap: '6px'
                  }}
                >
                  {weekDays.map((day) => (
                    <div
                      key={day}
                      style={{
                        textAlign: 'center',
                        padding: '10px 0',
                        color: '#64748b',
                        fontSize: '12px',
                        fontWeight: 600
                      }}
                    >
                      {day}
                    </div>
                  ))}

                  {Array.from(
                    { length: totalCells },
                    (_, index) => {
                      const day = index - firstDay + 1

                      if (
                        day < 1 ||
                        day > daysInMonth
                      ) {
                        return <div key={index} />
                      }

                      const reservation =
                        getReservation(day)

                      return (
                        <div
                          key={index}
                          title={
                            reservation
                              ? `Reserved: ${reservation.guestName}`
                              : 'Available'
                          }
                          style={{
                            minHeight: '75px',
                            padding: '8px',
                            borderRadius: '8px',
                            overflow: 'hidden',
                            background: reservation
                              ? '#fee2e2'
                              : '#dcfce7',
                            color: reservation
                              ? '#991b1b'
                              : '#166534'
                          }}
                        >
                          <strong>{day}</strong>

                          {reservation && (
                            <div
                              style={{
                                fontSize: '11px',
                                marginTop: '6px',
                                overflow: 'hidden',
                                textOverflow: 'ellipsis',
                                whiteSpace: 'nowrap'
                              }}
                            >
                              {reservation.guestName}
                            </div>
                          )}
                        </div>
                      )
                    }
                  )}
                </div>

                <div
                  style={{
                    display: 'flex',
                    gap: '20px',
                    marginTop: '25px',
                    flexWrap: 'wrap'
                  }}
                >
                  <span style={{ color: '#166534' }}>
                    🟩 Available
                  </span>

                  <span style={{ color: '#991b1b' }}>
                    🟥 Reserved
                  </span>
                </div>
              </section>
            </>
          ) : (
            <p>
              Add an apartment to use the calendar.
            </p>
          )}
        </>
      )}
    </div>
  )
}

const navigationButton = {
  background: '#2563eb',
  color: 'white',
  border: 'none',
  borderRadius: '8px',
  padding: '10px 18px',
  cursor: 'pointer'
}

export default Calendar

