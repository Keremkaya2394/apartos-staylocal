
import { useEffect, useState } from 'react'
import StatCard from '../components/StatCard'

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

const API_URL = (
  import.meta.env.VITE_API_URL ||
  'http://127.0.0.1:8001'
).replace(/\/$/, '')

const months = [
  'Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun',
  'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'
]

function formatMoney(value: number) {
  return `${value.toLocaleString('tr-TR', {
    minimumFractionDigits: 0,
    maximumFractionDigits: 2
  })} ₺`
}

function Revenue() {
  const [apartments, setApartments] = useState<Apartment[]>([])
  const [reservations, setReservations] = useState<Reservation[]>([])

  const [selectedYear, setSelectedYear] = useState(
    new Date().getFullYear()
  )

  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  useEffect(() => {
    const controller = new AbortController()

    async function loadRevenueData() {
      try {
        setLoading(true)
        setError('')

        const [apartmentsResponse, reservationsResponse] =
          await Promise.all([
            fetch(`${API_URL}/api/apartments`, {
              signal: controller.signal
            }),
            fetch(`${API_URL}/api/reservations`, {
              signal: controller.signal
            })
          ])

        if (!apartmentsResponse.ok) {
          throw new Error(
            `Apartments API returned ${apartmentsResponse.status}`
          )
        }

        if (!reservationsResponse.ok) {
          throw new Error(
            `Reservations API returned ${reservationsResponse.status}`
          )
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

        console.error('Revenue API error:', err)

        setError(
          'Could not load revenue data from PostgreSQL. ' +
          'Please check the FastAPI connection.'
        )
      } finally {
        if (!controller.signal.aborted) {
          setLoading(false)
        }
      }
    }

    void loadRevenueData()

    return () => controller.abort()
  }, [])

  // Only confirmed reservations count as booking value.
  const confirmed = reservations.filter(
    (reservation) => reservation.status === 'Confirmed'
  )

  // Ignore records without a valid non-negative price.
  const priced = confirmed.filter(
    (reservation) =>
      typeof reservation.totalPrice === 'number' &&
      Number.isFinite(reservation.totalPrice) &&
      reservation.totalPrice >= 0
  )

  const totalRevenue = priced.reduce(
    (total, reservation) => total + reservation.totalPrice,
    0
  )

  const now = new Date()

  const currentMonth = [
    now.getFullYear(),
    String(now.getMonth() + 1).padStart(2, '0')
  ].join('-')

  const monthlyRevenue = priced
    .filter((reservation) =>
      reservation.checkIn.startsWith(currentMonth)
    )
    .reduce(
      (total, reservation) => total + reservation.totalPrice,
      0
    )

  const averageRevenue = priced.length > 0
    ? totalRevenue / priced.length
    : 0

  const cancelledReservations = reservations.filter(
    (reservation) => reservation.status === 'Cancelled'
  )

  const cancelledBookingValue = cancelledReservations.reduce(
    (total, reservation) =>
      total + (
        Number.isFinite(reservation.totalPrice)
          ? reservation.totalPrice
          : 0
      ),
    0
  )

  // Group booking values by check-in month.
  const monthlyData = months.map((month, index) => {
    const monthKey = [
      selectedYear,
      String(index + 1).padStart(2, '0')
    ].join('-')

    const amount = priced
      .filter((reservation) =>
        reservation.checkIn.startsWith(monthKey)
      )
      .reduce(
        (total, reservation) =>
          total + reservation.totalPrice,
        0
      )

    return { month, amount }
  })

  const maxRevenue = Math.max(
    1,
    ...monthlyData.map((item) => item.amount)
  )

  // Include all registered apartments and reservations.
  const apartmentIds = [
    ...new Set([
      ...apartments.map((item) => item.id),
      ...priced.map((item) => item.apartmentId)
    ])
  ]

  const apartmentRevenue = apartmentIds
    .map((id) => {
      const apartmentReservations = priced.filter(
        (reservation) => reservation.apartmentId === id
      )

      return {
        id,
        name:
          apartments.find((item) => item.id === id)?.name ??
          `Deleted Apartment (${id})`,
        count: apartmentReservations.length,
        revenue: apartmentReservations.reduce(
          (total, reservation) =>
            total + reservation.totalPrice,
          0
        )
      }
    })
    .sort((a, b) => b.revenue - a.revenue)

  return (
    <div className="revenue-page">
      <h1>Revenue Overview</h1>

      <p>
        Track confirmed booking value and apartment performance
        using PostgreSQL data.
      </p>

      {loading && (
        <p
          role="status"
          style={{ marginTop: '20px' }}
        >
          Loading booking data from PostgreSQL...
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
              title="Total Booking Value"
              value={formatMoney(totalRevenue)}
              icon="💰"
            />

            <StatCard
              title="This Month"
              value={formatMoney(monthlyRevenue)}
              icon="📅"
            />

            <StatCard
              title="Confirmed Reservations"
              value={confirmed.length}
              icon="✅"
            />

            <StatCard
              title="Average Booking Value"
              value={formatMoney(averageRevenue)}
              icon="📊"
            />
          </div>

          {confirmed.length > priced.length && (
            <p style={{ color: '#92400e' }}>
              {confirmed.length - priced.length} reservation(s)
              have no valid recorded price and are excluded
              from booking value totals.
            </p>
          )}

          <section className="reservation-section">
            <div className="section-heading">
              <h2>Monthly Booking Value</h2>
            </div>

            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: '20px',
                marginBottom: '25px'
              }}
            >
              <button
                type="button"
                onClick={() =>
                  setSelectedYear((year) => year - 1)
                }
                aria-label="Previous year"
              >
                ←
              </button>

              <strong>{selectedYear}</strong>

              <button
                type="button"
                onClick={() =>
                  setSelectedYear((year) => year + 1)
                }
                aria-label="Next year"
              >
                →
              </button>
            </div>

            <div style={{ overflowX: 'auto' }}>
              <div
                style={{
                  display: 'flex',
                  alignItems: 'flex-end',
                  gap: '12px',
                  minWidth: '550px',
                  height: '250px',
                  padding: '10px'
                }}
              >
                {monthlyData.map((item) => (
                  <div
                    key={item.month}
                    title={`${item.month}: ${formatMoney(item.amount)}`}
                    style={{
                      flex: 1,
                      height: '100%',
                      display: 'flex',
                      flexDirection: 'column',
                      justifyContent: 'flex-end',
                      alignItems: 'center',
                      gap: '8px'
                    }}
                  >
                    <span
                      style={{
                        fontSize: '10px'
                      }}
                    >
                      {item.amount.toLocaleString('tr-TR')}
                    </span>

                    <div
                      style={{
                        height: `${
                          (item.amount / maxRevenue) * 75
                        }%`,
                        minHeight:
                          item.amount > 0 ? '4px' : '0',
                        width: '100%',
                        background: '#2563eb',
                        borderRadius: '6px 6px 0 0'
                      }}
                    />

                    <span
                      style={{
                        color: '#64748b',
                        fontSize: '12px'
                      }}
                    >
                      {item.month}
                    </span>
                  </div>
                ))}
              </div>
            </div>

            <p>
              Booking values grouped by check-in month.
              These are confirmed reservation amounts,
              not verified payments received.
            </p>
          </section>

          <section className="reservation-section">
            <div className="section-heading">
              <h2>Revenue by Apartment</h2>
            </div>

            <div className="table-wrapper">
              <table className="reservation-table">
                <thead>
                  <tr>
                    <th>Apartment</th>
                    <th>Priced Reservations</th>
                    <th>Total Booking Value</th>
                  </tr>
                </thead>

                <tbody>
                  {apartmentRevenue.map((apartment) => (
                    <tr key={apartment.id}>
                      <td>{apartment.name}</td>
                      <td>{apartment.count}</td>
                      <td>{formatMoney(apartment.revenue)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>

              {apartmentRevenue.length === 0 && (
                <p>No apartments found.</p>
              )}
            </div>
          </section>

          <section className="reservation-section">
            <div className="section-heading">
              <h2>Cancelled Bookings</h2>
            </div>

            <p>
              Cancelled Reservations:{' '}
              <strong>{cancelledReservations.length}</strong>
            </p>

            <p>
              Cancelled Booking Value:{' '}
              <strong>
                {formatMoney(cancelledBookingValue)}
              </strong>
            </p>

            <p className="muted-text">
              Cancelled booking amounts are excluded
              from confirmed booking totals.
            </p>
          </section>
        </>
      )}
    </div>
  )
}

export default Revenue
