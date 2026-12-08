
import { useEffect, useState } from 'react'

import {
  Building2,
  CalendarCheck,
  UsersRound,
  Wallet,
  ArrowDownToLine,
  ArrowUpFromLine,
  BedDouble,
  CalendarDays,
  ChevronDown,
  LogOut
} from 'lucide-react'

import Sidebar from './components/Sidebar'
import StatCard from './components/StatCard'
import ReservationTable from './components/ReservationTable'
import type { Reservation } from './components/ReservationTable'

import Login from './pages/Login'
import Apartments from './pages/Apartments'
import Reservations from './pages/Reservations'
import Calendar from './pages/Calendar'
import Revenue from './pages/Revenue'
import Guests from './pages/Guests'
import Settings from './pages/Settings'
import BookingRequests from './pages/BookingRequests'
import ApartmentDetailsEditor from './components/ApartmentDetailsEditor'

import './App.css'

type Apartment = {
  id: number
  name: string
  location: string
  price: number
  capacity: number
}

type BusinessSettings = {
  businessName: string
  location: string
  email: string
  phone: string
  checkInTime: string
  checkOutTime: string
  description: string
}

type AuthUser = {
  id: number
  username: string
  role: string
}

const API_URL = (
  import.meta.env.VITE_API_URL ||
  'http://127.0.0.1:8001'
).replace(/\/$/, '')

