// Client proposals (Founder and Developer): the template, money formatting and saving.
// Saved in the database once supabase/12_proposals.sql has been run; until then in this browser.
import { isFull, sb } from '../supa'
import type { Profile } from '../types'

/** Who sees Proposals. For now the Founder and the Developer (Adhi); later Founder only:
 *  then use `!!p && p.is_owner` here and public.is_true_owner() in 12_proposals.sql. */
export function canSeeProposals(p: Profile | null): boolean {
  return isFull(p)
}

export interface Item { title: string; text: string }
export interface Plan { name: string; price: number | null; items: string[]; foot: string }
export interface PlanBlock {
  label: string
  heading: string
  intro: string
  plans: Plan[]
  /** Index of the plan marked RECOMMENDED, or -1. */
  recommended: number
  /** Index of the plan the client picked (shown on the Investment page), or -1 for none. */
  selected: number
  notes: Item[]
  /** Monthly fee, or a one-time project fee (website). */
  billing: Billing
}
export type Billing = 'monthly' | 'one-time'
/** Branding has no options: a price list where you tick what this client gets. */
export interface BrandItem { name: string; text: string; price: number | null; on: boolean }
export interface BrandBlock { label: string; heading: string; intro: string; items: BrandItem[]; notes: Item[] }
/** Custom pages: built from scratch out of blocks, placed anywhere in the proposal. */
export type BlockType = 'heading' | 'text' | 'list' | 'rows' | 'grid' | 'table' | 'image' | 'notes' | 'space'
export interface TableRow { name: string; sub: string; price: number | null }
export interface Block {
  id: string
  type: BlockType
  text?: string
  lines?: string[]
  items?: Item[]
  label?: string
  rows?: TableRow[]
  total?: boolean
  totalLabel?: string
  src?: string
  caption?: string
  height?: number
  fit?: 'contain' | 'cover'
}
export type Bg = 'black' | 'white' | 'lime' | 'blue'
export interface CustomPage {
  id: string
  show: boolean
  /** Page key it comes after, or 'start' for before the cover. */
  after: PageKey | 'start'
  bg: Bg
  head: boolean
  title: string
  titleSize: 'big' | 'medium' | 'small'
  dot: boolean
  intro: string
  blocks: Block[]
}
export const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7)
export function newBlock(type: BlockType): Block {
  const b: Block = { id: uid(), type }
  if (type === 'heading') b.text = 'A heading'
  if (type === 'text') b.text = 'Write anything here. Press Enter for a new line.'
  if (type === 'list') b.lines = ['First point', 'Second point', 'Third point']
  if (type === 'rows') b.items = [{ title: 'Step one', text: 'What happens first.' }, { title: 'Step two', text: 'What happens next.' }]
  if (type === 'grid') b.items = [{ title: 'Box one', text: 'A short line about it.' }, { title: 'Box two', text: 'A short line about it.' }]
  if (type === 'table') Object.assign(b, { label: 'Price list', rows: [{ name: 'Item', sub: '', price: null }], total: true, totalLabel: 'Total' })
  if (type === 'image') Object.assign(b, { src: '', caption: '', height: 340, fit: 'cover' })
  if (type === 'notes') b.items = [{ title: 'Note', text: 'Something to point out.' }]
  if (type === 'space') b.height = 40
  return b
}
export function newCustomPage(): CustomPage {
  return {
    id: uid(), show: true, after: 'brand', bg: 'white', head: true, title: 'New page', titleSize: 'big', dot: true,
    intro: 'A line under the title.', blocks: [newBlock('text')],
  }
}

export interface Split { pct: string; title: string; text: string }

export type PlanKey = 'content' | 'smm' | 'combo' | 'ads' | 'seo' | 'gads' | 'web'
export type ServiceKey = PlanKey | 'brand'
export type PageKey = 'cover' | 'hello' | 'strategy' | 'scope' | 'process' | ServiceKey | 'investment' | 'close'
export const PAGES: Array<[PageKey, string]> = [
  ['cover', 'Cover'], ['hello', 'Hello'], ['strategy', 'Strategy'], ['scope', 'Scope'], ['process', 'Process'],
  ['content', 'Content Creation'], ['smm', 'Social Media Management'], ['combo', 'Content Creation & Social Media Management'],
  ['ads', 'Meta Ads'], ['seo', 'SEO'], ['gads', 'Google Ads'],
  ['web', 'Website Design & Development'], ['brand', 'Branding'], ['investment', 'Investment'], ['close', "Let's make it"],
]
/** The services a proposal can offer (each is its own page; tick the ones this client gets). */
export const SERVICES: Array<[ServiceKey, string]> = [
  ['content', 'Content Creation'], ['smm', 'Social Media Management'], ['combo', 'Content Creation & Social Media Management'],
  ['ads', 'Meta Ads'], ['seo', 'SEO'], ['gads', 'Google Ads'], ['web', 'Website Design & Development'], ['brand', 'Branding'],
]

