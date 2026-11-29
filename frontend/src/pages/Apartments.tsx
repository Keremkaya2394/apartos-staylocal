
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

type ApartmentInput = Omit<Apartment, 'id'>

async function getErrorMessage(
  response: Response
): Promise<string> {
  try {
    const data = await response.json()

    if (typeof data.detail === 'string') {
      return data.detail
    }
  } catch {
    // The server may return a non-JSON response.
  }

  return `Request failed (${response.status})`
}

function Apartments() {
  const [apartments, setApartments] = useState<Apartment[]>([])

  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [deletingId, setDeletingId] = useState<number | null>(null)

  const [editingId, setEditingId] = useState<number | null>(null)

  const [name, setName] = useState('')
  const [location, setLocation] = useState('')
  const [price, setPrice] = useState('')
  const [capacity, setCapacity] = useState('')

  const [error, setError] = useState('')
  const [success, setSuccess] = useState('')

  useEffect(() => {
    let active = true

    async function loadApartments() {
      try {
        setLoading(true)
        setError('')

        const response = await apiFetch(
          '/api/apartments'
        )

        if (!response.ok) {
          throw new Error(
            await getErrorMessage(response)
          )
        }

        const data: Apartment[] =
          await response.json()

        if (active) {
          setApartments(data)
        }
      } catch (err) {
        if (active) {
          setError(
            err instanceof Error
              ? `Could not load apartments: ${err.message}`
              : 'Could not load apartments.'
          )
        }
      } finally {
        if (active) {
          setLoading(false)
        }
      }
    }

    void loadApartments()

    return () => {
      active = false
    }
  }, [])

  function resetForm() {
    setEditingId(null)
    setName('')
    setLocation('')
    setPrice('')
    setCapacity('')
  }

  async function saveApartment(
    event: FormEvent<HTMLFormElement>
  ) {
    event.preventDefault()

    if (saving) return

    setError('')
    setSuccess('')

    const numericPrice = Number(price)
    const numericCapacity = Number(capacity)

    if (!name.trim() || !location.trim()) {
      setError('Please complete all fields.')
      return
    }

    if (
      !Number.isFinite(numericPrice) ||
      numericPrice <= 0
    ) {
      setError('Please enter a valid nightly price.')
      return
    }

    if (
      !Number.isInteger(numericCapacity) ||
      numericCapacity <= 0
    ) {
      setError(
        'Guest capacity must be a positive whole number.'
      )
      return
    }

    const apartmentData: ApartmentInput = {
      name: name.trim(),
      location: location.trim(),
      price: numericPrice,
      capacity: numericCapacity
    }

    const isEditing = editingId !== null

    const endpoint = isEditing
      ? `/api/apartments/${editingId}`
      : '/api/apartments'

    try {
      setSaving(true)

      const response = await apiFetch(endpoint, {
        method: isEditing ? 'PUT' : 'POST',
        headers: {
          'Content-Type': 'application/json'
        },
        body: JSON.stringify(apartmentData)
      })

      if (!response.ok) {
        throw new Error(
          await getErrorMessage(response)
        )
      }

      const savedApartment: Apartment =
        await response.json()

      if (isEditing) {
        setApartments((current) =>
          current.map((apartment) =>
            apartment.id === savedApartment.id
              ? savedApartment
              : apartment
          )
        )

        setSuccess(
          'Apartment updated successfully!'
        )
      } else {
        setApartments((current) => [
          ...current,
          savedApartment
        ])

        setSuccess(
          'Apartment added successfully!'
        )
      }

      resetForm()
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Could not save apartment.'
      )
    } finally {
      setSaving(false)
    }
  }

  function editApartment(apartment: Apartment) {
    setEditingId(apartment.id)
    setName(apartment.name)
    setLocation(apartment.location)
    setPrice(String(apartment.price))
    setCapacity(String(apartment.capacity))

    setError('')
    setSuccess('')

    window.scrollTo({
      top: 0,
      behavior: 'smooth'
    })
  }

  async function deleteApartment(id: number) {
    if (deletingId !== null || saving) return

    const confirmed = window.confirm(
      'Are you sure you want to permanently delete this apartment?'
    )

    if (!confirmed) return

    setError('')
    setSuccess('')

    try {
      setDeletingId(id)

      const response = await apiFetch(
        `/api/apartments/${id}`,
        {
          method: 'DELETE'
        }
      )

      if (!response.ok) {
        throw new Error(
          await getErrorMessage(response)
        )
      }

      setApartments((current) =>
        current.filter(
          (apartment) => apartment.id !== id
        )
      )

      if (editingId === id) {
        resetForm()
      }

      setSuccess(
        'Apartment deleted successfully!'
      )
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Could not delete apartment.'
      )
    } finally {
      setDeletingId(null)
    }
  }

  return (
    <div className="apartments-page">
      <h1>Apartment Management</h1>

      <p>
        Manage your apartments stored in PostgreSQL.
      </p>

      <section className="apartment-form-section">
        <h2>
          {editingId !== null
            ? 'Edit Apartment'
            : 'Add New Apartment'}
        </h2>

        <form
          className="apartment-form"
          onSubmit={saveApartment}
        >
          <input
            type="text"
            placeholder="Apartment name"
            aria-label="Apartment name"
            value={name}
            maxLength={150}
            onChange={(event) =>
              setName(event.target.value)
            }
            required
          />

          <input
            type="text"
            placeholder="Location"
            aria-label="Location"
            value={location}
            maxLength={200}
            onChange={(event) =>
              setLocation(event.target.value)
            }
            required
          />

          <input
            type="number"
            placeholder="Nightly price (TRY)"
            aria-label="Nightly price (TRY)"
            value={price}
            min="0.01"
            step="0.01"
            onChange={(event) =>
              setPrice(event.target.value)
            }
            required
          />

          <input
            type="number"
            placeholder="Guest capacity"
            aria-label="Guest capacity"
            value={capacity}
            min="1"
            step="1"
            onChange={(event) =>
              setCapacity(event.target.value)
            }
            required
          />

          <button
            type="submit"
            disabled={saving || loading}
          >
            {saving
              ? 'Saving...'
              : editingId !== null
                ? 'Save Changes'
                : 'Add Apartment'}
          </button>

          {editingId !== null && (
            <button
              type="button"
              className="delete-button"
              onClick={resetForm}
              disabled={saving}
            >
              Cancel Editing
            </button>
          )}
        </form>

        {error && (
          <p
            role="alert"
            style={{
              color: '#dc2626',
              marginTop: '15px'
            }}
          >
            {error}
          </p>
        )}

        {success && (
          <p
            role="status"
            style={{
              color: '#15803d',
              marginTop: '15px'
            }}
          >
            {success}
          </p>
        )}
      </section>

      <section className="apartment-list-section">
        <h2>
          My Apartments ({apartments.length})
        </h2>

        {loading && (
          <p role="status">
            Loading apartments...
          </p>
        )}

        {!loading &&
          apartments.length === 0 &&
          !error && (
            <p>
              No apartments found.
              Add your first apartment.
            </p>
          )}

        <div className="apartment-grid">
          {apartments.map((apartment) => (
            <article
              className="apartment-card"
              key={apartment.id}
            >
              <h3>{apartment.name}</h3>

              <p>
                📍 {apartment.location}
              </p>

              <p>
                👥 Capacity: {apartment.capacity} guests
              </p>

              <p>
                💰{' '}
                {apartment.price.toLocaleString('tr-TR')}
                {' '}₺ / night
              </p>

              <p
                style={{
                  fontSize: '12px',
                  color: '#94a3b8'
                }}
              >
                Apartment ID: {apartment.id}
              </p>

              <div
                style={{
                  display: 'flex',
                  gap: '10px',
                  flexWrap: 'wrap',
                  marginTop: '20px'
                }}
              >
                <button
                  type="button"
                  onClick={() =>
                    editApartment(apartment)
                  }
                  disabled={
                    saving ||
                    deletingId !== null
                  }
                  style={{
                    background: '#2563eb',
                    color: 'white',
                    border: 'none',
                    borderRadius: '8px',
                    padding: '10px 16px',
                    cursor: 'pointer'
                  }}
                >
                  Edit
                </button>

                <button
                  type="button"
                  className="delete-button"
                  disabled={
                    saving ||
                    deletingId !== null
                  }
                  onClick={() =>
                    void deleteApartment(apartment.id)
                  }
                >
                  {deletingId === apartment.id
                    ? 'Deleting...'
                    : 'Delete'}
                </button>
              </div>
            </article>
          ))}
        </div>
      </section>
    </div>
  )
}

export default Apartments
