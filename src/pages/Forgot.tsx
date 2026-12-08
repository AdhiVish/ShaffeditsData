// Forgot password: ask for the email, then (from the email link) choose a new password.
import { useEffect, useRef, useState, type FormEvent } from 'react'
import { ARRIVED_HASH } from '../arrived'
import { href } from '../routes'
import { offline, sb, sendReset } from '../supa'
import { AuthShell, EMAIL_RE, hashParams, PasswordInput } from './shared'

export default function Forgot() {
  const hp = hashParams(ARRIVED_HASH)
  const linkErr = hp.get('error_description')
  const [step, setStep] = useState<'ask' | 'new' | 'done'>(!linkErr && hp.get('type') === 'recovery' ? 'new' : 'ask')
  const [busy, setBusy] = useState(false)
  const [email, setEmail] = useState('')
  const [askOk, setAskOk] = useState('')
  const [askErr, setAskErr] = useState(linkErr ? 'That link did not work: ' + linkErr.replace(/\+/g, ' ') + '. Ask for a new one below.' : '')
  const [forWho, setForWho] = useState("Pick something you haven't used here before.")
  const [pw, setPw] = useState('')
  const [pw2, setPw2] = useState('')
  const [shown, setShown] = useState(false)
  const [newErr, setNewErr] = useState('')
  const askRef = useRef<HTMLInputElement | null>(null)
  const pwRef = useRef<HTMLInputElement | null>(null)
  const pw2Ref = useRef<HTMLInputElement | null>(null)

  useEffect(() => {
    document.title = 'Reset password · Shaff Edits Work Tracker'
    if (linkErr) history.replaceState(null, '', window.location.pathname)
    // The reset link brings a one-time sign-in. Supabase tells us with PASSWORD_RECOVERY.
    const { data } = sb.auth.onAuthStateChange((ev) => { if (ev === 'PASSWORD_RECOVERY') setStep('new') })
    return () => data.subscription.unsubscribe()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  useEffect(() => {
    if (step === 'new') {
      sb.auth.getSession().then((s) => {
        const u = s.data.session?.user
        if (u) setForWho('For ' + u.email + ". Pick something you haven't used here before.")
      }).catch(() => {})
      pwRef.current?.focus()
    } else if (step === 'ask') askRef.current?.focus()
  }, [step])

  async function ask(e: FormEvent) {
    e.preventDefault()
    if (busy) return
    const em = email.trim().toLowerCase()
    if (!EMAIL_RE.test(em)) { setAskErr('Enter a valid email address.'); askRef.current?.focus(); return }
    setAskErr(''); setBusy(true)
    try {
      await sendReset(em)
      // Same message whether or not the email has an account, so nobody can probe for emails.
      setAskOk('If ' + em + ' has an account, a reset link is on its way. Check your inbox (and spam). The link works once.')
    } catch (err) {
      setAskErr((err as { status?: number }).status === 429 ? 'Too many requests. Wait a minute and try again.' : offline())
    } finally { setBusy(false) }
  }

  async function save(e: FormEvent) {
    e.preventDefault()
    if (busy) return
    if (pw.length < 8) { setNewErr('Use at least 8 characters.'); pwRef.current?.focus(); return }
    if (pw !== pw2) { setPw2(''); setNewErr('The two passwords do not match.'); pw2Ref.current?.focus(); return }
    setNewErr(''); setBusy(true)
    try {
      const r = await sb.auth.updateUser({ password: pw })
      if (r.error) {
        const m = r.error.message
        setNewErr(/session|expired|missing/i.test(m) ? 'This reset link has expired. Ask for a new one.' : /same|different/i.test(m) ? 'Choose a password different from your old one.' : 'Could not save: ' + m)
        return
      }
      await sb.auth.signOut()
      history.replaceState(null, '', window.location.pathname)
      setStep('done')
    } catch { setNewErr(offline()) } finally { setBusy(false) }
  }

  return (
    <AuthShell>
      {step === 'ask' && (
        <form className="lc" id="fask" noValidate onSubmit={ask}>
          <h2>Forgot your password?</h2>
          <p className="sub">Enter your work email. We'll send you a link to choose a new password.</p>
          <p className="lok" role="status">{askOk}</p>
          <label>Work email<input ref={askRef} type="email" autoComplete="email" inputMode="email" placeholder="you@shaffedits.com" required value={email} onChange={(e) => setEmail(e.target.value)} /></label>
          <p className="lerr" role="alert">{askErr}</p>
          <button className="btn" type="submit" disabled={busy}>{busy ? 'Sending…' : 'Send reset link'}</button>
          <p className="sub lhelp">Signed in with Google? You don't need a password here. Use "Continue with Google" instead.</p>
        </form>
      )}
      {step === 'new' && (
        <form className="lc" id="fnew" noValidate onSubmit={save}>
          <h2>Choose a new password</h2>
          <p className="sub">{forWho}</p>
          <label>New password<PasswordInput id="np" inputRef={(el) => { pwRef.current = el }} value={pw} onChange={setPw} autoComplete="new-password" placeholder="At least 8 characters" shown={shown} onToggle={() => setShown(!shown)} /></label>
          <label>Confirm new password<input ref={pw2Ref} type={shown ? 'text' : 'password'} autoComplete="new-password" placeholder="Type it again" required value={pw2} onChange={(e) => setPw2(e.target.value)} /></label>
          <p className="lerr" role="alert">{newErr}</p>
          <button className="btn" type="submit" disabled={busy}>{busy ? 'Saving…' : 'Save new password'}</button>
        </form>
      )}
      {step === 'done' && (
        <div className="lc" id="fdone">
          <h2>Password changed</h2>
          <p className="sub">Your new password is saved. Sign in with it now.</p>
          <a className="btn" href={href('login')} style={{ textAlign: 'center', textDecoration: 'none' }}>Go to sign-in</a>
        </div>
      )}
      <p className="lfoot"><a href={href('login')}>Back to sign-in</a> · <a href={href('owner')}>Owner sign-in</a></p>
    </AuthShell>
  )
}
