// Voice typing for comments: Claude's dictation when available, else the browser's speech recognition.
import { toast } from './lib'

interface Dictation {
  start(): Promise<void>
  stop(): void
  active(): boolean
  onFinal(cb: (e: { text: string }) => void): void
  onPartial(cb: (e: { text: string }) => void): void
  onState(cb: (e: { state: string }) => void): void
}
type SR = {
  lang: string; continuous: boolean; interimResults: boolean
  onstart: () => void
  onresult: (e: { resultIndex: number; results: ArrayLike<{ isFinal: boolean; 0: { transcript: string } }> }) => void
  onerror: (e: { error: string }) => void
  onend: () => void
  start(): void; stop(): void
}
declare global {
  interface Window {
    claude?: { use?: (name: string) => Promise<Dictation | null> }
    SpeechRecognition?: new () => SR
    webkitSpeechRecognition?: new () => SR
  }
}

let VD: Dictation | null = null
let vTA: HTMLTextAreaElement | null = null
let vBtn: HTMLElement | null = null
let vSR: SR | null = null
let started = false

const live = () => (vTA ? document.getElementById('lv' + vTA.id) : null)

function micState(on: boolean) {
  document.querySelectorAll('.mic').forEach((m) => m.classList.toggle('rec', on && m === vBtn))
  if (!on) { const lv = live(); if (lv) lv.textContent = '' }
}

/** Show the microphone buttons if voice typing is possible here. Call once. */
export function initVoice() {
  if (started) return
  started = true
  const ready = () => document.body.classList.add('voice')
  // Brave has the speech API but blocks the service behind it, so the mic would always fail there.
  const brave = !!(navigator as Navigator & { brave?: unknown }).brave
  const fb = () => { if (!brave && (window.SpeechRecognition || window.webkitSpeechRecognition)) ready() }
  try {
    if (window.claude?.use) {
      window.claude.use('dictation').then((d) => {
        if (!d) { fb(); return }
        VD = d
        ready()
        d.onFinal((e) => {
          if (!vTA) return
          let tx = e.text
          if (!vTA.value) tx = tx.replace(/^\s+/, '')
          vTA.value += tx
          const lv = live(); if (lv) lv.textContent = ''
        })
        d.onPartial((e) => { const lv = live(); if (lv) lv.textContent = e.text ? '… ' + e.text : '' })
        d.onState((e) => micState(e.state !== 'idle'))
      }).catch(fb)
    } else fb()
  } catch { fb() }
}

export function stopVoice() {
  try {
    if (VD && VD.active()) VD.stop()
    if (vSR) vSR.stop()
  } catch { /* already stopped */ }
}

/** Start or stop dictating into the textarea with this id. */
export function toggleVoice(btn: HTMLElement, taId: string) {
  const ta = document.getElementById(taId) as HTMLTextAreaElement | null
  if (!ta) return
  if (VD) {
    if (VD.active()) { VD.stop(); return }
    vTA = ta; vBtn = btn
    VD.start().catch((err: { code?: string }) => {
      micState(false)
      toast(err?.code === 'not_granted' ? 'Microphone access was declined. You can keep typing.' : err?.code === 'dismissed' ? 'Voice input cancelled.' : 'Voice input is not available right now.')
    })
    return
  }
  const SRc = window.SpeechRecognition || window.webkitSpeechRecognition
  if (!SRc) return
  if (vSR) { vSR.stop(); return }
  vTA = ta; vBtn = btn
  const r = new SRc()
  r.lang = 'en-IN'
  r.continuous = true
  r.interimResults = true
  vSR = r
  r.onstart = () => micState(true)
  r.onresult = (e) => {
    let fin = ''
    let part = ''
    for (let i = e.resultIndex; i < e.results.length; i++) {
      const tx = e.results[i][0].transcript
      if (e.results[i].isFinal) fin += tx
      else part += tx
    }
    if (fin && vTA) vTA.value += (vTA.value && !/\s$/.test(vTA.value) ? ' ' : '') + fin.trim()
    const lv = live(); if (lv) lv.textContent = part ? '… ' + part : ''
  }
  r.onerror = (e) => {
    const why: Record<string, string> = {
      'not-allowed': 'Microphone access is blocked. Click the lock icon next to the address, allow Microphone, then try again.',
      'service-not-allowed': "Voice typing is turned off in this browser. Try Google Chrome, or use your keyboard's dictation.",
      'no-speech': "Didn't hear anything. Tap the mic and start speaking straight away.",
      'audio-capture': 'No microphone found. Check that a mic is connected and allowed for this browser.',
      network: 'Voice typing could not reach the speech service. It works in Google Chrome and Edge with internet; some browsers (like Brave) block it.',
      'language-not-supported': 'Voice typing does not support this language here.',
    }
    if (e.error === 'aborted') return
    toast(why[e.error] || 'Voice input stopped (' + e.error + '). Try again, or type instead.')
  }
  r.onend = () => { vSR = null; micState(false) }
  try { r.start() } catch { vSR = null; toast('Voice input is not available right now.') }
}
