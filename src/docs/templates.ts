// The official Shaff Edits documents, block by block and word for word from the final PDFs in Google Drive > 04_Docs
// (Offer, Appointment, NDA, Internship Completion, Experience and Relieving letters, 1 January 2027).
// Placeholders in square brackets became {fields}. Documents saved earlier keep their own wording and reference.
import type { Block, Sig, Values } from './model'
import { SHORT_ROWS } from './money'

export type TemplateId = 'offer' | 'appointment' | 'agreement' | 'nda' | 'confirmation' | 'internship' | 'experience' | 'relieving'

export interface Template {
  id: TemplateId
  /** Start of its codes, e.g. SE-OFR for SE-OFR-2027-001. */
  code: string
  name: string
  blurb: string
  /** Footer label, top right of every page's footer. */
  footer: string
  /** For file names: <file>-<Employee Name>-<code>.pdf */
  file: string
  group: 'offer' | 'appointment' | 'internship' | 'leaving' | 'other'
  /** No longer offered for new documents; saved ones still open and download. */
  retired?: boolean
  blocks: Block[]
  /** Values filled in when a new document is made from this template. */
  defaults: Values
}

const company = (date = 'Date: {sign_date:dmy}'): Sig => ({
  label: 'FOR SHAFF EDITS', who: 'company', name: '{signatory}', line2: '{signatory_title}', date,
})
const employee = (label = 'EMPLOYEE', ph = 'Employee Full Name'): Sig => ({
  label, who: 'employee', name: `{name|${ph}}`, line2: 'Signature', date: 'Date: {accept_date:dmy}',
})
const meta = (cls = 'Private & Confidential'): Block => ({ t: 'meta', ref: '{ref_code}', date: '{doc_date}', cls })
const toBlock = (ph: string): Block => ({ t: 'lines', lines: ['To,', `{name|${ph}}`, '{address1}', '{city_line}', '{email}  ·  {mobile}'] })
const witnesses: Block = {
  t: 'witness', lines: ['WITNESS 1', 'Name: ______________________', 'Address: ____________________',
    'WITNESS 2', 'Name: ______________________', 'Address: ____________________'],
}

// ---------------------------------------------------------------- 01 Offer letter

const offer: Template = {
  id: 'offer', code: 'SE-OFR', name: 'Offer Letter', blurb: 'Offer of employment', footer: 'OFFER LETTER', file: 'Offer Letter',
  group: 'offer',
  defaults: { emp_type: 'Full-time, permanent (subject to probation)', probation: '4', probation_ext: '3', notice_prob: '15', work_days: 'Monday – Saturday', work_hours: '9:00 am – 6:00 pm' },
  blocks: [
    { t: 'head', eyebrow: 'OFFER OF EMPLOYMENT', title: 'Offer Letter', sub: 'Welcome to Shaff Edits. An offer to join our team full-time.' },
    meta(),
    toBlock('Candidate Full Name'),
    { t: 'p', bold: true, left: true, text: 'Subject: Offer of Employment for the position of {designation}' },
    { t: 'p', left: true, text: 'Dear {first_name},' },
    { t: 'p', text: 'Thank you for the time and energy you put into our conversations. We were impressed by your craft, your eye for detail and the way you think about stories, and we are delighted to offer you a full-time role at Shaff Edits (“the Company”). The key terms of this offer are set out below.' },
    {
      t: 'kv', rows: [
        ['Designation', '{designation|Designation, e.g. Senior Video Editor}'],
        ['Reporting to', '{manager}'],
        ['Employment type', '{emp_type}'],
        ['Place of work', '{work_place}  ·  {work_mode}'],
        ['Date of joining', 'On or before {doj|DD Month YYYY}'],
        ['Annual Cost to Company (CTC)', '₹ {ctc} ({ctc_words}) per annum. Detailed salary structure will be shared in your Appointment Letter.'],
        ['Probation period', '{probation} months from joining; may be extended once by up to {probation_ext} months'],
        ['Notice period', '{notice_prob} days in probation (up to 6 months); one month after that'],
        ['Working days & hours', '{work_days}, {work_hours}, including a one-hour break'],
      ],
    },
    {
      t: 'clause', num: '—', title: 'Conditions of this offer', body: [
        { t: 'p', text: 'This offer is conditional on (a) satisfactory verification of your identity, educational qualifications and previous employment, (b) a satisfactory background and reference check, and (c) your signing, on or before your date of joining, the Company’s Appointment Letter, Employment Agreement and Non-Disclosure Agreement. If any information you have provided is found to be false or incomplete, the Company may withdraw this offer or, if you have already joined, end your employment.' },
        { t: 'p', text: 'Please confirm that you are not bound by any agreement with a previous employer or other party that would stop you from joining or performing this role.' },
      ],
    },
    {
      t: 'clause', num: '—', title: 'Please bring on your first day', body: [
        {
          t: 'bullets', items: [
            'PAN card and Aadhaar card (original + copy)', 'Address proof (current and permanent)', 'Educational certificates and mark sheets',
            'Relieving and experience letters from previous employer(s)', 'Last three months’ payslips',
            'Form 16 / Form 12B from previous employer (current financial year)', 'UAN (EPF Universal Account Number), if any',
            'Bank statement for salary credit', 'Two recent passport-size photographs', 'Emergency contact details',
          ],
        },
      ],
    },
    {
      t: 'clause', num: '—', title: 'Validity and acceptance', body: [
        { t: 'p', text: 'This offer is valid until {valid_until}. To accept, please sign and return a copy of this letter (a scanned or e-signed copy is fine) to hi@shaffedits.com. If we do not receive your acceptance by this date, the offer will lapse. The terms of this offer are confidential and should not be shared with anyone other than your immediate family or professional advisers.' },
        { t: 'p', text: 'We can’t wait to see what you create with us. Welcome aboard.' },
      ],
    },
    { t: 'p', left: true, gap: 5.85, text: 'Warm regards,' },
    {
      t: 'sigs', left: company(), right: employee('CANDIDATE', 'Candidate Full Name'),
      box: { title: 'SIGNATURES & CANDIDATE ACCEPTANCE', text: 'I, {name|Candidate Full Name}, have read and understood the terms of this offer and accept it. I confirm that I will join Shaff Edits on {doj|DD Month YYYY}.' },
    },
  ],
}

