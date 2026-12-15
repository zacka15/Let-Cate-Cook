import type { Prospect, Restaurant } from './store'
import type { BuyerDecision } from './places'
import { planTerritory, type Recommendation } from './strategy'
import { verificationState } from './contactPolicy'
import { fitScore } from './buyers'

export const kinds = {
  note: 'Note', approved: 'Draft approved', outbound: 'Contact made', reply: 'Reply received',
  scheduled: 'Tasting scheduled', drop: 'Tasting delivered', order: 'Paid order',
  hold: 'Pause outreach', resume: 'Resume review', closed: 'Close for this restaurant', opt_out: 'Do not contact',
}
export type Kind = keyof typeof kinds
export type Entry = {
  kind: Kind; happened_on: string; next_on?: string | null; note?: string
  contact_name?: string | null; recipient?: string | null; amount_cents?: number | null
  order_ref?: string | null; sample_id?: string | null; source_key?: string | null
}
export type Activity = Entry & { id: string; prospect_id: string; seq: number }
export type Task = {
  restaurant: Restaurant; prospect: Prospect; history: Activity[]; decision?: BuyerDecision
  label: string; detail: string; due?: string; lane: 'due' | 'later' | 'acquire' | 'retain' | 'review' | 'paused'
  draft: 'request' | 'thanks' | 'follow' | 'invite' | 'partner' | null
  fit: number; recommendation?: Recommendation
}
export const today = () => new Intl.DateTimeFormat('sv-SE', { timeZone: 'America/Chicago' }).format(new Date())
export function plus(date: string, days: number) {
  const d = new Date(date + 'T12:00:00Z')
  d.setUTCDate(d.getUTCDate() + days)
  return d.toISOString().slice(0, 10)
}
export function cents(raw: string) {
  if (!raw.trim()) return null
  if (!/^\d+(?:\.\d{1,2})?$/.test(raw) || Number(raw) > 21474836.47) throw new Error('Enter dollars with up to two decimal places.')
  return Math.round(Number(raw) * 100)
}

export function eligibleRecipients(p: Prospect) {
  const r = p.research
  if (!r) return []
  // A deliverable guessed address does not identify the person who buys catering.
  const published = r.emails.filter(x => x.onDomain).map(x => x.email)
  return [...new Set(published.filter((x): x is string => !!x && verificationState(r.verified?.[x]) === 'safe'))]
}
export function sequence(items: Activity[]) {
  return items.reduce((n, a) => Math.max(n, a.seq), 0)
}
export function paused(history: Activity[], day: string) {
  const state = history.find(a => a.kind === 'hold' || a.kind === 'resume' || a.kind === 'closed')
  return state?.kind === 'hold' && (!state.next_on || state.next_on > day)
}

export function validateEntry(p: Prospect, history: Activity[], entry: Entry, day = today()) {
  const { kind, happened_on, amount_cents, next_on } = entry
  const valid = (d: string) => /^\d{4}-\d\d-\d\d$/.test(d) && Number.isFinite(Date.parse(d)) && plus(d, 0) === d
  if (!valid(happened_on) || happened_on > day) throw new Error('Use the date the activity actually happened.')
  if (next_on && (!valid(next_on) || next_on < happened_on)) throw new Error('Choose a next date on or after this activity.')
  if (kind === 'scheduled' && !next_on) throw new Error('Choose a tasting date.')
  if (['approved','outbound','scheduled','drop','resume'].includes(kind) &&
      (p.status === 'not_a_fit' || (paused(history, day) && kind !== 'resume'))) throw new Error('Outreach is stopped.')
  if (kind === 'approved' && (!entry.recipient || !eligibleRecipients(p).includes(entry.recipient))) throw new Error('Verify a published address first.')
  if ((kind === 'approved' || kind === 'note') && !entry.note?.trim()) throw new Error('Enter the text to save.')
  if (amount_cents != null && (!Number.isInteger(amount_cents) || amount_cents < 0 || amount_cents > 2147483647 ||
      !['order','drop'].includes(kind))) throw new Error('Invalid amount.')
  if (kind === 'order' && (!entry.order_ref?.trim() || !amount_cents)) throw new Error('Add a unique paid order ID and food sales above zero.')
  if (kind === 'order' && !entry.contact_name?.trim()) throw new Error('Enter the paying organizer or company. The tasting host can be different.')
  if (entry.sample_id && (kind !== 'order' || !history.some(a => a.prospect_id === p.id && a.id === entry.sample_id &&
      a.kind === 'drop' && a.happened_on <= happened_on))) throw new Error('Choose a completed tasting on or before the order date for this prospect.')
}