/** One Scope page per service (Shaff Edits Scope Pages.pdf). 'combo' = Content Creation + Social Media together. */
export type ScopeKey = ServiceKey
export interface ScopePage { header: string; lead: string; text: string; items: Item[] }
const PERF: [string, string] = ['Performance Report', "What worked, what flopped and what we're doing next, in plain English."]
export function defaultScopes(): Record<ScopeKey, ScopePage> {
  const pg = (header: string, lead: string, text: string, list: Array<[string, string]>): ScopePage => ({ header, lead, text, items: items(list) })
  return {
    content: pg('Content creation proposal', 'Content that earns attention.', 'Scripted, shot and designed for your brand, delivered every month.', [
      ['Reels', 'Scroll-stopping videos, scripted, shot and edited so you never have to think about it.'],
      ['Carousels', 'Deep-dive stories people actually swipe through, save and send.'],
      ['Static Posts', 'Clean, on-brand posts that make your grid look like it has its life together.'],
      ['Shoots', 'Batch production that turns one big day into a whole lot of content. On location or in studio, your call.'],
      ['Stories', 'The unfiltered side of your brand, one tap at a time.'],
      PERF,
    ]),
    smm: pg('Social media management proposal', 'Pages that never go quiet.', 'We plan, publish and look after your social media every month.', [
      ['Strategy', "Who we're talking to, what we'll say and where we'll say it."],
      ['Content Calendar', 'The month mapped out early, so you approve once and relax.'],
      ['Publishing', 'Posts go out on schedule with captions and hashtags sorted.'],
      ['Community', 'Comments and messages answered, so no one is left hanging.'],
      ['Profile Care', 'Bios, highlights and links kept fresh and on-brand.'],
      PERF,
    ]),
    ads: pg('Meta ads proposal', 'Ads that find your people.', 'Instagram and Facebook campaigns, planned, run and improved every month.', [
      ['Ad Strategy', 'Clear goals, a sensible budget split and a plan to reach them.'],
      ['Audiences', 'The right people, by interest, location and behaviour, plus retargeting.'],
      ['Ad Creatives', 'Visuals and copy built to stop the scroll and get the click.'],
      ['Campaign Setup', 'Pixel, tracking and campaigns set up properly from day one.'],
      ['Optimisation', "We test, cut what's weak and back what's working."],
      PERF,
    ]),
    seo: pg('SEO proposal', 'Be found when it counts.', 'Steady monthly work that helps the right people find you on Google.', [
      ['Site Audit', 'A health check that shows what is holding your website back.'],
      ['Keywords', 'The words your customers actually type, matched to your pages.'],
      ['On-Page SEO', 'Titles, headings, content and links tidied up and tuned.'],
      ['Technical SEO', 'Speed, mobile experience and indexing fixes behind the scenes.'],
      ['Local SEO', 'Your Google Business Profile set up to win nearby searches.'],
      PERF,
    ]),
    gads: pg('Google ads proposal', 'Show up at the right moment.', 'Search and display campaigns, managed and refined every month.', [
      ['Keyword Research', 'We pick the searches that signal real intent to buy.'],
      ['Campaign Setup', 'Structured campaigns across Search, Display or YouTube, as your goals need.'],
      ['Ad Copy', 'Headlines and descriptions that give people a reason to click.'],
      ['Conversion Tracking', 'Calls, forms and sales measured, so spend is never a guess.'],
      ['Optimisation', 'Bids, budgets and negative keywords adjusted as data comes in.'],
      PERF,
    ]),
    web: pg('Website design & development proposal', 'A website that works for you.', 'Designed, built and launched to look sharp and bring in enquiries.', [
      ['Planning', 'Sitemap and page flow agreed before anything gets designed.'],
      ['UI/UX Design', 'A clean, on-brand design that is easy to move around.'],
      ['Development', 'A fast, responsive build that works on phones and desktops.'],
      ['Content & SEO Basics', 'Copy placed, images optimised and search essentials in place.'],
      ['Testing & Launch', 'Forms, links and devices checked, then we take it live.'],
      ['Handover', 'A walkthrough so you know how to manage what you own.'],
    ]),
    brand: pg('Branding proposal', 'A brand people remember.', 'A clear identity that keeps you looking like you, everywhere.', [
      ['Discovery', 'Your business, audience and competitors, understood first.'],
      ['Logo', 'A mark that is simple, distinct and works at any size.'],
      ['Colours & Type', 'A palette and fonts that carry your personality.'],
      ['Brand Voice', 'How you sound, from taglines to captions.'],
      ['Collaterals', 'Business cards, packaging, social templates and more, as agreed.'],
      ['Brand Guidelines', 'One handy guide so everyone uses the brand the same way.'],
    ]),
    combo: pg('Content creation & social media proposal', 'Made, posted and managed.', 'We create your content and run your pages, all in one monthly plan.', [
      ['Reels', 'Scroll-stopping videos, scripted, shot and edited.'],
      ['Carousels', 'Stories people swipe through, save and send.'],
      ['Static Posts', 'Clean, on-brand posts that keep your grid together.'],
      ['Stories', 'The unfiltered side of your brand, one tap at a time.'],
      ['Shoots', 'One big day, a whole lot of content. On location or in studio.'],
      ['Calendar', 'The month planned early, then published on schedule.'],
      ['Community', 'Comments and messages answered, so no one is left hanging.'],
      PERF,
    ]),
  }
}
export const SCOPE_NAMES: Record<ScopeKey, string> = {
  content: 'Content Creation', smm: 'Social Media Management', ads: 'Meta Ads', seo: 'SEO', gads: 'Google Ads',
  web: 'Website Design & Development', brand: 'Branding', combo: 'Content Creation & Social Media Management',
}
/** Scope + Process pages: 'auto' = one unified page each when every service is ticked, else one per service. */
export type PageMode = 'auto' | 'service' | 'unified'
export const PAGE_MODES: Array<[PageMode, string]> = [
  ['auto', 'Automatic: unified when every service is ticked'], ['service', 'One page per service'], ['unified', 'One unified page'],
]
/** Every service is in this proposal (Content + Social Media count once, as either both, one of them, or the combined plan). */
export function allServices(d: ProposalData): boolean {
  const on = (k: ServiceKey) => !!d.show[k]
  return (on('content') || on('smm') || on('combo')) && (['ads', 'seo', 'gads', 'web', 'brand'] as ServiceKey[]).every(on)
}
/** The fixed tagline every proposal had before it followed the services. Saved proposals still holding it get the automatic one. */
const OLD_TAGLINE = 'We make content people stop for.'
/** True when the Hello page tagline follows the ticked services (no tagline typed by hand). */
export function taglineIsAuto(d: ProposalData): boolean {
  const t = (d.tagline || '').trim()
  return !t || t === OLD_TAGLINE
}
/** One service on its own. */
const TAG_ONE: Record<ServiceKey, string> = {
  content: 'We create content people stop for.',
  smm: 'We make your brand impossible to ignore.',
  combo: 'We create content and build brands that connect.',
  ads: 'We turn attention into business growth.',
  seo: 'We help your business get found online.',
  gads: 'We turn searches into customers.',
  web: 'We build websites that make a lasting impression.',
  brand: 'We build brands people remember.',
}
/** Short forms joined as "We A and B." for two services. */
const TAG_PART: Record<ServiceKey, string> = {
  content: 'create content people stop for',
  smm: 'make your brand impossible to ignore',
  combo: 'create content that connects',
  ads: 'turn attention into growth',
  seo: 'help you get found online',
  gads: 'turn searches into customers',
  web: 'build websites that impress',
  brand: 'build brands people remember',
}
/** Pairs that read better as one thought. Keys are the two services in SERVICES order. */
const TAG_PAIR: Record<string, string> = {
  'ads+gads': 'We turn attention and searches into customers.',
  'seo+gads': 'We help you get found online and turn searches into customers.',
  'web+brand': 'We build brands and websites people remember.',
  'smm+brand': "We build brands people remember and can't ignore.",
}
const GROWTH: ServiceKey[] = ['ads', 'seo', 'gads']
/** The Hello page tagline for the ticked services: works for any mix, including none. */
export function autoTagline(d: ProposalData): string {
  const keys = scopeKeys(d) // Content + Social Media count once, as 'combo'
  if (!keys.length) return 'We make brands people stop for.'
  if (keys.length === 1) return TAG_ONE[keys[0]]
  if (keys.length === 2) return TAG_PAIR[keys.join('+')] || 'We ' + TAG_PART[keys[0]] + ' and ' + TAG_PART[keys[1]] + '.'
  if (allServices(d)) return 'Everything your brand needs to stand out and grow.'
  const growth = keys.filter((k) => GROWTH.includes(k)).length
  if (growth === keys.length) return 'We get you found and turn attention into customers.'
  if (growth === 0) return 'We create, build and grow brands people remember.'
  return 'We build your brand and turn attention into growth.'
}
/** The tagline the Hello page shows: the hand-typed one, or the automatic one. */
export function taglineFor(d: ProposalData): string {
  return taglineIsAuto(d) ? autoTagline(d) : d.tagline
}

