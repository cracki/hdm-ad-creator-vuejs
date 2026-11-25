import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'

/**
 * QA8 (A53): "every new tab goes to the login page". The refresh token lived
 * in sessionStorage, which is per tab. The session is now shared through
 * localStorage, and because the backend rotates and blacklists refresh
 * tokens, tabs also share the access token and serialize their refreshes.
 */

const mocks = vi.hoisted(() => ({
  refreshToken: vi.fn(),
  getUser: vi.fn(),
}))

vi.mock('@/features/auth/api', () => ({
  authApi: {
    login: vi.fn(),
    register: vi.fn(),
    googleLogin: vi.fn(),
    refreshToken: mocks.refreshToken,
    getUser: mocks.getUser,
    updateUser: vi.fn(),
  },
}))

import { useAuthStore } from './store'
import { AUTH_TOKENS_KEY } from '@/shared/utils/constants'

const encode = (value: string) => btoa(encodeURIComponent(value))

/** The session another tab (or this one, earlier) left in the shared place. */
function seedShared(refresh = 'refresh-1', access: string | null = 'access-1') {
  localStorage.setItem(AUTH_TOKENS_KEY, encode(JSON.stringify({ refresh, access })))
}

type LockRequest = (name: string, callback: () => Promise<unknown>) => Promise<unknown>

function installLocks(request: LockRequest) {
  Object.defineProperty(navigator, 'locks', { value: { request }, configurable: true })
}

function removeLocks() {
  Object.defineProperty(navigator, 'locks', { value: undefined, configurable: true })
}

function emitStorage(key: string | null) {
  window.dispatchEvent(new StorageEvent('storage', { key, storageArea: localStorage }))
}

/** A lock manager that really serializes: the second request waits for the first. */
function serializingLocks() {
  let tail: Promise<unknown> = Promise.resolve()
  const request: LockRequest = (_name, callback) => {
    const run = tail.then(callback, callback)
    tail = run.catch(() => {})
    return run
  }
  installLocks(request)
}

beforeEach(() => {
  vi.clearAllMocks()
  localStorage.clear()
  sessionStorage.clear()
  removeLocks()
  mocks.getUser.mockResolvedValue({ data: { id: 'u1', email: 'a@b.c' } })
  setActivePinia(createPinia())
})

afterEach(() => {
  localStorage.clear()
  sessionStorage.clear()
  removeLocks()
})

describe('auth store — the session is shared by every tab (QA8, A53)', () => {
  it('stores the session where other tabs can read it', async () => {
    seedShared()
    mocks.refreshToken.mockResolvedValue({ data: { access: 'access-2', refresh: 'refresh-2' } })
    const firstTab = useAuthStore()
    await firstTab.refreshAccessToken()

    expect(sessionStorage.getItem(AUTH_TOKENS_KEY)).toBeNull()
    const stored = JSON.parse(decodeURIComponent(atob(localStorage.getItem(AUTH_TOKENS_KEY) || '')))
    expect(stored.refresh).toBe('refresh-2')
    expect(stored.access).toBe('access-2')
  })

  it('a second tab starts from the session the first tab saved', async () => {
    localStorage.setItem(
      AUTH_TOKENS_KEY,
      encode(JSON.stringify({ refresh: 'refresh-1', access: 'access-1' })),
    )
    mocks.refreshToken.mockResolvedValue({ data: { access: 'access-2', refresh: 'refresh-2' } })

    const secondTab = useAuthStore()
    await secondTab.initAuth()

    expect(secondTab.isAuthenticated).toBe(true)
    expect(mocks.refreshToken).toHaveBeenCalledTimes(1)
    expect(mocks.refreshToken).toHaveBeenCalledWith('refresh-1')
  })

  it('a session left in sessionStorage by an older build is read and moved', async () => {
    sessionStorage.setItem(AUTH_TOKENS_KEY, encode('legacy-refresh'))
    mocks.refreshToken.mockResolvedValue({ data: { access: 'access-2', refresh: 'refresh-2' } })

    const store = useAuthStore()
    await store.initAuth()

    expect(mocks.refreshToken).toHaveBeenCalledWith('legacy-refresh')
    expect(sessionStorage.getItem(AUTH_TOKENS_KEY)).toBeNull()
    expect(localStorage.getItem(AUTH_TOKENS_KEY)).not.toBeNull()
  })

  it('logging out in one tab clears the shared session', async () => {
    localStorage.setItem(
      AUTH_TOKENS_KEY,
      encode(JSON.stringify({ refresh: 'refresh-1', access: 'access-1' })),
    )
    const store = useAuthStore()
    store.logout()

    expect(localStorage.getItem(AUTH_TOKENS_KEY)).toBeNull()
    expect(sessionStorage.getItem(AUTH_TOKENS_KEY)).toBeNull()
  })
})

