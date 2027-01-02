// HR documents: the building blocks of a document, its fillable fields, and how a field prints.
//
// Text in blocks is plain text with two kinds of markup:
//   **bold**             bold text
//   {key}                a field; prints its value, or "[Placeholder]" with the lime highlight while empty
//   {key|Placeholder}    same, with the placeholder text used in that spot of the original PDF
//   {key:dmy}            dates as DD/MM/YYYY instead of "19 December 2026"
// A document keeps its own copy of the blocks, so editing a saved document's wording never changes the template.

import { autoSalary, blankSalary, grossA, inr, rupeesWords, totalB, totalCTC, type SalRow, type Salary } from './money'

export type Gap = number

export interface Sig {
  /** Small blue label above the signature line, e.g. "FOR SHAFF EDITS". */
  label: string
  /** Whose signature image sits on the line. */
  who: 'company' | 'employee'
  name: string
  /** Line under the name: the signatory's designation, or "Signature". */
  line2: string
  date: string
}

export type Item =
  | { t: 'p'; text: string }
  | { t: 'list'; items: string[] }
  | { t: 'bullets'; items: string[] }

export type Block =
  | { t: 'head'; eyebrow: string; title: string; sub: string; size?: 'lg' | 'md'; gap?: Gap }
  | { t: 'meta'; ref: string; date: string; cls: string; gap?: Gap }
  | { t: 'lines'; lines: string[]; gap?: Gap }
  /** keep: stay on the same page as the block after it (e.g. "Sincerely," and the signature). */
  | { t: 'p'; text: string; bold?: boolean; left?: boolean; keep?: boolean; gap?: Gap }
  | { t: 'clause'; num: string; title: string; body: Item[]; gap?: Gap }
  | { t: 'kv'; rows: Array<[string, string]>; gap?: Gap }
  | { t: 'party'; text: string; gap?: Gap }
  | { t: 'label'; text: string; gap?: Gap }
  | { t: 'sigs'; left: Sig | null; right: Sig | null; box?: { title: string; text: string }; gap?: Gap }
  | { t: 'witness'; lines: string[]; gap?: Gap }
  /** rows: this table's own lines; without them it is the full table of older documents. */
  | { t: 'salary'; rows?: SalRow[]; gap?: Gap }
  | { t: 'note'; text: string; gap?: Gap }
  | { t: 'schedule'; cols: [string, string, string]; rows: Array<[string, string]>; gap?: Gap }
  | { t: 'simplesig'; name: string; title: string; gap?: Gap }
  | { t: 'break' }

// ---------------------------------------------------------------- fields

export type FieldType = 'text' | 'date' | 'money' | 'number' | 'select' | 'textarea'
export type Group = 'Student information' | 'Internship details' | 'Employee information' | 'Employment details' | 'Salary' | 'Document information' | 'Agreement details'
export const GROUPS: Group[] = ['Student information', 'Internship details', 'Employee information', 'Employment details', 'Salary', 'Document information', 'Agreement details']

export interface FieldDef {
  key: string
  label: string
  group: Group
  type: FieldType
  /** Placeholder printed in the document while the field is empty (without the brackets). */
  ph: string
  /** Text shown in the empty input. */
  hint?: string
  options?: string[]
  /** Filled in by the app unless the user types something (first name, amount in words). */
  auto?: boolean
  help?: string
  /** Height of a textarea, in lines. */
  rows?: number
}

const F = (key: string, label: string, group: Group, ph: string, more: Partial<FieldDef> = {}): FieldDef =>
  ({ key, label, group, type: 'text', ph, ...more })