/** Strategy page title and line, built from the ticked services like the tagline. The old fixed text counts as automatic. */
const OLD_STRATEGY_TITLE = 'Strategy'
const OLD_STRATEGY_INTRO = 'Three pillars. One mission: make your brand impossible to ignore.'
export function strategyTitleIsAuto(d: ProposalData): boolean {
  const t = (d.strategyTitle || '').trim()
  return !t || t === OLD_STRATEGY_TITLE
}
export function strategyIntroIsAuto(d: ProposalData): boolean {
  const t = (d.strategyIntro || '').trim()
  return !t || t === OLD_STRATEGY_INTRO
}
/** The word(s) each service adds to the title; Content + Social Media together count as two. */
const STRAT_WORDS: Record<ServiceKey, string[]> = {
  content: ['Content'], smm: ['Social'], combo: ['Content', 'Social'], ads: ['Growth'],
  seo: ['Visibility'], gads: ['Performance'], web: ['Digital'], brand: ['Brand'],
}
const STRAT_ONE: Record<ServiceKey, string> = {
  content: 'Creating content that captures attention and keeps your audience engaged.',
  smm: 'Building an engaging social presence that turns followers into a community.',
  combo: 'Creating powerful content and building a brand people connect with.',
  ads: 'Turning attention into qualified leads and measurable business growth.',
  seo: 'Helping your business rank higher and get discovered by the right audience.',
  gads: 'Connecting your business with customers actively searching for your services.',
  web: 'Building a digital experience that turns visitors into customers.',
  brand: 'Creating a distinctive identity that makes your business memorable.',
}
/** Short forms joined into one sentence for two or three services. */
const STRAT_PART: Record<ServiceKey, string> = {
  content: 'creating content that stops the scroll',
  smm: 'building a social presence people follow',
  combo: 'creating content people connect with',
  ads: 'turning attention into qualified leads',
  seo: 'helping you rank higher on Google',
  gads: 'reaching customers already searching for you',
  web: 'designing a website that turns visitors into customers',
  brand: 'shaping an identity people remember',
}
/** Names used when four or more services are listed. */
const STRAT_NAME: Record<ServiceKey, string> = {
  content: 'content', smm: 'social media', combo: 'content and social media', ads: 'Meta ads',
  seo: 'SEO', gads: 'Google Ads', web: 'your website', brand: 'your brand',
}
const andList = (a: string[]) => (a.length < 2 ? a.join('') : a.slice(0, -1).join(', ') + ' and ' + a[a.length - 1])
/** "Content Strategy", "Content & Growth Strategy", "Content, Social & Growth Strategy"… for the ticked services. */
export function autoStrategyTitle(d: ProposalData): string {
  const keys = scopeKeys(d)
  if (!keys.length) return OLD_STRATEGY_TITLE
  const words = keys.flatMap((k) => STRAT_WORDS[k])
  if (keys.length === 1 && keys[0] === 'web') return 'Digital Experience Strategy'
  if (words.length === 1) return words[0] + ' Strategy'
  if (words.length === 2) return words[0] + ' & ' + words[1] + ' Strategy'
  if (words.length === 3) return words[0] + ', ' + words[1] + ' & ' + words[2] + ' Strategy'
  if (allServices(d)) return 'Full-Service Strategy'
  const growth = keys.filter((k) => GROWTH.includes(k)).length
  if (growth === keys.length) return 'Search & Growth Strategy'
  if (growth === 0) return 'Brand & Content Strategy'
  return 'Brand & Growth Strategy'
}
/** The line under the Strategy title for the ticked services. */
export function autoStrategyIntro(d: ProposalData): string {
  const keys = scopeKeys(d)
  if (!keys.length) return OLD_STRATEGY_INTRO
  if (keys.length === 1) return STRAT_ONE[keys[0]]
  if (keys.length <= 3) { const s = andList(keys.map((k) => STRAT_PART[k])); return s[0].toUpperCase() + s.slice(1) + '.' }
  return 'One plan for ' + andList(keys.map((k) => STRAT_NAME[k])) + ', working together to grow your business.'
}
export const strategyTitleFor = (d: ProposalData) => (strategyTitleIsAuto(d) ? autoStrategyTitle(d) : d.strategyTitle)
export const strategyIntroFor = (d: ProposalData) => (strategyIntroIsAuto(d) ? autoStrategyIntro(d) : d.strategyIntro)

/** Strategy page lime box and pillars, built from the ticked services. The old fixed text counts as automatic. */
const OLD_CORE_WORD = 'Creativity'
const OLD_CORE_TEXT = 'Creativity is how each pillar works: it earns attention, invites a response and turns interest into action.'
const OLD_PILLARS: Array<[string, string]> = [
  ['Awareness', "Be the brand they can't scroll past, and the one they remember tomorrow."],
  ['Engagement', 'Content so good they comment, save and send it to the group chat.'],
  ['Conversion', 'Turn "obsessed with this" into enquiries, bookings and sales.'],
]
export const coreWordIsAuto = (d: ProposalData) => { const t = (d.coreWord || '').trim(); return !t || t === OLD_CORE_WORD }
export const coreTextIsAuto = (d: ProposalData) => { const t = (d.coreText || '').trim(); return !t || t === OLD_CORE_TEXT }
export const pillarsAreAuto = (d: ProposalData) =>
  !d.pillars?.length || (d.pillars.length === OLD_PILLARS.length && d.pillars.every((p, i) => p.title.trim() === OLD_PILLARS[i][0] && p.text.trim() === OLD_PILLARS[i][1]))
