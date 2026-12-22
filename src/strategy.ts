import type { Prospect, Restaurant } from './store'
import { BUYERS, fitScore } from './buyers'

// Restaurant-level playbook from Zack's model (Martin's Bar-B-Que): samples are the
// restaurant's investment, aimed at buyers who can reorder. Ranked by fit, then distance,
// with a mix of buyer types so one kind of organization doesn't fill every list.
export type Play = { key: string; title: string; why: string; prospects: Array<Prospect & { fit: number }> }
type Ranked = Prospect & { fit: number }
const open = (p: Prospect) => !['won','not_a_fit','opted_out','do_not_contact','blocked'].includes(p.status)
// Community institutions: one good department leads to many orders and a preferred-vendor spot.
const COMMUNITY = ['hospital', 'university', 'school']
// Office types that reordered most in pilot order history (title, law, accounting,
// finance, health administration and technology, design firms). Small offices of these
// types still order recurring team lunches, so they don't need a reported headcount.
export const REPEAT_OFFICE = ['title_closing', 'law_firm', 'accounting_firm', 'finance', 'health_admin', 'software', 'architecture', 'corporate_office']
// Listings that rarely buy catered meals for adults, even when the buyer type fits.
export const NOT_A_DROP = /\b(pre-?school|pre-?k|day ?care|child ?care|early (learning|childhood)|montessori|kindercare|primrose|goddard|gardner school|learning center|elementary|nursery)\b/i
// Residential care facilities are often listed as health administration or hospitals; staff meals exist but headcount on shift is small.
const CARE_FACILITY = /\b(nursing|skilled care|assisted living|senior living|memory care|healthcare center|health care center|rehab(ilitation)? center|post-acute)\b/i
const SMALL_HOSPITAL = /\b(select specialty|kindred|long[- ]term acute|ltach?|nursing (home|center)|skilled nursing|hospice|behavioral health hospital)\b/i
// Sample drop lanes. Each lane keeps its own spots so one kind of buyer never fills the list.
export type Lane = 'office' | 'institution' | 'other'
export const LANE_LABEL: Record<Lane, string> = { office: 'Recurring office lunch', institution: 'Institution · one department can lead to more', other: 'Strong overall fit' }
export const laneOf = (type: string): Lane => COMMUNITY.includes(type) ? 'institution' : REPEAT_OFFICE.includes(type) ? 'office' : 'other'
const lunches = (r: Restaurant) => r.service_types.some(s => s === 'drop_off' || s === 'boxed')
const isLarge = (p: Prospect) => BUYERS[p.buyer_type || '']?.size === 'large'
// "Vanderbilt University Medical Center East" and "Vanderbilt University" are one relationship.
const family = (name: string) => name.toLowerCase().replace(/[^a-z0-9 ]/g, '').split(' ').filter(w => w && !['the', 'of', 'at'].includes(w)).slice(0, 2).join(' ')

function pick<T extends Ranked>(list: T[], n: number, perType: number, used: Set<string>, families: Set<string>, oneFamily: boolean): T[] {
  const out: T[] = [], byType = new Map<string, number>()
  for (const p of list) {
    if (out.length >= n) break
    const t = p.buyer_type || '', f = family(p.name)
    if (used.has(p.id) || (byType.get(t) ?? 0) >= perType || (oneFamily && families.has(f))) continue
    out.push(p); used.add(p.id); families.add(f); byType.set(t, (byType.get(t) ?? 0) + 1)
  }
  return out
}

