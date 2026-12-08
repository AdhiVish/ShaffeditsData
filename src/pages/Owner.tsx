// Owner sign-in and one-time owner account setup.
import { useEffect, useRef, useState, type FormEvent } from 'react'
import { ARRIVED_HASH } from '../arrived'
import { absUrl, go, href } from '../routes'
import { currentProfile, offline, sb } from '../supa'
import { AuthShell, EMAIL_RE, hashParams, PasswordInput, signInError, useLockout } from './shared'

const NOT_OWNER = 'This email is not the owner account. Team members sign in on the member page.'
type UpField = 'name' | 'email' | 'pw' | 'pw2'

export default function Owner() {
  const [mode, setMode] = useState<'in' | 'up'>('in')
  const [busy, setBusy] = useState<'' | 'in' | 'up'>('')
  const [ok, setOk] = useState('')
  const [inErr, setInErr] = useState('')
  const [upErr, setUpErr] = useState('')
  const [bad, setBad] = useState<UpField | null>(null)
  const [showIn, setShowIn] = useState(false)
  const [showUp, setShowUp] = useState(false)
  const [email, setEmail] = useState('')
  const [pw, setPw] = useState('')
  const [up, setUp] = useState({ name: '', email: '', pw: '', pw2: '' })
  const lock = useLockout()
  const refs = useRef<Partial<Record<UpField | 'ine' | 'inp', HTMLInputElement | null>>>({})
  const ref = (k: UpField | 'ine' | 'inp') => (el: HTMLInputElement | null) => { refs.current[k] = el }
  const focus = (k: UpField | 'ine' | 'inp') => setTimeout(() => refs.current[k]?.focus(), 0)

  useEffect(() => {
    document.title = 'Owner sign-in · Shaff Edits Work Tracker'
    // Already signed in as the owner: go straight to the tracker.
    currentProfile().then((p) => { if (p && p.is_owner && p.status === 'approved') go('home') }).catch(() => {})
    // Arrived from the confirmation email link.
    if (/type=signup|error_description/.test(ARRIVED_HASH)) {
      const ed = hashParams(ARRIVED_HASH).get('error_description')
      if (ed) setInErr('That link did not work: ' + ed.replace(/\+/g, ' ') + '.')
      else setOk('Email confirmed. Sign in as owner below.')
      history.replaceState(null, '', window.location.pathname)
    }
    focus('ine')
  }, [])

  function show(m: 'in' | 'up') {
    setMode(m); setInErr(''); setUpErr(''); setOk('')
    focus(m === 'up' ? 'name' : email ? 'inp' : 'ine')
  }

  async function signIn(e: FormEvent) {
    e.preventDefault()
    if (busy) return
    const em = email.trim().toLowerCase()
    const wait = lock.wait()
    if (wait > 0) { setInErr('Too many tries. Wait ' + wait + ' seconds.'); return }
    if (!em || !pw) { setInErr('Enter the owner email and password.'); return }
    setInErr(''); setOk(''); setBusy('in')
    try {
      const r = await sb.auth.signInWithPassword({ email: em, password: pw })
      if (r.error) {
        const m = signInError(r.error, em)
        if (m.kind === 'confirm') { setInErr('Confirm the email first: open the link sent to ' + em + '.'); return }
        setPw(''); focus('inp')
        if (m.kind === 'bad' && lock.fail()) setInErr('Too many tries. Wait 15 seconds.')
        else setInErr(m.text)
        return
      }
      const p = await currentProfile()
      if (!p || !p.is_owner || p.status !== 'approved') { await sb.auth.signOut(); setInErr(NOT_OWNER); return }
      lock.reset()
      go('home')
    } catch { setInErr(offline()) } finally { setBusy('') }
  }

  function setU<K extends keyof typeof up>(k: K, v: string) {
    setUp((s) => ({ ...s, [k]: v }))
    if (bad === k) setBad(null)
  }

  async function setup(e: FormEvent) {
    e.preventDefault()
    if (busy) return
    const fail = (f: UpField, msg: string) => { setUpErr(msg); setBad(f); focus(f) }
    const name = up.name.trim().replace(/\s+/g, ' ')
    const em = up.email.trim().toLowerCase()
    if (name.length < 2) return fail('name', 'Enter your name.')
    if (!EMAIL_RE.test(em)) return fail('email', 'Enter a valid email address.')
    if (up.pw.length < 8) return fail('pw', 'Use at least 8 characters for your password.')
    if (up.pw !== up.pw2) { setU('pw2', ''); return fail('pw2', 'The two passwords do not match.') }
    setUpErr(''); setBusy('up')
    const exists = () => { show('in'); setEmail(em); setInErr('This email already has an account. Sign in instead.') }
    try {
      const r = await sb.auth.signUp({ email: em, password: up.pw, options: { emailRedirectTo: absUrl('owner'), data: { full_name: name } } })
      if (r.error) {
        const m = r.error.message || ''
        if (/already registered|already exists/i.test(m)) exists()
        else if (r.error.status === 429) setUpErr('Too many attempts. Try again in a few minutes.')
        else if (/password/i.test(m)) setUpErr(m)
        else setUpErr('Could not create the account: ' + m)
        return
      }
      if (r.data.user?.identities && r.data.user.identities.length === 0) { exists(); return }
      if (r.data.session) {
        const p = await currentProfile()
        if (p && p.is_owner && p.status === 'approved') { go('home'); return }
        await sb.auth.signOut()
        setUpErr('Account created, but this email is not the owner email set in Supabase. It is waiting for approval like a member account.')
        return
      }
      setUp({ name: '', email: '', pw: '', pw2: '' })
      show('in'); setEmail(em)
      setOk('Owner account created. Open the confirmation email sent to ' + em + ', click the link, then sign in here.')
    } catch { setUpErr(offline()) } finally { setBusy('') }
  }

  return (
    <AuthShell>
      {mode === 'in' ? (
        <form className="lc owner" id="fin" noValidate onSubmit={signIn}>
          <span className="obadge">OWNER</span>
          <h2>Owner sign-in</h2>
          <p className="sub">For the agency owner only. Team members use the member sign-in.</p>
          <p className="lok" role="status">{ok}</p>
          <label>Owner email<input ref={ref('ine')} type="email" autoComplete="username" inputMode="email" placeholder="owner@example.com" required value={email} onChange={(e) => setEmail(e.target.value)} /></label>
          <label>Password<PasswordInput id="inp" inputRef={ref('inp')} value={pw} onChange={setPw} autoComplete="current-password" placeholder="Your password" shown={showIn} onToggle={() => setShowIn(!showIn)} /></label>
          <p className="lerr" role="alert">{inErr}</p>
          <button className="btn" type="submit" disabled={busy === 'in'}>{busy === 'in' ? 'Signing in…' : 'Sign in as owner'}</button>
          <a className="lforgot" href={href('forgot')}>Forgot password?</a>
          <button type="button" className="lswitch" onClick={() => show('up')}>First time here? Set up the owner account</button>
        </form>
      ) : (
        <form className="lc owner" id="fup" noValidate onSubmit={setup}>
          <span className="obadge">OWNER</span>
          <h2>Set up the owner account</h2>
          <p className="sub">Only the owner email set in Supabase becomes the owner. You only do this once.</p>
          <label>Your name<input ref={ref('name')} autoComplete="name" placeholder="Your full name" maxLength={80} required value={up.name} onChange={(e) => setU('name', e.target.value)} aria-invalid={bad === 'name' || undefined} /></label>
          <label>Owner email<input ref={ref('email')} type="email" autoComplete="email" inputMode="email" placeholder="owner@example.com" required value={up.email} onChange={(e) => setU('email', e.target.value)} aria-invalid={bad === 'email' || undefined} /></label>
          <label>Password<PasswordInput id="upp" inputRef={ref('pw')} value={up.pw} onChange={(v) => setU('pw', v)} autoComplete="new-password" placeholder="At least 8 characters" shown={showUp} onToggle={() => setShowUp(!showUp)} invalid={bad === 'pw'} /></label>
          <label>Confirm password<input ref={ref('pw2')} type={showUp ? 'text' : 'password'} autoComplete="new-password" placeholder="Type it again" required value={up.pw2} onChange={(e) => setU('pw2', e.target.value)} aria-invalid={bad === 'pw2' || undefined} /></label>
          <p className="lerr" role="alert">{upErr}</p>
          <button className="btn" type="submit" disabled={busy === 'up'}>{busy === 'up' ? 'Creating owner account…' : 'Create owner account'}</button>
          <button type="button" className="lswitch" onClick={() => show('in')}>Already set up? Sign in</button>
        </form>
      )}
      <p className="lfoot">Team member? <a href={href('login')}>Member sign-in</a></p>
    </AuthShell>
  )
}