/** The big word in the lime box and its line, per kind of plan. */
const CORE: Record<string, string> = {
  Creativity: OLD_CORE_TEXT,
  Consistency: 'Consistency is how each pillar works: showing up on time, in one voice, until people come looking for you.',
  Connection: 'Connection is how each pillar works: content worth sharing and a community that keeps coming back.',
  Performance: 'Performance is how each pillar works: every ad is tracked, tested and pushed towards real results.',
  Visibility: 'Visibility is how each pillar works: being right there when people go looking for what you offer.',
  Precision: 'Precision is how each pillar works: the right search, the right ad, at the right moment.',
  Experience: 'Experience is how each pillar works: every page is clear, fast and built to lead visitors to act.',
  Identity: 'Identity is how each pillar works: one clear look, voice and story people recognise anywhere.',
  Impact: 'Impact is how each pillar works: creative that earns attention, backed by data that turns it into growth.',
}
const CORE_ONE: Record<ServiceKey, string> = {
  content: 'Creativity', smm: 'Consistency', combo: 'Connection', ads: 'Performance',
  seo: 'Visibility', gads: 'Precision', web: 'Experience', brand: 'Identity',
}
/** Each service's three pillars, in journey order: get noticed, keep their interest, turn it into results. */
const PILLARS: Record<ServiceKey, Array<[string, string]>> = {
  content: [
    ['Storytelling', 'Stories built around your brand, so every post has something to say.'],
    ['Engagement', 'Content so good they comment, save and send it to the group chat.'],
    ['Brand Awareness', "Be the brand they can't scroll past, and the one they remember tomorrow."],
  ],
  smm: [
    ['Community', 'Comments answered and conversations started, so followers feel like regulars.'],
    ['Engagement', 'Posts that get people talking, sharing and coming back for more.'],
    ['Brand Growth', 'Steady growth in reach and in followers who actually care.'],
  ],
  combo: [
    ['Storytelling', 'Stories built around your brand, so every post has something to say.'],
    ['Community', 'Comments answered and conversations started, so followers feel like regulars.'],
    ['Brand Growth', 'Steady growth in reach and in followers who actually care.'],
  ],
  ads: [
    ['Targeting', 'The right people, by interest, location and behaviour, plus retargeting.'],
    ['Lead Generation', 'Ads that turn a scroll into a name, a number or a message.'],
    ['Conversion', 'Turn "obsessed with this" into enquiries, bookings and sales.'],
  ],
  seo: [
    ['Discovery', 'Show up when people search for what you offer.'],
    ['Authority', 'Content and links that make Google, and customers, trust you.'],
    ['Organic Growth', 'More visitors every month, without paying for every click.'],
  ],
  gads: [
    ['Reach', 'Your ads at the top of Google when people are ready to buy.'],
    ['Clicks', 'Ads worth clicking, with copy that matches what people searched.'],
    ['Conversions', 'Calls, forms and sales tracked, so every click counts.'],
  ],
  web: [
    ['First Impression', 'A site that looks the part in the first five seconds.'],
    ['User Experience', 'Fast, clear and easy to use on any screen.'],
    ['Conversion', 'Every page leads visitors to call, book or buy.'],
  ],
  brand: [
    ['Recognition', 'A look people know at a glance, wherever they see you.'],
    ['Differentiation', 'What makes you different, made clear and hard to copy.'],
    ['Brand Loyalty', 'A brand people choose again, and tell their friends about.'],
  ],
}
/** For each stage, which service's pillar fits best when several are ticked (first ticked one wins). */
const STAGE_ORDER: ServiceKey[][] = [
  ['seo', 'brand', 'combo', 'content', 'smm', 'gads', 'ads', 'web'], // 01 get noticed
  ['combo', 'smm', 'content', 'web', 'brand', 'seo', 'ads', 'gads'], // 02 keep their interest
  ['ads', 'gads', 'web', 'seo', 'combo', 'smm', 'brand', 'content'], // 03 turn it into results
]
export function autoCoreWord(d: ProposalData): string {
  const keys = scopeKeys(d)
  if (!keys.length) return OLD_CORE_WORD
  if (keys.length === 1) return CORE_ONE[keys[0]]
  const growth = keys.filter((k) => GROWTH.includes(k)).length
  if (growth === keys.length) return 'Performance'
  if (growth === 0) return keys.includes('brand') && !keys.some((k) => k === 'content' || k === 'combo') ? 'Identity' : 'Creativity'
  return 'Impact'
}
export const autoCoreText = (d: ProposalData) => CORE[autoCoreWord(d)] || OLD_CORE_TEXT
/** Three pillars for the ticked services: one per stage, each taken from the service that fits that stage best,
 *  spreading across services where it can and never repeating a pillar name. */
export function autoPillars(d: ProposalData): Item[] {
  const keys = scopeKeys(d)
  if (!keys.length) return items(OLD_PILLARS)
  if (keys.length === 1) return items(PILLARS[keys[0]])
  const out: Array<[string, string] | null> = [null, null, null]
  const used = new Set<ServiceKey>()
  const pick = (stage: number, preferUnused: boolean) => {
    for (const k of STAGE_ORDER[stage]) {
      if (!keys.includes(k) || (preferUnused && used.has(k))) continue
      const p = PILLARS[k][stage]
      if (out.some((x) => x && x[0] === p[0])) continue
      out[stage] = p; used.add(k); return true
    }
    return false
  }
  // Ends first (the strongest fit for noticing and for results), then the middle, preferring a service not used yet.
  for (const stage of [0, 2, 1]) if (!pick(stage, true)) pick(stage, false)
  return items(out.map((x, i) => x || OLD_PILLARS[i]))
}
export const coreWordFor = (d: ProposalData) => (coreWordIsAuto(d) ? autoCoreWord(d) : d.coreWord)
export const coreTextFor = (d: ProposalData) => (coreTextIsAuto(d) ? autoCoreText(d) : d.coreText)
export const pillarsFor = (d: ProposalData) => (pillarsAreAuto(d) ? autoPillars(d) : d.pillars)

/** True when the proposal shows the single unified Scope page and the single unified Process page. */
export function unifiedPages(d: ProposalData): boolean {
  return d.pageMode === 'unified' || (d.pageMode !== 'service' && allServices(d))
}

