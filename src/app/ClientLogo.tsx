// A client's round logo (or first letter), the same everywhere. It is set on the Clients page only.
import { useLogos } from './items'

export default function ClientLogo({ name, size = 0, src }: { name: string; /** px; 0 = sized by the page's CSS */ size?: number; /** Show this picture instead of the saved one. */ src?: string }) {
  const { logoOf } = useLogos()
  const pic = src || logoOf(name)
  return <span className="tb-av" aria-hidden="true" style={size ? { width: size, height: size, fontSize: size * 0.42 } : undefined}>{pic ? <img src={pic} alt="" /> : (name.trim().charAt(0) || '?').toUpperCase()}</span>
}

/** The logo with a camera badge: tap to choose a new one. */
export function LogoButton({ name, size, src, has, onClick }: { name: string; size: number; src?: string; has: boolean; onClick: () => void }) {
  return (
    <button type="button" className="lg-btn" aria-label={(has ? 'Change' : 'Add') + ' logo' + (name ? ' for ' + name : '')} title={(has ? 'Change' : 'Add') + ' logo'} onClick={(e) => { e.stopPropagation(); onClick() }}>
      <ClientLogo name={name} size={size} src={src} />
      <i aria-hidden="true"><svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round"><path d="M4 8h3l2-3h6l2 3h3v11H4z" /><circle cx="12" cy="13" r="3.4" /></svg></i>
    </button>
  )
}
