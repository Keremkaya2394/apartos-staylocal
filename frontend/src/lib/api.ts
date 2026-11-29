
const API_URL = (
  import.meta.env.VITE_API_URL ||
  'http://127.0.0.1:8001'
).replace(/\/$/, '')

export async function apiFetch(
  endpoint: string,
  options: RequestInit = {}
): Promise<Response> {
  const token = sessionStorage.getItem(
    'apartos-access-token'
  )

  if (!token) {
    throw new Error(
      'You must sign in to continue.'
    )
  }

  const headers = new Headers(options.headers)

  headers.set(
    'Authorization',
    `Bearer ${token}`
  )

  const response = await fetch(
    `${API_URL}${endpoint}`,
    {
      ...options,
      headers
    }
  )

  if (response.status === 401) {
    sessionStorage.removeItem(
      'apartos-access-token'
    )

    window.location.reload()

    throw new Error(
      'Your session has expired. Please sign in again.'
    )
  }

  return response
}