/** One Process page per service (Shaff Edits Process Pages by Service.pdf). */
export interface ProcessPage { header: string; intro: string; sub: string; items: Item[] }
export function defaultProcesses(): Record<ScopeKey, ProcessPage> {
  const pg = (header: string, intro: string, sub: string, list: Array<[string, string]>): ProcessPage => ({ header, intro, sub, items: items(list) })
  return {
    content: pg('Content creation proposal', 'Great content starts with a plan.', 'For content creation', [
      ['Brief', 'We learn your brand, audience and goals, so every idea starts with a clear target.'],
      ['Concept', 'Sharp hooks, scripts and designs. You see the plan before we shoot.'],
      ['Produce', 'Shoots, edits and designs, made in batches and all on brand.'],
      ['Approve', 'You review every piece and we fix feedback before anything goes out.'],
      ['Deliver', 'Final files handed over on schedule, ready to post.'],
    ]),
    smm: pg('Social media management proposal', 'Consistency, without the chaos.', 'For social media management', [
      ['Audit', "We review your pages, audience and competitors to find what's working."],
      ['Plan', 'A content calendar with themes and posting days, agreed upfront.'],
      ['Approve', 'You sign off on posts and captions before they are scheduled.'],
      ['Publish', 'Posts go out on time and we keep your pages active and replied to.'],
      ['Review', "Monthly results shared, and next month's plan sharpened."],
    ]),
    ads: pg('Meta ads proposal', 'Ads that reach the right people.', 'For Meta ads', [
      ['Goals', 'We agree the objective, budget and what success looks like.'],
      ['Audience', 'We pick who sees your ads, by interest, location and behaviour.'],
      ['Creative', 'Ad visuals and copy made to stop the scroll and drive action.'],
      ['Launch', 'Tracking set up and campaigns go live after your approval.'],
      ['Optimise', "We watch the numbers, cut what's weak and back what's working."],
    ]),
    seo: pg('SEO proposal', 'Steady work that compounds.', 'For SEO', [
      ['Audit', "We check your website's health, rankings and what is holding it back."],
      ['Research', 'We find the searches your customers actually make.'],
      ['Optimise', 'Pages, content and links improved to match those searches.'],
      ['Build', 'New content and technical fixes added every month.'],
      ['Track', 'Rankings and traffic tracked and reported in plain English.'],
    ]),
    gads: pg('Google ads proposal', 'Be there when they search.', 'For Google ads', [
      ['Research', 'We find the searches that show real intent to buy.'],
      ['Setup', 'Campaigns, ad copy and conversion tracking built the right way.'],
      ['Launch', 'Ads go live after your approval, with budgets under control.'],
      ['Optimise', 'Bids, keywords and ads adjusted as the data comes in.'],
      ['Report', "Clear updates on spend, results and what we'll do next."],
    ]),
    web: pg('Website design & development proposal', 'From idea to live website.', 'For website design & development', [
      ['Discover', 'We learn your goals, audience and what the site needs to do.'],
      ['Design', 'Page layouts and visuals shared for your feedback and approval.'],
      ['Develop', 'The approved design built to work on every screen.'],
      ['Test', 'Forms, links, speed and devices checked before launch.'],
      ['Launch', 'We take it live and walk you through how to manage it.'],
    ]),
    brand: pg('Branding proposal', 'An identity built with you.', 'For branding', [
      ['Discover', 'We study your business, audience and competitors.'],
      ['Concept', 'Early directions for logo, colour and style, shared with you.'],
      ['Refine', 'We develop the chosen direction based on your feedback.'],
      ['Finalise', 'Final logo, colours, fonts and brand voice locked in.'],
      ['Handover', 'All files and a brand guide delivered, ready to use.'],
    ]),
    combo: pg('Content creation & social media proposal', 'Made, posted and managed.', 'For content creation & social media', [
      ['Brief', 'We learn your brand, audience and goals before anything is made.'],
      ['Plan', 'Ideas and a content calendar for the month, agreed upfront.'],
      ['Create', 'Shoots, edits and designs produced in batches, on brand.'],
      ['Publish', 'Approved posts go out on schedule and we manage the replies.'],
      ['Review', "Results shared monthly, and next month's plan sharpened."],
    ]),
  }
}
/** The unified Scope page (Shaff Edits Unified Scope Page.pdf). */
export function defaultScopeAll(): ScopePage {
  return {
    header: 'Creative, branding & digital marketing proposal', lead: 'Everything you need, in one plan.',
    text: 'One team looking after the creative, the website and the marketing for your brand.',
    items: items([
      ['Strategy', 'A clear plan built around your goals, audience and brand, before any work begins.'],
      ['Creative', "Design, content and video made in your brand's voice and look."],
      ['Production', 'Shoots, edits, builds and launches handled end to end by our team.'],
      ['Marketing', 'Social, SEO and paid ads working together to reach the right people.'],
      ['Management', 'Planning, publishing and day-to-day care so nothing slips through.'],
      PERF,
    ]),
  }
}

/** The Scope pages this proposal shows: one per ticked service, with Content + Social Media sharing one page. */
export function scopeKeys(d: ProposalData): ScopeKey[] {
  const on = SERVICES.map(([k]) => k).filter((k) => d.show[k])
  const both = (on.includes('content') && on.includes('smm')) || on.includes('combo')
  const out: ScopeKey[] = []
  for (const k of on) {
    if (both && (k === 'content' || k === 'smm' || k === 'combo')) { if (!out.includes('combo')) out.push('combo') } else out.push(k)
  }
  return out
}

/** The agency's own logo, name and the three brand colours on the proposal. logo '' = the white Shaff Edits logo. */
export interface ProposalLook { logo: string; name: string; dark: string; lime: string; blue: string }
export const DEFAULT_LOOK: ProposalLook = { logo: '', name: 'Shaff Edits', dark: '#000000', lime: '#aeff00', blue: '#2641ff' }

export interface ProposalData {
  client: string
  /** Official code, SE-PRO-2027-001; '' on proposals made before codes, until the PDF is saved. */
  ref: string
  look: ProposalLook
  periodFrom: string
  periodTo: string
  coverTitle: string
  coverSub: string
  header: string
  helloTitle: string
  tagline: string
  planFor: string
  /** Client logos as small data URLs. */
  logos: string[]
  strategyTitle: string
  strategyIntro: string
  coreLabel: string
  coreWord: string
  coreText: string
  pillars: Item[]
  scopeTitle: string
  scopeLead: string
  scopeText: string
  /** Old single Scope page (before one page per service); kept so old proposals still open. */
  scope: Item[]
  scopes: Record<ScopeKey, ScopePage>
  /** Unified Scope page, shown instead of the per-service ones (see unifiedPages). */
  scopeAll: ScopePage
  /** Scope + Process: per service, unified, or automatic. */
  pageMode: PageMode
  /** Per-service Process pages; the unified Process page uses processIntro/processSub/processHeader/process. */
  processes: Record<ScopeKey, ProcessPage>
  processTitle: string
  processIntro: string
  processSub: string
  /** Top-right header on the Process page (it covers every service). */
  processHeader: string
  process: Item[]
  content: PlanBlock
  smm: PlanBlock
  /** Content Creation & Social Media Management as one service. */
  combo: PlanBlock
  ads: PlanBlock
  seo: PlanBlock
  gads: PlanBlock
  web: PlanBlock
  brand: BrandBlock
  custom: CustomPage[]
  investTitle: string
  investIntro: string
  investNote: string
  closeTitle1: string
  closeTitle2: string
  steps: string[]
  splitsLabel: string
  splits: Split[]
  closeNote: string
  email: string
  website: string
  show: Record<PageKey, boolean>
}

export interface Proposal { id: number; client: string; data: ProposalData; updated_at: string }

const items = (a: Array<[string, string]>): Item[] => a.map(([title, text]) => ({ title, text }))

