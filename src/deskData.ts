import { store, type Restaurant, type Research, type Prospect } from './store'
import { sampleRouting } from './demo'
import { checkInbox, checkPortfolio, researchProspect, verifyEmail } from './places'
import { mergeResearch, verificationState } from './contactPolicy'
import { byPriority, eligibleRecipients, plus, tasks, today, type Entry, type Task } from './sales'

export async function loadDesk(restaurants: Restaurant[], day: string, signal: AbortSignal,
  source: Pick<typeof store, 'mode' | 'activities' | 'prospects'> = store, lookup = checkPortfolio) {
  const preview = source.mode === 'preview'
  if (!restaurants.length) return {rows:[] as Task[],warnings:[] as string[]}
  const [history,prospects] = await Promise.all([source.activities(),source.prospects()])
  const rows: Task[] = [], warnings: string[] = []
  if (signal.aborted || !prospects.length) return {rows,warnings}
  // Build the account index once per refresh even when many kitchens share a market.
  let matches = null
  try { matches = preview ? sampleRouting(restaurants,prospects) : await lookup(null,prospects) }
  catch { warnings.push('the portfolio') }
  if (signal.aborted) return {rows,warnings}
  const byKitchen = new Map(restaurants.map(r => [r.id, [] as Prospect[]]))
  const kitchenOf = new Map(prospects.map(p => [p.id,p.restaurant_id]))
  const events = new Map(restaurants.map(r => [r.id, [] as typeof history]))
  for (const p of prospects) {
    const set = byKitchen.get(p.restaurant_id)
    if (!set) throw new Error('Restaurants changed. Reload the workspace.')
    set.push(p)
  }
  for (const a of history) {
    const set = events.get(kitchenOf.get(a.prospect_id) || '')
    if (!set) throw new Error('Relationship history changed. Refresh the desk.')
    set.push(a)
  }
  for (const r of restaurants) rows.push(...tasks(r,byKitchen.get(r.id)!,events.get(r.id)!,matches,preview,day))
  return { rows: rows.sort(byPriority), warnings }
}

// A reply may have arrived while the operator edited the draft. An earlier
// inbox snapshot or a partial response cannot clear this review.
export async function checkBeforeApproval(t: Task, inbox = checkInbox) {
  const result = await inbox(t.restaurant.id,t.prospect.id)
  const recipients = eligibleRecipients(t.prospect)
  if (!recipients.length || result?.partial !== false || result.checked !== recipients.length || !Array.isArray(result.matches)) {
    throw new Error('Inbox check incomplete. Review the linked mailbox and refresh before approving.')
  }
  const logged = new Set(t.history.filter(a => a.kind === 'reply' && a.source_key).map(a => a.source_key))
  if (result.matches.some(m => !m?.key || !logged.has(m.key))) {
    throw new Error('A possible reply needs review. Check the Cate inbox before approving this draft.')
  }
}

// Re-read after the operator has edited the draft. The activity RPC independently
// checks the prospect's status, event sequence, opt-out and saved verification.
export async function saveActivity(t: Task, entry: Entry) {
  if (['approved','outbound','scheduled'].includes(entry.kind)) {
    const priorTouch = t.recommendation?.kind === 'progress' && entry.kind === 'outbound'
    if (t.lane === 'paused' || (t.lane === 'review' && !priorTouch)) throw new Error('Resolve this account before continuing.')
    if (entry.kind === 'approved' && (!t.draft || !entry.recipient || !eligibleRecipients(t.prospect).includes(entry.recipient))) {
      throw new Error('Review the conversation and verify the published recipient first.')
    }
    if (store.mode === 'team') {
      if (entry.kind === 'approved') await checkBeforeApproval(t)
      const current = await checkPortfolio(t.restaurant.id,[t.prospect])
      const row = current.get(t.prospect.id)
      if (row?.route !== 'new' || t.decision?.route !== 'new') throw new Error('Relationship changed or needs owner review. Refresh the desk.')
    }
  }
  await store.recordActivity(t.prospect,t.history,entry)
}

export function candidateAddress(r: Research) {
  const signals = r.assessment
  if (signals?.site_mismatch || signals?.located_elsewhere?.length || signals?.buys_food === 'against') return
  const published = r.emails.filter(e => e.onDomain).map(e => e.email)
  const booker = signals?.booker?.email
  const ordered = [booker, ...r.people.map(p => p.email), ...published]
  return ordered.find((e): e is string => !!e && published.includes(e) &&
    ['unchecked','retry'].includes(verificationState(r.verified?.[e])))
}

export function canResearch(t: Task) {
  return t.lane === 'acquire' && t.decision?.route === 'new' && !eligibleRecipients(t.prospect).length &&
    (!t.prospect.research || !!candidateAddress(t.prospect.research))
}

