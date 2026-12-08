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
  const fb = () => { if (window.SpeechRecognition || window.webkitSpeechRecognition) ready() }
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
  r.onerror = (e) => toast(e.error === 'not-allowed' || e.error === 'service-not-allowed' ? 'Microphone access was blocked. You can keep typing.' : 'Voice input stopped.')
  r.onend = () => { vSR = null; micState(false) }
  try { r.start() } catch { vSR = null; toast('Voice input is not available right now.') }
}
