import { defineStore } from 'pinia'
import { ref, computed } from 'vue'
import type { User, AuthTokens } from './types'
import { authApi } from './api'
import { AUTH_TOKENS_KEY } from '@/shared/utils/constants'

function encodeToken(token: string): string {
  try {
    return btoa(encodeURIComponent(token))
  } catch {
    return token
  }
}

function decodeToken(encoded: string): string {
  try {
    return decodeURIComponent(atob(encoded))
  } catch {
    return encoded
  }
}

/**
 * Where the session lives (QA8, A53 — "a new tab always goes to the login page").
 *
 * The refresh token used to sit in sessionStorage, which is per tab: a tab
 * opened from the first one had no session. It now lives in localStorage,
 * shared by every tab of the origin, and so does the access token — the
 * backend rotates and blacklists refresh tokens on use, so two tabs each
 * holding their own copy would invalidate each other on the next refresh.
 * A value left in sessionStorage by an older build is still read and moved.
 *
 * Values are read back from storage right before use and refreshes are
 * serialized with a Web Lock across tabs, so a tab that waited for another
 * tab's refresh adopts the rotated tokens instead of sending a blacklisted one.
 */
interface StoredSession {
  refresh: string
  access: string | null
}

const REFRESH_LOCK_NAME = 'hdm-auth-refresh'

type LockManagerLike = {
  request: <T>(name: string, callback: () => Promise<T>) => Promise<T>
}

function lockManager(): LockManagerLike | null {
  const locks = typeof navigator !== 'undefined'
    ? (navigator as Navigator & { locks?: LockManagerLike }).locks
    : undefined
  return locks && typeof locks.request === 'function' ? locks : null
}

async function withRefreshLock<T>(run: () => Promise<T>): Promise<T> {
  const locks = lockManager()
  if (!locks) return run()
  try {
    return await locks.request(REFRESH_LOCK_NAME, run)
  } catch (error) {
    // Some browsers expose the API but refuse (non-secure origin): the
    // in-tab single flight below still holds. Match on the name: a
    // DOMException is not an Error subclass everywhere.
    if ((error as { name?: string } | null)?.name === 'NotSupportedError') return run()
    throw error
  }
}

function writeSession(session: StoredSession): void {
  try {
    localStorage.setItem(AUTH_TOKENS_KEY, encodeToken(JSON.stringify(session)))
    sessionStorage.removeItem(AUTH_TOKENS_KEY)
  } catch {
    // localStorage unavailable (privacy mode): the old per-tab place still works.
    try {
      sessionStorage.setItem(AUTH_TOKENS_KEY, encodeToken(session.refresh))
    } catch {}
  }
}

function readSession(): StoredSession | null {
  try {
    for (const storage of [localStorage, sessionStorage]) {
      const raw = storage.getItem(AUTH_TOKENS_KEY)
      if (!raw) continue
      const decoded = decodeToken(raw)
      let session: StoredSession | null = null
      try {
        const parsed = JSON.parse(decoded)
        if (parsed && typeof parsed.refresh === 'string') {
          session = {
            refresh: parsed.refresh,
            access: typeof parsed.access === 'string' ? parsed.access : null,
          }
        }
      } catch {
        // A value written before QA8 holds the refresh token alone.
      }
      if (!session) session = { refresh: decoded, access: null }
      if (storage === sessionStorage) writeSession(session)
      return session
    }
  } catch {}
  return null
}

function getStoredRefresh(): string | null {
  return readSession()?.refresh ?? null
}

function storeRefresh(refresh: string, access: string | null = null): void {
  writeSession({ refresh, access })
}

function clearStoredRefresh(): void {
  for (const storage of [localStorage, sessionStorage]) {
    try {
      storage.removeItem(AUTH_TOKENS_KEY)
    } catch {}
  }
}

// One `storage` listener for every store instance: what another tab does to
// the session (refresh, logout) is applied here without a reload.
type SessionListener = (session: StoredSession | null) => void
const sessionListeners = new Set<SessionListener>()

function notifySession(session: StoredSession | null): void {
  for (const listener of sessionListeners) listener(session)
}

