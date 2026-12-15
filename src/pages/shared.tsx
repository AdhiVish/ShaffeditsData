// Pieces shared by the sign-in pages.
import { useState, type ReactNode } from 'react'
import '../styles/login.css'
import { Logo } from '../brand'

export function AuthShell({ children }: { children: ReactNode }) {
  return (
    <div id="login">
      <div className="lw">
        <div className="lbrand"><Logo tone="white" className="lb-logo" /><h1 className="lb-sr">Shaff Edits</h1><em>Work Tracker</em></div>
        {children}
      </div>
    </div>
  )
}

interface PwProps {
  id: string
  value: string
  onChange: (v: string) => void
  autoComplete: string
  placeholder: string
  /** Shown/hidden together with this field (e.g. "Confirm password"). */
  shown: boolean
  onToggle: () => void
  invalid?: boolean
  inputRef?: (el: HTMLInputElement | null) => void
}

/** Password box with a Show/Hide button. */
export function PasswordInput({ id, value, onChange, autoComplete, placeholder, shown, onToggle, invalid, inputRef }: PwProps) {
  return (
    <span className="pw">
      <input id={id} ref={inputRef} type={shown ? 'text' : 'password'} autoComplete={autoComplete} placeholder={placeholder} required
        value={value} onChange={(e) => onChange(e.target.value)} aria-invalid={invalid || undefined} />
      <button type="button" className="show" aria-pressed={shown} onClick={onToggle}>{shown ? 'Hide' : 'Show'}</button>
    </span>
  )
}

/** Details an email link put in the address bar (#type=signup, #error_description=...). */
export function hashParams(hash: string) {
  return new URLSearchParams(hash.replace(/^#/, ''))
}

/** Lock sign-in for 15 seconds after 5 wrong passwords in a row. */
export function useLockout() {
  const [s] = useState({ fails: 0, until: 0 })
  return {
    wait: () => Math.ceil((s.until - Date.now()) / 1000),
    fail: () => {
      s.fails++
      if (s.fails >= 5) { s.until = Date.now() + 15000; s.fails = 0; return true }
      return false
    },
    reset: () => { s.fails = 0 },
  }
}

export const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

/** Turn a Supabase sign-in error into words. Returns '' for wrong-password (handled by caller). */
export function signInError(err: { status?: number; message: string; code?: string }, email: string): { kind: 'confirm' | 'bad' | 'other'; text: string } {
  if (err.code === 'email_not_confirmed' || /not confirmed/i.test(err.message)) return { kind: 'confirm', text: 'Confirm your email first: open the link we sent to ' + email + '.' }
  if (err.status === 400 || /invalid/i.test(err.message)) return { kind: 'bad', text: 'Email or password is incorrect.' }
  if (err.status === 429) return { kind: 'other', text: 'Too many sign-in attempts. Try again in a few minutes.' }
  return { kind: 'other', text: 'Could not sign in: ' + err.message }
}
