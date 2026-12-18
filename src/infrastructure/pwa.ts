const SW_PATH = '/sw.js'

export async function registerServiceWorker(): Promise<void> {
  if (!('serviceWorker' in navigator)) return
  const worker = navigator.serviceWorker
  let onControl: () => void = () => {}
  let timeout: ReturnType<typeof setTimeout> | undefined
  try {
    const controlled = new Promise<void>((resolve) => {
      onControl = () => { if (worker.controller) resolve() }
      worker.addEventListener('controllerchange', onControl)
      onControl()
    })
    const registration = worker.register(SW_PATH, { scope: '/' }).then(() => controlled)
    await Promise.race([
      registration,
      new Promise<void>((resolve) => { timeout = setTimeout(resolve, 2000) }),
    ])
  } catch {
    // The application can start on browsers where service workers are blocked.
  } finally {
    worker.removeEventListener('controllerchange', onControl)
    clearTimeout(timeout)
  }
}

export function unregisterServiceWorker(): void {
  if (!('serviceWorker' in navigator)) return
  navigator.serviceWorker.getRegistrations().then((registrations) => {
    for (const registration of registrations) {
      registration.unregister()
    }
  })
}