/** The Shaff Edits monthly proposal, as in "Proposal Mr Uzayr.pdf". */
export function template(): ProposalData {
  return {
    client: '',
    ref: '',
    look: { ...DEFAULT_LOOK },
    periodFrom: '',
    periodTo: '',
    coverTitle: 'Monthly Proposal',
    coverSub: 'For content creation & Meta ads',
    header: 'Monthly content creation & ads proposal',
    helloTitle: 'Hello',
    tagline: '', // empty = follows the ticked services (autoTagline)
    planFor: 'This is our plan for :',
    logos: [],
    strategyTitle: '', // empty = follows the ticked services (autoStrategyTitle)
    strategyIntro: '', // empty = follows the ticked services (autoStrategyIntro)
    coreLabel: 'The core of every pillar',
    coreWord: '', // empty = follows the ticked services (autoCoreWord)
    coreText: '', // empty = follows the ticked services (autoCoreText)
    pillars: [], // empty = follows the ticked services (autoPillars)
    scopeTitle: 'Scope',
    scopeLead: 'Creatives for better results.',
    scopeText: 'Everything below, delivered every month. Strategy, production and proof in one plan.',
    scope: items([
      ['Reels', 'Scroll-stopping videos, scripted, shot and edited so you never have to think about it.'],
      ['Carousels', 'Deep-dive stories people actually swipe through, save and send.'],
      ['Static Posts', 'Clean, on-brand posts that make your grid look like it has its life together.'],
      ['Shoots', 'Batch production that turns one big day into a whole lot of content. On location or in studio, your call.'],
      ['Stories', 'The unfiltered side of your brand, one tap at a time.'],
      ['Performance Report', "What worked, what flopped and what we're doing next, in plain English."],
    ]),
    scopes: defaultScopes(),
    scopeAll: defaultScopeAll(),
    pageMode: 'auto',
    processes: defaultProcesses(),
    processTitle: 'Process',
    processIntro: 'Creativity needs structure. This is ours.',
    processSub: 'For every service we deliver',
    processHeader: 'Creative, branding & digital marketing proposal',
    process: defaultProcess(),
    content: {
      label: 'Content creation · for Instagram',
      heading: 'Content Creation',
      intro: 'Strategy, production and proof in one plan.',
      plans: [
        { name: 'Option 1', price: null, items: ['8 reels', '3 static posts', '2 carousels', '3 stories', '1 shoot day', 'Monthly report'], foot: '' },
        { name: 'Option 2', price: null, items: ['11 reels', '5 static posts', '4 carousels', '5 stories', '1 shoot day', 'Monthly report'], foot: '' },
        { name: 'Option 3', price: null, items: ['14 reels', '7 static posts', '6 carousels', '7 stories', '2 shoot days', 'Monthly report'], foot: '' },
      ],
      recommended: 1,
      selected: 1,
      notes: items([['Timeline', 'Monthly plan']]),
      billing: 'monthly',
    },
    smm: {
      label: 'Social media management · monthly',
      heading: 'Social Media Management',
      intro: 'We run your pages, so you never have to think about posting.',
      plans: [
        { name: 'Option 1', price: null, foot: '', items: [
          '1 platform: Instagram', '12 posts a month, scheduled', 'Captions & hashtags', 'Profile & highlights setup',
          'Replies to comments & DMs (Mon–Fri)', 'Monthly report'] },
        { name: 'Option 2', price: null, foot: '', items: [
          '2 platforms: Instagram + Facebook', '20 posts a month, scheduled', 'Captions, hashtags & trending audio',
          'Monthly content calendar', 'Stories 5 days a week', 'Replies to comments & DMs (Mon–Sat)',
          'Competitor & trend tracking', 'Monthly report + call'] },
        { name: 'Option 3', price: null, foot: '', items: [
          '3 platforms: Instagram, Facebook + LinkedIn or YouTube', '30 posts a month, scheduled', 'Full content calendar + strategy',
          'Daily stories', 'Replies to comments & DMs, 7 days a week', 'Influencer & collab outreach',
          'Competitor & trend tracking', 'Fortnightly report + strategy call'] },
      ],
      recommended: 1,
      selected: 1,
      notes: items([
        ['How it works', 'We post, caption, schedule and reply. The content itself is made under Content Creation.'],
        ['Timeline', 'Monthly plan'],
      ]),
      billing: 'monthly',
    },
    combo: {
      label: 'Content creation & social media · monthly',
      heading: 'Content Creation & Social Media Management',
      intro: 'We make your content and run your pages, all in one monthly plan.',
      plans: [
        { name: 'Option 1', price: null, foot: '', items: [
          '8 reels', '3 static posts', '2 carousels', '3 stories', '1 shoot day',
          '1 platform: Instagram', 'Captions, hashtags & scheduling', 'Replies to comments & DMs (Mon–Fri)', 'Monthly report'] },
        { name: 'Option 2', price: null, foot: '', items: [
          '11 reels', '5 static posts', '4 carousels', '5 stories', '1 shoot day',
          '2 platforms: Instagram + Facebook', 'Monthly content calendar', 'Replies to comments & DMs (Mon–Sat)', 'Monthly report + call'] },
        { name: 'Option 3', price: null, foot: '', items: [
          '14 reels', '7 static posts', '6 carousels', '7 stories', '2 shoot days',
          '3 platforms: Instagram, Facebook + LinkedIn or YouTube', 'Full content calendar + strategy', 'Replies to comments & DMs, 7 days a week', 'Fortnightly report + strategy call'] },
      ],
      recommended: 1,
      selected: 1,
      notes: items([['Timeline', 'Monthly plan']]),
      billing: 'monthly',
    },
    ads: {
      label: 'Meta ads · for Instagram',
      heading: 'Meta Ads',
      intro: 'Management fee and direct ad budget.',
      plans: [
        { name: 'Option 1', price: null, foot: 'Setup ₹2,500 (waived on 3 months)', items: [
          'Direct ad budget: ₹7k – ₹15k / month', '2 campaigns · 1 ad set each · 6 ads live', '3 ads per ad set',
          'Refresh 4 of your 6 ads every month, best 2 keep running', 'Ad copy & captions', 'Prospecting + retargeting',
          'Weekly optimisation', 'Monthly report'] },
        { name: 'Option 2', price: null, foot: 'Setup ₹3,500 (waived on 3 months)', items: [
          'Direct ad budget: ₹15k – ₹25k / month', '2 campaigns · 2 ad sets each · 12 ads live', '3 ads per ad set',
          'Refresh 8 of your 12 ads every month, best 4 keep running', 'Meta Pixel setup', 'Lookalike audiences',
          '1 A/B test a month', 'Twice-weekly optimisation', 'Monthly report + call'] },
        { name: 'Option 3', price: null, foot: 'Setup ₹5,000 (waived on 3 months)', items: [
          'Direct ad budget: ₹25k – ₹50k / month', '3 campaigns · 2 ad sets each · 18 ads live', '3 ads per ad set',
          'Refresh 10 of your 18 ads every month, best 8 keep running', 'Pixel + Conversions API', 'Full funnel + catalogue ads',
          '2 A/B tests a month', '3× weekly checks', 'Fortnightly report + strategy call'] },
      ],
      recommended: 1,
      selected: 1,
      notes: items([
        ['How it works', 'Campaign = the goal. Ad set = who sees it and the budget. Ads = the Reels, photos or carousels people see.'],
        ['Not included', 'Ad budget, paid directly to Meta'],
        ['Timeline', 'Monthly plan'],
      ]),
      billing: 'monthly',
    },
    seo: {
      label: 'SEO · for Google search',
      heading: 'SEO',
      intro: 'Get found by the people already searching for you.',
      plans: [
        { name: 'Option 1', price: null, foot: '', items: [
          'Up to 10 target keywords', 'Technical SEO audit + fixes', 'On-page SEO for 5 pages',
          'Google Business Profile setup & optimisation', '2 SEO blog articles a month', 'Monthly ranking report'] },
        { name: 'Option 2', price: null, foot: '', items: [
          'Up to 25 target keywords', 'Full technical audit + monthly health checks', 'On-page SEO for 15 pages',
          'Weekly Google Business Profile posts', '4 SEO blog articles a month', '5 quality backlinks a month',
          'Local listings & citations', 'Monthly report + call'] },
        { name: 'Option 3', price: null, foot: '', items: [
          'Up to 50 target keywords', 'Technical SEO + Core Web Vitals fixes', 'On-page SEO for every key page',
          'Competitor & content gap analysis', '8 SEO blog articles a month', '10 quality backlinks a month',
          'Schema markup + AI search visibility', 'Fortnightly report + strategy call'] },
      ],
      recommended: 1,
      selected: 1,
      notes: items([
        ['How it works', 'SEO builds over time: rankings grow over 3–6 months and keep bringing visitors without paying per click.'],
        ['Timeline', 'Monthly plan'],
      ]),
      billing: 'monthly',
    },
    gads: {
      label: 'Google ads · search & Performance Max',
      heading: 'Google Ads',
      intro: 'Management fee and direct ad budget.',
      plans: [
        { name: 'Option 1', price: null, foot: 'Setup ₹2,500 (waived on 3 months)', items: [
          'Direct ad budget: ₹10k – ₹20k / month', '1 Search campaign · up to 3 ad groups', 'Keyword research + negative keywords',
          'Ad copy & extensions', 'Conversion tracking setup', 'Weekly optimisation', 'Monthly report'] },
        { name: 'Option 2', price: null, foot: 'Setup ₹3,500 (waived on 3 months)', items: [
          'Direct ad budget: ₹20k – ₹50k / month', '2 campaigns: Search + Performance Max', 'Up to 6 ad groups',
          'Ad copy, extensions & image assets', 'Conversion tracking + GA4 setup', 'Remarketing audiences',
          '1 A/B test a month', 'Twice-weekly optimisation', 'Monthly report + call'] },
        { name: 'Option 3', price: null, foot: 'Setup ₹5,000 (waived on 3 months)', items: [
          'Direct ad budget: ₹50k – ₹1L / month', '3+ campaigns: Search, Performance Max, YouTube or Shopping',
          'Full keyword & competitor research', 'Landing page recommendations', 'Enhanced conversions + GA4',
          '2 A/B tests a month', '3× weekly checks', 'Fortnightly report + strategy call'] },
      ],
      recommended: 1,
      selected: 1,
      notes: items([
        ['How it works', 'Campaign = the goal. Ad group = a set of related keywords. Ads = the text, images or videos people see on Google.'],
        ['Not included', 'Ad budget, paid directly to Google'],
        ['Timeline', 'Monthly plan'],
      ]),
      billing: 'monthly',
    },
    web: {
      label: 'Website · design & development',
      heading: 'Website Design & Development',
      intro: 'Designed to convert, built to load fast.',
      plans: [
        { name: 'Built from scratch', price: null, foot: 'Timeline: 4–6 weeks', items: [
          'Custom design, no templates', 'Up to 8 pages', 'Hand-coded, fast-loading build', 'Mobile-first and responsive',
          'Contact forms + WhatsApp button', 'On-page SEO setup + Google Analytics', 'Domain, hosting & SSL setup',
          '2 rounds of revisions', '30 days of support after launch'] },
        { name: 'Shopify based', price: null, foot: 'Timeline: 3–5 weeks', items: [
          'Custom Shopify theme design', 'Up to 50 products uploaded', 'Payment gateway + shipping setup',
          'Mobile-first and responsive', 'Collections, filters & search', 'WhatsApp, reviews & essential apps',
          'On-page SEO setup + Google Analytics', 'Store training session', '30 days of support after launch'] },
      ],
      recommended: -1,
      selected: 0,
      notes: items([
        ['Not included', 'Domain, hosting and Shopify plan fees, paid directly to the provider'],
        ['Timeline', 'One-time project'],
      ]),
      billing: 'one-time',
    },
    brand: {
      label: 'Branding · one-time',
      heading: 'Branding',
      intro: 'Everything your brand needs to look the part.',
      items: ([
        ['Brand logo design', 'Primary logo, alternate versions and icon, with source files.', true],
        ['Brand identity', 'Colours, typography and a brand guide, so everything looks like you.', true],
        ['Packaging design', 'Boxes, pouches and wraps that stand out on the shelf.', false],
        ['Label design', 'Product labels that are clear and on brand.', false],
        ['Business card design', 'Print-ready business cards, front and back.', false],
        ['Letterhead design', 'Letterhead and document templates for everyday use.', false],
        ['Sticker design', 'Stickers for packaging, giveaways and events.', false],
        ['Nameboard design', 'Shop and office nameboards, ready for the printer.', false],
        ['Wallpaper design', 'Wall graphics and wallpapers for your space.', false],
        ['Thank you card design', 'Cards that go in the box and get remembered.', false],
        ['Invitation design', 'Invitations for launches, events and occasions.', false],
        ['Other designs', 'Anything else your brand needs, quoted on request.', false],
        ['Other printable designs', 'Flyers, brochures, menus and more, print-ready.', false],
      ] as Array<[string, string, boolean]>).map(([name, text, on]) => ({ name, text, price: null, on })),
      notes: items([
        ['How it works', 'Pick what you need. Every design comes with 2 rounds of revisions and print-ready files.'],
        ['Timeline', 'One-time project'],
      ]),
    },
    custom: [],
    investTitle: 'Investment',
    investIntro: 'Your selected plan at a glance.',
    investNote: 'Ad budgets are not included. They are paid directly to the ad platform.',
    closeTitle1: 'Let’s',
    closeTitle2: 'make it.',
    steps: ['Package approval', 'Kick-off call', 'Production begins'],
    splitsLabel: 'Monthly services',
    splits: [
      { pct: '50%', title: 'Advance', text: "Due on sign-off, to confirm the booking and start the month's work." },
      { pct: '25%', title: 'Partial', text: 'Due in the middle of the month, once the work is live.' },
      { pct: '25%', title: 'Balance', text: 'Due on the last day of the month, once the content is delivered.' },
    ],
    closeNote: 'Percentages apply to the respective package fee. Ad budgets are paid separately, directly to the platform.',
    email: 'hi@shaffedits.com',
    website: 'www.shaffedits.com',
    show: {
      cover: true, hello: true, strategy: true, scope: true, process: true,
      content: true, smm: false, combo: false, ads: true, seo: false, gads: false, web: false, brand: false,
      investment: true, close: true,
    },
  }
}

