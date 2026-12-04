import { createRouter } from '@tanstack/react-router'
import { Wordmark } from './client/ui/Wordmark.tsx'
import { routeTree } from './routeTree.gen.ts'

// Every screen is drawn on the phone, so this is what the server sends and what shows on a slow
// connection until the app has loaded. No words: the person's language is not known yet.
function Opening() {
  return (
    <main className="app" aria-busy="true">
      <header className="top">
        <Wordmark />
      </header>
    </main>
  )
}

export function getRouter() {
  return createRouter({ routeTree, scrollRestoration: true, defaultPendingComponent: Opening, defaultPendingMinMs: 0 })
}

declare module '@tanstack/react-router' {
  interface Register {
    router: ReturnType<typeof getRouter>
  }
}