describe('auth store — tabs do not invalidate each other (rotating refresh tokens)', () => {
  it('two tabs refreshing at once make ONE refresh call and share the result', async () => {
    serializingLocks()
    localStorage.setItem(
      AUTH_TOKENS_KEY,
      encode(JSON.stringify({ refresh: 'refresh-1', access: 'access-1' })),
    )
    mocks.refreshToken.mockResolvedValue({ data: { access: 'access-2', refresh: 'refresh-2' } })

    const tabA = useAuthStore()
    const tabB = useAuthStore()
    const [tokenA, tokenB] = await Promise.all([tabA.refreshAccessToken(), tabB.refreshAccessToken()])

    // The second call would have sent the blacklisted "refresh-1" and ended
    // that tab's session.
    expect(mocks.refreshToken).toHaveBeenCalledTimes(1)
    expect(tokenA).toBe('access-2')
    expect(tokenB).toBe('access-2')
  })

  it('a tab that waits for another tab finishes with the rotated tokens', async () => {
    localStorage.setItem(
      AUTH_TOKENS_KEY,
      encode(JSON.stringify({ refresh: 'refresh-1', access: 'access-1' })),
    )
    // While "this tab" waits for the lock, the other tab rotates the tokens.
    installLocks((_name, callback) =>
      new Promise((resolve) => {
        setTimeout(() => {
          localStorage.setItem(
            AUTH_TOKENS_KEY,
            encode(JSON.stringify({ refresh: 'refresh-2', access: 'access-2' })),
          )
          resolve(callback())
        }, 5)
      }),
    )

    const store = useAuthStore()
    const token = await store.refreshAccessToken()

    expect(mocks.refreshToken).not.toHaveBeenCalled()
    expect(token).toBe('access-2')
    expect(store.accessToken).toBe('access-2')
  })

  it('without the Web Locks API the refresh still works', async () => {
    localStorage.setItem(
      AUTH_TOKENS_KEY,
      encode(JSON.stringify({ refresh: 'refresh-1', access: 'access-1' })),
    )
    mocks.refreshToken.mockResolvedValue({ data: { access: 'access-2', refresh: 'refresh-2' } })

    const store = useAuthStore()
    expect(await store.refreshAccessToken()).toBe('access-2')
  })

  it('a lock manager that refuses the request falls back to a plain refresh', async () => {
    installLocks(() => Promise.reject(new DOMException('unsupported', 'NotSupportedError')))
    localStorage.setItem(
      AUTH_TOKENS_KEY,
      encode(JSON.stringify({ refresh: 'refresh-1', access: 'access-1' })),
    )
    mocks.refreshToken.mockResolvedValue({ data: { access: 'access-2', refresh: 'refresh-2' } })

    const store = useAuthStore()
    expect(await store.refreshAccessToken()).toBe('access-2')
    expect(mocks.refreshToken).toHaveBeenCalledTimes(1)
  })
})

describe('auth store — what another tab does is applied here (QA8, A53)', () => {
  it('a refresh in another tab is adopted without a reload', async () => {
    seedShared()
    mocks.refreshToken.mockResolvedValue({ data: { access: 'access-2', refresh: 'refresh-2' } })
    const store = useAuthStore()
    await store.initAuth()
    expect(store.accessToken).toBe('access-2')

    localStorage.setItem(
      AUTH_TOKENS_KEY,
      encode(JSON.stringify({ refresh: 'refresh-3', access: 'access-3' })),
    )
    emitStorage(AUTH_TOKENS_KEY)

    expect(store.accessToken).toBe('access-3')
  })

  it('a logout in another tab ends this tab too', async () => {
    seedShared()
    mocks.refreshToken.mockResolvedValue({ data: { access: 'access-2', refresh: 'refresh-2' } })
    const store = useAuthStore()
    await store.initAuth()
    expect(store.isAuthenticated).toBe(true)

    localStorage.removeItem(AUTH_TOKENS_KEY)
    emitStorage(null)

    expect(store.isAuthenticated).toBe(false)
    expect(store.user).toBeNull()
  })

  it('unrelated storage changes are ignored', async () => {
    seedShared()
    mocks.refreshToken.mockResolvedValue({ data: { access: 'access-2', refresh: 'refresh-2' } })
    const store = useAuthStore()
    await store.initAuth()

    localStorage.removeItem('some-other-key')
    emitStorage('some-other-key')

    expect(store.isAuthenticated).toBe(true)
  })
})
