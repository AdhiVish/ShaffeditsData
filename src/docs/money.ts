// Money helpers for HR documents: Indian digit grouping, amounts in words (lakh / crore)
// and the salary structure that "Auto-fill structure from CTC" builds.

/** 1200000 -> "12,00,000" */
export function inr(n: number): string {
  return Math.round(n).toLocaleString('en-IN', { maximumFractionDigits: 0 })
}

const ONES = ['', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten', 'Eleven', 'Twelve', 'Thirteen',
  'Fourteen', 'Fifteen', 'Sixteen', 'Seventeen', 'Eighteen', 'Nineteen']
const TENS = ['', '', 'Twenty', 'Thirty', 'Forty', 'Fifty', 'Sixty', 'Seventy', 'Eighty', 'Ninety']

function below100(n: number): string {
  if (n < 20) return ONES[n]
  return TENS[Math.floor(n / 10)] + (n % 10 ? '-' + ONES[n % 10] : '')
}
function below1000(n: number): string {
  const h = Math.floor(n / 100), r = n % 100
  return [h ? ONES[h] + ' Hundred' : '', r ? (h ? 'and ' : '') + below100(r) : ''].filter(Boolean).join(' ')
}

/** 1200000 -> "Twelve Lakh"; 0 -> "Zero". Indian system: thousand, lakh, crore. */
export function inWords(num: number): string {
  let n = Math.round(Math.abs(num))
  if (!n) return 'Zero'
  const parts: string[] = []
  const crore = Math.floor(n / 1e7); n %= 1e7
  const lakh = Math.floor(n / 1e5); n %= 1e5
  const thousand = Math.floor(n / 1e3); n %= 1e3
  if (crore) parts.push((crore >= 1000 ? inWords(crore) : below1000(crore)) + ' Crore')
  if (lakh) parts.push(below100(lakh) + ' Lakh')
  if (thousand) parts.push(below100(thousand) + ' Thousand')
  if (n) parts.push(below1000(n))
  return parts.join(' ')
}

/** "Rupees Twelve Lakh only" */
export const rupeesWords = (n: number) => 'Rupees ' + inWords(n) + ' only'

// ---------------------------------------------------------------- salary structure

/** Annual amounts in rupees; null = not filled (prints the placeholder). */
export interface Salary {
  basic: number | null
  hra: number | null
  special: number | null
  other: number | null
  pf: number | null
  esi: number | null
  gratuity: number | null
  medical: number | null
  bonus: number | null
}
export type SalaryKey = keyof Salary
export const SALARY_KEYS: SalaryKey[] = ['basic', 'hra', 'special', 'other', 'pf', 'esi', 'gratuity', 'medical', 'bonus']

/** One line of the compensation table. A table without its own rows (older documents) shows FULL_ROWS. */
export type SalRow = ['sec', string] | ['row', SalaryKey, string] | ['tot', 'gross' | 'b' | 'ctc', string]
export const FULL_ROWS: SalRow[] = [
  ['sec', 'A · FIXED EARNINGS'],
  ['row', 'basic', 'Basic salary (≥ 50% of total remuneration)'], ['row', 'hra', 'House rent allowance (HRA)'],
  ['row', 'special', 'Special allowance'], ['row', 'other', 'Other allowances (e.g. internet / LTA)'],
  ['tot', 'gross', 'Gross salary (A)'],
  ['sec', 'B · EMPLOYER CONTRIBUTIONS'],
  ['row', 'pf', 'Employer PF contribution (12% of PF wages)'], ['row', 'esi', 'Employer ESI contribution (if applicable)'],
  ['row', 'gratuity', 'Gratuity (4.81% of basic)'], ['row', 'medical', 'Group medical insurance premium'],
  ['tot', 'b', 'Total employer contributions (B)'],
  ['sec', 'C · VARIABLE (IF APPLICABLE)'],
  ['row', 'bonus', 'Performance bonus / incentive (target)'],
  ['tot', 'ctc', 'Total annual CTC (A + B + C)'],
]
/** The short table of the official Appointment Letter. */
export const SHORT_ROWS: SalRow[] = [['sec', 'FIXED EARNINGS'], ['row', 'basic', 'Basic salary'], ['tot', 'gross', 'Gross salary'], ['tot', 'ctc', 'Total annual CTC']]
/** Names for rows added to a table. */
export const ROW_NAME: Record<SalaryKey, string> = {
  basic: 'Basic salary', hra: 'House rent allowance (HRA)', special: 'Special allowance', other: 'Other allowances',
  pf: 'Employer PF contribution', esi: 'Employer ESI contribution', gratuity: 'Gratuity', medical: 'Group medical insurance premium', bonus: 'Performance bonus / incentive (target)',
}
const EARNINGS: SalaryKey[] = ['basic', 'hra', 'special', 'other']
export const shownKeys = (rows: SalRow[]) => new Set(rows.filter((r) => r[0] === 'row').map((r) => r[1] as SalaryKey))
/** Adds a row above the total it counts towards. */
export function addRow(rows: SalRow[], k: SalaryKey): SalRow[] {
  const tot = EARNINGS.includes(k) ? 'gross' : k === 'bonus' || !rows.some((r) => r[0] === 'tot' && r[1] === 'b') ? 'ctc' : 'b'
  const at = rows.findIndex((r) => r[0] === 'tot' && r[1] === tot)
  const i = at < 0 ? rows.length : at
  return [...rows.slice(0, i), ['row', k, ROW_NAME[k]], ...rows.slice(i)]
}
/** Employer costs and bonus only count when the table lists them, so a total never holds an amount nobody can see. */
export function countedSalary(s: Salary, rows?: SalRow[]): Salary {
  if (!rows) return s
  const on = shownKeys(rows), out = { ...s }
  SALARY_KEYS.forEach((k) => { if (!EARNINGS.includes(k) && !on.has(k)) out[k] = null })
  return out
}
/** Earnings that are in the gross but have no row of their own. */
export const unlisted = (s: Salary, rows: SalRow[]) => { const on = shownKeys(rows); return EARNINGS.reduce((a, k) => a + (on.has(k) ? 0 : s[k] || 0), 0) }
/** Typing the gross puts whatever the listed earnings do not explain into the special allowance. */
export const withGross = (s: Salary, gross: number | null): Salary => ({ ...s, special: gross === null ? null : Math.max(0, gross - (s.basic || 0) - (s.hra || 0) - (s.other || 0)) })