// One set of rules for the shortlist, order and explanation. The weights are
// prioritization heuristics, not conversion rates. Normalize 139 possible points.
export function samplePriority(r: Restaurant, p: Ranked) {
  const type = p.buyer_type || ''
  const buyer = BUYERS[type], a = p.research?.assessment
  const limit = r.service_types.includes('full_service') ? 20 : 10
  const skip = (reason: string) => ({ eligible:false, points:0, score:0, reason, math:'', named:false, lane: laneOf(type) })
  if (!open(p) || !buyer) return skip('Check the buyer type and current opportunity status.')
  if (a?.site_mismatch || a?.located_elsewhere?.length) return skip('Confirm the website belongs to this location first.')
  if (a?.buys_food === 'against') return skip('Check the outside-food policy and business status first.')
  if (['hotel','event_venue','wedding_venue'].includes(type)) return skip('Ask about referral and vendor requirements before proposing a tasting.')
  if (r.cate_offer === 'group_dining' || !r.service_types.some(s=>buyer.serviceFit.includes(s))) return skip('Confirm a compatible catering service before proposing samples.')
  if (p.distance_miles > limit) return skip('Outside the '+limit+' mile sample range for this service.')
  const size = a?.headcount
  const count = size && !/^(?:families|members|congregants|(?:guest )?rooms?|beds?)$/i.test(size.what) ? size.value : 0
  const meals = a?.buys_food === 'strong'
  if (type === 'school' && NOT_A_DROP.test(p.name) && !meals) return skip('Preschools and elementary schools rarely buy catered lunch. Offer a teacher appreciation menu instead.')
  if (['health_admin','hospital','medical_practice'].includes(type) && CARE_FACILITY.test(p.name) && count < 100) return skip('Residential care facilities have small shifts. Confirm headcount and who orders staff meals before a drop.')
  if (type === 'hospital' && SMALL_HOSPITAL.test(p.name) && count < 100) return skip('Specialty and long-term care hospitals have small staffs. Confirm headcount before a drop.')
  const recurring = lunches(r) && REPEAT_OFFICE.includes(type)
  if (!recurring && ['title_closing','finance','architecture','construction','software','creative','staffing','health_admin','nonprofit','government'].includes(type)&&!meals&&count<25)return skip('Confirm a group of 25 or recurring catered meals before offering samples.')
  if (!recurring && !isLarge(p) && type !== 'athletics' && !meals && count < 25) return skip('Ask about upcoming meals or confirm a group of at least 25 before committing food.')
  const parts: Array<[number,string]> = [[p.fit,'kitchen fit']]
  if (COMMUNITY.includes(type)) parts.push([15,'multiple departments may order'])
  else if (recurring) parts.push([15,'recurring office lunch type (pilot reorders)'])
  if (isLarge(p)) parts.push([8,'typically large buyer type (estimate)'])
  if (size && count >= 25) parts.push([count >= 100 ? 8 : 4,'website mentions '+count+' '+size.what+' (confirm locally)'])
  if (meals) parts.push([8,'strong meal evidence on the website'])
  const points = parts.reduce((sum,[n])=>sum+n,0)
  const named = !!a?.booker?.name && !!a.booker.title && !!a.booker.source
  const labels = parts.slice(1).map(([,label])=>label)
  const reason = (labels.length?labels.join(', ').replace(/^./,c=>c.toUpperCase())+'. ':'')+(type==='athletics'?'Team meals qualify for consideration. ':'')+'Confirm the organizer, date and headcount before a drop.'
  const math = parts.map(([n,label])=>n+' '+label).join(' + ')+' = '+points+' of 139 points, shown out of 100.'+(named?' A named contact breaks ties.':'')
  return {eligible:true, points, score:Math.round(points*100/139), reason, math, named, lane: laneOf(type)}
}

export function buildStrategy(r: Restaurant, prospects: Prospect[], customerOf: (p: Prospect) => { restaurant: string; orders: number } | null = () => null): Play[] {
  if (r.cate_offer==='group_dining')return []
  const existing = prospects.filter(p => open(p) && customerOf(p)).map(p => ({ ...p, fit: fitScore(r, p).score, orders:customerOf(p)?.orders||0 })).sort((a,b)=>Number(b.orders>=2)-Number(a.orders>=2)||b.orders-a.orders||b.fit-a.fit)
  const ranked = prospects.filter(p => open(p) && !customerOf(p) && !p.research?.assessment?.site_mismatch && !p.research?.assessment?.located_elsewhere?.length && p.research?.assessment?.buys_food!=='against').map(p => ({ ...p, fit: fitScore(r, p).score })).sort((a, b) => b.fit - a.fit || a.distance_miles - b.distance_miles)
  const dropMiles = r.service_types.includes('full_service') ? 20 : 10
  const used = new Set<string>(), families = new Set<string>()
  const eligible = ranked.map(p=>({...p, priority:samplePriority(r,p)}))
    .filter(p=>p.priority.eligible)
    .sort((a,b)=>b.priority.points-a.priority.points || Number(b.priority.named)-Number(a.priority.named) || a.distance_miles-b.distance_miles)
  // Reserve spots per lane (recurring office lunches, institutions), then fill with the best of the rest.
  const lane = (l: Lane) => eligible.filter(p => p.priority.lane === l)
  // Offices: one per type (title, law, accounting, finance...) so the biggest-scoring type can't take every spot.
  const reserved = [...pick(lane('office'), 6, 1, used, families, true), ...pick(lane('institution'), 4, 2, used, families, true)]
  reserved.push(...pick(lane('other'), 12 - reserved.length, 1, used, families, true))
  const candidates = [...reserved, ...pick(eligible, 12 - reserved.length, 3, used, families, true)]
    .sort((a,b)=>b.priority.points-a.priority.points || Number(b.priority.named)-Number(a.priority.named) || a.distance_miles-b.distance_miles)
  const repeat = pick(ranked.filter(p => !isLarge(p) && p.distance_miles <= 20), 10, 3, used, families, true)
  const big = pick(ranked.filter(isLarge), 6, 2, used, families, true)
  return [
    { key: 'samples', title: 'Sample drop candidates', why: `Places within ${dropMiles} mi where one good lunch could turn into many orders. The list keeps up to six spots for recurring office lunches (one each for title, law, accounting, finance, health and design firms), four for institutions (hospital units, university departments) and the rest for other strong fits. You pick which to do; the restaurant pays for each drop.`, prospects: candidates },
    { key: 'repeat', title: 'Repeat buyers to work', why: 'Offices and practices within 20 mi with recurring meetings and staff meals. Reach them by email and a menu, not a sample.', prospects: repeat },
    { key: 'big', title: 'Other big relationships', why: 'Large organizations outside sample range, plus hotels and venues. Aim for preferred-vendor status; worth a personal visit.', prospects: big },
    ...(existing.length ? [{ key: 'customers', title: 'Already Cate customers', why: 'Prioritize repeat buyers with two or more orders for relationship review. No cold outreach or sample drops: offer this restaurant only through opt-in suggestions or a rotation program.', prospects: existing.slice(0, 12) }] : []),
  ]
}
