// The address bar's #hash as the page opened, read before the Supabase client
// tidies it away. Email links (reset password, confirm sign-up) put their details here.
// Import this module first in main.tsx.
export const ARRIVED_HASH = window.location.hash

// Google sends people back to /gcal?code=…&state=gcal after they allow calendar access.
export const ARRIVED_GCAL = /\/gcal\/?$/.test(window.location.pathname) ? new URLSearchParams(window.location.search) : null