export const FIELDS: FieldDef[] = [
  F('name', 'Full name', 'Employee information', 'Employee Full Name', { hint: 'e.g. Karthik Subramanian' }),
  F('first_name', 'First name', 'Employee information', 'First Name', { auto: true, help: 'Taken from the full name unless you type something here.' }),
  F('gender', 'Refer to them as', 'Employee information', 'Ms. / Mr.', { type: 'select', options: ['', 'Ms. (her / she)', 'Mr. (his / he)'] }),
  F('address1', 'Address', 'Employee information', 'Address Line 1', { hint: 'Door no., street, area' }),
  F('city', 'City', 'Employee information', 'City', { hint: 'City' }),
  F('state', 'State', 'Employee information', 'State', { hint: 'State' }),
  F('pin', 'PIN code', 'Employee information', 'PIN', { hint: 'PIN', type: 'number' }),
  F('email', 'Email', 'Employee information', 'Email', { hint: 'name@email.com' }),
  F('mobile', 'Mobile number', 'Employee information', 'Mobile', { hint: '+91 98765 43210' }),
  F('age', 'Age', 'Employee information', '__', { type: 'number' }),
  F('res_address', 'Residential address (one line)', 'Employee information', 'Residential address', { type: 'textarea' }),
  F('pan', 'PAN', 'Employee information', 'XXXXX0000X', { hint: 'ABCDE1234F' }),

  F('intern_name', 'Name', 'Student information', 'Student Full Name', { hint: 'e.g. Priya Raman' }),
  F('reg_no', 'Registration number', 'Student information', 'Registration Number', { hint: 'College registration number' }),
  F('college_dept', 'Department', 'Student information', 'Department', { hint: 'e.g. Visual Communication' }),
  F('college', 'College name', 'Student information', 'College Name', { hint: 'Full name of the college' }),

  F('intern_role', 'Internship role', 'Internship details', 'Internship Role', { hint: 'e.g. Social Media Intern' }),
  F('intern_start', 'Internship started', 'Internship details', 'Start Date', { type: 'date' }),
  F('intern_end', 'Internship ended', 'Internship details', 'End Date', { type: 'date' }),
  F('intern_duration', 'Duration', 'Internship details', 'Duration', { auto: true, help: 'Counted from the two dates unless you type something here.' }),
  F('intern_body', 'Role and work done', 'Internship details', 'Explain the role and the work done', {
    type: 'textarea', rows: 9, hint: 'What the student did during the internship, what they learned, how they performed…',
    help: 'Press Enter to start a new paragraph.',
  }),

  F('designation', 'Designation', 'Employment details', 'Designation', { hint: 'e.g. Senior Video Editor' }),
  F('department', 'Department / team', 'Employment details', 'Department', { hint: 'e.g. Post-Production' }),
  F('manager', 'Reporting manager', 'Employment details', 'Manager Name, Designation', { hint: 'Name, designation' }),
  F('emp_type', 'Employment type', 'Employment details', 'Employment type'),
  F('work_place', 'Work location', 'Employment details', 'Office address / City', { hint: 'e.g. Royapettah, Chennai' }),
  F('work_mode', 'Work mode', 'Employment details', 'On-site / Hybrid / Remote', { type: 'select', options: ['', 'On-site', 'Hybrid', 'Remote'] }),
  F('doj', 'Date of joining', 'Employment details', 'Date of Joining', { type: 'date' }),
  F('probation', 'Probation (months)', 'Employment details', '6', { type: 'number' }),
  F('probation_ext', 'Probation can be extended by (months)', 'Employment details', '3', { type: 'number' }),
  F('notice_prob', 'Notice during probation (days)', 'Employment details', '15', { type: 'number' }),
  F('notice_conf', 'Notice after confirmation (days)', 'Employment details', '60', { type: 'number' }),
  F('work_days', 'Working days', 'Employment details', 'Monday – Friday'),
  F('work_hours', 'Working hours', 'Employment details', '10:00 am – 7:00 pm'),
  F('pay_day', 'Salary paid by (day of month)', 'Employment details', '7th'),
  F('benefits', 'Other benefits', 'Employment details', 'group medical insurance / other benefits'),
  F('leave_el', 'Earned / privilege leave (days)', 'Employment details', '__', { type: 'number' }),
  F('leave_cl', 'Casual leave (days)', 'Employment details', '__', { type: 'number' }),
  F('leave_sl', 'Sick leave (days)', 'Employment details', '__', { type: 'number' }),
  F('holidays', 'Paid holidays (days)', 'Employment details', '__', { type: 'number' }),
  F('resign_date', 'Resignation dated', 'Employment details', 'Resignation Date', { type: 'date' }),
  F('last_day', 'Last working day', 'Employment details', 'Last Working Day', { type: 'date' }),
  F('duties', 'Main responsibilities', 'Employment details', 'main responsibilities, e.g. video editing, motion graphics', { type: 'textarea', hint: 'e.g. video editing, motion graphics' }),
  F('from_date', 'Employed from', 'Employment details', 'DD Month YYYY', { type: 'date' }),
  F('to_date', 'Employed to', 'Employment details', 'DD Month YYYY', { type: 'date' }),
  F('monthly_salary', 'Monthly salary (₹)', 'Salary', '00,000', { type: 'money' }),

  F('ctc', 'Annual CTC (₹)', 'Salary', '00,00,000', { type: 'money', help: 'Printed in the letter and used by "Auto-fill structure from CTC".' }),
  F('ctc_words', 'CTC in words', 'Salary', 'Rupees ___ only', { auto: true, help: 'Written out from the CTC unless you type something here.' }),

  F('ref_code', 'Document code', 'Document information', 'SE-XXX-YYYY-001', { hint: 'SE-XXX-YYYY-001' }),
  F('ref_year', 'Reference year', 'Document information', 'YYYY', { type: 'number' }),
  F('ref_fy', 'Reference year (YY-YY)', 'Document information', 'YY-YY', { hint: '26-27' }),
  F('ref_no', 'Reference number', 'Document information', '###', { hint: '001' }),
  F('doc_date', 'Document date', 'Document information', 'DD Month YYYY', { type: 'date' }),
  F('offer_date', 'Offer letter dated', 'Document information', 'DD Month YYYY', { type: 'date' }),
  F('valid_until', 'Offer valid until', 'Document information', 'DD Month YYYY', { type: 'date' }),
  F('signatory', 'Authorised signatory name', 'Document information', 'Authorised Signatory Name'),
  F('signatory_title', 'Signatory designation', 'Document information', 'Designation, e.g. Founder & Director'),
  F('sign_date', 'Company signing date', 'Document information', 'DD/MM/YYYY', { type: 'date' }),
  F('accept_date', 'Acceptance date (employee)', 'Document information', 'DD/MM/YYYY', { type: 'date', help: 'Leave empty for the employee to write in by hand.' }),

  F('legal_entity', 'Legal entity name', 'Agreement details', 'Legal entity name'),
  F('agree_city', 'Signed at (city)', 'Agreement details', 'City'),
  F('court_city', 'Courts / arbitration at (city)', 'Agreement details', 'City'),
  F('nonsolicit_months', 'Non-solicitation (months after exit)', 'Agreement details', '12', { type: 'number' }),
  F('nda_years', 'Confidentiality lasts (years after exit)', 'Agreement details', '5', { type: 'number' }),
]
export const FIELD: Record<string, FieldDef> = Object.fromEntries(FIELDS.map((f) => [f.key, f]))