/** Proposals saved while Content and Social Media were one service get the separate Content title back. */
function fixContent(b: PlanBlock): PlanBlock {
  return b.heading === 'Content Creation & Social Media Management'
    ? { ...b, heading: 'Content Creation', label: b.label.replace('Content creation & social media', 'Content creation') }
    : b
}

/** The Process page, as in "Shaff Edits Process Page.pdf". */
export function defaultProcess(): Item[] {
  return items([
    ['Discover', 'We learn your business, your audience and your goals, so every decision has a clear purpose.'],
    ['Plan', 'We map out the approach, priorities and timeline. You see it before work begins.'],
    ['Create', 'We design, write and build what was planned, keeping it all on brand.'],
    ['Launch', 'After your approval, we take the work live and make sure everything runs properly.'],
    ['Refine', "We review results and feedback, improve what needs it and share what's next."],
  ])
}
/** The old Process steps (Brief, Concept, Production…): proposals still on them get the new page. */
const OLD_PROCESS_FIRST = 'Brief'
const OLD_PROCESS_SUB = 'For content creation & Meta ads'

/** Saved scope pages, filled in from the PDF defaults (Shaff Edits Scope Pages.pdf).
 *  Text left over from the old single Scope page ("Creatives for better results.") is replaced by the PDF wording. */
