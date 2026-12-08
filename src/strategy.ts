import type { Prospect, Restaurant } from './store'

// First-pass playbook per restaurant, from Zack's model (Martin's Bar-B-Que):
// samples are the restaurant's investment, aimed at buyers who can reorder.
export type Play = { key: string; title: string; why: string; prospects: Prospect[] }
const open = (p: Prospect) => !['won', 'not_a_fit'].includes(p.status)

export function buildStrategy(r: Restaurant, prospects: Prospect[]): Play[] {
  const live = prospects.filter(open)
  const near = (miles: number) => live.filter(p => p.distance_miles <= miles)
  const dropMiles = r.service_types.includes('full_service') ? 20 : 10
  const sampleDrops = near(dropMiles).filter(p => p.segment === 'office' || p.segment === 'medical').slice(0, 4)
  const repeat = near(20).filter(p => (p.segment === 'office' || p.segment === 'medical') && !sampleDrops.includes(p)).slice(0, 12)
  const big = live.filter(p => p.segment === 'school' || p.segment === 'partner').slice(0, 8)
  return [
    { key: 'samples', title: 'Sample drops this month', why: `Nearest offices and medical practices within ${dropMiles} mi. Up to 4 a month, paid by the restaurant, approved by the city manager.`, prospects: sampleDrops },
    { key: 'repeat', title: 'Repeat buyers to work', why: 'Offices and practices within 20 mi that order for recurring meetings, lunches and staff appreciation.', prospects: repeat },
    { key: 'big', title: 'Big relationships', why: 'Schools, universities, venues and partners that can turn into large or recurring orders. Worth a personal visit.', prospects: big },
  ]
}