// ---------------------------------------------------------------- 02 Letter of appointment

const appointment: Template = {
  id: 'appointment', code: 'SE-APT', name: 'Appointment Letter', blurb: 'Terms of employment with Annexure A', footer: 'APPOINTMENT LETTER', file: 'Appointment Letter',
  group: 'appointment',
  defaults: { probation: '4', probation_ext: '3', notice_prob: '15', work_days: 'Monday to Saturday', work_hours: '9:00 am to 6:00 pm', pay_day: '7th' },
  blocks: [
    { t: 'head', eyebrow: 'APPOINTMENT', title: 'Appointment Letter', sub: 'Terms and conditions of your full-time employment with Shaff Edits.' },
    meta(),
    toBlock('Employee Full Name'),
    { t: 'p', bold: true, left: true, text: 'Subject: Appointment as {designation}' },
    { t: 'p', left: true, text: 'Dear {first_name},' },
    { t: 'clause', num: '01', title: 'Appointment and commencement', body: [
      { t: 'p', text: 'Further to our offer letter dated {offer_date} and your acceptance of it, we are pleased to appoint you as {designation} at Shaff Edits (“the Company”) with effect from {doj} (“Date of Joining”), on the terms and conditions set out in this letter.' },
    ] },
    { t: 'clause', num: '02', title: 'Role and responsibilities', body: [
      { t: 'p', text: 'You will report to {manager} or any other person the Company nominates. Your main responsibilities are described in the job description shared with you. The Company may reasonably change your responsibilities, team or reporting line in line with business needs, your skills and your experience. Any such change will not reduce your remuneration.' },
    ] },
    { t: 'clause', num: '03', title: 'Place of work', body: [
      { t: 'p', text: 'Your place of work will be {work_place} on a {work_mode} basis. Depending on client and project needs, you may be asked to travel or work from shoot locations, client premises or another Company office. Approved business travel will be reimbursed under the Company’s travel policy.' },
    ] },
    { t: 'clause', num: '04', title: 'Probation and confirmation', body: [
      { t: 'p', text: 'You will be on probation for {probation} months from the Date of Joining. The Company may extend probation once, by up to {probation_ext} further months, by giving you written notice before the probation ends. Your employment will be confirmed only by a written letter from the Company after a satisfactory review of your performance and conduct. Until you receive that letter, you remain on probation.' },
    ] },
    { t: 'clause', num: '05', title: 'Remuneration', body: [
      { t: 'p', text: 'Your total annual Cost to Company (“CTC”) will be ₹ {ctc} ({ctc_words}). The breakdown is set out in Annexure A.' },
      { t: 'p', text: 'Your salary will be paid monthly, in arrears, by bank transfer on or before the {pay_day} day of the following month. Your remuneration will be reviewed periodically. Any increase is at the Company’s discretion and depends on your performance and the Company’s performance. Your remuneration is personal and confidential, and you must not discuss it with colleagues.' },
    ] },
    { t: 'clause', num: '06', title: 'Working hours', body: [
      { t: 'p', text: 'Normal working hours are {work_hours}, {work_days}, including a one-hour break. Creative work often runs to deadlines, shoots and client launches, so you may sometimes be asked to work beyond normal hours or on a non-working day. Any such work will be compensated, or given as time off in lieu, in line with Company policy and applicable law. The Company will not require working hours beyond the limits set by law.' },
    ] },
    { t: 'clause', num: '07', title: 'Leave and holidays', body: [
      { t: 'p', text: 'You are entitled to paid leave and holidays under the Company’s Leave Policy, which currently provides {leave_el} days of earned/privilege leave, {leave_cl} days of casual leave and {leave_sl} days of sick leave each calendar year.' },
      { t: 'p', text: 'If you use up your paid leave and take further leave, that leave will be treated as loss of pay (LOP), and your salary will be reduced in proportion to the days of absence.' },
    ] },
    { t: 'clause', num: '08', title: 'Company policies and conduct', body: [
      { t: 'p', text: 'You will follow all Company policies as amended from time to time. These include the Code of Conduct, Prevention of Sexual Harassment (POSH) Policy, IT & Information Security Policy, Social Media Policy, Leave Policy and Travel Policy. The Company has zero tolerance for harassment, discrimination or misconduct of any kind.' },
    ] },
    { t: 'clause', num: '09', title: 'Employment Agreement and NDA', body: [
      { t: 'p', text: 'This appointment is subject to your signing the Company’s Employment Agreement and Non-Disclosure Agreement on or before the Date of Joining. Those documents, together with this letter and its annexure, form your complete terms of employment. They include important terms on confidentiality, ownership of creative work, portfolio use and non-solicitation.' },
    ] },
    { t: 'break' },
    { t: 'clause', num: '10', title: 'Termination of employment', body: [
      { t: 'list', items: [
        'During probation (up to 6 months of service): either party may end the employment by giving {notice_prob} days’ written notice.',
        'After 6 months of service or confirmation, whichever is earlier: either party may end the employment by giving one month’s written notice. The Company may agree to a shorter notice period if you request it.',
        'For cause: the Company may end your employment without notice for serious misconduct. Examples include fraud, dishonesty, a breach of confidentiality, harassment, wilful disobedience, unauthorised absence for more than eight consecutive days, or misrepresentation of your credentials. Before doing so, the Company will follow a fair process as required by applicable law.',
        'During any notice period, the Company may ask you to complete a handover, stop working on particular clients, or stay away from work while continuing to receive your salary.',
      ] },
    ] },
    { t: 'clause', num: '11', title: 'Full and final settlement', body: [
      { t: 'p', text: 'When your employment ends, you must return all Company property, devices, files, access cards and credentials, and complete a proper handover. Your full and final settlement will be paid within the time required by the Code on Wages, 2019 (currently two working days from your last working day). A relieving letter and experience letter will be issued after handover is complete.' },
    ] },
    { t: 'clause', num: '12', title: 'Declarations', body: [
      { t: 'p', text: 'Your appointment is based on the information and documents you have given us. If any of it is later found to be false, misleading or incomplete, the Company may end your employment under Clause 10(c). You must inform HR in writing within seven days of any change in your address, contact details, marital status or nominee details.' },
    ] },
    { t: 'clause', num: '13', title: 'Governing law', body: [
      { t: 'p', text: 'This letter is governed by the laws of India. Subject to the dispute resolution clause in your Employment Agreement, the courts at {court_city} will have jurisdiction.' },
    ] },
    { t: 'break' },
    { t: 'p', left: true, text: 'We are glad to have you with us and look forward to a long and rewarding association.' },
    { t: 'sigs', left: company(), right: null },
    { t: 'sigs', left: employee(), right: null, box: { title: 'EMPLOYEE ACKNOWLEDGEMENT', text: 'I have read and understood this Appointment Letter, including Annexure A, and I accept its terms and conditions.' } },
    { t: 'break' },
    { t: 'head', size: 'md', eyebrow: 'ANNEXURE A', title: 'Compensation Structure', sub: 'Employee: {name|Employee Full Name}  ·  Designation: {designation}  ·  Effective: {doj}' },
    { t: 'salary', rows: SHORT_ROWS },
    { t: 'sigs', gap: 32, left: company(), right: employee() },
  ],
}

