import type { Prospect, Restaurant } from './store'
import type { BuyerDecision } from './places'
import { specialties } from '../server/buyer-segments.mjs'
import { BUYERS, currentEvidence, fitScore, restaurantProfile } from './buyers'

// Restaurant-level playbook from Zack's model (Martin's Bar-B-Que): samples are the
// restaurant's investment, aimed at buyers who can reorder. Ranked by fit, then distance,
// with a mix of buyer types so one kind of organization doesn't fill every list.
export type Play = { key: string; title: string; why: string; prospects: Ranked[] }
type Ranked = Prospect & { fit: number }
// Community institutions: one good department leads to many orders and a preferred-vendor spot.
const COMMUNITY = ['hospital', 'university', 'school']
const isLarge = (p: Prospect) => BUYERS[p.buyer_type || '']?.size === 'large'
// "Vanderbilt University Medical Center East" and "Vanderbilt University" are one relationship.
const family = (name: string) => name.toLowerCase().replace(/[^a-z0-9 ]/g, '').split(' ').filter(w => w && !['the', 'of', 'at'].includes(w)).slice(0, 2).join(' ')

function pick(list: Ranked[], n: number, perType: number, used: Set<string>, families: Set<string>, oneFamily: boolean) {
  const out: Ranked[] = [], byType = new Map<string, number>()
  for (const p of list) {
    if (out.length >= n) break
    const t = p.buyer_type || '', f = family(p.name)
    if (used.has(p.id) || (byType.get(t) ?? 0) >= perType || (oneFamily && families.has(f))) continue
    out.push(p); used.add(p.id); families.add(f); byType.set(t, (byType.get(t) ?? 0) + 1)
  }
  return out
}

export type Recommendation = {
  kind: 'hold' | 'progress' | 'existing' | 'sample' | 'menu' | 'partner' | 'review'
  move: string
  samplePoints?: number
  sampleReason?: string
}
type Match = (p: Prospect) => BuyerDecision | null

function holdReason(r: Restaurant, p: Prospect) {
  if (p.status === 'not_a_fit' || p.status === 'won') return 'This opportunity is closed.'
  const a = p.research?.assessment
  if (a?.site_mismatch || a?.located_elsewhere?.length) return 'Check the website and branch before using these contacts or recommending outreach.'
  if (a?.buys_food === 'against') return 'Review the restrictions on outside food or the current business status before outreach.'
  const buyer = BUYERS[p.buyer_type || '']
  if (!buyer) return 'Confirm the buyer type before recommending outreach.'
  if (r.cate_offer === 'group_dining' || (r.service_types.length && !r.service_types.some(s => buyer.serviceFit.includes(s)))) {
    return 'Review service fit. The selected offer does not support this catering recommendation.'
  }
  return null
}

// Fit measures the restaurant match. Only eligible prospects compete for sample slots.
function samplePriority(p: Ranked, miles: number) {
  const type = p.buyer_type || ''
  if (p.distance_miles > miles || type === 'hotel' || type === 'event_venue') return null
  const a = currentEvidence(p)
  const headcount = a?.headcount && !['families', 'members', 'congregants', 'rooms', 'guest rooms', 'beds'].includes(a.headcount.what)
    ? a.headcount.value : 0
  const meals = a?.buys_food === 'strong'
  if (specialties.some(s => s.key === type) && !meals && headcount < 25) return null
  if (!isLarge(p) && type !== 'athletics' && !meals && headcount < 25) return null
  const parts: Array<[number, string]> = [[p.fit, 'restaurant fit']]
  if (COMMUNITY.includes(type)) parts.push([15, 'school, university or hospital'])
  if (isLarge(p)) parts.push([8, 'typically large buyer type'])
  if (headcount >= 25) parts.push([headcount >= 100 ? 8 : 4, 'reported group size of ' + headcount])
  if (meals) parts.push([8, 'meal or caterer evidence on the website'])
  return {
    points: parts.reduce((sum, [points]) => sum + points, 0),
    reason: parts.map(([points, reason]) => points + ' ' + reason).join(' + '),
  }
}

