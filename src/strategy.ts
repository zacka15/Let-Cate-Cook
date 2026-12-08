import type { Prospect, Restaurant } from './store'
import { BUYERS, fitScore } from './buyers'

// Restaurant-level playbook from Zack's model (Martin's Bar-B-Que): samples are the
// restaurant's investment, aimed at buyers who can reorder. Ranked by fit, then distance,
// with a mix of buyer types so one kind of organization doesn't fill every list.
export type Play = { key: string; title: string; why: string; prospects: Array<Prospect & { fit: number }> }
type Ranked = Prospect & { fit: number }
const open = (p: Prospect) => !['won', 'not_a_fit'].includes(p.status)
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

export function buildStrategy(r: Restaurant, prospects: Prospect[]): Play[] {
  const ranked = prospects.filter(open).map(p => ({ ...p, fit: fitScore(r, p).score })).sort((a, b) => b.fit - a.fit || a.distance_miles - b.distance_miles)
  const dropMiles = r.service_types.includes('full_service') ? 20 : 10
  const used = new Set<string>(), families = new Set<string>()
  const big = pick(ranked.filter(isLarge), 6, 2, used, families, true)
  const samples = pick(ranked.filter(p => !isLarge(p) && p.distance_miles <= dropMiles && (BUYERS[p.buyer_type || '']?.cateringScore ?? 0) >= 24), 4, 1, used, families, true)
  const repeat = pick(ranked.filter(p => !isLarge(p) && p.distance_miles <= 20), 10, 3, used, families, true)
  return [
    { key: 'samples', title: 'Sample drops this month', why: `Best-fit offices and practices within ${dropMiles} mi that order often, one of each kind. Up to 4 a month, paid by the restaurant, approved by the city manager.`, prospects: samples },
    { key: 'repeat', title: 'Repeat buyers to work', why: 'Next-best offices and practices within 20 mi with recurring meetings and staff meals.', prospects: repeat },
    { key: 'big', title: 'Big relationships', why: 'Universities, hospitals, schools, hotels and venues with many people who can order. Aim for preferred-vendor status. Worth a personal visit.', prospects: big },
  ]
}