// ---------------------------------------------------------------- 03 Employment agreement

const agreement: Template = {
  id: 'agreement', code: 'SE-AGR', name: 'Employment Agreement', blurb: 'Rights and obligations of employer and employee', footer: 'EMPLOYMENT AGREEMENT', file: 'Employment Agreement',
  group: 'other',
  defaults: { nonsolicit_months: '12' },
  blocks: [
    { t: 'head', eyebrow: 'DOCUMENT 03 · EMPLOYMENT AGREEMENT', title: 'Employment Agreement', sub: 'This agreement sets out the rights and obligations of Shaff Edits and its employee.' },
    meta(),
    { t: 'p', left: true, text: 'This Employment Agreement (“Agreement”) is made at {agree_city} on {doc_date}' },
    { t: 'party', text: '{legal_entity}, trading as **Shaff Edits**, a creative agency with its registered office at Old No.22, New No.47, Second Floor, S.P.S Second Street, Royapettah, Chennai, Tamil Nadu – 600014, acting through its authorised signatory {signatory} (the **“Company”**, which includes its successors and permitted assigns);' },
    { t: 'label', text: 'AND' },
    { t: 'party', text: '{name}, aged {age} years, residing at {res_address}, holding PAN {pan} (the **“Employee”**).' },
    { t: 'p', text: '**Background.** The Company is a creative agency that provides content creation, social media management, Meta ads, SEO, Google Ads, website design and development, branding, animation and technical graphics services to its clients. The Company wishes to employ the Employee, and the Employee wishes to be employed, on the terms of this Agreement. In consideration of the employment and the mutual promises below, the parties agree as follows.' },
    { t: 'clause', num: '01', title: 'Definitions', body: [
      { t: 'p', text: 'In this Agreement, unless the context requires otherwise:' },
      { t: 'list', items: [
        '**“Client”** means any person or business for whom the Company has provided, or to whom it has pitched, services at any time during the Employee’s employment.',
        '**“Confidential Information”** has the meaning given in the Non-Disclosure Agreement signed between the parties (“NDA”).',
        '**“Intellectual Property Rights”** means copyright, trade marks, designs, patents, rights in databases, rights in know-how, and every other intellectual property right anywhere in the world, whether registered or not.',
        '**“Work Product”** means everything the Employee creates, alone or with others, in the course of employment or using Company time, resources, Client materials or Confidential Information. This includes videos, edits, cuts, raw and rendered footage, motion graphics, designs, illustrations, photographs, scripts, copy, concepts, storyboards, sound design, templates, presets, LUTs, project files, code, prompts and workflows.',
      ] },
    ] },
    { t: 'clause', num: '02', title: 'Appointment and term', body: [
      { t: 'p', text: 'The Company employs the Employee as {designation} from {doj} on the terms of this Agreement and the Letter of Appointment dated {offer_date|DD Month YYYY} (“Appointment Letter”). The employment continues until it is ended under Clause 13.' },
    ] },
    { t: 'clause', num: '03', title: 'Duties and exclusivity', body: [
      { t: 'list', items: [
        'The Employee will perform their duties diligently, to a high professional standard and in the best interests of the Company and its Clients, and will follow all lawful and reasonable instructions.',
        'During employment, the Employee will give their full working time and attention to the Company. The Employee will not take up any other employment, freelance work, consultancy or paid side project in video, design, content, marketing or any related creative field, whether directly or through another person, without the Company’s prior written consent.',
        'The Employee may pursue personal creative projects that are unpaid and non-commercial, provided these do not compete with the Company, do not involve any Client, are not done during working hours, and do not use Company equipment, software licences, assets or Confidential Information.',
        'The Employee must promptly disclose any actual or potential conflict of interest. This includes any personal or financial relationship with a Client, vendor or competitor.',
      ] },
    ] },
    { t: 'clause', num: '04', title: 'Place of work and hours', body: [
      { t: 'p', text: 'The Employee’s place of work and working hours are as set out in the Appointment Letter. The Employee agrees to the reasonable flexibility that creative production requires, subject always to applicable law and Company policy.' },
    ] },
    { t: 'clause', num: '05', title: 'Remuneration and benefits', body: [
      { t: 'p', text: 'The Employee will receive the remuneration and benefits set out in the Appointment Letter and its Annexure A. The Company may deduct from salary or any other amount due to the Employee any sum permitted by applicable law. Examples include statutory deductions, recovery of advances, and recovery for loss of or damage to Company property caused by the Employee’s negligence, following the procedure laid down by law.' },
    ] },
    { t: 'clause', num: '06', title: 'Ownership of work and intellectual property', body: [
      { t: 'list', items: [
        'All Work Product, and all Intellectual Property Rights in it, belongs to the Company from the moment it is created. Under Section 17 of the Copyright Act, 1957, the Company is the first owner of copyright in work created by the Employee in the course of employment.',
        'Where any right in the Work Product does not automatically vest in the Company, the Employee hereby assigns it to the Company, together with all future rights. This assignment is absolute, irrevocable, worldwide, perpetual, royalty-free and covers all media and formats, whether existing now or developed later. In line with Section 19 of the Copyright Act, 1957, the parties expressly agree that this assignment covers the whole world, lasts for the full term of the rights, and will not lapse even if the Company does not exercise the rights within any period.',
        'The salary paid under this Agreement is full consideration for this assignment. No further royalty or fee is payable.',
        'To the fullest extent permitted by Section 57 of the Copyright Act, 1957, the Employee agrees not to assert any moral rights in the Work Product in a way that prevents the Company or its Clients from editing, adapting, re-cutting, combining, crediting or not crediting it.',
        'The Employee has listed in Schedule 1 any work they created before joining (“Prior Work”). If the Employee includes any Prior Work in the Work Product, they grant the Company a non-exclusive, perpetual, worldwide, royalty-free licence to use, modify and sublicense that Prior Work as part of the Work Product.',
        'This clause applies to all Work Product in every form and at every stage, including drafts, versions, rejected or unused concepts, raw footage, and project and source files. It applies whether the Work Product is created during or outside working hours, on or off Company premises, and on Company or personal devices, as long as it relates to the Company’s business or any Client, or uses Company resources or Confidential Information.',
        'The Employee will promptly disclose all Work Product to the Company and will keep it only on Company-approved systems. The Employee will not keep any personal copies without written permission.',
        'The Employee will not claim ownership or authorship of any Work Product, and will not register any copyright, trade mark, design, domain name or social media handle relating to the Work Product, the Company or any Client. Any such registration will be held in trust for the Company and transferred to it on demand, at no cost.',
        'All accounts, pages, channels, handles, domains and workspaces created or managed for Company or Client work, together with their content, followers and data, belong to the Company.',
        'The Employee will sign any documents and do anything else the Company reasonably asks to record, register or enforce its rights, both during and after employment. If the Employee fails to do so within seven days of a request, the Employee appoints the Company as their attorney, to the extent permitted by law, to sign those documents on their behalf.',
        'The Employee will use only properly licensed fonts, music, stock footage, software, plugins and AI tools, as approved by the Company. The Employee will not knowingly include any third-party material in the Work Product without the right to do so.',
      ] },
    ] },
    { t: 'clause', num: '07', title: 'Portfolio and credit', body: [
      { t: 'p', text: 'The Company values its people’s craft and recognises that a portfolio matters. The Employee may display Work Product in a personal portfolio or showreel only if all of the following conditions are met:' },
      { t: 'list', items: [
        'the work has been publicly released by the Company or the Client;',
        'the Employee has obtained the Company’s prior written consent, which may be given for specific projects or under a portfolio policy;',
        'the work is not subject to any Client restriction, embargo or confidentiality obligation; and',
        'the Employee is credited as having created the work at Shaff Edits, and does not suggest that they own it or have a direct relationship with the Client.',
      ] },
      { t: 'p', text: 'Unreleased work, raw footage, project files, pitch material, internal drafts and any Confidential Information may never be shown. The Company may withdraw consent at any time on reasonable grounds, for example at a Client’s request, and the Employee will then remove the relevant work promptly.' },
    ] },
    { t: 'clause', num: '08', title: 'Confidentiality', body: [
      { t: 'p', text: 'The Employee will comply with the NDA, which forms part of this Agreement. In short, the Employee will keep all Confidential Information of the Company and its Clients strictly confidential, use it only to perform their duties, and not disclose it to anyone without authorisation, both during and after employment.' },
    ] },
    { t: 'clause', num: '09', title: 'Personal data', body: [
      { t: 'p', text: 'The Employee consents to the Company processing their personal data for purposes connected with employment. These purposes include payroll, statutory compliance, benefits, background verification, security and performance management, in line with the Digital Personal Data Protection Act, 2023 and the Company’s privacy notice. When handling any personal data of Clients, their customers or colleagues, the Employee will process it only as instructed, keep it secure, and report any actual or suspected data breach to the Company immediately.' },
    ] },
    { t: 'clause', num: '10', title: 'Company property, systems and public statements', body: [
      { t: 'list', items: [
        'All equipment, devices, accounts, software licences, storage drives and cloud workspaces provided by the Company remain Company property. They must be used mainly for work and in line with the IT & Information Security Policy.',
        'To the extent permitted by law, the Company may monitor its systems, devices and accounts for security, compliance and business continuity.',
        'The Employee will not make public statements, post on social media, or speak to the press on behalf of the Company or about any Client or project without prior approval. This includes behind-the-scenes or work-in-progress posts.',
      ] },
    ] },
    { t: 'clause', num: '11', title: 'Non-solicitation', body: [
      { t: 'p', text: 'During employment and for {nonsolicit_months} months after it ends, the Employee will not, directly or indirectly, either alone or with any other person:' },
      { t: 'list', items: [
        'solicit, or try to take away from the Company, any Client with whom the Employee dealt, or about whom the Employee received Confidential Information, in the 12 months before their employment ended, for the purpose of providing services that compete with the Company’s services;',
        'induce or encourage any employee, freelancer or contractor of the Company to leave the Company or reduce their engagement with it; or',
        'interfere with the Company’s relationship with any of its vendors, production partners or talent.',
      ] },
      { t: 'p', text: 'The parties agree that these restrictions are reasonable and necessary to protect the Company’s confidential information, goodwill and workforce stability. They do not restrict the Employee’s right to take up employment or carry on a profession after leaving the Company.' },
    ] },
    { t: 'clause', num: '12', title: 'Policies and workplace conduct', body: [
      { t: 'p', text: 'The Employee will follow all Company policies as amended from time to time, including the Code of Conduct and the Prevention of Sexual Harassment (POSH) Policy, which is adopted under the Sexual Harassment of Women at Workplace (Prevention, Prohibition and Redressal) Act, 2013. The Company is committed to a safe, respectful and inclusive workplace.' },
    ] },
    { t: 'clause', num: '13', title: 'Termination', body: [
      { t: 'p', text: 'Either party may end the employment as set out in Clause 10 of the Appointment Letter. Without limiting that clause, the Company may end the employment immediately, after following a fair process required by law, if the Employee commits serious misconduct, materially breaches this Agreement or the NDA, or acts in a way that seriously damages the reputation of the Company or any Client.' },
    ] },
    { t: 'clause', num: '14', title: 'Obligations on exit', body: [
      { t: 'p', text: 'On or before the last working day, the Employee will:' },
      { t: 'list', items: [
        'hand over all work in progress, project files, assets and documentation in an organised form;',
        'return all Company property, including devices, drives, access cards and documents;',
        'hand over all passwords and credentials, and give up access to all Company and Client accounts, including social media, cloud storage and asset libraries;',
        'permanently delete all Company and Client material from any personal device or account, and confirm in writing that this has been done; and',
        'remove any reference to being currently employed by the Company from public profiles within 15 days.',
      ] },
    ] },
    { t: 'clause', num: '15', title: 'Dispute resolution', body: [
      { t: 'p', text: 'The parties will first try to resolve any dispute arising out of this Agreement amicably within 30 days. If they cannot, and subject to any applicable labour law that requires a particular forum, the dispute will be referred to a sole arbitrator appointed by mutual agreement under the Arbitration and Conciliation Act, 1996. The seat of arbitration will be {court_city} and the language will be English. Nothing in this clause prevents either party from seeking urgent interim relief from the courts at {court_city}, which will have exclusive jurisdiction for that purpose.' },
    ] },
    { t: 'clause', num: '16', title: 'General', body: [
      { t: 'list', items: [
        '**Entire agreement:** This Agreement, the Appointment Letter and the NDA together form the entire agreement between the parties and replace any earlier discussions. If these documents conflict, this Agreement prevails. However, nothing in them reduces any more favourable right the Employee has under law.',
        '**Amendment:** Any change to this Agreement must be made in writing and signed by both parties. Company policies may be updated by the Company from time to time.',
        '**Severability:** If any provision is found to be unenforceable, it will be enforced to the maximum extent permitted, and the remaining provisions will continue in full force.',
        '**Waiver:** If a party delays or fails to enforce any right, this does not waive that right.',
        '**Survival:** Clauses 6, 7, 8, 9, 11, 14, 15 and 16 survive the end of employment.',
        '**Governing law:** This Agreement is governed by the laws of India.',
        '**Execution:** This Agreement may be signed in counterparts and by electronic signature in line with the Information Technology Act, 2000.',
      ] },
    ] },
    { t: 'p', left: true, text: '**In witness whereof**, the parties have signed this Agreement on the date first written above.' },
    { t: 'sigs', left: company(), right: employee() },
    witnesses,
    { t: 'break' },
    { t: 'head', size: 'md', eyebrow: 'SCHEDULE 1', title: 'Prior Work', sub: 'Work created by the Employee before joining the Company that the Employee owns and excludes from Clause 6. If there is none, write “None”.' },
    { t: 'schedule', cols: ['#', 'TITLE / DESCRIPTION', 'YEAR & FORMAT'], rows: Array.from({ length: 8 }, () => ['', ''] as [string, string]) },
    { t: 'sigs', left: employee(), right: null },
  ],
}