export function blankSalary(): Salary {
  return { basic: null, hra: null, special: null, other: null, pf: null, esi: null, gratuity: null, medical: null, bonus: null }
}

const sum = (xs: Array<number | null>) => (xs.some((x) => x !== null) ? xs.reduce<number>((s, x) => s + (x || 0), 0) : null)
export const grossA = (s: Salary) => sum([s.basic, s.hra, s.special, s.other])
export const totalB = (s: Salary) => sum([s.pf, s.esi, s.gratuity, s.medical])
export const totalCTC = (s: Salary) => sum([grossA(s), totalB(s), s.bonus])

/** PF wage ceiling (EPF): 12% of basic, on basic up to ₹15,000 a month. */
const PF_CEILING = 15000
/** ESI applies when monthly gross is ₹21,000 or less; employer pays 3.25%. */
const ESI_LIMIT = 21000

/**
 * Builds the structure from an annual CTC, keeping the "other", medical and bonus figures the user typed:
 * basic 50% of CTC (Code on Wages), HRA 40% of basic, employer PF 12% of basic capped at the PF ceiling,
 * gratuity 4.81% of basic, ESI 3.25% of gross if gross is within the ESI limit, special allowance = the rest,
 * so that A + B + C equals the CTC exactly. Parts the table does not list (rows) are left out.
 */
export function autoSalary(ctc: number, had: Salary, rows?: SalRow[]): Salary {
  const on = rows ? shownKeys(rows) : new Set(SALARY_KEYS)
  const keep: Salary = { ...had, other: on.has('other') ? had.other : null, medical: on.has('medical') ? had.medical : null, bonus: on.has('bonus') ? had.bonus : null }
  const m = ctc / 12
  const medical = (keep.medical || 0) / 12
  const bonus = (keep.bonus || 0) / 12
  const basic = Math.round((m - bonus) * 0.5)
  const hra = on.has('hra') ? Math.round(basic * 0.4) : 0
  const pf = on.has('pf') ? Math.round(Math.min(basic, PF_CEILING) * 0.12) : 0
  const gratuity = on.has('gratuity') ? Math.round(basic * 0.0481) : 0
  // gross = everything left after employer costs; ESI depends on gross itself.
  let gross = m - bonus - pf - gratuity - medical
  let esi = 0
  if (on.has('esi') && gross / 1.0325 <= ESI_LIMIT) { gross = gross / 1.0325; esi = Math.round(gross * 0.0325) }
  const y = (x: number) => x * 12
  // Annual special allowance takes up the rounding, so the total is the CTC to the rupee.
  const special = Math.round(ctc - (keep.bonus || 0) - (keep.medical || 0) - (keep.other || 0) - y(pf) - y(gratuity) - y(esi) - y(basic) - y(hra))
  return {
    basic: y(basic), hra: y(hra), special: Math.max(0, special), other: keep.other ?? 0, pf: y(pf), esi: y(esi),
    gratuity: y(gratuity), medical: keep.medical ?? 0, bonus: keep.bonus ?? 0,
  }
}
