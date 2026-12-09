// Dark (default) or light look, remembered on this device.
export type Theme = 'dark' | 'light'
const KEY = 'shaff-theme'

export function getTheme(): Theme {
  try { return localStorage.getItem(KEY) === 'light' ? 'light' : 'dark' } catch { return 'dark' }
}

export function applyTheme(t: Theme = getTheme()) {
  document.documentElement.dataset.theme = t
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', t === 'light' ? '#eef0f5' : '#000000')
}

export function setTheme(t: Theme) {
  try { localStorage.setItem(KEY, t) } catch { /* private mode: this visit only */ }
  applyTheme(t)
}
