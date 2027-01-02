// Official document codes and PDF names, the same for every document the app makes:
//   code       SE-OFR-2027-001            (SE, document, year, number; counts up by itself, can be typed over)
//   PDF name   Offer Letter-Employee Name-SE-OFR-2027-001.pdf

/** The next code for a document type this year: one more than the highest number already used. */
export function nextCode(used: string[], prefix: string, year = new Date().getFullYear()): string {
  const re = new RegExp('^' + prefix + '-' + year + '-(\\d+)$', 'i')
  const nums = used.map((c) => re.exec((c || '').trim())).filter((m) => m !== null).map((m) => parseInt(m[1], 10))
  return `${prefix}-${year}-${String(Math.max(0, ...nums) + 1).padStart(3, '0')}`
}

/** "Offer Letter-Priya Raman-SE-OFR-2027-001": spaces and every script stay, only what a file name cannot hold is replaced. */
export function pdfName(type: string, who: string, code: string, nobody = 'Employee Name'): string {
  return [type, who.trim() || nobody, code.trim()].filter(Boolean).join('-')
    // eslint-disable-next-line no-control-regex
    .replace(/[\\/:*?"<>|\u0000-\u001f]+/g, '-').replace(/\s+/g, ' ').replace(/[. ]+$/, '').slice(0, 180)
}