export function outcomes(items: Activity[]) {
  const drops = new Map(items.filter(a => a.kind === 'drop').map(a => [a.id, a]))
  const converted = new Set<string>(), paid = new Set<string>()
  let sales = 0, credited = 0, cost = 0, missing = 0
  for (const a of drops.values()) {
    if (a.amount_cents == null) missing++
    else cost += a.amount_cents
  }
  for (const a of items) {
    if (a.kind !== 'order' || !a.order_ref || !a.amount_cents) continue
    const key = a.order_ref.trim().toLowerCase()
    if (paid.has(key)) continue
    paid.add(key)
    sales += a.amount_cents
    const sample = a.sample_id && drops.get(a.sample_id)
    if (sample && sample.prospect_id === a.prospect_id && sample.happened_on <= a.happened_on) {
      converted.add(sample.id)
      credited += a.amount_cents
    }
  }
  return { drops: drops.size, converted: converted.size, rate: drops.size ? converted.size / drops.size : null,
    sales, credited, paid: paid.size, cost, missing }
}

// The most recent event by occurrence controls the next step, with save order
// breaking same-day ties. A backfilled order never erases a more recent reply.
function action(p: Prospect, history: Activity[], rec: Recommendation | undefined, decision: BuyerDecision | undefined, day: string): Pick<Task,'label'|'detail'|'lane'|'due'|'draft'> {
  const task = (lane: Task['lane'], label: string, detail: string, draft: Task['draft'] = null, due?: string) =>
    ({ lane: due && due > day ? 'later' as const : lane, label, detail, draft: due && due > day ? null : draft, due })
  if (decision?.route === 'blocked' || history.some(a => a.kind === 'opt_out')) return task('paused','Do not contact','Opt-out recorded. No outreach.')
  if (p.status === 'not_a_fit') return task('paused','Closed','Outreach stopped for this location.')
  if (paused(history, day)) return task('paused','Waiting for buyer',history.find(a => a.kind === 'hold')?.note || 'Wait for permission to resume.')
  if (!rec) return task('review','Check buyers first','Customer history is unavailable. Refresh before outreach.')
  if (decision?.route === 'network') return task('review','Cate team review',rec.move)
  if (rec.kind === 'hold' && (p.status !== 'won' || decision?.route === 'reserved' || decision?.route === 'review')) return task('review','Review relationship',rec.move)
  const ordered = history.filter(a => a.kind !== 'note' && a.kind !== 'hold' && a.kind !== 'resume')
    .sort((a,b) => b.happened_on.localeCompare(a.happened_on) || b.seq - a.seq)
  const latest = ordered[0]
  const pause = history.find(a => a.kind === 'hold' || a.kind === 'resume')
  if (pause && (!latest || pause.seq > latest.seq)) return task('due','Revisit conversation','Review the hold and latest reply before contacting the buyer.',null,pause.next_on || day)
  if (latest?.kind === 'reply') return task('due','Read buyer reply',latest.note || 'Check their request and respond personally.',null,latest.next_on || latest.happened_on)
  if (latest?.kind === 'scheduled') return task('due','Confirm tasting','Check with the kitchen and host. Log delivery only after it happens.',null,latest.next_on || latest.happened_on)
  const lastOrder = ordered.find(a => a.kind === 'order')
  if (p.status === 'won' || lastOrder || decision?.route === 'reorder') {
    if (latest?.kind === 'outbound') return task('due','Review reorder conversation','Check for a reply before following up.',null,latest.next_on || plus(latest.happened_on,3))
    const stage = lastOrder ? null : decision?.history
    const label = stage === 'lapsed' ? 'Reactivation review' : stage === 'once' ? 'Second order review' : stage === 'repeat' ? 'Repeat buyer review' : 'Reorder review'
    const detail = stage === 'lapsed' ? 'Toast account marked churned. Check why orders stopped and whether the organizer has changed.'
      : stage === 'once' ? 'One imported order. Check the occasion and whether another gathering is planned.'
      : stage === 'repeat' ? 'Multiple imported orders. Review cadence and preferences with the relationship owner.'
      : 'Confirm the organizer, cadence and permission with the owner. No cold pitch.'
    return task(lastOrder?.next_on ? 'due' : 'retain', label, detail, null, lastOrder?.next_on || undefined)
  }
  if (latest?.kind === 'approved') {
    if (!latest.recipient || !eligibleRecipients(p).includes(latest.recipient)) return task('review','Recheck recipient','This approved address is no longer published and verified. Pause outreach.')
    return task('due','Approved for manual send','Check the recipient and any new replies. Log contact after sending.',null,latest.happened_on)
  }
  if (latest?.kind === 'drop') return task('due','Thank the host','Ask about feedback and the next event. Record an order only after payment.', 'thanks',latest.next_on || plus(latest.happened_on,1))
  if (latest?.kind === 'outbound') {
    const consecutive = ordered.filter(a => a.kind === 'outbound' || a.kind === 'reply' || a.kind === 'drop')
    const repeat = consecutive[1]?.kind === 'outbound'
    return task('due',repeat ? 'Review unanswered outreach' : 'Check for a reply',
      repeat ? 'Decide whether to pause this relationship.' : 'Check the mailbox before drafting one follow-up.',repeat ? null : 'follow',latest.next_on || plus(latest.happened_on,3))
  }
  if (rec.kind === 'progress') return task('review','Reconcile prior contact','Record the previous touch before starting a new message.')
  if (rec.kind === 'review') return task('review','Check fit',rec.move)
  return task('acquire',rec.kind === 'sample' ? 'Tasting candidate' : rec.kind === 'partner' ? 'Partner introduction' : 'Find the organizer',
    rec.move,rec.kind === 'sample' ? 'invite' : rec.kind === 'partner' ? 'partner' : 'request')
}

