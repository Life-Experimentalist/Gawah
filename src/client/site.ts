// What search engines, link previews and the install prompt are told about Gawah.
// Plain facts only: no claims of accuracy, savings or legal validity.

export const SITE_URL = 'https://gawah.vkrishna04.me';
export const SITE_NAME = 'Gawah';
export const SITE_TITLE = 'Gawah: a witness for spoken deals';
export const SITE_DESCRIPTION =
  'Say a deal out loud, hear it in your own language, and both approve it by voice. Gawah keeps a sealed record of the voices, words and terms. Not a legal contract.';

export const absolute = (path: string): string => new URL(path, SITE_URL).toString();

/** Head tags for a page search engines may index, with its own address as canonical. */
export function publicHead(path: string, title: string = SITE_TITLE, description: string = SITE_DESCRIPTION) {
  return {
    meta: [
      { title },
      { name: 'description', content: description },
      { name: 'robots', content: 'index, follow, max-image-preview:large' },
      { property: 'og:title', content: title },
      { property: 'og:description', content: description },
      { property: 'og:url', content: absolute(path) },
      { name: 'twitter:title', content: title },
      { name: 'twitter:description', content: description },
    ],
    links: [{ rel: 'canonical', href: absolute(path) }],
  };
}

/** Head tags for a private page: a deal or an invite is never listed or followed. */
export function privateHead(title: string = SITE_NAME) {
  return {
    meta: [
      { title },
      { name: 'robots', content: 'noindex, nofollow, noarchive' },
    ],
  };
}

export const structuredData = {
  '@context': 'https://schema.org',
  '@graph': [
    {
      '@type': 'WebSite',
      '@id': `${SITE_URL}/#site`,
      url: SITE_URL,
      name: SITE_NAME,
      description: SITE_DESCRIPTION,
      inLanguage: ['en', 'hi', 'te'],
    },
    {
      '@type': 'WebApplication',
      '@id': `${SITE_URL}/#app`,
      name: SITE_NAME,
      url: SITE_URL,
      description: SITE_DESCRIPTION,
      applicationCategory: 'BusinessApplication',
      operatingSystem: 'Any, in a web browser',
      browserRequirements: 'Needs a microphone and an internet connection',
      image: `${SITE_URL}/icon-512.png`,
      inLanguage: ['en', 'hi', 'te'],
      isAccessibleForFree: true,
    },
  ],
};
