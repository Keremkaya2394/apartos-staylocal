
import { useEffect, useState } from 'react'
import type { FormEvent } from 'react'

import { apiFetch } from '../lib/api'

type BusinessSettings = {
  businessName: string
  location: string
  email: string
  phone: string
  checkInTime: string
  checkOutTime: string
  description: string
}

const defaultSettings: BusinessSettings = {
  businessName: 'ApartOS Property',
  location: '',
  email: '',
  phone: '',
  checkInTime: '14:00',
  checkOutTime: '11:00',
  description: ''
}

async function getApiError(
  response: Response
): Promise<string> {
  try {
    const data = await response.json()

    if (typeof data.detail === 'string') {
      return data.detail
    }
  } catch {
    // The server may return a non-JSON error.
  }

  return `Request failed (${response.status})`
}

function Settings() {
  const [settings, setSettings] =
    useState<BusinessSettings>({
      ...defaultSettings
    })

  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')

  useEffect(() => {
    const controller = new AbortController()

    async function loadSettings() {
      try {
        setLoading(true)
        setError('')

        const response = await apiFetch(
          '/api/settings',
          { signal: controller.signal }
        )

        if (!response.ok) {
          throw new Error(
            await getApiError(response)
          )
        }

        const data: BusinessSettings =
          await response.json()

        if (!controller.signal.aborted) {
          setSettings(data)
        }
      } catch (err) {
        if (!controller.signal.aborted) {
          setError(
            err instanceof Error
              ? `Could not load settings: ${err.message}`
              : 'Could not connect to the backend.'
          )
        }
      } finally {
        if (!controller.signal.aborted) {
          setLoading(false)
        }
      }
    }

    void loadSettings()

    return () => controller.abort()
  }, [])

  function updateSetting(
    field: keyof BusinessSettings,
    value: string
  ) {
    setSettings((current) => ({
      ...current,
      [field]: value
    }))

    setMessage('')
    setError('')
  }

  async function sendSettings(
    data: BusinessSettings
  ): Promise<BusinessSettings> {
    const response = await apiFetch(
      '/api/settings',
      {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json'
        },
        body: JSON.stringify(data)
      }
    )

    if (!response.ok) {
      throw new Error(
        await getApiError(response)
      )
    }

    return await response.json() as BusinessSettings
  }

  async function saveSettings(
    event: FormEvent<HTMLFormElement>
  ) {
    event.preventDefault()

    if (saving) return

    setMessage('')
    setError('')

    if (!settings.businessName.trim()) {
      setError('Business name is required.')
      return
    }

    try {
      setSaving(true)

      const saved = await sendSettings({
        ...settings,
        businessName:
          settings.businessName.trim()
      })

      setSettings(saved)

      setMessage(
        'Settings saved to PostgreSQL successfully!'
      )
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Could not save settings.'
      )
    } finally {
      setSaving(false)
    }
  }

  async function resetSettings() {
    if (saving) return

    if (!window.confirm(
      'Reset all business settings?'
    )) {
      return
    }

    setMessage('')
    setError('')

    try {
      setSaving(true)

      const saved = await sendSettings({
        ...defaultSettings
      })

      setSettings(saved)

      setMessage(
        'Settings reset to default values successfully.'
      )
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Could not reset settings.'
      )
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="settings-page">
      <h1>Business Settings</h1>

      <p>
        Manage business information and reservation
        preferences stored in PostgreSQL.
      </p>

      {loading && (
        <p role="status">
          Loading settings from PostgreSQL...
        </p>
      )}

      {!loading && (
        <form onSubmit={saveSettings}>
          <section className="apartment-form-section">
            <h2>Business Information</h2>

            <div className="apartment-form">
              <label>
                Business Name

                <input
                  type="text"
                  value={settings.businessName}
                  maxLength={150}
                  onChange={(event) =>
                    updateSetting(
                      'businessName',
                      event.target.value
                    )
                  }
                  disabled={saving}
                  required
                />
              </label>

              <label>
                Location

                <input
                  type="text"
                  placeholder="Demre, Antalya"
                  value={settings.location}
                  maxLength={200}
                  onChange={(event) =>
                    updateSetting(
                      'location',
                      event.target.value
                    )
                  }
                  disabled={saving}
                />
              </label>

              <label>
                Email Address

                <input
                  type="email"
                  placeholder="info@example.com"
                  value={settings.email}
                  maxLength={254}
                  onChange={(event) =>
                    updateSetting(
                      'email',
                      event.target.value
                    )
                  }
                  disabled={saving}
                />
              </label>

              <label>
                Phone Number

                <input
                  type="tel"
                  placeholder="+90 5XX XXX XX XX"
                  value={settings.phone}
                  maxLength={30}
                  onChange={(event) =>
                    updateSetting(
                      'phone',
                      event.target.value
                    )
                  }
                  disabled={saving}
                />
              </label>

              <label
                style={{
                  gridColumn: '1 / -1'
                }}
              >
                Business Description

                <textarea
                  rows={5}
                  placeholder="Describe your business..."
                  value={settings.description}
                  maxLength={5000}
                  onChange={(event) =>
                    updateSetting(
                      'description',
                      event.target.value
                    )
                  }
                  disabled={saving}
                  style={{
                    width: '100%',
                    padding: '13px',
                    border: '1px solid #cbd5e1',
                    borderRadius: '8px',
                    font: 'inherit',
                    resize: 'vertical'
                  }}
                />
              </label>
            </div>
          </section>

          <section className="apartment-form-section">
            <h2>Reservation Preferences</h2>

            <div className="apartment-form">
              <label>
                Default Check-in Time

                <input
                  type="time"
                  value={settings.checkInTime}
                  onChange={(event) =>
                    updateSetting(
                      'checkInTime',
                      event.target.value
                    )
                  }
                  disabled={saving}
                  required
                />
              </label>

              <label>
                Default Check-out Time

                <input
                  type="time"
                  value={settings.checkOutTime}
                  onChange={(event) =>
                    updateSetting(
                      'checkOutTime',
                      event.target.value
                    )
                  }
                  disabled={saving}
                  required
                />
              </label>

              <label>
                Currency

                <input
                  type="text"
                  value="TRY (₺)"
                  readOnly
                />
              </label>
            </div>
          </section>

          <div
            className="apartment-form"
            style={{
              marginTop: '25px'
            }}
          >
            <button
              type="submit"
              disabled={saving}
            >
              {saving
                ? 'Saving...'
                : 'Save Settings'}
            </button>

            <button
              type="button"
              onClick={() =>
                void resetSettings()
              }
              disabled={saving}
              style={{
                background: '#fee2e2',
                color: '#b91c1c'
              }}
            >
              Reset Settings
            </button>
          </div>

          {message && (
            <p
              role="status"
              style={{
                color: '#15803d'
              }}
            >
              {message}
            </p>
          )}
        </form>
      )}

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
    </div>
  )
}

export default Settings