const OLD_LEAD = 'Creatives for better results.'
function scopesFrom(d: Partial<ProposalData>, t: ProposalData): Record<ScopeKey, ScopePage> {
  const out = { ...t.scopes }
  if (d.scopes) for (const k of Object.keys(out) as ScopeKey[]) {
    const saved = d.scopes[k]
    if (saved && saved.lead !== OLD_LEAD) out[k] = { ...out[k], ...saved }
  }
  return out
}

/** Fill in anything an older saved proposal is missing. */
export function withDefaults(d: Partial<ProposalData>): ProposalData {
  const t = template()
  return {
    ...t, ...d,
    look: { ...t.look, ...d.look },
    content: fixContent({ ...t.content, ...d.content }), smm: { ...t.smm, ...d.smm }, combo: { ...t.combo, ...d.combo }, ads: { ...t.ads, ...d.ads }, seo: { ...t.seo, ...d.seo },
    gads: { ...t.gads, ...d.gads }, web: { ...t.web, ...d.web }, brand: { ...t.brand, ...d.brand },
    custom: Array.isArray(d.custom) ? d.custom : [],
    show: { ...t.show, ...d.show },
    scopes: scopesFrom(d, t),
    scopeAll: { ...t.scopeAll, ...d.scopeAll },
    processes: Object.fromEntries((Object.keys(t.processes) as ScopeKey[]).map((k) => [k, { ...t.processes[k], ...d.processes?.[k] }])) as Record<ScopeKey, ProcessPage>,
    ...(d.process?.[0]?.title === OLD_PROCESS_FIRST ? { process: t.process } : {}),
    ...(d.processSub === OLD_PROCESS_SUB ? { processSub: t.processSub } : {}),
  }
}

/** ₹1,25,000 (Indian grouping); a missing price shows as a dash, like the template. */
export function money(n: number | null): string {
  return n === null || !Number.isFinite(n) ? '—' : n.toLocaleString('en-IN', { maximumFractionDigits: 0 })
}

/** "Dec 01/2026", as on the cover. */
export function periodDate(s: string): string {
  if (!s) return ''
  const d = new Date(s + 'T00:00:00')
  return d.toLocaleDateString('en-US', { month: 'short' }) + ' ' + String(d.getDate()).padStart(2, '0') + '/' + d.getFullYear()
}

/** Shrink an uploaded logo so proposals stay small enough to save. */
export function logoFromFile(f: File, max = 700): Promise<string> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(f)
    const img = new Image()
    img.onload = () => {
      const k = Math.min(1, max / Math.max(img.width, img.height))
      const c = document.createElement('canvas')
      c.width = Math.round(img.width * k); c.height = Math.round(img.height * k)
      c.getContext('2d')!.drawImage(img, 0, 0, c.width, c.height)
      URL.revokeObjectURL(url)
      resolve(c.toDataURL(f.type === 'image/jpeg' ? 'image/jpeg' : 'image/png', 0.9))
    }
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('Not an image')) }
    img.src = url
  })
}

// ---- saving ----
const KEY = 'shaff-proposals-v1'
let mode: 'db' | 'local' = 'db'
export const storageMode = () => mode

function readLocal(): Proposal[] {
  try { const a = JSON.parse(localStorage.getItem(KEY) || '[]'); return Array.isArray(a) ? a : [] } catch { return [] }
}
function writeLocal(list: Proposal[]) { localStorage.setItem(KEY, JSON.stringify(list)) }
const missingTable = (e: unknown) => {
  const x = e as { code?: string; message?: string } | null
  return !!x && (x.code === '42P01' || x.code === 'PGRST205' || /relation .* does not exist|could not find the table/i.test(x.message || ''))
}
const FIELDS = 'id, client, data, updated_at'

export async function listProposals(): Promise<Proposal[]> {
  const r = await sb.from('proposals').select(FIELDS).order('updated_at', { ascending: false })
  if (r.error) {
    if (!missingTable(r.error)) throw r.error
    mode = 'local'
    return readLocal().map((p) => ({ ...p, data: withDefaults(p.data) })).sort((a, b) => (a.updated_at < b.updated_at ? 1 : -1))
  }
  mode = 'db'
  return ((r.data as Proposal[]) || []).map((p) => ({ ...p, data: withDefaults(p.data) }))
}

export async function createProposal(data: ProposalData): Promise<Proposal> {
  if (mode === 'local') {
    const p: Proposal = { id: Date.now(), client: data.client, data, updated_at: new Date().toISOString() }
    writeLocal([p, ...readLocal()])
    return p
  }
  const r = await sb.from('proposals').insert({ client: data.client, data }).select(FIELDS).single()
  if (r.error) throw r.error
  return r.data as Proposal
}

export async function saveProposal(id: number, data: ProposalData): Promise<string> {
  const at = new Date().toISOString()
  if (mode === 'local') {
    writeLocal(readLocal().map((p) => (p.id === id ? { ...p, client: data.client, data, updated_at: at } : p)))
    return at
  }
  const r = await sb.from('proposals').update({ client: data.client, data }).eq('id', id).select('updated_at')
  if (r.error) throw r.error
  if (!r.data || !r.data.length) throw new Error('Not allowed')
  return (r.data[0] as { updated_at: string }).updated_at || at
}

export async function deleteProposal(id: number) {
  if (mode === 'local') { writeLocal(readLocal().filter((p) => p.id !== id)); return }
  const r = await sb.from('proposals').delete().eq('id', id)
  if (r.error) throw r.error
}
