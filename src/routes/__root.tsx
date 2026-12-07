import { HeadContent, Link, Outlet, Scripts, createRootRoute } from '@tanstack/react-router';
import type { ReactNode } from 'react';
import kumoCss from '@cloudflare/kumo/styles/standalone?url';
import appCss from '../styles/app.css?url';
import { PwaBar } from '../client/ui/PwaBar.tsx';
import { restoreSession } from '../client/api.ts';
import { SITE_DESCRIPTION, SITE_NAME, SITE_TITLE, absolute, structuredData } from '../client/site.ts';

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
      { name: 'color-scheme', content: 'light' },
      { name: 'application-name', content: SITE_NAME },
      { name: 'apple-mobile-web-app-title', content: SITE_NAME },
      { name: 'apple-mobile-web-app-capable', content: 'yes' },
      { name: 'mobile-web-app-capable', content: 'yes' },
      { name: 'apple-mobile-web-app-status-bar-style', content: 'black-translucent' },
      { name: 'format-detection', content: 'telephone=no' },
      { name: 'msapplication-TileColor', content: '#1c1917' },
      { name: 'author', content: 'Gawah' },
      { property: 'og:type', content: 'website' },
      { property: 'og:site_name', content: SITE_NAME },
      { property: 'og:locale', content: 'en_IN' },
      { property: 'og:locale:alternate', content: 'hi_IN' },
      { property: 'og:locale:alternate', content: 'te_IN' },
      { property: 'og:image', content: absolute('/og-image.png') },
      { property: 'og:image:type', content: 'image/png' },
      { property: 'og:image:width', content: '1200' },
      { property: 'og:image:height', content: '630' },
      { property: 'og:image:alt', content: 'Gawah, a witness for spoken deals' },
      { name: 'twitter:card', content: 'summary_large_image' },
      { name: 'twitter:image', content: absolute('/og-image.png') },
      { name: 'twitter:image:alt', content: 'Gawah, a witness for spoken deals' },
      { title: SITE_TITLE },
      { name: 'description', content: SITE_DESCRIPTION },
      { property: 'og:title', content: SITE_TITLE },
      { property: 'og:description', content: SITE_DESCRIPTION },
      { name: 'twitter:title', content: SITE_TITLE },
      { name: 'twitter:description', content: SITE_DESCRIPTION },
    ],
    scripts: [{ type: 'application/ld+json', children: JSON.stringify(structuredData) }],
    // Order matters: our sheet comes after Kumo's. The fonts are bundled, so nothing is fetched
    // from another site.
    links: [
      { rel: 'manifest', href: '/manifest.webmanifest' },
      { rel: 'icon', href: '/favicon.ico', sizes: '48x48' },
      { rel: 'icon', href: '/favicon.svg', type: 'image/svg+xml', sizes: 'any' },
      { rel: 'icon', href: '/favicon-32.png', type: 'image/png', sizes: '32x32' },
      { rel: 'icon', href: '/favicon-16.png', type: 'image/png', sizes: '16x16' },
      { rel: 'icon', href: '/icon-192.png', type: 'image/png', sizes: '192x192' },
      { rel: 'apple-touch-icon', href: '/apple-touch-icon.png', sizes: '180x180' },
      { rel: 'mask-icon', href: '/safari-pinned-tab.svg', color: '#6d28d9' },
      { rel: 'stylesheet', href: kumoCss },
      { rel: 'stylesheet', href: appCss },
    ],
  }),
  shellComponent: Document,
  component: Root,
  notFoundComponent: () => (
    <main className="app">
      <div className="page">
        <p className="guide">There is nothing at this address. Check the link, or go back to the start.</p>
        <Link to="/" className="link">Back to Gawah</Link>
      </div>
    </main>
  ),
});

// Plain markup for crawlers and people with scripts off. Kept as a string so the client renders it
// identically (React does not render children of noscript on the client, which breaks hydration).
const NOSCRIPT = `<main style="padding:2rem;max-width:40rem;margin:0 auto;font-family:sans-serif">
<h1>Gawah: a witness for spoken deals</h1>
<p>${SITE_DESCRIPTION}</p>
<p>Gawah needs JavaScript and a microphone. Turn JavaScript on to use it.</p>
<p><a href="/legal">Privacy, and what Gawah is not</a></p>
</main>`;

function Root() {
  return (
    <>
      <Outlet />
      <PwaBar />
    </>
  );
}

function Document({ children }: { children: ReactNode }) {
  return (
    <html lang="en" data-theme="kumo" data-mode="light">
      <head>
        <HeadContent />
      </head>
      <body>
        <noscript dangerouslySetInnerHTML={{ __html: NOSCRIPT }} />
        {children}
        <Scripts />
      </body>
    </html>
  );
}