/** Fields that print as pieces of other fields; they appear in the form instead of the combined token. */
const PARTS: Record<string, string[]> = {
  city_line: ['city', 'state', 'pin'],
  title_name: ['name', 'gender'],
  her_his: ['gender'], Her_His: ['gender'], she_he: ['gender'], her_him: ['gender'],
}
const VIRTUAL_PH: Record<string, string> = {
  city_line: 'City, State – PIN', title_name: 'Ms. / Mr. Employee Full Name',
  her_his: 'her / his', Her_His: 'Her / His', she_he: 'she / he', her_him: 'her / him',
}

// ---------------------------------------------------------------- values

export type Values = Record<string, string>

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']
/** "2026-12-19" -> "19 December 2026" (or "19/12/2026"). */
export function fmtDate(iso: string, dmy = false): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso || '')
  if (!m) return iso || ''
  return dmy ? `${m[3]}/${m[2]}/${m[1]}` : `${+m[3]} ${MONTHS[+m[2] - 1]} ${m[1]}`
}

/** Length of a stay, counting both the first and the last day: "3 months", "1 month and 15 days". */
export function duration(from: string, to: string): string {
  const day = (s: string) => { const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s || ''); return m ? new Date(Date.UTC(+m[1], +m[2] - 1, +m[3])) : null }
  const a = day(from), b = day(to)
  if (!a || !b || b < a) return ''
  b.setUTCDate(b.getUTCDate() + 1)
  // the same day n months later, or that month's last day when it is shorter
  const plus = (n: number) => {
    const last = new Date(Date.UTC(a.getUTCFullYear(), a.getUTCMonth() + n + 1, 0)).getUTCDate()
    return new Date(Date.UTC(a.getUTCFullYear(), a.getUTCMonth() + n, Math.min(a.getUTCDate(), last)))
  }
  let months = (b.getUTCFullYear() - a.getUTCFullYear()) * 12 + b.getUTCMonth() - a.getUTCMonth()
  if (plus(months) > b) months--
  const days = Math.round((b.getTime() - plus(months).getTime()) / 864e5)
  const n = (x: number, w: string) => `${x} ${w}${x === 1 ? '' : 's'}`
  return [months ? n(months, 'month') : '', days ? n(days, 'day') : ''].filter(Boolean).join(' and ')
}

export interface Resolved {
  /** Field key -> printed text ('' = still empty, print the placeholder). */
  get(key: string, fmt?: string): string
  ph(key: string, fmt?: string): string
}