export function tasks(r: Restaurant, prospects: Prospect[], items: Activity[], matches: Map<string,BuyerDecision> | null,
    preview: boolean, day = today()): Task[] {
  const next = planTerritory(r,prospects,matches ? p => matches.get(p.id) || null : null).next
  const grouped = new Map<string, Activity[]>()
  for (const item of items) {
    if (!grouped.has(item.prospect_id)) grouped.set(item.prospect_id, [])
    grouped.get(item.prospect_id)!.push(item)
  }
  return prospects.map(prospect => {
    const history = (grouped.get(prospect.id) || []).sort((a,b) => b.seq - a.seq)
    const decision = matches?.get(prospect.id)
    const recommendation = decision || (preview && prospect.google_place_id.startsWith('SAMPLE_')) ? next.get(prospect.id) : undefined
    return { restaurant: r, prospect, history, decision, recommendation, fit: fitScore(r,prospect).score,
      ...action(prospect,history,recommendation,decision,day) }
  })
}
export function byPriority(a: Task,b: Task) {
  const lanes = ['due','retain','acquire','later','review','paused']
  return lanes.indexOf(a.lane) - lanes.indexOf(b.lane) || (a.due || '9999').localeCompare(b.due || '9999') ||
    b.fit - a.fit || a.prospect.distance_miles - b.prospect.distance_miles || a.prospect.id.localeCompare(b.prospect.id)
}

export function draftFor(t: Task, recipient: string) {
  if (!t.draft || !eligibleRecipients(t.prospect).includes(recipient)) return ''
  const person = t.prospect.research?.people.find(p => p.email === recipient)
  const greeting = person ? 'Hi ' + person.name.split(' ')[0] + ',' : 'Hello,'
  const kitchen = t.restaurant.name, host = t.prospect.name
  const copy = {
    request: 'I’m reaching out on behalf of ' + kitchen + '. Who coordinates team meals at ' + host + '? I’d be happy to share the catering menu.',
    invite: 'I work with ' + kitchen + '. Does ' + host + ' have a team meal coming up? I’d love to learn what you need and see whether a small tasting would help.',
    partner: 'I work with ' + kitchen + '. How does ' + host + ' select catering partners for upcoming events? Could you point me to the person who manages that list?',
    thanks: 'Thank you for trying ' + kitchen + ' with the team at ' + host + '. What worked well, and what would you change for the next gathering?',
    follow: 'Following up on my note about catering from ' + kitchen + '. Is there someone at ' + host + ' I should coordinate with for your next event?',
  }
  return greeting + '\n\n' + copy[t.draft] + '\n\nThank you,\nThe ' + kitchen + ' catering team'
}
