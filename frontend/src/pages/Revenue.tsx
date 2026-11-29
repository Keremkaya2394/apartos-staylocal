
import { useEffect, useState } from 'react'

import StatCard from '../components/StatCard'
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

const months = [
  'Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun',
  'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'
]

function formatMoney(value: number) {
  return `${value.toLocaleString('tr-TR', {
    minimumFractionDigits: 2,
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
            apiFetch('/api/apartments', {
              signal: controller.signal
            }),
            apiFetch('/api/reservations', {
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
          err instanceof Error
            ? `Could not load revenue data: ${err.message}`
            : 'Could not load revenue data from PostgreSQL.'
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

  function validMoney(value: number | undefined) {
    return typeof value === 'number' &&
      Number.isFinite(value) &&
      value >= 0
  }

  // Include confirmed reservations only.
  const confirmed = reservations.filter(
    (reservation) => reservation.status === 'Confirmed'
  )

  const priced = confirmed.filter(
    (reservation) => validMoney(reservation.totalPrice)
  )

  function getPaid(reservation: Reservation) {
    return validMoney(reservation.amountPaid)
      ? reservation.amountPaid
      : 0
  }

  function getBalance(reservation: Reservation) {
    return Math.max(
      0,
      reservation.totalPrice - getPaid(reservation)
    )
  }

  const totalBookingValue = priced.reduce(
    (total, reservation) => total + reservation.totalPrice,
    0
  )

  const totalReceived = priced.reduce(
    (total, reservation) => total + getPaid(reservation),
    0
  )

  const totalOutstanding = priced.reduce(
    (total, reservation) => total + getBalance(reservation),
    0
  )

  const collectionRate = totalBookingValue > 0
    ? Math.min(
        100,
        Math.round((totalReceived / totalBookingValue) * 100)
      )
    : 0

  const now = new Date()

  const currentMonth = [
    now.getFullYear(),
    String(now.getMonth() + 1).padStart(2, '0')
  ].join('-')

  const monthlyBookingValue = priced
    .filter(
      (reservation) =>
        reservation.checkIn.startsWith(currentMonth)
    )
    .reduce(
      (total, reservation) => total + reservation.totalPrice,
      0
    )

  const averageBookingValue = priced.length > 0
    ? totalBookingValue / priced.length
    : 0

  const cancelledReservations = reservations.filter(
    (reservation) => reservation.status === 'Cancelled'
  )

  const cancelledBookingValue = cancelledReservations.reduce(
    (total, reservation) =>
      total +
      (validMoney(reservation.totalPrice)
        ? reservation.totalPrice
        : 0),
    0
  )

  const cancelledRecordedPayments = cancelledReservations.reduce(
    (total, reservation) =>
      total + getPaid(reservation),
    0
  )

  const paidCount = priced.filter(
    (reservation) => getBalance(reservation) === 0
  ).length

  const partialCount = priced.filter(
    (reservation) =>
      getPaid(reservation) > 0 &&
      getBalance(reservation) > 0
  ).length

  const unpaidCount = priced.filter(
    (reservation) => getPaid(reservation) === 0
  ).length

  // Bookings are grouped by check-in month.
  // Recorded payments are NOT grouped by actual payment date,
  // because the current database does not store payment dates.
  const monthlyData = months.map((month, index) => {
    const monthKey = [
      selectedYear,
      String(index + 1).padStart(2, '0')
    ].join('-')

    const matching = priced.filter(
      (reservation) =>
        reservation.checkIn.startsWith(monthKey)
    )

    return {
      month,
      booking: matching.reduce(
        (total, reservation) =>
          total + reservation.totalPrice,
        0
      ),
      paid: matching.reduce(
        (total, reservation) =>
          total + getPaid(reservation),
        0
      )
    }
  })

  const maxRevenue = Math.max(
    1,
    ...monthlyData.map((item) => item.booking)
  )

  const apartmentIds = [
    ...new Set([
      ...apartments.map((item) => item.id),
      ...priced.map((item) => item.apartmentId)
    ])
  ]

  const apartmentRevenue = apartmentIds
    .map((id) => {
      const matching = priced.filter(
        (reservation) => reservation.apartmentId === id
      )

      return {
        id,
        name:
          apartments.find((item) => item.id === id)?.name ??
          `Deleted Apartment (${id})`,
        count: matching.length,
        booking: matching.reduce(
          (total, reservation) =>
            total + reservation.totalPrice,
          0
        ),
        paid: matching.reduce(
          (total, reservation) =>
            total + getPaid(reservation),
          0
        ),
        balance: matching.reduce(
          (total, reservation) =>
            total + getBalance(reservation),
          0
        )
      }
    })
    .sort((a, b) => b.booking - a.booking)

  return (
    <div className="revenue-page">
      <h1>Revenue Overview</h1>

      <p>
        Monitor confirmed bookings, recorded payments and
        outstanding balances using PostgreSQL data.
      </p>

      {loading && (
        <p role="status" style={{ marginTop: '20px' }}>
          Loading financial data from PostgreSQL...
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
              title="Total Booking Value"
              value={formatMoney(totalBookingValue)}
              icon="💰"
            />

            <StatCard
              title="Recorded Payments"
              value={formatMoney(totalReceived)}
              icon="✅"
            />

            <StatCard
              title="Outstanding Balance"
              value={formatMoney(totalOutstanding)}
              icon="📋"
            />

            <StatCard
              title="Collection Rate"
              value={`${collectionRate}%`}
              icon="📊"
            />
          </div>

          <section className="apartment-form-section">
            <h2>Payment Overview</h2>

            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                flexWrap: 'wrap',
                gap: '20px',
                marginBottom: '15px'
              }}
            >
              <div>
                <p>Total Recorded Payments</p>
                <h3 style={{ color: '#15803d' }}>
                  {formatMoney(totalReceived)}
                </h3>
              </div>

              <div>
                <p>Outstanding Balance</p>
                <h3 style={{ color: '#b45309' }}>
                  {formatMoney(totalOutstanding)}
                </h3>
              </div>

              <div>
                <p>Collection Rate</p>
                <h3>{collectionRate}%</h3>
              </div>
            </div>

            <div
              style={{
                width: '100%',
                height: '13px',
                borderRadius: '8px',
                background: '#e2e8f0',
                overflow: 'hidden'
              }}
            >
              <div
                style={{
                  width: `${collectionRate}%`,
                  height: '100%',
                  background: '#16a34a',
                  borderRadius: '8px'
                }}
              />
            </div>

            <p style={{ marginTop: '15px' }}>
              Paid: <strong>{paidCount}</strong>
              {' • '}
              Partial: <strong>{partialCount}</strong>
              {' • '}
              Unpaid: <strong>{unpaidCount}</strong>
            </p>

            <p className="muted-text">
              Payment totals are manually recorded and have
              not been verified against bank transactions.
            </p>
          </section>

          {confirmed.length > priced.length && (
            <p style={{ color: '#92400e' }}>
              {confirmed.length - priced.length} confirmed
              reservation(s) have invalid prices and are
              excluded from financial totals.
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
                    title={`${item.month}: Bookings ${formatMoney(
                      item.booking
                    )}, Recorded payments ${formatMoney(
                      item.paid
                    )}`}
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
                        fontSize: '10px',
                        whiteSpace: 'nowrap'
                      }}
                    >
                      {item.booking.toLocaleString('tr-TR')}
                    </span>

                    <div
                      style={{
                        height: `${
                          (item.booking / maxRevenue) * 75
                        }%`,
                        minHeight:
                          item.booking > 0 ? '4px' : '0',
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
              <strong>This Month:</strong>{' '}
              {formatMoney(monthlyBookingValue)}
            </p>

            <p>
              <strong>Average Booking Value:</strong>{' '}
              {formatMoney(averageBookingValue)}
            </p>

            <p className="muted-text">
              Booking values are grouped by check-in month.
              Actual payment dates are not yet recorded.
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
                    <th>Confirmed Bookings</th>
                    <th>Booking Value</th>
                    <th>Recorded Payments</th>
                    <th>Outstanding</th>
                  </tr>
                </thead>

                <tbody>
                  {apartmentRevenue.map((apartment) => (
                    <tr key={apartment.id}>
                      <td>{apartment.name}</td>
                      <td>{apartment.count}</td>
                      <td>
                        {formatMoney(apartment.booking)}
                      </td>
                      <td>
                        {formatMoney(apartment.paid)}
                      </td>
                      <td>
                        {formatMoney(apartment.balance)}
                      </td>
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

            <p>
              Recorded Payments on Cancelled Bookings:{' '}
              <strong>
                {formatMoney(cancelledRecordedPayments)}
              </strong>
            </p>

            <p className="muted-text">
              Cancelled bookings are excluded from
              confirmed-booking totals. Any recorded payments
              on cancelled bookings are shown separately;
              refunds are not tracked yet.
            </p>
          </section>
        </>
      )}
    </div>
  )
}

export default Revenue

