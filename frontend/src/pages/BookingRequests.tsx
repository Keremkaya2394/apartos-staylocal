
import { useCallback, useEffect, useState } from 'react'
import { apiFetch } from '../lib/api'

type BookingRequest = {
  id: string
  apartmentId: number
  guestName: string
  guestPhone: string
  guestEmail: string
  guestCount: number
  checkIn: string
  checkOut: string
  nightlyPrice: number
  totalPrice: number
  status: 'Pending' | 'Approved' | 'Rejected'
  createdAt: string
  reviewedAt: string | null
  reservationId: string | null
}

type Apartment = {
  id: number
  name: string
  location: string
  price: number
  capacity: number
}

function formatMoney(value: number) {
  return new Intl.NumberFormat('tr-TR', {
    style: 'currency',
    currency: 'TRY'
  }).format(value)
}

async function readError(response: Response) {
  try {
    const data = await response.json()
    if (typeof data.detail === 'string') {
      return data.detail
    }
  } catch {
    // Response may not contain JSON.
  }

  return `Sunucu hatası: ${response.status}`
}

export default function BookingRequests() {
  const [requests, setRequests] = useState<BookingRequest[]>([])
  const [apartments, setApartments] = useState<Apartment[]>([])
  const [loading, setLoading] = useState(true)
  const [processingId, setProcessingId] = useState<string | null>(null)
  const [filter, setFilter] = useState('Pending')
  const [error, setError] = useState('')
  const [message, setMessage] = useState('')

  const loadRequests = useCallback(async () => {
    setLoading(true)
    setError('')

    try {
      const [requestsResponse, apartmentsResponse] =
        await Promise.all([
          apiFetch('/api/admin/booking-requests'),
          apiFetch('/api/apartments')
        ])

      if (!requestsResponse.ok) {
        throw new Error(await readError(requestsResponse))
      }

      if (!apartmentsResponse.ok) {
        throw new Error(await readError(apartmentsResponse))
      }

      const requestsData: BookingRequest[] =
        await requestsResponse.json()

      const apartmentsData: Apartment[] =
        await apartmentsResponse.json()

      setRequests(requestsData)
      setApartments(apartmentsData)
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Rezervasyon talepleri yüklenemedi.'
      )
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    void loadRequests()
  }, [loadRequests])

  async function reviewRequest(
    request: BookingRequest,
    action: 'approve' | 'reject'
  ) {
    if (processingId !== null || request.status !== 'Pending') {
      return
    }

    const actionText =
      action === 'approve' ? 'onaylamak' : 'reddetmek'

    if (
      !window.confirm(
        `${request.guestName} adlı misafirin talebini ${actionText} istiyor musun?`
      )
    ) {
      return
    }

    setError('')
    setMessage('')
    setProcessingId(request.id)

    try {
      const response = await apiFetch(
        `/api/admin/booking-requests/${request.id}/${action}`,
        { method: 'POST' }
      )

      if (!response.ok) {
        throw new Error(await readError(response))
      }

      const updated: BookingRequest = await response.json()

      setRequests((current) =>
        current.map((item) =>
          item.id === updated.id ? updated : item
        )
      )

      setMessage(
        action === 'approve'
          ? 'Talep onaylandı. Rezervasyon oluşturuldu.'
          : 'Rezervasyon talebi reddedildi.'
      )
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'İşlem gerçekleştirilemedi.'
      )
    } finally {
      setProcessingId(null)
    }
  }

  const pendingCount = requests.filter(
    (item) => item.status === 'Pending'
  ).length

  const approvedCount = requests.filter(
    (item) => item.status === 'Approved'
  ).length

  const rejectedCount = requests.filter(
    (item) => item.status === 'Rejected'
  ).length

  const visibleRequests = requests.filter(
    (item) => filter === 'All' || item.status === filter
  )

  function apartmentName(id: number) {
    return (
      apartments.find((item) => item.id === id)?.name ??
      `Daire #${id}`
    )
  }

  return (
    <div className="booking-requests-page">
      <h1>Booking Requests</h1>

      <p>
        StayLocal üzerinden gönderilen rezervasyon
        taleplerini buradan yönetebilirsin.
      </p>

      <div
        className="stats"
        style={{ marginTop: '24px' }}
      >
        <div className="stat-card">
          <h3>Pending</h3>
          <h2>{pendingCount}</h2>
        </div>

        <div className="stat-card">
          <h3>Approved</h3>
          <h2>{approvedCount}</h2>
        </div>

        <div className="stat-card">
          <h3>Rejected</h3>
          <h2>{rejectedCount}</h2>
        </div>
      </div>

      <section className="reservation-section">
        <div
          className="section-heading"
          style={{
            display: 'flex',
            gap: '12px',
            flexWrap: 'wrap',
            alignItems: 'center'
          }}
        >
          <h2>Reservation Requests</h2>

          <select
            aria-label="Filter booking requests"
            value={filter}
            onChange={(event) =>
              setFilter(event.target.value)
            }
            style={{ padding: '10px' }}
          >
            <option value="Pending">Pending</option>
            <option value="Approved">Approved</option>
            <option value="Rejected">Rejected</option>
            <option value="All">All Requests</option>
          </select>

          <button
            type="button"
            onClick={() => void loadRequests()}
            disabled={loading || processingId !== null}
          >
            Refresh
          </button>
        </div>

        {loading && <p>Loading requests...</p>}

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
                <th>Guest</th>
                <th>Contact</th>
                <th>Apartment</th>
                <th>Guests</th>
                <th>Check-in</th>
                <th>Check-out</th>
                <th>Total Price</th>
                <th>Status</th>
                <th>Actions</th>
              </tr>
            </thead>

            <tbody>
              {visibleRequests.map((request) => (
                <tr key={request.id}>
                  <td>{request.guestName}</td>

                  <td>
                    <div>{request.guestPhone}</div>
                    <div
                      style={{
                        fontSize: '12px',
                        color: '#64748b'
                      }}
                    >
                      {request.guestEmail}
                    </div>
                  </td>

                  <td>
                    {apartmentName(request.apartmentId)}
                  </td>

                  <td>{request.guestCount}</td>
                  <td>{request.checkIn}</td>
                  <td>{request.checkOut}</td>

                  <td>
                    {formatMoney(request.totalPrice)}
                  </td>

                  <td>
                    <strong>{request.status}</strong>
                  </td>

                  <td>
                    {request.status === 'Pending' ? (
                      <div
                        style={{
                          display: 'flex',
                          gap: '8px'
                        }}
                      >
                        <button
                          type="button"
                          disabled={processingId !== null}
                          onClick={() =>
                            void reviewRequest(
                              request,
                              'approve'
                            )
                          }
                          style={{
                            background: '#15803d',
                            color: 'white',
                            border: 'none',
                            borderRadius: '8px',
                            padding: '9px 12px',
                            cursor: 'pointer'
                          }}
                        >
                          Approve
                        </button>

                        <button
                          type="button"
                          disabled={processingId !== null}
                          onClick={() =>
                            void reviewRequest(
                              request,
                              'reject'
                            )
                          }
                          style={{
                            background: '#dc2626',
                            color: 'white',
                            border: 'none',
                            borderRadius: '8px',
                            padding: '9px 12px',
                            cursor: 'pointer'
                          }}
                        >
                          Reject
                        </button>
                      </div>
                    ) : (
                      <span>Reviewed</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {!loading && visibleRequests.length === 0 && (
          <p>Bu filtreye uygun talep bulunamadı.</p>
        )}
      </section>
    </div>
  )
}
