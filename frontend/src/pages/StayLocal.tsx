
import { useEffect, useMemo, useRef, useState } from 'react'
import type { FormEvent } from 'react'

type Apartment = {
  id: number
  name: string
  location: string
  price: number
  capacity: number
  description: string
  bedrooms: number
  beds: number
  bathrooms: number
  amenities: string[]
}

type ApartmentPhoto = {
  id: string
  apartmentId: number
  altText: string
  position: number
  url: string
}

type Availability = {
  apartmentId: number
  checkIn: string
  checkOut: string
  nights: number
  available: boolean
  nightlyPrice: number
  totalPrice: number
}

type BookingRequestCreated = {
  id: string
  status: 'Pending'
  message: string
}

const API_URL = (
  import.meta.env.VITE_API_URL ||
  'http://127.0.0.1:8001'
).replace(/\/$/, '')

const amenityIcons: Record<string, string> = {
  'Wi-Fi': '📶',
  'Klima': '❄️',
  'Otopark': '🚗',
  'Mutfak': '🍳',
  'Çamaşır Makinesi': '🧺',
  'TV': '📺',
  'Balkon': '🌅',
  'Deniz Manzarası': '🌊',
  'Havuz': '🏊'
}

function formatPrice(value: number) {
  return new Intl.NumberFormat('tr-TR', {
    style: 'currency',
    currency: 'TRY',
    minimumFractionDigits: 2
  }).format(value)
}

function todayString() {
  const now = new Date()

  return [
    now.getFullYear(),
    String(now.getMonth() + 1).padStart(2, '0'),
    String(now.getDate()).padStart(2, '0')
  ].join('-')
}

function getNights(start: string, end: string) {
  if (!start || !end) return 0

  const a = Date.parse(`${start}T00:00:00Z`)
  const b = Date.parse(`${end}T00:00:00Z`)

  if (!Number.isFinite(a) || !Number.isFinite(b)) {
    return 0
  }

  return Math.max(0, Math.round((b - a) / 86400000))
}

async function getError(response: Response) {
  try {
    const data: { detail?: unknown } = await response.json()

    if (typeof data.detail === 'string') {
      return data.detail
    }
  } catch {
    // Response may not contain JSON.
  }

  return `Sunucu hatası (${response.status})`
}

function photoUrl(photo: ApartmentPhoto) {
  return `${API_URL}${photo.url}`
}

