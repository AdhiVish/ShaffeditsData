// Member sign-in and Create account.
import { useEffect, useRef, useState, type FormEvent } from 'react'
import { ARRIVED_HASH } from '../arrived'
import { absUrl, go, href } from '../routes'
import { cfg, currentProfile, offline, sb, SERVICES, signInWith, SIGNUP_ROLES } from '../supa'
import type { Profile } from '../types'
import { AuthShell, EMAIL_RE, hashParams, PasswordInput, signInError, useLockout } from './shared'

const GOOGLE_SVG = (
  <svg width="18" height="18" viewBox="0 0 48 48" aria-hidden="true"><path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.4-.4-3.5z" /><path fill="#FF3D00" d="M6.3 14.7l6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z" /><path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-7.9l-6.5 5C9.5 39.6 16.2 44 24 44z" /><path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.4-.4-3.5z" /></svg>
)
const APPLE_SVG = (
  <svg width="16" height="18" viewBox="0 0 384 512" aria-hidden="true"><path fill="currentColor" d="M318.7 268.7c-.2-36.7 16.4-64.4 50-84.8-18.8-26.9-47.2-41.7-84.7-44.6-35.5-2.8-74.3 20.7-88.5 20.7-15 0-49.4-19.7-76.4-19.7C63.3 141.2 4 184.8 4 273.5q0 39.3 14.4 81.2c12.8 36.7 59 126.7 107.2 125.2 25.2-.6 43-17.9 75.8-17.9 31.8 0 48.3 17.9 76.4 17.9 48.6-.7 90.4-82.5 102.6-119.3-65.2-30.7-61.7-90-61.7-91.9zm-56.6-164.2c27.3-32.4 24.8-61.9 24-72.5-24.1 1.4-52 16.4-67.9 34.9-17.5 19.8-27.8 44.3-25.6 71.9 26.1 2 49.9-11.4 69.5-34.3z" /></svg>
)

/** What to say to someone whose account is not approved (yet). */
function statusMsg(p: Profile): string {
  if (p.status === 'pending') return "Your account is waiting for the Founder's approval. You can sign in once it is approved."
  if (p.status === 'rejected') return 'Your account was not approved. Ask the Founder if you think this is a mistake.'
  return ''
}

type UpField = 'name' | 'role' | 'phone' | 'email' | 'pw' | 'pw2'