// ---------------------------------------------------------------- 04 NDA

const nda: Template = {
  id: 'nda', code: 'SE-NDA', name: 'Non-Disclosure Agreement', blurb: 'Confidentiality, ownership of work and promotion rights', footer: 'NON-DISCLOSURE AGREEMENT', file: 'NDA',
  group: 'other',
  defaults: { nda_years: '5' },
  blocks: [
    { t: 'head', eyebrow: 'DOCUMENT 04 · NON-DISCLOSURE AGREEMENT', title: 'Non-Disclosure & Confidentiality Agreement', sub: 'Protecting the work of Shaff Edits and the trust our clients place in us.' },
    meta(),
    { t: 'p', left: true, text: 'This Non-Disclosure and Confidentiality Agreement (“Agreement”) is made at {agree_city} on {doc_date}' },
    { t: 'party', text: '{legal_entity}, trading as **Shaff Edits**, with its registered office at Old No.22, New No.47, Second Floor, S.P.S Second Street, Royapettah, Chennai, Tamil Nadu – 600014, acting through its authorised signatory {signatory} (the **“Company”**);' },
    { t: 'label', text: 'AND' },
    { t: 'party', text: '{name}, residing at {res_address}, employed as {designation} (the **“Employee”**).' },
    { t: 'p', text: '“Client” means any person or business for whom the Company has provided, or to whom it has pitched, services. “Intellectual Property Rights” means copyright, trade marks, designs, patents, rights in databases, rights in know-how and every other intellectual property right anywhere in the world, whether registered or not. In consideration of the Employee’s employment and access to Confidential Information, the parties agree as follows.' },
    { t: 'clause', num: '01', title: 'Purpose', body: [
      { t: 'p', text: 'In the course of employment, the Employee will have access to confidential information belonging to the Company and its Clients. This often includes unreleased campaigns, embargoed launches and brand assets that the Company is contractually bound to protect. This Agreement sets out how the Employee must protect that information.' },
    ] },
    { t: 'clause', num: '02', title: 'Confidential Information', body: [
      { t: 'p', text: '“Confidential Information” means all information, in any form, that the Employee receives, accesses or creates in connection with the employment, whether or not it is marked confidential. It includes:' },
      { t: 'list', items: [
        'Client identities, briefs, creative strategies, campaign plans, launch dates and any unreleased or embargoed content;',
        'raw and edited footage, project files, timelines, designs, scripts, storyboards, audio, brand assets, style guides, templates, presets and LUTs;',
        'pitch decks, proposals, pricing, rate cards, contracts, margins and commercial terms;',
        'Client lists, contact details, vendor and talent databases;',
        'internal processes, workflows, AI prompts and tools, know-how and trade secrets;',
        'financial information, business plans and information about employees and freelancers, including their personal data; and',
        'account credentials, passwords and access to Company or Client systems.',
      ] },
    ] },
    { t: 'clause', num: '03', title: 'Exclusions', body: [
      { t: 'p', text: 'Confidential Information does not include information that the Employee can show, with written evidence:' },
      { t: 'list', items: [
        'is or becomes publicly available, other than through a breach of this Agreement;',
        'was lawfully known to the Employee before joining, without any duty of confidentiality; or',
        'was lawfully received from a third party who was not under any duty of confidentiality.',
      ] },
      { t: 'p', text: 'Work that has been publicly released does not make related unreleased material, raw footage or project files public.' },
    ] },
    { t: 'clause', num: '04', title: 'Obligations of the Employee', body: [
      { t: 'p', text: 'The Employee will:' },
      { t: 'list', items: [
        'keep all Confidential Information strictly confidential and use it only to perform their duties for the Company;',
        'not disclose it to anyone except colleagues or authorised partners who need to know it for the work and are bound by confidentiality obligations;',
        'store and transfer Confidential Information only on Company-approved devices, drives and cloud workspaces, and not copy it to personal devices, personal email or personal cloud storage without written approval;',
        'not upload Client material or Confidential Information to any public or unapproved AI tool, transcription service, file-sharing platform or online service;',
        'not post, share or show any work in progress, behind-the-scenes content, screenshots or Client material on social media or in any portfolio, except as allowed under the Employment Agreement;',
        'comply with any specific confidentiality terms in Client contracts or Client NDAs that the Company brings to the Employee’s attention; and',
        'inform the Company immediately on becoming aware of any actual or suspected unauthorised access, loss or disclosure.',
      ] },
    ] },
    { t: 'clause', num: '05', title: 'Disclosure required by law', body: [
      { t: 'p', text: 'If the Employee is required by law, a court or a regulator to disclose Confidential Information, the Employee will (where legally permitted) promptly inform the Company so that it can seek protection, disclose only the minimum required, and cooperate with the Company’s reasonable efforts to keep the information confidential.' },
    ] },
    { t: 'clause', num: '06', title: 'Protected disclosures', body: [
      { t: 'p', text: 'Nothing in this Agreement prevents the Employee from reporting a possible breach of law to any government or regulatory authority, from making a complaint under the POSH Policy or any applicable law, or from exercising any right that cannot be waived by law.' },
    ] },
    { t: 'clause', num: '07', title: 'Return and destruction', body: [
      { t: 'p', text: 'When employment ends, or at any time the Company asks, the Employee will promptly return all Confidential Information and all copies of it, and permanently delete it from any personal device or account. The Employee will also confirm in writing that this has been done.' },
    ] },
    { t: 'clause', num: '08', title: 'Ownership of all work and files', body: [
      { t: 'p', text: 'Ownership of creative work is fundamental to the Company’s business. The parties therefore agree as follows:' },
      { t: 'list', items: [
        '**Everything belongs to Shaff Edits.** All work that the Employee creates, designs, develops, writes, edits, shoots, records, composes, animates, codes or generates, alone or with others, in connection with the employment (“Work”) is the sole and absolute property of Shaff Edits from the moment it is created, together with all Intellectual Property Rights in it.',
        '**Every form and stage.** Work covers final deliverables, as well as all drafts, versions, rough cuts, iterations, rejected or unused concepts, raw footage, audio, photographs, project and source files (for example .prproj, .aep, .drp, .psd, .ai, .fig and similar), exports, assets, templates, presets, LUTs, graphics, illustrations, scripts, copy, captions, code, prompts and AI-generated outputs, in every format and on every storage medium.',
        '**Wherever and whenever created.** This applies whether the Work is created during or outside working hours, on or off Company premises, and on Company or personal devices, as long as it relates to the Company’s business or any Client, or is created using Company time, resources, software, assets or Confidential Information.',
        '**Assignment of any remaining rights.** To the extent any right in the Work does not automatically vest in the Company, the Employee hereby assigns it to the Company absolutely and irrevocably, for the whole world, for the full term of the rights, in all media and formats now known or developed later. In line with Section 19 of the Copyright Act, 1957, this assignment will not lapse even if the Company does not exercise the rights within any period. The Employee’s salary is full consideration for this assignment.',
        '**No rights retained.** The Employee keeps no right, title, interest or licence in the Work. The Employee will not claim ownership or authorship of the Work, and will not register, or try to register, any copyright, trade mark, design, domain name or social media handle relating to the Work, the Company or any Client. Any such registration made by the Employee will be held in trust for the Company and transferred to it on demand, at no cost.',
        '**Accounts and channels.** All accounts, pages, channels, handles, domains, cloud drives and workspaces that the Employee creates or manages for Company or Client work belong to the Company, together with their content, followers and data. The Employee will hand over full access and all credentials on request and when employment ends.',
        '**Moral rights.** To the fullest extent permitted by Section 57 of the Copyright Act, 1957, the Employee agrees not to assert any moral rights in the Work. This allows the Company and its Clients to edit, adapt, combine, credit or not credit the Work as they choose.',
        '**No copies kept.** The Employee will not keep, copy, download or transfer any Work or files for personal use, except as expressly permitted in writing by the Company.',
        '**Further assurance and power of attorney.** Both during and after employment, the Employee will sign all documents and do everything else the Company reasonably requests to confirm, register, protect or enforce its ownership. If the Employee fails to do so within seven days of a request, the Employee appoints the Company as their attorney, to the extent permitted by law, to sign those documents on the Employee’s behalf.',
      ] },
      { t: 'p', text: 'All Confidential Information likewise remains the property of the Company or the relevant Client. Nothing in this Agreement gives the Employee any licence or right to it, except the limited right to use it to perform their duties. This clause survives the end of employment without any time limit.' },
    ] },
    { t: 'clause', num: '09', title: 'Exclusive right to promote and advertise', body: [
      { t: 'p', text: 'Only Shaff Edits (and, where agreed with it, the relevant Client) has the right to promote, advertise, publish, showcase or market any content, work or material created, edited or handled at or for the Company, whether released or unreleased (“Company Content”). The Employee has no such right, and accordingly will not, during or after employment:' },
      { t: 'list', items: [
        'post, share, upload, tag, repost or publicise any Company Content on any social media account, website, channel, portfolio platform or other medium;',
        'use any Company Content in any personal showreel, portfolio, pitch, proposal, award or competition entry, or marketing material;',
        'monetise, license or otherwise use any Company Content for their own benefit or for the benefit of any other person; or',
        'describe any Company Content in a way that suggests the Employee, rather than Shaff Edits, owns it or is the party offering the work.',
      ] },
      { t: 'p', text: 'The Employee may share the Company’s own official public posts without changing them, and may display work in a portfolio only with the Company’s prior written consent under the portfolio clause of the Employment Agreement. Any promotion of Company Content without such consent is a material breach of this Agreement.' },
    ] },
    { t: 'clause', num: '10', title: 'Duration', body: [
      { t: 'p', text: 'The obligations in this Agreement start from the date the Employee first receives Confidential Information, which may be before the date of joining. They continue throughout employment and for {nda_years} years after employment ends. However, obligations relating to trade secrets, personal data and any Client information that a Client contract requires to be kept confidential for longer will continue for as long as that information remains confidential or that obligation applies.' },
    ] },
    { t: 'clause', num: '11', title: 'Remedies', body: [
      { t: 'p', text: 'The Employee acknowledges that a breach of this Agreement may cause the Company and its Clients serious harm that money alone cannot adequately compensate. The Company will therefore be entitled to seek an injunction, specific performance or other equitable relief, in addition to damages and any other remedy available under law. The Employee will be liable for the Company’s losses, including reasonable legal costs and any amounts the Company must pay to a Client, that result directly from the Employee’s breach of this Agreement.' },
    ] },
    { t: 'clause', num: '12', title: 'Governing law and jurisdiction', body: [
      { t: 'p', text: 'This Agreement is governed by the laws of India. Subject to the dispute resolution clause in the Employment Agreement, the courts at {court_city} will have jurisdiction, including to grant urgent interim relief.' },
    ] },
    { t: 'clause', num: '13', title: 'General', body: [
      { t: 'p', text: 'This Agreement forms part of, and should be read with, the Employment Agreement between the parties. If any provision is unenforceable, it will be enforced to the maximum extent permitted and the remaining provisions will continue in full force. Any change must be in writing and signed by both parties. This Agreement may be signed in counterparts and by electronic signature.' },
    ] },
    { t: 'p', left: true, text: '**In witness whereof**, the parties have signed this Agreement on the date first written above.' },
    { t: 'sigs', left: company(), right: employee() },
  ],
}

