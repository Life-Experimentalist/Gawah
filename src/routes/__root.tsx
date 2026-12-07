import { HeadContent, Link, Outlet, Scripts, createRootRoute } from '@tanstack/react-router';
import type { ReactNode } from 'react';
import kumoCss from '@cloudflare/kumo/styles/standalone?url';
import appCss from '../styles/app.css?url';
import { restoreSession } from '../client/api.ts';

export const Route = createRootRoute({
  // Before any page reads the saved profile: bring it back from the sign-in cookie if site data was cleared.
  beforeLoad: async () => {
    if (typeof window !== 'undefined') await restoreSession();
  },
  head: () => ({
    meta: [
      { charSet: 'utf-8' },
      { name: 'viewport', content: 'width=device-width, initial-scale=1, viewport-fit=cover' },
      { name: 'theme-color', content: '#1c1917' },
      { title: 'Gawah' },
      { name: 'description', content: 'A witness for spoken deals, in each person\'s own language.' },
      { property: 'og:title', content: 'Gawah' },
      { property: 'og:description', content: 'A witness for spoken deals, in each person\'s own language.' },
      { property: 'og:image', content: '/icon-512.png' },
    ],
    // Order matters: our sheet comes after Kumo's. The fonts are bundled, so nothing is fetched
    // from another site.
    links: [
      { rel: 'icon', href: '/favicon.svg', type: 'image/svg+xml' },
      { rel: 'icon', href: '/icon-192.png', type: 'image/png', sizes: '192x192' },
      { rel: 'apple-touch-icon', href: '/apple-touch-icon.png' },
      { rel: 'stylesheet', href: kumoCss },
      { rel: 'stylesheet', href: appCss },
    ],
  }),
  shellComponent: Document,
  component: Outlet,
  notFoundComponent: () => (
    <main className="app">
      <div className="page">
        <p className="guide">There is nothing at this address. Check the link, or go back to the start.</p>
        <Link to="/" className="link">Back to Gawah</Link>
      </div>
    </main>
  ),
});

function Document({ children }: { children: ReactNode }) {
  return (
    <html lang="en" data-theme="kumo" data-mode="light">
      <head>
        <HeadContent />
      </head>
      <body>
        {children}
        <Scripts />
      </body>
    </html>
  );
}
