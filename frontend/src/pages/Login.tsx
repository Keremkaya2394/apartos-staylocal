
import { useState } from 'react'
import type { FormEvent } from 'react'
import { Building2, Eye, EyeOff, LockKeyhole } from 'lucide-react'

type LoginProps = {
  onLogin: (token: string) => void
}

const API_URL = (
  import.meta.env.VITE_API_URL ||
  'http://127.0.0.1:8001'
).replace(/\/$/, '')

function Login({ onLogin }: LoginProps) {
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()

    if (loading) return

    setError('')
    setLoading(true)

    try {
      const response = await fetch(
        `${API_URL}/api/auth/login`,
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json'
          },
          body: JSON.stringify({
            username: username.trim(),
            password
          })
        }
      )

      if (!response.ok) {
        if (response.status === 401) {
          throw new Error('Incorrect username or password.')
        }

        throw new Error(
          `Login failed (HTTP ${response.status}).`
        )
      }

      const data: {
        access_token: string
        token_type: string
      } = await response.json()

      if (!data.access_token) {
        throw new Error('No access token received.')
      }

      onLogin(data.access_token)
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Could not connect to the backend.'
      )
    } finally {
      setLoading(false)
    }
  }

  return (
    <div
      style={{
        minHeight: '100vh',
        display: 'flex',
        justifyContent: 'center',
        alignItems: 'center',
        padding: '24px',
        background:
          'linear-gradient(135deg, #0f172a 0%, #173d79 100%)'
      }}
    >
      <div
        style={{
          width: '100%',
          maxWidth: '430px',
          background: '#ffffff',
          padding: '38px',
          borderRadius: '18px',
          boxShadow: '0 20px 60px rgba(0,0,0,0.2)'
        }}
      >
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            gap: '12px',
            marginBottom: '28px'
          }}
        >
          <div
            style={{
              width: '52px',
              height: '52px',
              borderRadius: '14px',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              background: '#2563eb',
              color: 'white'
            }}
          >
            <Building2 size={27} />
          </div>

          <div>
            <h1
              style={{
                margin: 0,
                color: '#0f172a',
                fontSize: '26px'
              }}
            >
              ApartOS
            </h1>

            <p
              style={{
                margin: 0,
                color: '#64748b',
                fontSize: '12px'
              }}
            >
              Property Management
            </p>
          </div>
        </div>

        <h2
          style={{
            textAlign: 'center',
            color: '#0f172a',
            marginBottom: '8px'
          }}
        >
          Welcome Back
        </h2>

        <p
          style={{
            textAlign: 'center',
            color: '#64748b',
            marginBottom: '30px'
          }}
        >
          Sign in to manage your properties.
        </p>

        <form onSubmit={handleSubmit}>
          <label
            style={{
              display: 'block',
              marginBottom: '18px',
              color: '#334155',
              fontWeight: 600
            }}
          >
            Username

            <input
              type="text"
              autoComplete="username"
              placeholder="Enter your username"
              value={username}
              onChange={(event) =>
                setUsername(event.target.value)
              }
              disabled={loading}
              required
              style={{
                display: 'block',
                width: '100%',
                boxSizing: 'border-box',
                marginTop: '8px',
                padding: '13px',
                border: '1px solid #cbd5e1',
                borderRadius: '8px',
                font: 'inherit'
              }}
            />
          </label>

          <label
            style={{
              display: 'block',
              marginBottom: '22px',
              color: '#334155',
              fontWeight: 600
            }}
          >
            Password

            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                border: '1px solid #cbd5e1',
                borderRadius: '8px',
                marginTop: '8px'
              }}
            >
              <input
                type={showPassword ? 'text' : 'password'}
                autoComplete="current-password"
                placeholder="Enter your password"
                value={password}
                onChange={(event) =>
                  setPassword(event.target.value)
                }
                disabled={loading}
                required
                style={{
                  flex: 1,
                  minWidth: 0,
                  padding: '13px',
                  border: 'none',
                  outline: 'none',
                  background: 'transparent',
                  font: 'inherit'
                }}
              />

              <button
                type="button"
                aria-label={
                  showPassword ? 'Hide password' : 'Show password'
                }
                onClick={() =>
                  setShowPassword((current) => !current)
                }
                style={{
                  background: 'transparent',
                  border: 'none',
                  color: '#64748b',
                  padding: '10px',
                  cursor: 'pointer'
                }}
              >
                {showPassword
                  ? <EyeOff size={19} />
                  : <Eye size={19} />}
              </button>
            </div>
          </label>

          {error && (
            <p
              role="alert"
              style={{
                color: '#dc2626',
                marginBottom: '16px',
                fontSize: '14px'
              }}
            >
              {error}
            </p>
          )}

          <button
            type="submit"
            disabled={loading}
            style={{
              width: '100%',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: '10px',
              padding: '14px',
              border: 'none',
              borderRadius: '9px',
              background: '#2563eb',
              color: '#ffffff',
              fontWeight: 600,
              fontSize: '15px',
              cursor: loading ? 'wait' : 'pointer',
              opacity: loading ? 0.7 : 1
            }}
          >
            <LockKeyhole size={19} />

            {loading ? 'Signing in...' : 'Sign In'}
          </button>
        </form>

        <p
          style={{
            textAlign: 'center',
            color: '#94a3b8',
            fontSize: '12px',
            marginTop: '26px'
          }}
        >
          ApartOS — Administrator Access
        </p>
      </div>
    </div>
  )
}

export default Login