if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
  window.addEventListener('storage', (event: StorageEvent) => {
    if (event.key !== null && event.key !== AUTH_TOKENS_KEY) return
    notifySession(event.key === null ? null : readSession())
  })
}

/**
 * Module-level single-flight refresh (QA4-P0). The backend rotates and
 * blacklists refresh tokens, so concurrent refresh calls would 401 the second
 * one and deadlock the API client's 401 interceptor. initAuth (router guard),
 * the interceptor and any caller must share ONE refresh promise.
 */
let refreshInFlight: Promise<string> | null = null

/**
 * Single-flight init: concurrent router-guard invocations must not run the
 * refresh + fetchUser sequence twice.
 */
let initInFlight: Promise<void> | null = null

function isTemporaryAuthFailure(error: unknown): boolean {
  const failure = error as { isAxiosError?: boolean; response?: { status?: number } } | null
  const status = failure?.response?.status
  return !!failure?.isAxiosError && (status == null || status === 429 || status >= 500)
}

export const useAuthStore = defineStore('auth', () => {
  const accessToken = ref<string | null>(null)
  const user = ref<User | null>(null)
  const isInitialized = ref(false)

  const isAuthenticated = computed(() => !!accessToken.value && !!user.value)

  function setTokens(tokens: AuthTokens) {
    accessToken.value = tokens.access
    storeRefresh(tokens.refresh, tokens.access)
  }

  async function login(email: string, password: string) {
    const { data } = await authApi.login({ email, password })
    setTokens(data)
    await fetchUser()
  }

  async function register(payload: { email: string; password: string; first_name?: string; last_name?: string }) {
    await authApi.register(payload)
    await login(payload.email, payload.password)
  }

  async function googleLogin(idToken: string) {
    const { data } = await authApi.googleLogin({ id_token: idToken })
    setTokens(data)
    await fetchUser()
  }

  async function fetchUser() {
    const { data } = await authApi.getUser()
    user.value = data
  }

  async function requestNewAccessToken(): Promise<string> {
    const seen = getStoredRefresh()
    if (!seen) throw new Error('No refresh token')
    return withRefreshLock(async () => {
      const session = readSession()
      if (!session?.refresh) throw new Error('No refresh token')
      // Another tab rotated the token while this one waited for the lock:
      // take what it saved instead of sending the now-blacklisted one.
      if (session.refresh !== seen && session.access) {
        accessToken.value = session.access
        return session.access
      }
      const { data } = await authApi.refreshToken(session.refresh)
      setTokens(data)
      return data.access
    })
  }

  /** Single-flight: concurrent callers share one in-flight refresh. */
  function refreshAccessToken(): Promise<string> {
    if (!refreshInFlight) {
      refreshInFlight = requestNewAccessToken().finally(() => {
        refreshInFlight = null
      })
    }
    return refreshInFlight
  }

  function logout() {
    accessToken.value = null
    user.value = null
    clearStoredRefresh()
  }

  async function runInitAuth() {
    const stored = readSession()
    if (!stored) {
      isInitialized.value = true
      return
    }
    try {
      // Reuse a still valid access token. A reload or a second tab should
      // only rotate the refresh token when the API returns 401.
      if (stored.access) accessToken.value = stored.access
      else await refreshAccessToken()
      try {
        await fetchUser()
      } catch (error) {
        if (!isTemporaryAuthFailure(error)) throw error
        await fetchUser()
      }
    } catch (error) {
      if (!isTemporaryAuthFailure(error)) logout()
    }
    isInitialized.value = true
  }

  /** Single-flight so concurrent guard navigations share one init sequence. */
  function initAuth(): Promise<void> {
    if (!initInFlight) {
      initInFlight = runInitAuth().finally(() => {
        initInFlight = null
      })
    }
    return initInFlight
  }

  // Another tab refreshed (adopt its access token) or logged out (leave).
  const onSessionChange: SessionListener = (session) => {
    if (!session) {
      accessToken.value = null
      user.value = null
    } else if (session.access) {
      accessToken.value = session.access
    }
  }
  sessionListeners.add(onSessionChange)

  return {
    accessToken,
    user,
    isInitialized,
    isAuthenticated,
    login,
    register,
    googleLogin,
    logout,
    initAuth,
    refreshAccessToken,
    fetchUser,
  }
})
