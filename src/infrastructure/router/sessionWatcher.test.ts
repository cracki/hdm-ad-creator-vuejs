import { describe, it, expect, vi, beforeEach } from 'vitest'
import { flushPromises } from '@vue/test-utils'

/**
 * QA8 (A53): the session is shared by every tab. The router guard runs on
 * navigation only, so when another tab logged out, an open page kept showing
 * a signed-in shell with no session behind it (seen live in the browser: the
 * store was cleared, the page stayed). The router now leaves a protected page
 * as soon as the session is gone.
 */

const mocks = vi.hoisted(() => ({ store: null as null | Record<string, unknown> }))

vi.mock('@/features/auth/store', async () => {
  const { reactive } = await import('vue')
  const store = reactive({
    isAuthenticated: true,
    isInitialized: true,
    initAuth: vi.fn(async () => {}),
  })
  mocks.store = store
  return { useAuthStore: () => store }
})

// Only the three routes this test visits; their real views are not needed.
vi.mock('@/layout/AppLayout.vue', () => ({ default: { name: 'AppLayout', template: '<router-view />' } }))
vi.mock('@/features/brands/views/BrandListView.vue', () => ({ default: { name: 'BrandListView', template: '<div />' } }))
vi.mock('@/features/auth/views/LoginView.vue', () => ({ default: { name: 'LoginView', template: '<div />' } }))
vi.mock('@/features/dashboard/views/DashboardView.vue', () => ({ default: { name: 'DashboardView', template: '<div />' } }))

import router from './index'
import { useProductTour } from '@/shared/composables/useProductTour'

function session() {
  const store = mocks.store as unknown as { isAuthenticated: boolean; isInitialized: boolean }
  return store
}

beforeEach(() => {
  session().isAuthenticated = true
  session().isInitialized = true
})

describe('router — a protected page is left when the session ends (QA8, A53)', () => {
  it('stays on the page while the user is signed in', async () => {
    await router.push('/brands')
    await flushPromises()

    expect(router.currentRoute.value.name).toBe('brands')
  })

  it('goes to the login page when another tab logs out', async () => {
    await router.push('/brands')
    await flushPromises()

    // What the `storage` listener does to the store when another tab logs out.
    session().isAuthenticated = false
    await flushPromises()

    expect(router.currentRoute.value.name).toBe('login')
    expect(router.currentRoute.value.query.redirect).toBe('/brands')
  })

  it('does not move a visitor who is already on a public page', async () => {
    session().isAuthenticated = false
    await router.push('/login')
    await flushPromises()
    const guarded = vi.fn()
    const stop = router.afterEach(guarded)

    session().isAuthenticated = false
    await flushPromises()

    expect(guarded).not.toHaveBeenCalled()
    expect(router.currentRoute.value.name).toBe('login')
    stop()
  })

  it('closes an open tour when the page is left, even when the layout is unmounted (QA8, tour)', async () => {
    // Leaving for the login page unmounts the layout, whose own watcher is
    // disposed before it runs; the router is where the teardown lives.
    const tour = useProductTour()
    tour.registerTour({ id: 'router-test-tour', routeNames: ['brands'], steps: [{ target: 'body', titleKey: 'x', descriptionKey: 'y' }] })
    await router.push('/brands')
    await flushPromises()
    tour.startTour('router-test-tour')
    expect(tour.isActive.value).toBe(true)

    session().isAuthenticated = false
    await flushPromises()

    expect(router.currentRoute.value.name).toBe('login')
    expect(tour.isActive.value).toBe(false)
    tour.unregisterTour('router-test-tour')
  })

  it('offers the product tour on the dashboard only, and closes it when the page is left (QA8, tour)', async () => {
    // Only the tour's own timer is faked; flushPromises keeps its scheduler.
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
    try {
      const tour = useProductTour()
      tour.resetTourCompletion('welcome')

      // Another page of the area never starts a tour by itself.
      await router.push('/brands')
      await flushPromises()
      vi.advanceTimersByTime(5000)
      await flushPromises()
      expect(tour.isActive.value).toBe(false)

      // The dashboard offers it once the start delay has passed.
      await router.push('/dashboard')
      await flushPromises()
      expect(tour.isActive.value).toBe(false)
      vi.advanceTimersByTime(1500)
      await flushPromises()
      expect(tour.isActive.value).toBe(true)
      expect(tour.activeTourId.value).toBe('welcome')

      // Leaving the dashboard closes it (and does not mark it done).
      await router.push('/brands')
      await flushPromises()
      expect(tour.isActive.value).toBe(false)
      expect(tour.hasCompletedTour('welcome')).toBe(false)
    } finally {
      vi.useRealTimers()
    }
  })

  it('a start that was still pending is cancelled by leaving the dashboard (QA8, tour)', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
    try {
      const tour = useProductTour()
      tour.resetTourCompletion('welcome')

      await router.push('/dashboard')
      await flushPromises()
      await router.push('/brands')
      await flushPromises()
      vi.advanceTimersByTime(5000)
      await flushPromises()

      // Before the fix this opened the tour on the brands page.
      expect(tour.isActive.value).toBe(false)
    } finally {
      vi.useRealTimers()
    }
  })

  it('still redirects a signed-out visitor who navigates to a protected page', async () => {
    session().isAuthenticated = false
    await router.push('/brands')
    await flushPromises()

    expect(router.currentRoute.value.name).toBe('login')
  })
})