// ---------------------------------------------------------------- 05 Appointment letter (short employment confirmation)

const confirmation: Template = {
  id: 'confirmation', code: 'SE-APT', name: 'Appointment Letter (Short)', blurb: 'Employment & salary confirmation', footer: 'APPOINTMENT LETTER', file: 'Appointment Letter (Short)', retired: true,
  group: 'appointment',
  defaults: { signatory: 'Shafeeq', signatory_title: 'Founder & Creative Director, Shaff Edits' },
  blocks: [
    { t: 'head', eyebrow: 'EMPLOYMENT CONFIRMATION', title: 'Appointment Letter', sub: 'Confirmation of employment, designation and salary.' },
    { t: 'meta', ref: 'SE/APT/{ref_fy}/{ref_no}', date: '{doc_date}', cls: 'Private & Confidential' },
    { t: 'p', bold: true, left: true, text: 'TO WHOMSOEVER IT MAY CONCERN' },
    { t: 'p', left: true, gap: 9.85, text: '**Subject:** Employment and Salary Confirmation' },
    { t: 'p', gap: 11.85, text: 'This is to certify that {title_name} was employed with Shaff Edits from {from_date} to {to_date}, in the designation of {designation}.' },
    { t: 'p', gap: 7.85, text: 'During {her_his} tenure with the organisation, {she_he} was responsible for developing content strategies, conceptualising creative campaigns, writing brand and marketing copy, developing social media content, and contributing to various digital marketing and branding projects.' },
    { t: 'p', gap: 7.85, text: '{Her_His} monthly salary was ₹ {monthly_salary}, without any Provident Fund (PF) deductions or contributions.' },
    { t: 'p', gap: 7.85, text: 'This letter is being issued upon {her_his} request as formal confirmation of {her_his} employment tenure, designation, and salary details.' },
    { t: 'p', gap: 7.85, text: 'We appreciate {her_his} contributions to Shaff Edits and wish {her_him} continued success in {her_his} future endeavours.' },
    { t: 'p', left: true, gap: 19.85, text: 'Sincerely,' },
    { t: 'simplesig', name: '{signatory}', title: '{signatory_title}' },
  ],
}

