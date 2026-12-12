// The app's pages are paths: /, /login, /owner, /forgot, /share (clients) (under Vite's base).
// Old addresses like /login.html still work.
const BASE = import.meta.env.BASE_URL.replace(/\/$/, '')

export type Page = 'home' | 'login' | 'owner' | 'forgot' | 'share'

export function currentPage(): Page {
  const p = window.location.pathname.slice(BASE.length).replace(/\.html$/, '').replace(/^\/+|\/+$/g, '')
  if (p === 'login' || p === 'owner' || p === 'forgot' || p === 'share') return p
  return 'home'
}

/** Address of a page, e.g. href('login') -> /login */
export function href(page: Page): string {
  return BASE + '/' + (page === 'home' ? '' : page)
}

/** Full URL of a page, for links in emails and sign-in redirects. */
export function absUrl(page: Page): string {
  return window.location.origin + href(page)
}

/** Leave for another page (a fresh load, so each page gets only its own styles). */
export function go(page: Page) {
  window.location.replace(href(page))
}
