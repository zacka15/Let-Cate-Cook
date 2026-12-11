import type { Prospect, Restaurant } from './store'
import { BUYERS, fitScore } from './buyers'

// Restaurant-level playbook from Zack's model (Martin's Bar-B-Que): samples are the
// restaurant's investment, aimed at buyers who can reorder. Ranked by fit, then distance,
// with a mix of buyer types so one kind of organization doesn't fill every list.
export type Play = { key: string; title: string; why: string; prospects: Array<Prospect & { fit: number }> }
type Ranked = Prospect & { fit: number }
const open = (p: Prospect) => !['won', 'not_a_fit'].includes(p.status)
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

// Payoff of a sample drop: fit, plus weight for institutions where one department leads to
// many orders, for size, and for website evidence that they buy food for groups.
function dropValue(p: Ranked): number {
  const b = BUYERS[p.buyer_type || '']; const a = p.research?.assessment
  let v = p.fit
  if (COMMUNITY.includes(p.buyer_type || '')) v += 15
  if (b?.size === 'large') v += 8
  if (a?.headcount && !['families', 'members', 'congregants'].includes(a.headcount.what)) v += a.headcount.value >= 100 ? 8 : a.headcount.value >= 25 ? 4 : 0
  if (a?.buys_food === 'strong') v += 8
  return v
}
// Worth a drop: big enough that one good lunch can turn into many orders.
function worthADrop(p: Ranked): boolean {
  const b = BUYERS[p.buyer_type || '']; const a = p.research?.assessment
  if (!b || a?.buys_food === 'against') return false
  if (['hotel', 'event_venue'].includes(p.buyer_type || '')) return false // partners, not lunch buyers
  if (b.size === 'large' || p.buyer_type === 'athletics') return true
  if (a?.buys_food === 'strong') return true
  return !!a?.headcount && a.headcount.value >= 25 && !['families', 'members', 'congregants'].includes(a.headcount.what)
}

export function buildStrategy(r: Restaurant, prospects: Prospect[], customerOf: (p: Prospect) => { restaurant: string; orders: number } | null = () => null): Play[] {
  const existing = prospects.filter(p => open(p) && customerOf(p)).map(p => ({ ...p, fit: fitScore(r, p).score })).sort((a, b) => b.fit - a.fit)
  const ranked = prospects.filter(p => open(p) && !customerOf(p)).map(p => ({ ...p, fit: fitScore(r, p).score })).sort((a, b) => b.fit - a.fit || a.distance_miles - b.distance_miles)
  const dropMiles = r.service_types.includes('full_service') ? 20 : 10
  const used = new Set<string>(), families = new Set<string>()
  const candidates = pick(ranked.filter(p => p.distance_miles <= dropMiles && worthADrop(p)).sort((a, b) => dropValue(b) - dropValue(a) || a.distance_miles - b.distance_miles), 12, 3, used, families, true)
  const repeat = pick(ranked.filter(p => !isLarge(p) && p.distance_miles <= 20), 10, 3, used, families, true)
  const big = pick(ranked.filter(isLarge), 6, 2, used, families, true)
  return [
    { key: 'samples', title: 'Sample drop candidates', why: `Places within ${dropMiles} mi where one good lunch could turn into many orders: hospitals, universities, schools, corporate offices, athletics programs, and organizations whose website shows 25+ staff or catered events. Ranked by payoff. You pick which to do; the restaurant pays for each drop.`, prospects: candidates },
    { key: 'repeat', title: 'Repeat buyers to work', why: 'Offices and practices within 20 mi with recurring meetings and staff meals. Reach them by email and a menu, not a sample.', prospects: repeat },
    { key: 'big', title: 'Other big relationships', why: 'Large organizations outside sample range, plus hotels and venues. Aim for preferred-vendor status; worth a personal visit.', prospects: big },
    ...(existing.length ? [{ key: 'customers', title: 'Already Cate customers', why: 'These organizations already order from a Cate restaurant. No cold outreach or sample drops: offer this restaurant only through opt-in suggestions or a rotation program.', prospects: existing.slice(0, 12) }] : []),
  ]
}