/** Builds what each {token} prints, from the typed values and the salary table. */
export function resolve(v: Values, sal: Salary): Resolved {
  const s = (k: string) => (v[k] || '').trim()
  const g = s('gender')
  const fem = g.startsWith('Ms'), male = g.startsWith('Mr')
  const pr = (her: string, his: string) => (fem ? her : male ? his : '')
  const money = (k: string) => { const n = Number(s(k).replace(/[^0-9.]/g, '')); return s(k) && isFinite(n) ? inr(n) : '' }
  const cell = (n: number | null, monthly: boolean) => (n === null ? '' : inr(monthly ? n / 12 : n))
  const ctcNum = Number(s('ctc').replace(/[^0-9.]/g, ''))
  const get = (key: string, fmt?: string): string => {
    if (key.startsWith('sal_')) {
      // sal_basic_m / sal_basic_y, sal_gross_m, sal_b_y, sal_ctc_y ...
      const [, name, per] = key.split('_')
      const n = name === 'gross' ? grossA(sal) : name === 'b' ? totalB(sal) : name === 'ctc' ? totalCTC(sal) : sal[name as keyof Salary]
      return cell(n ?? null, per === 'm')
    }
    switch (key) {
      case 'first_name': return s('first_name') || s('name').split(/\s+/)[0] || ''
      case 'city_line': {
        const a = [s('city'), s('state')].filter(Boolean).join(', ')
        return a && s('pin') ? a + ' – ' + s('pin') : a || s('pin')
      }
      case 'title_name': return s('name') && (fem || male) ? (fem ? 'Ms. ' : 'Mr. ') + s('name') : ''
      case 'her_his': return pr('her', 'his')
      case 'Her_His': return pr('Her', 'His')
      case 'she_he': return pr('she', 'he')
      case 'her_him': return pr('her', 'him')
      case 'intern_duration': return s('intern_duration') || duration(s('intern_start'), s('intern_end'))
      // the letter already says "Department of"
      case 'college_dept': return s('college_dept').replace(/^(department|dept\.?) of\s+/i, '')
      case 'ctc': return money('ctc')
      case 'monthly_salary': return money('monthly_salary')
      case 'ctc_words': return s('ctc_words') || (s('ctc') && isFinite(ctcNum) && ctcNum > 0 ? rupeesWords(ctcNum) : '')
    }
    const f = FIELD[key]
    if (f?.type === 'date') return fmtDate(s(key), fmt === 'dmy')
    return s(key)
  }
  const ph = (key: string, fmt?: string) => {
    if (key.startsWith('sal_')) {
      // the sizes the original Annexure A shows for each row
      const part = key.slice(4, key.lastIndexOf('_'))
      if (key.endsWith('_m')) return part === 'gross' ? '00,000' : '0,000'
      if (part === 'ctc') return '00,00,000'
      return ['pf', 'esi', 'gratuity', 'medical', 'b', 'bonus'].includes(part) ? '00,000' : '0,00,000'
    }
    if (FIELD[key]?.type === 'date') return fmt === 'dmy' ? 'DD/MM/YYYY' : FIELD[key].ph
    return VIRTUAL_PH[key] || FIELD[key]?.ph || key
  }
  return { get, ph }
}

// ---------------------------------------------------------------- tokens

export const TOKEN = /\*\*|\{([A-Za-z_][A-Za-z0-9_]*)(?::([a-z]+))?(?:\|([^}]*))?\}/g

/** Every field key the blocks use (with combined tokens expanded to the fields you type). */
export function usedFields(blocks: Block[]): string[] {
  const keys = new Set<string>()
  const scan = (s: string) => { for (const m of s.matchAll(TOKEN)) if (m[1]) (PARTS[m[1]] || [m[1]]).forEach((k) => keys.add(k)) }
  const walk = (x: unknown): void => {
    if (typeof x === 'string') scan(x)
    else if (Array.isArray(x)) x.forEach(walk)
    else if (x && typeof x === 'object') Object.values(x).forEach(walk)
  }
  walk(blocks)
  if (blocks.some((b) => b.t === 'salary')) keys.add('ctc')
  if (keys.has('name') && [...keys].some((k) => ['first_name'].includes(k))) keys.add('first_name')
  return FIELDS.map((f) => f.key).filter((k) => keys.has(k))
}

/** How many fields used by the document are still empty. */
export function emptyCount(blocks: Block[], v: Values, sal: Salary): number {
  const r = resolve(v, sal)
  return usedFields(blocks).filter((k) => !FIELD[k].auto && k !== 'accept_date' && !r.get(k)).length
}

export { autoSalary, blankSalary }
