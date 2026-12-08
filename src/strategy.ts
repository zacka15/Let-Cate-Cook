import type { Prospect, Restaurant } from './store'
import { BUYERS, fitScore } from './buyers'

// Restaurant-level playbook from Zack's model (Martin's Bar-B-Que): samples are the
// restaurant's investment, aimed at buyers who can reorder. Ranked by fit, not distance.
export type Play = { key: string; title: string; why: string; prospects: Array<Prospect & { fit: number }> }
const open = (p: Prospect) => !['won', 'not_a_fit'].includes(p.status)
const BIG = ['university', 'hospital', 'event_venue', 'hotel', 'school']

export function buildStrategy(r: Restaurant, prospects: Prospect[]): Play[] {
  const ranked = prospects.filter(open).map(p => ({ ...p, fit: fitScore(r, p).score })).sort((a, b) => b.fit - a.fit)
  const dropMiles = r.service_types.includes('full_service') ? 20 : 10
  const used = new Set<string>()
  const take = (list: typeof ranked, n: number) => { const out = list.filter(p => !used.has(p.id)).slice(0, n); out.forEach(p => used.add(p.id)); return out }
  const big = take(ranked.filter(p => BIG.includes(p.buyer_type || '') && BUYERS[p.buyer_type || '']?.size === 'large'), 6)
  const samples = take(ranked.filter(p => p.distance_miles <= dropMiles && (BUYERS[p.buyer_type || '']?.cateringScore ?? 0) >= 24), 4)
  const repeat = take(ranked.filter(p => p.distance_miles <= 20), 10)
  return [
    { key: 'samples', title: 'Sample drops this month', why: `Best-fit buyers within ${dropMiles} mi who order often. Up to 4 a month, paid by the restaurant, approved by the city manager.`, prospects: samples },
    { key: 'repeat', title: 'Repeat buyers to work', why: 'Next-best fits within 20 mi: offices and practices with recurring meetings and staff meals.', prospects: repeat },
    { key: 'big', title: 'Big relationships', why: 'Large organizations with many people who can order. Aim for preferred-vendor status. Worth a personal visit.', prospects: big },
  ]
}