// Both the shortlist and details consume this result. Null means that the
// customer check is pending or failed. Only Preview deliberately skips it.
export function planTerritory(r: Restaurant, prospects: Prospect[], customerOf: Match | null) {
  const next = new Map<string, Recommendation>()
  const plays: Play[] = []
  if (!customerOf) return { plays, next }

  type Known = Ranked & { rank: number }
  const existing: Known[] = [], network: Known[] = []
  const ranked: Ranked[] = []
  const priority = new Map<string, { points: number; reason: string }>()
  const miles = r.service_types.includes('full_service') ? 20 : 10
  for (const p of prospects) {
    const match = customerOf(p)
    const reason = match?.route === 'blocked' ? 'Do not contact. This organization is on the opt-out list.'
      : match?.route === 'reserved' ? 'Another restaurant on the team is working with this location. Check with the relationship owner.'
      : match?.route === 'review' ? 'Possible existing relationship. Confirm the buyer and restaurant internally before any outreach.'
      : holdReason(r, p)
    if (reason) {
      next.set(p.id, { kind: 'hold', move: reason })
      continue
    }
    const row = { ...p, fit: fitScore(r, p).score }
    if (match?.route === 'reorder' || match?.route === 'network') {
      const local = match.route === 'reorder'
      const group = local ? existing : network
      group.push({ ...row, rank: match.rank })
      next.set(p.id, { kind: 'existing', move: local
        ? 'Confirm the organizer and review the last order with the relationship owner before proposing a reorder.'
        : 'Internal review only. Confirm the buyer, their preferences and permission for Cate recommendations. Keep this account out of cold outreach.' })
      continue
    }
    if (p.status === 'queued' || p.status === 'contacted') {
      next.set(p.id, { kind: 'progress', move: 'Already in progress. Review the existing conversation before taking another step.' })
      continue
    }
    ranked.push(row)
    const points = samplePriority(row, miles)
    if (points !== null) priority.set(p.id, points)
    next.set(p.id, { kind: 'review', move: 'Outside the current shortlist. Check timing and the buyer’s needs before outreach.' })
  }

  const used = new Set<string>(), families = new Set<string>()
  ranked.sort((a, b) => b.fit - a.fit || a.distance_miles - b.distance_miles)
  const candidates = pick(ranked.filter(p => priority.has(p.id))
    .sort((a, b) => priority.get(b.id)!.points - priority.get(a.id)!.points || a.distance_miles - b.distance_miles), 12, 3, used, families, true)
  const repeat = pick(ranked.filter(p => !isLarge(p) && p.distance_miles <= 20), 10, 3, used, families, true)
  const big = pick(ranked.filter(isLarge), 6, 2, used, families, true)
  existing.sort((a, b) => a.rank - b.rank)
  network.sort((a, b) => a.rank - b.rank)

  const tasting = restaurantProfile(r).style === 'upscale'
  for (const p of candidates) next.set(p.id, { kind: 'sample', samplePoints: priority.get(p.id)?.points, sampleReason: priority.get(p.id)?.reason,
    move: tasting ? 'Confirm an upcoming event and invite the organizer to a tasting at ' + r.name + '.'
      : 'Confirm the organizer, occasion and kitchen budget before offering a sample drop for one team.' })
  for (const p of repeat) next.set(p.id, { kind: 'menu', move: 'Email a menu and ask who books the next team meal.' })
  for (const p of big) next.set(p.id, { kind: 'partner', move: 'Ask the events lead about upcoming bookings and preferred vendor requirements.' })

  plays.push(
    { key: 'samples', title: 'Sample drop candidates', why: 'Within ' + miles + ' mi. Priority uses fit, buyer type, size and meal evidence. Confirm the host and cost first.', prospects: candidates },
    { key: 'repeat', title: 'Repeat buyers to work', why: 'Start with an email and menu for these nearby teams.', prospects: repeat },
    { key: 'big', title: 'Other big relationships', why: 'Explore referrals and preferred vendor lists with the organizer.', prospects: big },
  )
  if (existing.length) plays.push({ key: 'customers', title: 'Reorder review', why: 'Likely past buyers here, ranked by imported order count and recency.', prospects: existing.slice(0, 12) })
  if (network.length) plays.push({ key: 'network', title: 'Cate team review', why: 'Check buyer preferences before considering an introduction. No outreach is queued.', prospects: network.slice(0, 12) })
  return { plays, next }
}

export function canRecordStatus(p: Prospect, status: string, next: Recommendation | undefined, preview: boolean) {
  if (status !== 'queued' && status !== 'contacted') return true
  if (!next || (preview && !p.google_place_id.startsWith('SAMPLE_'))) return false
  return next.kind === 'menu' || next.kind === 'partner' || next.kind === 'sample' ||
    (next.kind === 'progress' && p.status === 'queued' && status === 'contacted')
}

export function buildStrategy(r: Restaurant, prospects: Prospect[], customerOf: Match | null = null): Play[] {
  return planTerritory(r, prospects, customerOf).plays
}