// ---------------------------------------------------------------- 06 Internship completion letter

const internship: Template = {
  id: 'internship', code: 'SE-INT', name: 'Internship Completion Letter', blurb: 'Confirms the role and duration for a student', footer: 'INTERNSHIP COMPLETION LETTER', file: 'Internship Completion Letter',
  group: 'internship',
  defaults: {},
  blocks: [
    { t: 'head', eyebrow: 'INTERNSHIP COMPLETION', title: 'Internship Completion Letter', sub: 'Confirmation of internship, role and duration.' },
    meta('Internship Certificate'),
    { t: 'p', bold: true, left: true, text: 'TO WHOMSOEVER IT MAY CONCERN' },
    { t: 'p', left: true, gap: 9.85, text: '**Subject:** Internship Completion' },
    { t: 'p', gap: 11.85, text: 'This is to certify that **{intern_name}**, Registration Number **{reg_no}**, from the Department of **{college_dept}**, **{college}**, has successfully completed an internship at Shaff Edits.' },
    { t: 'p', gap: 7.85, text: 'The internship was carried out in the role of **{intern_role}** for a duration of **{intern_duration}**, from {intern_start} to {intern_end}.' },
    { t: 'p', bold: true, left: true, keep: true, gap: 14, text: 'Role and work done' },
    { t: 'p', gap: 7.85, text: '{intern_body}' },
    { t: 'p', keep: true, gap: 11.85, text: 'We thank {intern_name} for the contribution made to Shaff Edits and wish them every success in their studies and future career.' },
    { t: 'p', left: true, keep: true, gap: 19.85, text: 'Sincerely,' },
    { t: 'simplesig', name: '{signatory}', title: '{signatory_title}' },
  ],
}

