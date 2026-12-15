// The Shaff Edits logo (from the website): white on dark backgrounds, black in light mode.
import './styles/brand.css'

const BASE = import.meta.env.BASE_URL
const src = (c: 'white' | 'black') => BASE + 'brand/logo-' + c + '.png'

/** tone 'auto' follows the app's light/dark mode; 'white' is for pages that are always dark (sign-in). */
export function Logo({ tone = 'auto', className = '' }: { tone?: 'auto' | 'white'; className?: string }) {
  return (
    <span className={'logo ' + (tone === 'white' ? 'logo-on-dark ' : '') + className} role="img" aria-label="Shaff Edits">
      <img className="logo-w" src={src('white')} alt="" width={480} height={148} decoding="async" />
      {tone === 'auto' && <img className="logo-b" src={src('black')} alt="" width={480} height={148} decoding="async" />}
    </span>
  )
}
