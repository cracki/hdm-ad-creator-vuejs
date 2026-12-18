import { registerServiceWorker } from './infrastructure/pwa'

if (import.meta.env.PROD) await registerServiceWorker()
await import('./main')