type Services = {
  lookup: typeof researchProspect; verify: typeof verifyEmail; check: typeof checkPortfolio
  save: typeof store.updateProspect
}
const live: Services = {lookup:researchProspect,verify:verifyEmail,check:checkPortfolio,save:store.updateProspect}

// One per location, one verification attempt at most, no sending. A failure
// stops the run after preserving any research already paid for.
export async function researchBatch(rows: Task[], signal: AbortSignal, report: (message: string) => void, services = live) {
  if (services === live && store.mode !== 'team') throw new Error('Team access required.')
  const visited = new Set<string>()
  const candidates = rows.filter(t => {
    const key = t.prospect.google_place_id
    if (!canResearch(t) || visited.has(key)) return false
    visited.add(key)
    return true
  })
  let checked = 0, verified = 0
  for (let i = 0; i < candidates.length && !signal.aborted; i += 10) {
    const group = candidates.slice(i,i + 10)
    const kitchen = group.every(t => t.restaurant.id === group[0].restaurant.id) ? group[0].restaurant.id : null
    const prior = await services.check(kitchen,group.map(t => t.prospect))
    const pending: {p:Prospect; r:Research; status:string; email:string}[] = []
    for (const {prospect:p} of group) {
      if (signal.aborted || prior.get(p.id)?.route !== 'new') continue
      report('Researching ' + p.name)
      let r = p.research
      let status = p.status
      if (!r) {
        r = mergeResearch(await services.lookup(p.google_place_id))
        const next = p.status === 'new' ? 'researching' : p.status
        await services.save(p.id,{research:r,status:next},status)
        status = next
      }
      checked++
      const email = candidateAddress(r)
      if (email) pending.push({p,r,status,email})
    }
    // A new domain may reveal a prior relationship. Recheck the saved
    // websites together before spending a verification credit on anyone.
    if (signal.aborted || !pending.length) continue
    const current = await services.check(kitchen,pending.map(x => x.p))
    for (const {p,r,status,email} of pending) {
      if (signal.aborted || current.get(p.id)?.route !== 'new') continue
      report('Verifying a published address for ' + p.name)
      const result = await services.verify(email)
      if (result.email.toLowerCase() !== email.toLowerCase()) throw new Error('Verification returned a different mailbox.')
      const isSafe = verificationState(result) === 'safe'
      const research = { ...r, verified: { ...r.verified, [email]: { status: result.status, safe: result.safe, score: result.score } } }
      await services.save(p.id,{ research, status: isSafe ? 'contact_found' : status },status)
      if (isSafe) verified++
    }
  }
  return {checked,verified}
}

// Fictional preview data only. Reopening a sample never overwrites user work.
export async function seedDesk(id: string) {
  if (store.mode !== 'preview') return
  const prospects = await store.prospects(id)
  const history = await store.activities()
  if (history.some(a => prospects.some(p => p.id === a.prospect_id))) return
  const day = today()
  const offset = (n: number) => plus(day,n)
  const pid = (n: number) => prospects.find(p => p.google_place_id === 'SAMPLE_p' + n)!
  const host = pid(2)
  if (!host || host.status !== 'new') return
  const email = 'robin@example.org'
  const research: Research = {website:'https://example.org',phone:'',domain:'example.org',pages:[],phones:[],pattern:null,note:'Fictional example',
    emails:[{email,source:'https://example.org',role:false,onDomain:true}],
    people:[{name:'Robin Lee',title:'Office manager',email,source:'https://example.org',guesses:[]}],
    verified:{[email]:{status:'safe',safe:true}}}
  await store.updateProspect(host.id,{research},host.status)
  const log = async (p: Prospect, entry: Entry) => {
    if (p.status === 'new') await store.recordActivity(p,[],entry)
  }
  await log(host,{kind:'drop',happened_on:offset(-2),contact_name:'Robin Lee',amount_cents:2760,note:'Lunch for the scheduling team.'})
  await log(pid(3),{kind:'reply',happened_on:day,note:'Can you accommodate a team lunch for 30 next Thursday?'})
  await log(pid(5),{kind:'hold',happened_on:offset(-1),note:'Buyer will get back to us after the budget meeting.'})
  await log(pid(7),{kind:'scheduled',happened_on:day,next_on:offset(2),note:'Confirm front desk delivery.'})
  const partner = pid(9)
  if (partner.status !== 'new') return
  await log(partner,{kind:'drop',happened_on:offset(-12),contact_name:'Events desk'})
  const previous = (await store.activities()).filter(a => a.prospect_id === partner.id)
  await store.recordActivity({...partner,status:'contacted'},previous,{kind:'order',happened_on:offset(-5),
    order_ref:'DEMO-104',amount_cents:54000,contact_name:'Park tenant association',sample_id:previous[0].id})
}