export default function StayLocal() {
  const [apartments, setApartments] = useState<Apartment[]>([])
  const [photosByApartment, setPhotosByApartment] = useState<
    Record<number, ApartmentPhoto[]>
  >({})

  const [search, setSearch] = useState('')
  const [guestCount, setGuestCount] = useState('1')
  const [selectedId, setSelectedId] = useState<number | null>(null)

  const [checkIn, setCheckIn] = useState('')
  const [checkOut, setCheckOut] = useState('')

  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [photoError, setPhotoError] = useState('')

  const [checking, setChecking] = useState(false)
  const [availability, setAvailability] = useState<Availability | null>(null)
  const [availabilityError, setAvailabilityError] = useState('')

  const [guestName, setGuestName] = useState('')
  const [guestPhone, setGuestPhone] = useState('')
  const [guestEmail, setGuestEmail] = useState('')

  const [submitting, setSubmitting] = useState(false)
  const [submissionError, setSubmissionError] = useState('')
  const [submitted, setSubmitted] =
    useState<BookingRequestCreated | null>(null)

  const [activePhotoIndex, setActivePhotoIndex] = useState(0)
  const [lightboxOpen, setLightboxOpen] = useState(false)

  const availabilityRequest = useRef<AbortController | null>(null)
  const submissionRequest = useRef<AbortController | null>(null)

  useEffect(() => {
    const controller = new AbortController()

    async function loadApartmentsAndPhotos() {
      try {
        setLoading(true)
        setError('')
        setPhotoError('')

        const response = await fetch(
          `${API_URL}/api/public/apartments`,
          { signal: controller.signal }
        )

        if (!response.ok) {
          throw new Error(await getError(response))
        }

        const apartmentData: Apartment[] = await response.json()

        if (controller.signal.aborted) return

        setApartments(apartmentData)

        const photoResults = await Promise.all(
          apartmentData.map(async (apartment) => {
            try {
              const photoResponse = await fetch(
                `${API_URL}/api/public/apartments/${apartment.id}/photos`,
                { signal: controller.signal }
              )

              if (!photoResponse.ok) {
                throw new Error(await getError(photoResponse))
              }

              const photos: ApartmentPhoto[] =
                await photoResponse.json()

              return {
                apartmentId: apartment.id,
                photos,
                failed: false
              }
            } catch {
              return {
                apartmentId: apartment.id,
                photos: [] as ApartmentPhoto[],
                failed: true
              }
            }
          })
        )

        if (controller.signal.aborted) return

        const photoMap: Record<number, ApartmentPhoto[]> = {}

        for (const result of photoResults) {
          photoMap[result.apartmentId] = result.photos
        }

        setPhotosByApartment(photoMap)

        if (photoResults.some((result) => result.failed)) {
          setPhotoError(
            'Bazı daire fotoğrafları yüklenemedi. ' +
            'Sayfayı yenileyerek tekrar deneyebilirsin.'
          )
        }
      } catch (err) {
        if (!controller.signal.aborted) {
          setError(
            err instanceof Error
              ? err.message
              : 'Daireler yüklenemedi.'
          )
        }
      } finally {
        if (!controller.signal.aborted) {
          setLoading(false)
        }
      }
    }

    void loadApartmentsAndPhotos()

    return () => controller.abort()
  }, [])

  useEffect(() => {
    return () => {
      availabilityRequest.current?.abort()
      submissionRequest.current?.abort()
    }
  }, [])

  useEffect(() => {
    if (!lightboxOpen) return

    function handleEscape(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        setLightboxOpen(false)
      }
    }

    window.addEventListener('keydown', handleEscape)

    return () => window.removeEventListener('keydown', handleEscape)
  }, [lightboxOpen])

  function clearAvailability() {
    availabilityRequest.current?.abort()
    availabilityRequest.current = null

    setChecking(false)
    setAvailability(null)
    setAvailabilityError('')
    setSubmissionError('')
  }

  const filteredApartments = useMemo(() => {
    const query = search.trim().toLocaleLowerCase('tr-TR')
    const guests = Number(guestCount)

    return apartments.filter((apartment) => {
      const matchesSearch =
        apartment.name.toLocaleLowerCase('tr-TR').includes(query) ||
        apartment.location.toLocaleLowerCase('tr-TR').includes(query)

      return matchesSearch && apartment.capacity >= guests
    })
  }, [apartments, search, guestCount])

  const selectedApartment = apartments.find(
    (item) => item.id === selectedId
  )

  const selectedPhotos = selectedId !== null
    ? photosByApartment[selectedId] ?? []
    : []

  const currentPhoto = selectedPhotos[activePhotoIndex]

  const today = todayString()
  const nights = getNights(checkIn, checkOut)

  const validDates = Boolean(
    checkIn &&
    checkOut &&
    checkIn >= today &&
    checkOut > checkIn &&
    nights > 0 &&
    nights <= 90
  )

  const validGuestCount = Boolean(
    selectedApartment &&
    Number.isInteger(Number(guestCount)) &&
    Number(guestCount) >= 1 &&
    Number(guestCount) <= selectedApartment.capacity
  )

  const estimatedTotal = selectedApartment
    ? selectedApartment.price * nights
    : 0

  const canRequest = Boolean(
    availability?.available &&
    validDates &&
    validGuestCount &&
    !checking &&
    !submitting &&
    !submitted
  )

  function openDetails(id: number) {
    submissionRequest.current?.abort()
    clearAvailability()

    setSelectedId(id)
    setActivePhotoIndex(0)
    setLightboxOpen(false)

    setCheckIn('')
    setCheckOut('')
    setGuestName('')
    setGuestPhone('')
    setGuestEmail('')
    setSubmitted(null)

    window.scrollTo({ top: 0, behavior: 'smooth' })
  }

  function closeDetails() {
    submissionRequest.current?.abort()
    clearAvailability()

    setSelectedId(null)
    setSubmitted(null)
    setLightboxOpen(false)
  }

  function selectPhoto(index: number) {
    setActivePhotoIndex(index)
  }

  function changePhoto(direction: number) {
    if (selectedPhotos.length === 0) return

    setActivePhotoIndex((current) => (
      current + direction + selectedPhotos.length
    ) % selectedPhotos.length)
  }

  async function checkAvailability() {
    if (
      !selectedApartment ||
      !validDates ||
      !validGuestCount ||
      submitting ||
      submitted
    ) return

    clearAvailability()

    const controller = new AbortController()
    availabilityRequest.current = controller
    setChecking(true)

    try {
      const params = new URLSearchParams({
        checkIn,
        checkOut
      })

      const response = await fetch(
        `${API_URL}/api/public/apartments/${selectedApartment.id}/availability?${params}`,
        { signal: controller.signal }
      )

      if (!response.ok) {
        throw new Error(await getError(response))
      }

      const result: Availability = await response.json()

      if (!controller.signal.aborted) {
        setAvailability(result)
      }
    } catch (err) {
      if (!controller.signal.aborted) {
        setAvailabilityError(
          err instanceof Error
            ? err.message
            : 'Müsaitlik kontrol edilemedi.'
        )
      }
    } finally {
      if (!controller.signal.aborted) {
        setChecking(false)
        availabilityRequest.current = null
      }
    }
  }

  async function submitBookingRequest(
    event: FormEvent<HTMLFormElement>
  ) {
    event.preventDefault()

    if (!selectedApartment || !canRequest) return

    const name = guestName.trim()
    const phone = guestPhone.trim()
    const email = guestEmail.trim()

    if (
      name.length < 2 ||
      phone.length < 7 ||
      !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)
    ) {
      setSubmissionError(
        'Lütfen geçerli ad, telefon ve e-posta bilgilerini gir.'
      )
      return
    }

    setSubmissionError('')
    setSubmitting(true)

    const controller = new AbortController()
    submissionRequest.current = controller

    try {
      const response = await fetch(
        `${API_URL}/api/public/booking-requests`,
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json'
          },
          signal: controller.signal,
          body: JSON.stringify({
            apartmentId: selectedApartment.id,
            guestName: name,
            guestPhone: phone,
            guestEmail: email,
            guestCount: Number(guestCount),
            checkIn,
            checkOut
          })
        }
      )

      if (!response.ok) {
        throw new Error(await getError(response))
      }

      const result: BookingRequestCreated =
        await response.json()

      if (!controller.signal.aborted) {
        setSubmitted(result)
        setAvailability(null)
      }
    } catch (err) {
      if (!controller.signal.aborted) {
        setSubmissionError(
          err instanceof Error
            ? err.message
            : 'Talep gönderilemedi.'
        )
      }
    } finally {
      if (!controller.signal.aborted) {
        setSubmitting(false)
        submissionRequest.current = null
      }
    }
  }

  return (
    <div className="staylocal">
      <style>{`
        .staylocal {
          min-height: 100vh;
          background: #f8fafc;
          color: #0f172a;
          font-family: Arial, sans-serif;
        }

        .staylocal * {
          box-sizing: border-box;
        }

        .staylocal-header {
          display: flex;
          justify-content: space-between;
          align-items: center;
          padding: 20px 7%;
          background: white;
          border-bottom: 1px solid #e2e8f0;
        }

        .staylocal-logo {
          background: none;
          border: none;
          color: #2563eb;
          font-size: 26px;
          font-weight: 800;
          cursor: pointer;
        }

        .staylocal-hero {
          background: linear-gradient(120deg, #0f172a, #1d4ed8);
          color: white;
          text-align: center;
          padding: 70px 20px;
        }

        .staylocal-hero h1 {
          color: white;
          font-size: clamp(30px, 5vw, 48px);
          margin: 0 0 15px;
        }

        .staylocal-hero p {
          color: #dbeafe;
        }

        .staylocal-container {
          max-width: 1180px;
          margin: auto;
          padding: 36px 20px 80px;
        }

        .staylocal-filters {
          display: flex;
          flex-wrap: wrap;
          gap: 16px;
          padding: 22px;
          background: white;
          border: 1px solid #e2e8f0;
          border-radius: 16px;
          margin-bottom: 36px;
        }

        .staylocal label {
          display: flex;
          flex-direction: column;
          gap: 8px;
          font-weight: 600;
          font-size: 14px;
        }

        .staylocal-filters label {
          flex: 1;
          min-width: 170px;
        }

        .staylocal input,
        .staylocal select {
          width: 100%;
          padding: 12px;
          border: 1px solid #cbd5e1;
          border-radius: 9px;
          background: white;
          color: #0f172a;
          font-size: 15px;
        }

        .staylocal-grid {
          display: grid;
          grid-template-columns:
            repeat(auto-fill, minmax(270px, 1fr));
          gap: 24px;
          margin-top: 24px;
        }

        .staylocal-card {
          background: white;
          border: 1px solid #e2e8f0;
          border-radius: 18px;
          overflow: hidden;
          box-shadow: 0 8px 24px rgba(0,0,0,0.04);
        }

        .staylocal-card-photo {
          width: 100%;
          height: 210px;
          display: block;
          object-fit: cover;
        }

        .staylocal-placeholder {
          min-height: 210px;
          display: flex;
          justify-content: center;
          align-items: center;
          background: linear-gradient(
            130deg, #bfdbfe, #e0f2fe
          );
          color: #1e40af;
          font-weight: 700;
        }

        .staylocal-card-content {
          padding: 22px;
        }

        .staylocal-card-content h3 {
          margin: 0 0 10px;
        }

        .staylocal-muted {
          color: #64748b;
        }

        .staylocal-card-footer {
          display: flex;
          justify-content: space-between;
          align-items: center;
          gap: 12px;
          flex-wrap: wrap;
          margin-top: 22px;
        }

        .staylocal-price {
          color: #1d4ed8;
          font-weight: 800;
          font-size: 20px;
        }

        .staylocal-price small {
          display: block;
          color: #64748b;
          font-weight: 400;
          font-size: 12px;
        }

        .staylocal-button {
          background: #2563eb;
          color: white;
          border: 0;
          border-radius: 9px;
          padding: 12px 18px;
          font-weight: 600;
          cursor: pointer;
        }

        .staylocal-button:hover:not(:disabled) {
          background: #1d4ed8;
        }

        .staylocal-button:disabled {
          background: #94a3b8;
          cursor: not-allowed;
        }

        .staylocal-detail {
          background: white;
          border: 1px solid #dbeafe;
          border-radius: 18px;
          padding: 30px;
        }

        .staylocal-detail-header {
          display: flex;
          justify-content: space-between;
          align-items: center;
          flex-wrap: wrap;
          gap: 16px;
        }

        .staylocal-gallery {
          margin: 24px 0 30px;
        }

        .staylocal-gallery-main {
          position: relative;
          overflow: hidden;
          border-radius: 16px;
          background: #dbeafe;
        }

        .staylocal-gallery-main img {
          display: block;
          width: 100%;
          height: clamp(250px, 45vw, 490px);
          object-fit: cover;
          cursor: zoom-in;
        }

        .staylocal-gallery-nav {
          display: flex;
          justify-content: space-between;
          gap: 12px;
          margin-top: 12px;
        }

        .staylocal-gallery-nav button {
          padding: 9px 15px;
          border: 1px solid #cbd5e1;
          border-radius: 9px;
          background: white;
          color: #0f172a;
          cursor: pointer;
        }

        .staylocal-gallery-thumbnails {
          display: flex;
          gap: 10px;
          overflow-x: auto;
          margin-top: 14px;
          padding-bottom: 8px;
        }

        .staylocal-thumb {
          padding: 0;
          border: 3px solid transparent;
          border-radius: 10px;
          background: transparent;
          cursor: pointer;
          flex-shrink: 0;
          overflow: hidden;
        }

        .staylocal-thumb.active {
          border-color: #2563eb;
        }

        .staylocal-thumb img {
          display: block;
          width: 105px;
          height: 75px;
          object-fit: cover;
        }

        .staylocal-overview {
          display: grid;
          grid-template-columns: repeat(3, minmax(0, 1fr));
          gap: 14px;
          margin: 24px 0;
        }

        .staylocal-feature {
          background: #f8fafc;
          border: 1px solid #e2e8f0;
          border-radius: 12px;
          padding: 18px;
          text-align: center;
        }

        .staylocal-feature strong {
          display: block;
          margin-top: 8px;
          font-size: 20px;
        }

        .staylocal-amenities {
          display: flex;
          flex-wrap: wrap;
          gap: 10px;
          margin: 20px 0 30px;
        }

        .staylocal-amenity {
          padding: 10px 15px;
          border-radius: 30px;
          border: 1px solid #dbeafe;
          background: #eff6ff;
          font-size: 14px;
        }

        .staylocal-description {
          white-space: pre-line;
          line-height: 1.8;
          color: #475569;
        }

        .staylocal-booking {
          margin-top: 30px;
          padding: 24px;
          background: #f8fafc;
          border: 1px solid #e2e8f0;
          border-radius: 14px;
        }

        .staylocal-dates,
        .staylocal-form {
          display: grid;
          grid-template-columns: repeat(2, minmax(0, 1fr));
          gap: 16px;
          margin: 18px 0;
        }

        .staylocal-form .wide {
          grid-column: 1 / -1;
        }

        .staylocal-price-row {
          display: flex;
          justify-content: space-between;
          gap: 12px;
          padding: 12px 0;
          border-bottom: 1px solid #e2e8f0;
        }

        .staylocal-total {
          font-size: 22px;
          font-weight: 800;
          color: #1d4ed8;
        }

        .staylocal-request-box {
          background: white;
          padding: 22px;
          border: 1px solid #bfdbfe;
          border-radius: 14px;
          margin-top: 24px;
        }

        .staylocal-result {
          margin-top: 20px;
          padding: 18px;
          border-radius: 12px;
          border: 1px solid;
        }

        .staylocal-result.available {
          background: #f0fdf4;
          border-color: #86efac;
          color: #166534;
        }

        .staylocal-result.unavailable {
          background: #fef2f2;
          border-color: #fca5a5;
          color: #991b1b;
        }

        .staylocal-notice {
          padding: 18px;
          background: white;
          border: 1px solid #e2e8f0;
          border-radius: 12px;
        }

        .staylocal-lightbox {
          position: fixed;
          inset: 0;
          z-index: 10000;
          background: rgba(2, 6, 23, 0.95);
          display: flex;
          flex-direction: column;
          align-items: center;
          justify-content: center;
          padding: 25px;
          gap: 16px;
        }

        .staylocal-lightbox img {
          max-width: min(1100px, 95vw);
          max-height: 75vh;
          object-fit: contain;
          border-radius: 10px;
        }

        .staylocal-lightbox button {
          border: 1px solid #64748b;
          background: #1e293b;
          color: white;
          border-radius: 10px;
          padding: 11px 18px;
          cursor: pointer;
        }

        .staylocal-lightbox-controls {
          display: flex;
          gap: 12px;
        }

        @media (max-width: 600px) {
          .staylocal-header {
            padding: 16px 20px;
          }

          .staylocal-detail {
            padding: 20px;
          }

          .staylocal-overview {
            grid-template-columns: 1fr 1fr;
          }

          .staylocal-dates,
          .staylocal-form {
            grid-template-columns: 1fr;
          }

          .staylocal-thumb img {
            width: 80px;
            height: 62px;
          }
        }
      `}</style>

      <header className="staylocal-header">
        <button
          className="staylocal-logo"
          type="button"
          onClick={closeDetails}
        >
          StayLocal
        </button>

        <span className="staylocal-muted">
          Konaklamanın yeni adresi
        </span>
      </header>

      <section className="staylocal-hero">
        <h1>Hayalindeki konaklamayı keşfet</h1>
        <p>Sana en uygun daireyi bul, tatilini planla.</p>
      </section>

      <main className="staylocal-container">
        {photoError && (
          <p role="alert" className="staylocal-notice">
            {photoError}
          </p>
        )}

        {selectedApartment ? (
          <section className="staylocal-detail">
            <div className="staylocal-detail-header">
              <div>
                <h2>{selectedApartment.name}</h2>
                <p className="staylocal-muted">
                  📍 {selectedApartment.location}
                </p>
              </div>

              <button
                type="button"
                className="staylocal-button"
                onClick={closeDetails}
              >
                ← Tüm Daireler
              </button>
            </div>

            <div className="staylocal-gallery">
              {currentPhoto ? (
                <>
                  <div className="staylocal-gallery-main">
                    <img
                      src={photoUrl(currentPhoto)}
                      alt={
                        currentPhoto.altText ||
                        selectedApartment.name
                      }
                      onClick={() => setLightboxOpen(true)}
                      title="Fotoğrafı büyüt"
                    />
                  </div>

                  <div className="staylocal-gallery-nav">
                    <button
                      type="button"
                      onClick={() => changePhoto(-1)}
                      disabled={selectedPhotos.length < 2}
                    >
                      ← Önceki
                    </button>

                    <span className="staylocal-muted">
                      {activePhotoIndex + 1} / {selectedPhotos.length}
                    </span>

                    <button
                      type="button"
                      onClick={() => changePhoto(1)}
                      disabled={selectedPhotos.length < 2}
                    >
                      Sonraki →
                    </button>
                  </div>

                  {selectedPhotos.length > 1 && (
                    <div className="staylocal-gallery-thumbnails">
                      {selectedPhotos.map((photo, index) => (
                        <button
                          key={photo.id}
                          type="button"
                          className={`staylocal-thumb ${
                            activePhotoIndex === index ? 'active' : ''
                          }`}
                          onClick={() => selectPhoto(index)}
                          aria-label={`Fotoğraf ${index + 1}`}
                        >
                          <img
                            src={photoUrl(photo)}
                            alt={
                              photo.altText ||
                              `${selectedApartment.name} ${index + 1}`
                            }
                            loading="lazy"
                          />
                        </button>
                      ))}
                    </div>
                  )}

                  {currentPhoto.altText && (
                    <p className="staylocal-muted">
                      {currentPhoto.altText}
                    </p>
                  )}
                </>
              ) : (
                <div className="staylocal-placeholder">
                  Bu daireye henüz fotoğraf eklenmemiş.
                </div>
              )}
            </div>

            <h3>Daire hakkında</h3>

            <p className="staylocal-description">
              {selectedApartment.description ||
                'Bu daire için henüz açıklama eklenmemiş.'}
            </p>

            <div className="staylocal-overview">
              <div className="staylocal-feature">
                🛏️ Yatak Odası
                <strong>{selectedApartment.bedrooms ?? 1}</strong>
              </div>

              <div className="staylocal-feature">
                🛌 Yatak
                <strong>{selectedApartment.beds ?? 1}</strong>
              </div>

              <div className="staylocal-feature">
                🚿 Banyo
                <strong>{selectedApartment.bathrooms ?? 1}</strong>
              </div>
            </div>

            <h3>Konaklama özellikleri</h3>

            {selectedApartment.amenities?.length ? (
              <div className="staylocal-amenities">
                {selectedApartment.amenities.map((item) => (
                  <span key={item} className="staylocal-amenity">
                    {amenityIcons[item] ?? '✓'} {item}
                  </span>
                ))}
              </div>
            ) : (
              <p className="staylocal-muted">
                Henüz konaklama özelliği belirtilmemiş.
              </p>
            )}

            <h3>Konaklama bilgileri</h3>
            <p>👥 En fazla {selectedApartment.capacity} misafir</p>

            <label style={{ maxWidth: 220 }}>
              Konaklayacak kişi sayısı
              <select
                value={guestCount}
                onChange={(event) => {
                  clearAvailability()
                  setGuestCount(event.target.value)
                }}
              >
                {Array.from(
                  { length: selectedApartment.capacity },
                  (_, index) => (
                    <option key={index + 1} value={index + 1}>
                      {index + 1} misafir
                    </option>
                  )
                )}
              </select>
            </label>

            <div className="staylocal-booking">
              <h3>Tarih ve fiyat bilgileri</h3>

              <p className="staylocal-muted">
                Konaklama tarihlerini seçerek müsaitliği kontrol et.
              </p>

              <div className="staylocal-dates">
                <label>
                  Giriş Tarihi
                  <input
                    type="date"
                    min={today}
                    value={checkIn}
                    onChange={(event) => {
                      clearAvailability()

                      const next = event.target.value
                      setCheckIn(next)

                      if (checkOut && checkOut <= next) {
                        setCheckOut('')
                      }
                    }}
                  />
                </label>

                <label>
                  Çıkış Tarihi
                  <input
                    type="date"
                    min={checkIn || today}
                    value={checkOut}
                    onChange={(event) => {
                      clearAvailability()
                      setCheckOut(event.target.value)
                    }}
                  />
                </label>
              </div>

              <div className="staylocal-price-row">
                <span>Gecelik fiyat</span>
                <strong>
                  {formatPrice(selectedApartment.price)}
                </strong>
              </div>

              <div className="staylocal-price-row">
                <span>Gece sayısı</span>
                <strong>{nights}</strong>
              </div>

              <div className="staylocal-price-row">
                <span>Tahmini toplam</span>
                <strong className="staylocal-total">
                  {formatPrice(estimatedTotal)}
                </strong>
              </div>

              {nights > 90 && (
                <p style={{ color: '#dc2626' }}>
                  En fazla 90 gecelik konaklama talebi oluşturabilirsin.
                </p>
              )}

              <button
                type="button"
                className="staylocal-button"
                disabled={
                  !validDates ||
                  !validGuestCount ||
                  checking ||
                  submitting ||
                  Boolean(submitted)
                }
                onClick={() => void checkAvailability()}
                style={{ marginTop: 20 }}
              >
                {checking
                  ? 'Kontrol ediliyor...'
                  : 'Müsaitliği Kontrol Et'}
              </button>

              {availabilityError && (
                <p role="alert" style={{ color: '#dc2626' }}>
                  {availabilityError}
                </p>
              )}

              {availability && (
                <div
                  role="status"
                  className={`staylocal-result ${
                    availability.available
                      ? 'available'
                      : 'unavailable'
                  }`}
                >
                  <strong>
                    {availability.available
                      ? '✓ Daire seçtiğin tarihlerde müsait!'
                      : '✕ Daire seçtiğin tarihlerde dolu.'}
                  </strong>

                  {availability.available ? (
                    <p>
                      {availability.nights} gece için toplam:{' '}
                      <strong>
                        {formatPrice(availability.totalPrice)}
                      </strong>
                    </p>
                  ) : (
                    <p>Farklı tarihler deneyebilirsin.</p>
                  )}
                </div>
              )}

              <p className="staylocal-muted">
                Müsaitlik kontrolü rezervasyon garantisi değildir.
                Rezervasyon işletme onayından sonra kesinleşir.
              </p>

              {availability?.available && !submitted && (
                <section className="staylocal-request-box">
                  <h3>Rezervasyon Talebi Gönder</h3>

                  <p className="staylocal-muted">
                    İşletmenin değerlendirmesi için iletişim
                    bilgilerini gir.
                  </p>

                  <form
                    className="staylocal-form"
                    onSubmit={(event) =>
                      void submitBookingRequest(event)
                    }
                  >
                    <label className="wide">
                      Ad Soyad
                      <input
                        type="text"
                        autoComplete="name"
                        required
                        minLength={2}
                        maxLength={150}
                        value={guestName}
                        onChange={(event) =>
                          setGuestName(event.target.value)
                        }
                        disabled={submitting}
                      />
                    </label>

                    <label>
                      Telefon Numarası
                      <input
                        type="tel"
                        autoComplete="tel"
                        required
                        minLength={7}
                        maxLength={30}
                        value={guestPhone}
                        onChange={(event) =>
                          setGuestPhone(event.target.value)
                        }
                        disabled={submitting}
                      />
                    </label>

                    <label>
                      E-posta Adresi
                      <input
                        type="email"
                        autoComplete="email"
                        required
                        maxLength={254}
                        value={guestEmail}
                        onChange={(event) =>
                          setGuestEmail(event.target.value)
                        }
                        disabled={submitting}
                      />
                    </label>

                    <div className="wide">
                      <button
                        type="submit"
                        className="staylocal-button"
                        disabled={!canRequest}
                      >
                        {submitting
                          ? 'Gönderiliyor...'
                          : 'Rezervasyon Talebi Gönder'}
                      </button>
                    </div>
                  </form>
                </section>
              )}

              {submissionError && (
                <p role="alert" style={{ color: '#dc2626' }}>
                  {submissionError}
                </p>
              )}

              {submitted && (
                <div className="staylocal-result available" role="status">
                  <strong>✓ Rezervasyon talebin alındı!</strong>
                  <p>Durum: Pending (İnceleniyor)</p>
                  <p>
                    Talep numarası: <code>{submitted.id}</code>
                  </p>
                  <p>Bu mesaj kesin rezervasyon onayı değildir.</p>
                </div>
              )}
            </div>
          </section>
        ) : (
          <>
            <div className="staylocal-filters">
              <label>
                Konum veya daire adı
                <input
                  type="search"
                  placeholder="Örn. Demre, Kaş..."
                  value={search}
                  onChange={(event) =>
                    setSearch(event.target.value)
                  }
                />
              </label>

              <label>
                Misafir sayısı
                <select
                  value={guestCount}
                  onChange={(event) =>
                    setGuestCount(event.target.value)
                  }
                >
                  {Array.from({ length: 12 }, (_, index) => (
                    <option key={index + 1} value={index + 1}>
                      {index + 1} misafir
                    </option>
                  ))}
                </select>
              </label>
            </div>

            <h2>Konaklama seçenekleri</h2>

            <p className="staylocal-muted">
              {filteredApartments.length} daire bulundu
            </p>

            {loading && (
              <p className="staylocal-notice">
                Daireler yükleniyor...
              </p>
            )}

            {error && (
              <p role="alert" className="staylocal-notice">
                {error}
              </p>
            )}

            {!loading && !error && (
              <div className="staylocal-grid">
                {filteredApartments.map((apartment) => {
                  const coverPhoto =
                    photosByApartment[apartment.id]?.[0]

                  return (
                    <article
                      className="staylocal-card"
                      key={apartment.id}
                    >
                      {coverPhoto ? (
                        <img
                          className="staylocal-card-photo"
                          src={photoUrl(coverPhoto)}
                          alt={
                            coverPhoto.altText ||
                            apartment.name
                          }
                          loading="lazy"
                        />
                      ) : (
                        <div className="staylocal-placeholder">
                          Daire fotoğrafı
                        </div>
                      )}

                      <div className="staylocal-card-content">
                        <h3>{apartment.name}</h3>

                        <p className="staylocal-muted">
                          📍 {apartment.location}
                        </p>

                        <p className="staylocal-muted">
                          👥 {apartment.capacity} kişilik
                        </p>

                        <p className="staylocal-muted">
                          🛏️ {apartment.bedrooms ?? 1} yatak odası
                          {' · '}
                          🚿 {apartment.bathrooms ?? 1} banyo
                        </p>

                        {apartment.description && (
                          <p className="staylocal-muted">
                            {apartment.description.length > 110
                              ? `${apartment.description.slice(0, 110)}...`
                              : apartment.description}
                          </p>
                        )}

                        <div className="staylocal-card-footer">
                          <div className="staylocal-price">
                            {formatPrice(apartment.price)}
                            <small>gecelik</small>
                          </div>

                          <button
                            type="button"
                            className="staylocal-button"
                            onClick={() =>
                              openDetails(apartment.id)
                            }
                          >
                            Detayları Gör
                          </button>
                        </div>
                      </div>
                    </article>
                  )
                })}
              </div>
            )}

            {!loading &&
              !error &&
              filteredApartments.length === 0 && (
                <p className="staylocal-notice">
                  Aradığın kriterlere uygun daire bulunamadı.
                </p>
              )}
          </>
        )}
      </main>

      {lightboxOpen && currentPhoto && (
        <div
          className="staylocal-lightbox"
          role="dialog"
          aria-modal="true"
          aria-label="Fotoğraf görüntüleyici"
        >
          <button
            type="button"
            onClick={() => setLightboxOpen(false)}
          >
            ✕ Fotoğrafı Kapat
          </button>

          <img
            src={photoUrl(currentPhoto)}
            alt={
              currentPhoto.altText ||
              selectedApartment?.name ||
              'Daire fotoğrafı'
            }
          />

          <div className="staylocal-lightbox-controls">
            <button
              type="button"
              onClick={() => changePhoto(-1)}
              disabled={selectedPhotos.length < 2}
            >
              ← Önceki
            </button>

            <button
              type="button"
              onClick={() => changePhoto(1)}
              disabled={selectedPhotos.length < 2}
            >
              Sonraki →
            </button>
          </div>

          <span style={{ color: 'white' }}>
            {activePhotoIndex + 1} / {selectedPhotos.length}
          </span>
        </div>
      )}
    </div>
  )
}