export default function Login() {
  const [mode, setMode] = useState<'in' | 'up'>(ARRIVED_HASH === '#signup' ? 'up' : 'in')
  const [busy, setBusy] = useState<'' | 'in' | 'up' | 'oauth'>('')
  const [ok, setOk] = useState('')
  const [inErr, setInErr] = useState('')
  const [upErr, setUpErr] = useState('')
  const [bad, setBad] = useState<UpField | null>(null)
  const [showIn, setShowIn] = useState(false)
  const [showUp, setShowUp] = useState(false)
  const [email, setEmail] = useState('')
  const [pw, setPw] = useState('')
  const [up, setUp] = useState({ name: '', role: '', phone: '', email: '', pw: '', pw2: '', services: [] as string[] })
  const lock = useLockout()
  const refs = useRef<Partial<Record<UpField | 'ine' | 'inp' | 'svc', HTMLElement | null>>>({})
  const ref = (k: UpField | 'ine' | 'inp' | 'svc') => (el: HTMLElement | null) => { refs.current[k] = el }
  const focus = (k: UpField | 'ine' | 'inp' | 'svc') => setTimeout(() => refs.current[k]?.focus(), 0)

  const providers = (['google', 'apple'] as const).filter((p) => cfg[p])

  useEffect(() => {
    document.title = (mode === 'up' ? 'Create account' : 'Sign in') + ' · Shaff Edits Work Tracker'
  }, [mode])

  useEffect(() => {
    // Arrived from the confirmation email link.
    if (/type=signup|error_description/.test(ARRIVED_HASH)) {
      const hp = hashParams(ARRIVED_HASH)
      const ed = hp.get('error_description')
      if (ed) setInErr('That link did not work: ' + ed.replace(/\+/g, ' ') + '.')
      else setOk('Email confirmed. The Founder will approve your account, then you can sign in.')
      history.replaceState(null, '', window.location.pathname)
    }
    // Already signed in and approved: go straight to the tracker. Coming back from
    // Google or Apple lands here signed in, so say why if the account is not approved yet.
    currentProfile().then((p) => {
      if (!p) return
      if (p.status === 'approved') { go('home'); return }
      sb.auth.signOut()
      setInErr(statusMsg(p))
    }).catch(() => {})
    focus(mode === 'up' ? 'name' : 'ine')
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  function show(m: 'in' | 'up') {
    setMode(m); setInErr(''); setUpErr(''); setOk('')
    focus(m === 'up' ? 'name' : email ? 'inp' : 'ine')
  }

  async function oauth(p: 'google' | 'apple') {
    if (busy) return
    setBusy('oauth'); setInErr('')
    try { await signInWith(p, absUrl('login')) } catch (err) {
      setBusy('')
      setInErr(/not enabled|unsupported/i.test((err as Error).message || '') ? 'Google sign-in is not switched on yet. Use your email and password for now.' : offline())
    }
  }

  async function signIn(e: FormEvent) {
    e.preventDefault()
    if (busy) return
    const em = email.trim().toLowerCase()
    const wait = lock.wait()
    if (wait > 0) { setInErr('Too many tries. Wait ' + wait + ' seconds.'); return }
    if (!em || !pw) { setInErr('Enter your email and password.'); return }
    setInErr(''); setOk(''); setBusy('in')
    try {
      const r = await sb.auth.signInWithPassword({ email: em, password: pw })
      if (r.error) {
        const m = signInError(r.error, em)
        if (m.kind !== 'confirm') { setPw(''); focus('inp') }
        if (m.kind === 'bad' && lock.fail()) setInErr('Too many tries. Wait 15 seconds.')
        else setInErr(m.text)
        return
      }
      const p = await currentProfile()
      if (!p) { await sb.auth.signOut(); setInErr('Your account has no profile yet. Ask the Founder to check it.'); return }
      if (p.status !== 'approved') { await sb.auth.signOut(); setInErr(statusMsg(p)); return }
      lock.reset()
      go('home')
    } catch { setInErr(offline()) } finally { setBusy('') }
  }

  function setU<K extends keyof typeof up>(k: K, v: (typeof up)[K]) {
    setUp((s) => ({ ...s, [k]: v }))
    if (bad === k) setBad(null)
  }

  async function signUp(e: FormEvent) {
    e.preventDefault()
    if (busy) return
    const fail = (f: UpField, msg: string) => { setUpErr(msg); setBad(f); focus(f) }
    const name = up.name.trim().replace(/\s+/g, ' ')
    const phone = up.phone.trim()
    const em = up.email.trim().toLowerCase()
    setBad(null)
    if (name.length < 2) return fail('name', 'Enter your full name.')
    if (!up.role) return fail('role', 'Choose your role.')
    if (!/^\+?[0-9][0-9\s-]{6,18}$/.test(phone)) return fail('phone', 'Enter a phone or WhatsApp number, e.g. +91 98765 43210.')
    if (!up.services.length) { setUpErr('Pick at least one service you work on.'); focus('svc'); return }
    if (!EMAIL_RE.test(em)) return fail('email', 'Enter a valid email address.')
    if (up.pw.length < 8) return fail('pw', 'Use at least 8 characters for your password.')
    if (up.pw !== up.pw2) { setU('pw2', ''); return fail('pw2', 'The two passwords do not match.') }
    setUpErr(''); setBusy('up')
    const exists = () => { show('in'); setEmail(em); setInErr('That email already has an account. Sign in instead.') }
    try {
      const r = await sb.auth.signUp({
        email: em, password: up.pw,
        options: { emailRedirectTo: absUrl('login'), data: { full_name: name, role_title: up.role, phone, services: up.services } },
      })
      if (r.error) {
        const m = r.error.message || ''
        if (/already registered|already exists/i.test(m)) exists()
        else if (r.error.status === 429) setUpErr('Too many attempts. Try again in a few minutes.')
        else if (/password/i.test(m)) setUpErr(m)
        else setUpErr('Could not create the account: ' + m)
        return
      }
      // With email confirmation on, Supabase hides whether the email exists: no identities means it does.
      if (r.data.user?.identities && r.data.user.identities.length === 0) { exists(); return }
      const signedIn = !!r.data.session
      if (signedIn) {
        const p = await currentProfile()
        if (p && p.status === 'approved') { go('home'); return }
        await sb.auth.signOut()
      }
      setUp({ name: '', role: '', phone: '', email: '', pw: '', pw2: '', services: [] })
      show('in'); setEmail(em)
      setOk(signedIn
        ? 'Account created. The Founder will approve it, then you can sign in.'
        : 'Account created. Check ' + em + ' for a confirmation email and click the link. The Founder will then approve your account.')
    } catch { setUpErr(offline()) } finally { setBusy('') }
  }

  return (
    <AuthShell>
      {mode === 'in' ? (
        <form className="lc" id="fin" noValidate onSubmit={signIn}>
          <h2>Welcome back</h2>
          <p className="sub">Sign in to see your tasks and content.</p>
          <p className="lok" role="status">{ok}</p>
          <label>Email<input id="ine" ref={ref('ine')} type="email" autoComplete="username" inputMode="email" placeholder="you@shaffedits.com" required value={email} onChange={(e) => setEmail(e.target.value)} /></label>
          <label>Password<PasswordInput id="inp" inputRef={ref('inp')} value={pw} onChange={setPw} autoComplete="current-password" placeholder="Your password" shown={showIn} onToggle={() => setShowIn(!showIn)} /></label>
          <p className="lerr" role="alert">{inErr}</p>
          <button className="btn" type="submit" disabled={busy === 'in'}>{busy === 'in' ? 'Signing in…' : 'Sign in'}</button>
          <a className="lforgot" href={href('forgot')}>Forgot password?</a>
          {providers.length > 0 && (
            <div className="oauth">
              <p className="lor"><span>or</span></p>
              {providers.map((p) => (
                <button key={p} type="button" className={'obtn' + (p === 'apple' ? ' apple' : '')} disabled={busy === 'oauth'} onClick={() => oauth(p)}>
                  {p === 'google' ? GOOGLE_SVG : APPLE_SVG}Continue with {p === 'google' ? 'Google' : 'Apple'}
                </button>
              ))}
              <p className="sub lhelp">Use the Google account you work with. New accounts still need the Founder's approval.</p>
            </div>
          )}
          <button type="button" className="lswitch" onClick={() => show('up')}>New here? Create an account</button>
          <p className="sub lhelp">Trouble signing in? Ask the Founder to check your account.</p>
        </form>
      ) : (
        <form className="lc" id="fup" noValidate onSubmit={signUp}>
          <h2>Create your account</h2>
          <p className="sub">Use your work email. If the Founder or Web Developer has already added it, you get in straight away with the role they chose. Otherwise they approve new accounts first.</p>
          <label>Full name<input ref={ref('name')} autoComplete="name" placeholder="Your full name" maxLength={80} required value={up.name} onChange={(e) => setU('name', e.target.value)} aria-invalid={bad === 'name' || undefined} /></label>
          <div className="two">
            <label>Role<select ref={ref('role')} required value={up.role} onChange={(e) => setU('role', e.target.value)} aria-invalid={bad === 'role' || undefined}>
              <option value="">Choose your role</option>
              {SIGNUP_ROLES.map((r) => <option key={r}>{r}</option>)}
            </select></label>
            <label>Phone / WhatsApp<input ref={ref('phone')} type="tel" autoComplete="tel" inputMode="tel" placeholder="+91 98765 43210" maxLength={20} required value={up.phone} onChange={(e) => setU('phone', e.target.value)} aria-invalid={bad === 'phone' || undefined} /></label>
          </div>
          <fieldset>
            <legend>Services you work on <span className="opt">(pick one or more)</span></legend>
            <div className="svc">
              {SERVICES.map((s, i) => (
                <label key={s}><input type="checkbox" value={s} ref={i === 0 ? ref('svc') : undefined} checked={up.services.includes(s)}
                  onChange={(e) => setU('services', e.target.checked ? [...up.services, s] : up.services.filter((x) => x !== s))} /><span>{s}</span></label>
              ))}
            </div>
          </fieldset>
          <label>Work email<input ref={ref('email')} type="email" autoComplete="email" inputMode="email" placeholder="you@shaffedits.com" required value={up.email} onChange={(e) => setU('email', e.target.value)} aria-invalid={bad === 'email' || undefined} /></label>
          <label>Password<PasswordInput id="upp" inputRef={ref('pw')} value={up.pw} onChange={(v) => setU('pw', v)} autoComplete="new-password" placeholder="At least 8 characters" shown={showUp} onToggle={() => setShowUp(!showUp)} invalid={bad === 'pw'} /></label>
          <label>Confirm password<input ref={ref('pw2')} type={showUp ? 'text' : 'password'} autoComplete="new-password" placeholder="Type it again" required value={up.pw2} onChange={(e) => setU('pw2', e.target.value)} aria-invalid={bad === 'pw2' || undefined} /></label>
          <p className="lerr" role="alert">{upErr}</p>
          <button className="btn" type="submit" disabled={busy === 'up'}>{busy === 'up' ? 'Creating account…' : 'Create account'}</button>
          <button type="button" className="lswitch" onClick={() => show('in')}>Already have an account? Sign in</button>
        </form>
      )}
      <p className="lfoot">Agency owner? <a href={href('owner')}>Owner sign-in</a></p>
    </AuthShell>
  )
}
