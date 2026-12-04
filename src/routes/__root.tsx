import { HeadContent, Outlet, Scripts, createRootRoute } from '@tanstack/react-router';
import type { ReactNode } from 'react';
import kumoCss from '@cloudflare/kumo/styles/standalone?url';
import appCss from '../styles/app.css?url';

export const Route = createRootRoute({
  head: () => ({
    meta: [
      { charSet: 'utf-8' },
      { name: 'viewport', content: 'width=device-width, initial-scale=1, viewport-fit=cover' },
      { title: 'Gawah' },
      { name: 'description', content: 'A witness for spoken deals, in each person\'s own language.' },
    ],
    // Order matters: our sheet comes after Kumo's.
    links: [
      { rel: 'stylesheet', href: kumoCss },
      { rel: 'stylesheet', href: appCss },
    ],
  }),
  shellComponent: Document,
  component: Outlet,
  notFoundComponent: () => <main><p>There is nothing at this address.</p></main>,
});

function Document({ children }: { children: ReactNode }) {
  return (
    <html lang="en" data-theme="kumo" data-mode="light">
      <head>
        <HeadContent />
      </head>
      <body className="bg-kumo-base text-kumo-default">
        {children}
        <Scripts />
      </body>
    </html>
  );
}
