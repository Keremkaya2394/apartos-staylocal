
import { useEffect, useRef, useState } from 'react'
import type { FormEvent } from 'react'
import { apiFetch } from '../lib/api'

type Apartment = {
  id: number
  name: string
  location: string
}

type Details = {
  apartmentId: number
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

const API_URL = (
  import.meta.env.VITE_API_URL ||
  'http://127.0.0.1:8001'
).replace(/\/$/, '')

const MAX_FILE_SIZE = 8 * 1024 * 1024

const amenityOptions = [
  'Wi-Fi',
  'Klima',
  'Otopark',
  'Mutfak',
  'Çamaşır Makinesi',
  'TV',
  'Balkon',
  'Deniz Manzarası',
  'Havuz'
]

async function readError(response: Response) {
  try {
    const data: { detail?: unknown } = await response.json()

    if (typeof data.detail === 'string') {
      return data.detail
    }

    if (Array.isArray(data.detail)) {
      return data.detail
        .map((item: { msg?: string }) =>
          item.msg || 'Geçersiz alan'
        )
        .join(', ')
    }
  } catch {
    // Non-JSON response.
  }

  return `Sunucu hatası (${response.status})`
}

export default function ApartmentDetailsEditor() {
  const [apartments, setApartments] = useState<Apartment[]>([])
  const [selectedId, setSelectedId] = useState('')

  const [details, setDetails] = useState<Details | null>(null)
  const [photos, setPhotos] = useState<ApartmentPhoto[]>([])

  const [loading, setLoading] = useState(false)
  const [saving, setSaving] = useState(false)
  const [uploading, setUploading] = useState(false)
  const [deletingId, setDeletingId] = useState<string | null>(null)

  const [selectedFile, setSelectedFile] = useState<File | null>(null)
  const [photoDescription, setPhotoDescription] = useState('')

  const [error, setError] = useState('')
  const [message, setMessage] = useState('')
  const [photoError, setPhotoError] = useState('')
  const [photoMessage, setPhotoMessage] = useState('')

  const fileInputRef = useRef<HTMLInputElement | null>(null)

  const busy = saving || uploading || deletingId !== null

  useEffect(() => {
    const controller = new AbortController()

    async function loadApartments() {
      try {
        const response = await apiFetch('/api/apartments', {
          signal: controller.signal
        })

        if (!response.ok) {
          throw new Error(await readError(response))
        }

        const data: Apartment[] = await response.json()

        if (!controller.signal.aborted) {
          setApartments(data)
        }
      } catch (err) {
        if (!controller.signal.aborted) {
          setError(
            err instanceof Error
              ? err.message
              : 'Daireler yüklenemedi.'
          )
        }
      }
    }

    void loadApartments()

    return () => controller.abort()
  }, [])

  useEffect(() => {
    setDetails(null)
    setPhotos([])
    setError('')
    setMessage('')
    setPhotoError('')
    setPhotoMessage('')
    setSelectedFile(null)
    setPhotoDescription('')

    if (fileInputRef.current) {
      fileInputRef.current.value = ''
    }

    if (!selectedId) return

    const controller = new AbortController()

    async function loadSelectedApartment() {
      try {
        setLoading(true)

        const [detailsResponse, photosResponse] =
          await Promise.all([
            apiFetch(
              `/api/admin/apartments/${selectedId}/details`,
              { signal: controller.signal }
            ),
            apiFetch(
              `/api/public/apartments/${selectedId}/photos`,
              { signal: controller.signal }
            )
          ])

        if (!detailsResponse.ok) {
          throw new Error(await readError(detailsResponse))
        }

        if (!photosResponse.ok) {
          throw new Error(await readError(photosResponse))
        }

        const detailsData: Details = await detailsResponse.json()

        const photoData: ApartmentPhoto[] =
          await photosResponse.json()

        if (!controller.signal.aborted) {
          setDetails(detailsData)
          setPhotos(photoData)
        }
      } catch (err) {
        if (!controller.signal.aborted) {
          setError(
            err instanceof Error
              ? err.message
              : 'Daire bilgileri yüklenemedi.'
          )
        }
      } finally {
        if (!controller.signal.aborted) {
          setLoading(false)
        }
      }
    }

    void loadSelectedApartment()

    return () => controller.abort()
  }, [selectedId])

  function changeNumber(
    field: 'bedrooms' | 'beds' | 'bathrooms',
    value: string
  ) {
    setDetails((current) =>
      current
        ? {
            ...current,
            [field]: Number(value)
          }
        : current
    )
  }

  function toggleAmenity(
    value: string,
    checked: boolean
  ) {
    setDetails((current) => {
      if (!current) return null

      return {
        ...current,
        amenities: checked
          ? [...current.amenities, value]
          : current.amenities.filter(
              (item) => item !== value
            )
      }
    })
  }

  async function saveDetails(
    event: FormEvent<HTMLFormElement>
  ) {
    event.preventDefault()

    if (!details || busy) return

    setError('')
    setMessage('')

    try {
      setSaving(true)

      const response = await apiFetch(
        `/api/admin/apartments/${details.apartmentId}/details`,
        {
          method: 'PUT',
          headers: {
            'Content-Type': 'application/json'
          },
          body: JSON.stringify({
            description: details.description,
            bedrooms: details.bedrooms,
            beds: details.beds,
            bathrooms: details.bathrooms,
            amenities: details.amenities
          })
        }
      )

      if (!response.ok) {
        throw new Error(await readError(response))
      }

      const result: Details = await response.json()

      setDetails(result)
      setMessage('Daire detayları başarıyla kaydedildi!')
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Daire detayları kaydedilemedi.'
      )
    } finally {
      setSaving(false)
    }
  }

  function choosePhoto(file: File | undefined) {
    setPhotoError('')
    setPhotoMessage('')
    setSelectedFile(null)

    if (!file) return

    const allowedTypes = [
      'image/jpeg',
      'image/png',
      'image/webp'
    ]

    if (!allowedTypes.includes(file.type)) {
      setPhotoError(
        'Yalnızca JPEG, PNG veya WebP fotoğraf seçebilirsin.'
      )
      return
    }

    if (file.size > MAX_FILE_SIZE) {
      setPhotoError(
        'Fotoğraf boyutu en fazla 8 MB olabilir.'
      )
      return
    }

    setSelectedFile(file)
  }

  async function uploadPhoto(
    event: FormEvent<HTMLFormElement>
  ) {
    event.preventDefault()

    if (!selectedId || !selectedFile || busy) return

    setPhotoError('')
    setPhotoMessage('')

    try {
      setUploading(true)

      const formData = new FormData()
      formData.append('file', selectedFile)
      formData.append('altText', photoDescription.trim())

      const response = await apiFetch(
        `/api/public/apartments/${selectedId}/photos`,
        {
          method: 'POST',
          body: formData
        }
      )

      // FormData için Content-Type elle ayarlanmamalıdır.
      // Tarayıcı multipart boundary bilgisini ekler.

      if (!response.ok) {
        throw new Error(await readError(response))
      }

      const uploadedPhoto: ApartmentPhoto =
        await response.json()

      setPhotos((current) => [
        ...current,
        uploadedPhoto
      ])

      setSelectedFile(null)
      setPhotoDescription('')

      if (fileInputRef.current) {
        fileInputRef.current.value = ''
      }

      setPhotoMessage(
        'Fotoğraf başarıyla yüklendi!'
      )
    } catch (err) {
      setPhotoError(
        err instanceof Error
          ? err.message
          : 'Fotoğraf yüklenemedi.'
      )
    } finally {
      setUploading(false)
    }
  }

  async function deletePhoto(photo: ApartmentPhoto) {
    if (!selectedId || busy) return

    const confirmed = window.confirm(
      'Bu fotoğrafı kalıcı olarak silmek istiyor musun?'
    )

    if (!confirmed) return

    setPhotoError('')
    setPhotoMessage('')

    try {
      setDeletingId(photo.id)

      const response = await apiFetch(
        `/api/public/apartments/${selectedId}/photos/${photo.id}`,
        {
          method: 'DELETE'
        }
      )

      if (!response.ok) {
        throw new Error(await readError(response))
      }

      setPhotos((current) =>
        current.filter(
          (item) => item.id !== photo.id
        )
      )

      setPhotoMessage('Fotoğraf silindi.')
    } catch (err) {
      setPhotoError(
        err instanceof Error
          ? err.message
          : 'Fotoğraf silinemedi.'
      )
    } finally {
      setDeletingId(null)
    }
  }

  return (
    <section
      className="apartment-form-section"
      style={{ marginTop: 28 }}
    >
      <h2>Daire Detayları ve Fotoğraflar</h2>

      <p className="muted-text">
        Daire açıklamalarını, özelliklerini ve fotoğraflarını
        StayLocal müşteri sitesi için düzenle.
      </p>

      <div className="apartment-form">
        <label htmlFor="details-apartment">
          Düzenlenecek daire
        </label>

        <select
          id="details-apartment"
          value={selectedId}
          onChange={(event) =>
            setSelectedId(event.target.value)
          }
          disabled={busy}
        >
          <option value="">Daire seç...</option>

          {apartments.map((apartment) => (
            <option
              key={apartment.id}
              value={apartment.id}
            >
              {apartment.name} — {apartment.location}
            </option>
          ))}
        </select>
      </div>

      {loading && (
        <p role="status">Daire bilgileri yükleniyor...</p>
      )}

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

      {details && !loading && (
        <>
          <form
            className="apartment-form"
            onSubmit={saveDetails}
          >
            <h3>Daire Bilgileri</h3>

            <label htmlFor="apartment-description">
              Daire açıklaması
            </label>

            <textarea
              id="apartment-description"
              rows={5}
              maxLength={5000}
              value={details.description}
              placeholder="Dairenin konumu, manzarası ve özellikleri..."
              onChange={(event) =>
                setDetails({
                  ...details,
                  description: event.target.value
                })
              }
              disabled={busy}
              style={{
                width: '100%',
                padding: 12,
                borderRadius: 8,
                border: '1px solid #cbd5e1'
              }}
            />

            <div
              style={{
                display: 'grid',
                gridTemplateColumns:
                  'repeat(auto-fit, minmax(140px, 1fr))',
                gap: 16
              }}
            >
              {(['bedrooms', 'beds', 'bathrooms'] as const).map(
                (field) => (
                  <label
                    key={field}
                    style={{
                      display: 'grid',
                      gap: 8
                    }}
                  >
                    {field === 'bedrooms'
                      ? 'Yatak Odası'
                      : field === 'beds'
                        ? 'Yatak'
                        : 'Banyo'}

                    <input
                      type="number"
                      min={0}
                      max={field === 'beds' ? 100 : 50}
                      step={1}
                      value={details[field]}
                      onChange={(event) =>
                        changeNumber(
                          field,
                          event.target.value
                        )
                      }
                      disabled={busy}
                      required
                    />
                  </label>
                )
              )}
            </div>

            <fieldset
              style={{
                border: '1px solid #e2e8f0',
                borderRadius: 10,
                padding: 16
              }}
              disabled={busy}
            >
              <legend>Konaklama Özellikleri</legend>

              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns:
                    'repeat(auto-fit, minmax(160px, 1fr))',
                  gap: 12
                }}
              >
                {amenityOptions.map((item) => (
                  <label
                    key={item}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: 8
                    }}
                  >
                    <input
                      type="checkbox"
                      checked={details.amenities.includes(item)}
                      onChange={(event) =>
                        toggleAmenity(
                          item,
                          event.target.checked
                        )
                      }
                    />

                    {item}
                  </label>
                ))}
              </div>
            </fieldset>

            <button
              type="submit"
              disabled={busy}
            >
              {saving
                ? 'Kaydediliyor...'
                : 'Daire Detaylarını Kaydet'}
            </button>
          </form>

          <div style={{ marginTop: 36 }}>
            <h3>Daire Fotoğrafları</h3>

            <p className="muted-text">
              JPEG, PNG veya WebP formatında, en fazla
              8 MB boyutunda fotoğraflar yükleyebilirsin.
            </p>

            <form
              className="apartment-form"
              onSubmit={uploadPhoto}
            >
              <label htmlFor="apartment-photo">
                Bilgisayardan fotoğraf seç
              </label>

              <input
                id="apartment-photo"
                ref={fileInputRef}
                type="file"
                accept="image/jpeg,image/png,image/webp"
                onChange={(event) =>
                  choosePhoto(event.target.files?.[0])
                }
                disabled={busy}
              />

              {selectedFile && (
                <p className="muted-text">
                  Seçilen dosya: {selectedFile.name}
                  {' · '}
                  {(selectedFile.size / 1024 / 1024).toFixed(2)} MB
                </p>
              )}

              <label htmlFor="photo-description">
                Fotoğraf açıklaması
              </label>

              <input
                id="photo-description"
                type="text"
                maxLength={200}
                placeholder="Örn. Deniz manzaralı balkon"
                value={photoDescription}
                onChange={(event) =>
                  setPhotoDescription(event.target.value)
                }
                disabled={busy}
              />

              <button
                type="submit"
                disabled={busy || !selectedFile}
              >
                {uploading
                  ? 'Fotoğraf yükleniyor...'
                  : 'Fotoğrafı Yükle'}
              </button>
            </form>

            {photoError && (
              <p role="alert" style={{ color: '#dc2626' }}>
                {photoError}
              </p>
            )}

            {photoMessage && (
              <p role="status" style={{ color: '#15803d' }}>
                {photoMessage}
              </p>
            )}

            <h3 style={{ marginTop: 28 }}>
              Yüklenen Fotoğraflar ({photos.length})
            </h3>

            {photos.length === 0 ? (
              <p className="muted-text">
                Bu daireye henüz fotoğraf yüklenmemiş.
              </p>
            ) : (
              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns:
                    'repeat(auto-fill, minmax(220px, 1fr))',
                  gap: 18,
                  marginTop: 18
                }}
              >
                {photos.map((photo) => (
                  <div
                    key={photo.id}
                    style={{
                      border: '1px solid #e2e8f0',
                      borderRadius: 12,
                      overflow: 'hidden',
                      background: 'white'
                    }}
                  >
                    <img
                      src={`${API_URL}${photo.url}`}
                      alt={photo.altText || 'Daire fotoğrafı'}
                      loading="lazy"
                      style={{
                        display: 'block',
                        width: '100%',
                        height: 170,
                        objectFit: 'cover'
                      }}
                    />

                    <div style={{ padding: 14 }}>
                      <p style={{ marginTop: 0 }}>
                        {photo.altText ||
                          'Açıklama eklenmemiş'}
                      </p>

                      <button
                        type="button"
                        disabled={busy}
                        onClick={() =>
                          void deletePhoto(photo)
                        }
                        style={{
                          background: '#dc2626',
                          color: 'white',
                          border: 'none',
                          borderRadius: 8,
                          padding: '10px 14px',
                          cursor: busy
                            ? 'not-allowed'
                            : 'pointer'
                        }}
                      >
                        {deletingId === photo.id
                          ? 'Siliniyor...'
                          : 'Fotoğrafı Sil'}
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </>
      )}
    </section>
  )
}