// ---------------------------------------------------------------- 07 Experience letter

const experience: Template = {
  id: 'experience', code: 'SE-EXP', name: 'Experience Letter', blurb: 'Confirms employment, role and duration', footer: 'EXPERIENCE LETTER', file: 'Experience Letter',
  group: 'leaving',
  defaults: {},
  blocks: [
    { t: 'head', eyebrow: 'EXPERIENCE', title: 'Experience Letter', sub: 'Confirmation of employment, role and duration.' },
    meta('Experience Certificate'),
    { t: 'p', bold: true, left: true, text: 'TO WHOMSOEVER IT MAY CONCERN' },
    { t: 'p', left: true, gap: 9.85, text: '**Subject:** Experience Letter' },
    { t: 'p', gap: 11.85, text: 'This is to certify that **{name}** was employed with Shaff Edits as **{designation}** from **{doj}** to **{last_day}**.' },
    { t: 'p', gap: 7.85, text: 'During this period, the role included **{duties}**.' },
    { t: 'p', gap: 7.85, text: 'We found **{first_name}** to be professional, reliable and committed to quality work.' },
    { t: 'p', keep: true, gap: 7.85, text: 'We thank **{first_name}** for the contribution made to Shaff Edits and wish them every success in their future career.' },
    { t: 'p', left: true, keep: true, gap: 19.85, text: 'Sincerely,' },
    { t: 'simplesig', name: '{signatory}', title: '{signatory_title}' },
  ],
}

