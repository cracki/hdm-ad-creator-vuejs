import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { mount, flushPromises } from '@vue/test-utils'
import { nextTick } from 'vue'

/**
 * QA8 (new finding 7): the product tour blocked the page. Every area's tour
 * started by itself on its page, each with its own uncancelled start timer
 * (navigating within the delay opened the tour on the NEXT page), and the
 * full-screen backdrop swallowed every click — in the live two-tab check it
 * covered the "logout" button. Its close button had no accessible name.
 */

import { useProductTour, type TourDefinition } from './useProductTour'
import ProductTourOverlay from '@/shared/components/ProductTourOverlay.vue'

vi.mock('lucide-vue-next', () => ({
  X: { template: '<svg />' },
  ChevronLeft: { template: '<svg />' },
  ChevronRight: { template: '<svg />' },
}))

const {
  registerTour, startTour, autoStartForRoute, cancelAutoStart, isActive, dismiss, resetAllTours, stopTour,
} = useProductTour()

const tour: TourDefinition = {
  id: 'qa8-tour',
  routeNames: ['dashboard'],
  autoStartOnFirstVisit: true,
  autoStartDelay: 100,
  steps: [{ target: 'body', titleKey: 'tour.prev', descriptionKey: 'tour.prev' }],
}

beforeEach(() => {
  vi.useFakeTimers()
  // The tour state is module-level: start every test from "no tour, no timer".
  cancelAutoStart()
  stopTour()
  localStorage.clear()
  resetAllTours()
  registerTour(tour)
})

afterEach(() => {
  vi.useRealTimers()
})

describe('useProductTour — the automatic start is owned and cancellable (QA8)', () => {
  it('starts once the delay has passed', async () => {
    autoStartForRoute('dashboard')
    expect(isActive.value).toBe(false)

    vi.advanceTimersByTime(100)
    await nextTick()

    expect(isActive.value).toBe(true)
  })

  it('leaving the page before the delay cancels the start', () => {
    autoStartForRoute('dashboard')
    cancelAutoStart()

    vi.advanceTimersByTime(1000)

    expect(isActive.value).toBe(false)
  })

  it('never starts on a route the tour is not defined for', () => {
    autoStartForRoute('brands')

    vi.advanceTimersByTime(1000)

    expect(isActive.value).toBe(false)
  })

  it('does not start again once it was dismissed', async () => {
    autoStartForRoute('dashboard')
    vi.advanceTimersByTime(100)
    await nextTick()
    dismiss()

    autoStartForRoute('dashboard')
    vi.advanceTimersByTime(1000)
    await nextTick()

    expect(isActive.value).toBe(false)
  })

  it('a second request replaces the pending one', () => {
    autoStartForRoute('dashboard')
    cancelAutoStart()
    autoStartForRoute('dashboard')
    vi.advanceTimersByTime(100)

    // Still a single active tour (no stacked start).
    expect(isActive.value).toBe(true)
  })
})

describe('tour definitions — only the product tour starts by itself (QA8)', () => {
  const modules = [
    Promise.all([import('@/features/auth/tours'), import('@/features/brands/tours')]),
    Promise.all([import('@/features/campaigns/tours'), import('@/features/market/tours')]),
    Promise.all([import('@/features/wizard/tours'), import('@/features/adLibrary/tours')]),
  ]

  it('the welcome tour is bound to the dashboard; page tours are started by their button', async () => {
    const loaded = await Promise.all(modules)
    const definitions: TourDefinition[] = loaded.flatMap((pair) =>
      Object.values(pair[0] as Record<string, unknown>).concat(Object.values(pair[1] as Record<string, unknown>))
    ).filter((value): value is TourDefinition => !!value && typeof value === 'object' && 'steps' in value && 'id' in value)

    expect(definitions.length).toBeGreaterThan(5)
    const autoStart = definitions.filter((definition) => definition.autoStartOnFirstVisit)
    expect(autoStart.map((definition) => definition.id)).toEqual(['welcome'])
    expect(autoStart[0].routeNames).toEqual(['dashboard'])
  })
})

describe('ProductTourOverlay — a guide, not a modal (QA8)', () => {
  beforeEach(() => {
    vi.useRealTimers()
    cancelAutoStart()
    stopTour()
    localStorage.clear()
    resetAllTours()
    registerTour(tour)
  })

  // The overlay teleports itself to <body>, so it is read from the document.
  const inDocument = (selector: string) => document.querySelector(selector)

  it('lets the pointer through everywhere except the tooltip', async () => {
    const wrapper = mount(ProductTourOverlay, { attachTo: document.body })
    startTour('qa8-tour')
    await flushPromises()

    const layer = inDocument('[data-testid="product-tour"]')
    expect(layer).not.toBeNull()
    expect(layer!.classList.contains('pointer-events-none')).toBe(true)
    expect(inDocument('[data-testid="tour-tooltip"]')!.classList.contains('pointer-events-auto')).toBe(true)
    // The backdrop no longer ends the tour (and no longer eats the click).
    const backdrop = document.querySelector('[data-testid="product-tour"] svg')!
    expect(backdrop.getAttribute('style') ?? '').not.toContain('pointer-events: auto')
    wrapper.unmount()
  })

  it('names its close button', async () => {
    const wrapper = mount(ProductTourOverlay, { attachTo: document.body })
    startTour('qa8-tour')
    await flushPromises()

    expect(inDocument('[data-loc="product-tour.close-btn"]')!.getAttribute('aria-label')).toBeTruthy()
    wrapper.unmount()
  })

  it('Escape dismisses the tour and remembers it', async () => {
    const wrapper = mount(ProductTourOverlay, { attachTo: document.body })
    startTour('qa8-tour')
    await flushPromises()
    expect(isActive.value).toBe(true)

    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))
    await flushPromises()

    expect(isActive.value).toBe(false)
    expect(localStorage.getItem('hdm_tour_completed')).toContain('"qa8-tour":true')
    wrapper.unmount()
  })
})