function App() {
  const [token, setToken] = useState<string | null>(() =>
    sessionStorage.getItem('apartos-access-token')
  )

  const [user, setUser] = useState<AuthUser | null>(null)
  const [checkingAuth, setCheckingAuth] = useState(true)
  const [activePage, setActivePage] = useState('Dashboard')

  const [apartments, setApartments] = useState<Apartment[]>([])
  const [reservations, setReservations] = useState<Reservation[]>([])
  const [businessName, setBusinessName] = useState(
    'ApartOS Property'
  )

  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  function logout() {
    sessionStorage.removeItem('apartos-access-token')
    setToken(null)
    setUser(null)
    setActivePage('Dashboard')
    setApartments([])
    setReservations([])
    setBusinessName('ApartOS Property')
  }

  function handleLogin(accessToken: string) {
    sessionStorage.setItem(
      'apartos-access-token',
      accessToken
    )
    setToken(accessToken)
  }

  useEffect(() => {
    const controller = new AbortController()

    async function verifyLogin() {
      if (!token) {
        setUser(null)
        setCheckingAuth(false)
        return
      }

      setCheckingAuth(true)

      try {
        const response = await fetch(
          `${API_URL}/api/auth/me`,
          {
            headers: {
              Authorization: `Bearer ${token}`
            },
            signal: controller.signal
          }
        )

        if (!response.ok) {
          throw new Error('Session expired.')
        }

        const data: AuthUser = await response.json()

        if (data.role !== 'admin') {
          throw new Error('Admin access required.')
        }

        if (!controller.signal.aborted) {
          setUser(data)
        }
      } catch (err) {
        if (!controller.signal.aborted) {
          console.error('Login verification error:', err)
          sessionStorage.removeItem('apartos-access-token')
          setToken(null)
          setUser(null)
        }
      } finally {
        if (!controller.signal.aborted) {
          setCheckingAuth(false)
        }
      }
    }

    void verifyLogin()

    return () => controller.abort()
  }, [token])

  useEffect(() => {
    if (!token || !user) return

    const controller = new AbortController()

    async function loadDashboardData() {
      try {
        setLoading(true)
        setError('')

        const headers = {
          Authorization: `Bearer ${token}`
        }

        const [
          apartmentsResponse,
          reservationsResponse,
          settingsResponse
        ] = await Promise.all([
          fetch(`${API_URL}/api/apartments`, {
            headers,
            signal: controller.signal
          }),
          fetch(`${API_URL}/api/reservations`, {
            headers,
            signal: controller.signal
          }),
          fetch(`${API_URL}/api/settings`, {
            headers,
            signal: controller.signal
          })
        ])

        if (
          apartmentsResponse.status === 401 ||
          reservationsResponse.status === 401 ||
          settingsResponse.status === 401
        ) {
          sessionStorage.removeItem('apartos-access-token')
          setToken(null)
          setUser(null)
          return
        }

        if (
          !apartmentsResponse.ok ||
          !reservationsResponse.ok ||
          !settingsResponse.ok
        ) {
          throw new Error('Could not fetch dashboard data.')
        }

        const apartmentData: Apartment[] =
          await apartmentsResponse.json()

        const reservationData: Reservation[] =
          await reservationsResponse.json()

        const settingsData: BusinessSettings =
          await settingsResponse.json()

        if (controller.signal.aborted) return

        setApartments(apartmentData)
        setReservations(reservationData)
        setBusinessName(
          settingsData.businessName?.trim() ||
          'ApartOS Property'
        )
      } catch (err) {
        if (controller.signal.aborted) return

        console.error('Dashboard API error:', err)
        setError(
          'Could not refresh Dashboard data. ' +
          'Please check the FastAPI connection.'
        )
      } finally {
        if (!controller.signal.aborted) {
          setLoading(false)
        }
      }
    }

    void loadDashboardData()

    return () => controller.abort()
  }, [activePage, token, user])

  function changePage(page: string) {
    setActivePage(page)
  }

  const now = new Date()

  const today = [
    now.getFullYear(),
    String(now.getMonth() + 1).padStart(2, '0'),
    String(now.getDate()).padStart(2, '0')
  ].join('-')

  const formattedDate = now.toLocaleDateString('en-US', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric'
  })

  const confirmedReservations = reservations.filter(
    (reservation) => reservation.status === 'Confirmed'
  )

  const activeReservations = confirmedReservations.filter(
    (reservation) => reservation.checkOut > today
  ).length

  const totalApartments = apartments.length

  const totalCapacity = apartments.reduce(
    (total, apartment) => total + apartment.capacity,
    0
  )

  const averagePrice = totalApartments > 0
    ? apartments.reduce(
        (total, apartment) => total + apartment.price,
        0
      ) / totalApartments
    : 0

  const todayCheckIns = confirmedReservations.filter(
    (reservation) => reservation.checkIn === today
  ).length

  const todayCheckOuts = confirmedReservations.filter(
    (reservation) => reservation.checkOut === today
  ).length

  const occupiedApartments = apartments.filter(
    (apartment) =>
      confirmedReservations.some(
        (reservation) =>
          reservation.apartmentId === apartment.id &&
          reservation.checkIn <= today &&
          reservation.checkOut > today
      )
  ).length

  const availableApartments = Math.max(
    0,
    totalApartments - occupiedApartments
  )

  const occupancyRate = totalApartments > 0
    ? Math.round(
        (occupiedApartments / totalApartments) * 100
      )
    : 0

  if (checkingAuth) {
    return (
      <div
        style={{
          minHeight: '100vh',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          color: '#334155'
        }}
      >
        Checking administrator session...
      </div>
    )
  }

  if (!token || !user) {
    return <Login onLogin={handleLogin} />
  }

  return (
    <div className="dashboard-layout">
      <Sidebar
        activePage={activePage}
        onPageChange={changePage}
      />

      <div className="workspace">
        <header className="topbar">
          <div className="breadcrumb">
            <span>Workspace</span>
            <span>/</span>
            <strong>{activePage}</strong>
          </div>

          <div className="topbar-actions">
            <div className="topbar-date">
              <CalendarDays size={17} />
              <span>
                {now.toLocaleDateString('en-GB')}
              </span>
            </div>

            <button
              type="button"
              className="profile-button"
              onClick={() => changePage('Settings')}
            >
              <div className="profile-avatar">
                {businessName.slice(0, 1).toUpperCase()}
              </div>

              <div className="profile-info">
                <strong>{businessName}</strong>
                <span>Property Manager</span>
              </div>

              <ChevronDown size={16} />
            </button>

            <button
              type="button"
              title="Log out"
              aria-label="Log out"
              onClick={logout}
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: '6px',
                padding: '10px 12px',
                border: '1px solid #e2e8f0',
                background: 'white',
                color: '#dc2626',
                borderRadius: '8px',
                cursor: 'pointer'
              }}
            >
              <LogOut size={17} />
              <span>Logout</span>
            </button>
          </div>
        </header>

        <main className="dashboard-content">
          {activePage === 'Dashboard' && (
            <>
              <div className="dashboard-heading">
                <div>
                  <span className="page-eyebrow">
                    PROPERTY OVERVIEW
                  </span>

                  <h1>Dashboard Overview</h1>

                  <p>
                    Welcome back, {businessName}.
                    Here's your property overview.
                  </p>
                </div>

                <button
                  type="button"
                  className="primary-button"
                  onClick={() => changePage('Reservations')}
                >
                  <CalendarCheck size={18} />
                  New Reservation
                </button>
              </div>

              {loading && (
                <p role="status" className="muted-text">
                  Loading data from PostgreSQL...
                </p>
              )}

              {error && (
                <p
                  role="alert"
                  style={{
                    color: '#dc2626',
                    marginBottom: '16px'
                  }}
                >
                  {error}
                </p>
              )}

              <div className="stats">
                <StatCard
                  title="Total Apartments"
                  value={totalApartments}
                  icon={<Building2 size={23} />}
                  description="Registered properties"
                  color="blue"
                />

                <StatCard
                  title="Active Reservations"
                  value={activeReservations}
                  icon={<CalendarCheck size={23} />}
                  description="Current and upcoming"
                  color="green"
                />

                <StatCard
                  title="Total Guest Capacity"
                  value={totalCapacity}
                  icon={<UsersRound size={23} />}
                  description="Maximum guest capacity"
                  color="purple"
                />

                <StatCard
                  title="Average Nightly Price"
                  value={`${Math.round(
                    averagePrice
                  ).toLocaleString('tr-TR')} ₺`}
                  icon={<Wallet size={23} />}
                  description="Across all apartments"
                  color="orange"
                />
              </div>

              <div className="overview-grid">
                <section className="overview-card">
                  <div className="section-heading">
                    <h2>Today's Operations</h2>
                  </div>

                  <p className="muted-text">
                    {formattedDate}
                  </p>

                  <div className="operation-item">
                    <div className="operation-icon green">
                      <ArrowDownToLine size={22} />
                    </div>

                    <div className="operation-info">
                      <strong>Check-ins</strong>
                      <span>Arriving today</span>
                    </div>

                    <strong className="operation-number">
                      {todayCheckIns}
                    </strong>
                  </div>

                  <div className="operation-item">
                    <div className="operation-icon orange">
                      <ArrowUpFromLine size={22} />
                    </div>

                    <div className="operation-info">
                      <strong>Check-outs</strong>
                      <span>Departing today</span>
                    </div>

                    <strong className="operation-number">
                      {todayCheckOuts}
                    </strong>
                  </div>

                  <div className="operation-item">
                    <div className="operation-icon blue">
                      <BedDouble size={22} />
                    </div>

                    <div className="operation-info">
                      <strong>Occupied Apartments</strong>
                      <span>Currently reserved</span>
                    </div>

                    <strong className="operation-number">
                      {occupiedApartments}
                    </strong>
                  </div>
                </section>

                <section className="overview-card">
                  <div className="section-heading">
                    <h2>Current Occupancy</h2>
                  </div>

                  <p className="muted-text">
                    Based on confirmed PostgreSQL reservations
                  </p>

                  <div
                    className="occupancy-ring"
                    style={{
                      background: `conic-gradient(
                        #2563eb ${occupancyRate}%,
                        #e8edf5 0
                      )`
                    }}
                  >
                    <div className="occupancy-center">
                      <strong>{occupancyRate}%</strong>
                      <span>Occupancy</span>
                    </div>
                  </div>

                  <div className="occupancy-legend">
                    <div>
                      <span className="legend-dot occupied" />
                      Occupied
                      <strong>{occupiedApartments}</strong>
                    </div>

                    <div>
                      <span className="legend-dot available" />
                      Available
                      <strong>{availableApartments}</strong>
                    </div>
                  </div>

                  <button
                    type="button"
                    className="text-button"
                    onClick={() => changePage('Calendar')}
                  >
                    View Availability Calendar →
                  </button>
                </section>
              </div>

              <ReservationTable
                reservations={reservations}
                apartments={apartments}
              />
            </>
          )}

          {activePage === 'Apartments' && (
            <>
              <Apartments />
              <ApartmentDetailsEditor />
            </>
          )}

          {activePage === 'Reservations' && <Reservations />}
          {activePage === 'Booking Requests' && <BookingRequests />}
          {activePage === 'Calendar' && <Calendar />}
          {activePage === 'Guests' && <Guests />}
          {activePage === 'Revenue' && <Revenue />}
          {activePage === 'Settings' && <Settings />}

          <footer className="workspace-footer">
            <span>ApartOS Property Management</span>
            <span>Version 2.0</span>
          </footer>
        </main>
      </div>
    </div>
  )
}

export default App