// ---------------------------------------------------------------- 08 Relieving letter

const relieving: Template = {
  id: 'relieving', code: 'SE-REL', name: 'Relieving Letter', blurb: 'Accepts a resignation and releases from duties', footer: 'RELIEVING LETTER', file: 'Relieving Letter',
  group: 'leaving',
  defaults: {},
  blocks: [
    { t: 'head', eyebrow: 'RELIEVING', title: 'Relieving Letter', sub: 'Acceptance of resignation and release from duties.' },
    meta(),
    { t: 'lines', lines: ['To,', '**{name}**'] },
    { t: 'p', left: true, gap: 12.7, text: '**Subject:** Relieving Letter' },
    { t: 'p', left: true, gap: 10, text: 'Dear **{first_name}**,' },
    { t: 'p', gap: 8.85, text: 'With reference to your resignation dated **{resign_date}**, we confirm that it has been accepted. You are relieved from your duties as **{designation}** at Shaff Edits at the close of business on **{last_day}**.' },
    { t: 'p', gap: 7.85, text: 'You were employed with us from **{doj}** to **{last_day}**. We confirm that you have completed your handover and returned all Company property, files and access credentials.' },
    { t: 'p', gap: 7.85, text: 'Your full and final settlement will be paid within the time required by law. Your obligations under the Non-Disclosure Agreement will continue after you leave.' },
    { t: 'p', keep: true, gap: 7.85, text: 'We thank you for your contribution to Shaff Edits and wish you every success in your future career.' },
    { t: 'p', left: true, keep: true, gap: 19.85, text: 'Sincerely,' },
    { t: 'simplesig', name: '{signatory}', title: '{signatory_title}' },
  ],
}

/** In the official order. */
export const TEMPLATES: Template[] = [offer, appointment, nda, internship, experience, relieving, agreement, confirmation]
export const TEMPLATE: Record<TemplateId, Template> = Object.fromEntries(TEMPLATES.map((t) => [t.id, t])) as Record<TemplateId, Template>
