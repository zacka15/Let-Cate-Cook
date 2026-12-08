import type { Prospect, Restaurant } from './store'

// What we know about each buyer type, from Cate's catering sales playbook.
// cateringScore: how often this kind of organization orders catering (0-40).
// size: rough order size signal. Bookers: who usually places the order.
export type Buyer = {
  label: string; cateringScore: number; size: 'small' | 'medium' | 'large'
  occasions: string[]; bookers: string[]; opener: string; timing: string; tierFit: Array<'under_20' | '20_to_45' | 'over_45'>
  serviceFit: string[]; why: string
}

export const BUYERS: Record<string, Buyer> = {
  corporate_office: { label: 'Corporate office', cateringScore: 38, size: 'large', tierFit: ['20_to_45', 'over_45'], serviceFit: ['drop_off', 'buffet', 'boxed'],
    occasions: ['Weekly team lunches', 'Board and client meetings', 'Trainings and onboarding', 'Quarterly all-hands', 'Holiday parties'],
    bookers: ['Office Manager', 'Executive Assistant', 'Workplace Experience Manager', 'Facilities Coordinator'],
    opener: 'Drop a sample lunch for the office team and offer a standing weekly or monthly lunch order.', timing: 'Tuesday to Thursday, late morning. Avoid Mondays and month-end.',
    why: 'Recurring meetings and staff lunches make offices the most dependable repeat buyers.' },
  law_firm: { label: 'Law firm', cateringScore: 34, size: 'medium', tierFit: ['20_to_45', 'over_45'], serviceFit: ['drop_off', 'boxed', 'buffet'],
    occasions: ['Depositions and all-day mediations', 'Client meetings', 'CLE lunch-and-learns', 'Associate and summer-associate events'],
    bookers: ['Office Manager', 'Firm Administrator', 'Legal Assistant to the managing partner', 'Marketing Coordinator'],
    opener: 'Offer boxed lunches for depositions and mediations, with ordering ready on short notice.', timing: 'Weekday mornings. Firms plan depositions days ahead.',
    why: 'Long meetings with clients in the room, and a firm, not a person, paying the bill.' },
  accounting_firm: { label: 'Accounting firm', cateringScore: 30, size: 'medium', tierFit: ['under_20', '20_to_45'], serviceFit: ['drop_off', 'boxed', 'buffet'],
    occasions: ['Tax-season staff meals (Feb to Apr)', 'Client seminars', 'Partner meetings', 'Year-end parties'],
    bookers: ['Office Manager', 'Firm Administrator', 'HR Manager'],
    opener: 'Pitch a tax-season meal plan: dinners on late nights, lunches on Saturdays.', timing: 'Pitch in January, before busy season starts.',
    why: 'Busy season means weeks of staff eating at their desks, a predictable run of orders.' },
  insurance_agency: { label: 'Insurance agency', cateringScore: 18, size: 'small', tierFit: ['under_20', '20_to_45'], serviceFit: ['drop_off', 'boxed'],
    occasions: ['Team meetings', 'Client appreciation events', 'Open enrollment pushes'],
    bookers: ['Agency Owner', 'Office Manager'], opener: 'Sample lunch for the team, then offer a client appreciation lunch package.', timing: 'Weekdays. Fall open-enrollment season is busiest.',
    why: 'Small teams, but owners buy for client appreciation and morale.' },
  real_estate_office: { label: 'Real estate brokerage', cateringScore: 24, size: 'medium', tierFit: ['under_20', '20_to_45'], serviceFit: ['drop_off', 'boxed', 'buffet'],
    occasions: ['Weekly sales meetings', 'Broker open houses', 'Agent trainings', 'Client events'],
    bookers: ['Managing Broker', 'Office Manager', 'Marketing Coordinator'],
    opener: 'Offer food for the weekly sales meeting, then broker open houses.', timing: 'Sales meetings are often Tuesday or Wednesday mornings.',
    why: 'Weekly sales meetings and open houses repeat all year.' },
  bank: { label: 'Bank branch', cateringScore: 14, size: 'small', tierFit: ['under_20', '20_to_45'], serviceFit: ['drop_off', 'boxed'],
    occasions: ['Staff appreciation', 'Community and customer events', 'Regional meetings'],
    bookers: ['Branch Manager', 'Regional Administrative Assistant'], opener: 'Sample drop for the branch staff; ask who books regional meetings.', timing: 'Midweek, after the lunch rush.',
    why: 'Small per branch, but regional offices can open many branches at once.' },
  car_dealer: { label: 'Car dealership', cateringScore: 26, size: 'medium', tierFit: ['under_20', '20_to_45'], serviceFit: ['drop_off', 'buffet', 'boxed'],
    occasions: ['Saturday sales events', 'Monthly sales meetings', 'Service department staff lunches', 'Customer appreciation days'],
    bookers: ['General Manager', 'General Sales Manager', 'Office Manager', 'Marketing Manager'],
    opener: 'Offer food for the next Saturday sales event, then a monthly staff lunch.', timing: 'Early in the month, when sales events get planned.',
    why: 'Frequent sales events and large staffs; managers buy to keep teams on the floor.' },
  medical_practice: { label: 'Medical practice', cateringScore: 32, size: 'medium', tierFit: ['under_20', '20_to_45'], serviceFit: ['drop_off', 'boxed'],
    occasions: ['Pharma and device rep lunches', 'Staff appreciation', 'Provider meetings'],
    bookers: ['Practice Manager', 'Office Manager', 'Front Desk Lead (keeps the rep lunch calendar)'],
    opener: 'Get on the rep-lunch calendar. Ask the practice manager to recommend you to reps who book their lunches.', timing: 'Late morning, never during patient check-in rush.',
    why: 'Drug and device reps buy lunch for practices several times a week; the practice chooses the restaurant.' },
  dental_office: { label: 'Dental office', cateringScore: 26, size: 'small', tierFit: ['under_20', '20_to_45'], serviceFit: ['drop_off', 'boxed'],
    occasions: ['Rep lunches', 'Staff lunches', 'Monthly team meetings'],
    bookers: ['Office Manager', 'Practice Administrator'], opener: 'Sample lunch for the team, then ask to be the go-to for rep lunches.', timing: 'Lunch hour is short; deliver exactly on time.',
    why: 'Rep lunches and tight-knit staff make dental offices steady small orders.' },
  hospital: { label: 'Hospital', cateringScore: 36, size: 'large', tierFit: ['under_20', '20_to_45'], serviceFit: ['drop_off', 'buffet', 'boxed'],
    occasions: ['Department meetings', 'Nurse appreciation and night-shift meals', 'Grand rounds', 'Residency and training events'],
    bookers: ['Department Administrative Coordinator', 'Nurse Manager', 'Medical Staff Office', 'Events Coordinator'],
    opener: 'Pick one department (nursing unit, residency program) and offer a staff appreciation meal.', timing: 'Plan around shift changes (7am, 7pm). Ask about vendor approval early.',
    why: 'Many departments each buying on their own; one good department leads to others. Expect a vendor approval step.' },
  physical_therapy: { label: 'Physical therapy clinic', cateringScore: 16, size: 'small', tierFit: ['under_20'], serviceFit: ['drop_off', 'boxed'],
    occasions: ['Staff lunches', 'Rep lunches', 'Community workshops'],
    bookers: ['Clinic Director', 'Front Office Manager'], opener: 'Sample lunch and a simple staff lunch package.', timing: 'Midday between appointment blocks.',
    why: 'Small, but chains share one buyer across clinics.' },
  school: { label: 'School', cateringScore: 28, size: 'large', tierFit: ['under_20'], serviceFit: ['drop_off', 'buffet', 'boxed'],
    occasions: ['Teacher appreciation week (May)', 'Back-to-school in-service days', 'PTO meetings', 'Athletics team meals', 'Graduation and awards'],
    bookers: ['School Secretary or Bookkeeper', 'PTO President', 'Athletic Director', 'Principal'],
    opener: 'Offer a teacher appreciation or in-service lunch; ask the PTO about their event calendar.', timing: 'Pitch in August for the fall and in March for May events.',
    why: 'Big headcounts on predictable dates every school year.' },
  university: { label: 'University', cateringScore: 36, size: 'large', tierFit: ['under_20', '20_to_45'], serviceFit: ['drop_off', 'buffet', 'boxed', 'full_service'],
    occasions: ['Department meetings and seminars', 'Admissions and orientation events', 'Athletics team meals', 'Student organization events', 'Conferences'],
    bookers: ['Department Administrative Assistant', 'Event Coordinator', 'Athletics Operations', 'Student Activities Office'],
    opener: 'Start with one department or athletics team; ask whether outside caterers need to be approved vendors.', timing: 'Start of each semester, when event budgets open.',
    why: 'Hundreds of departments and teams with their own budgets; vendor approval opens many doors at once.' },
  church: { label: 'Church', cateringScore: 22, size: 'medium', tierFit: ['under_20'], serviceFit: ['drop_off', 'buffet'],
    occasions: ['Staff and volunteer appreciation', 'Weddings and funerals (repasts)', 'Youth events and retreats', 'Holiday events'],
    bookers: ['Church Administrator', 'Events or Hospitality Coordinator', 'Pastor’s Assistant'],
    opener: 'Offer a volunteer appreciation meal and a simple funeral repast package.', timing: 'Weekday mornings; the office is often quiet Mondays.',
    why: 'Regular gatherings plus repasts and weddings that need food fast.' },
  hotel: { label: 'Hotel', cateringScore: 24, size: 'large', tierFit: ['20_to_45', 'over_45'], serviceFit: ['drop_off', 'buffet', 'full_service'],
    occasions: ['Meetings in hotels without a full kitchen', 'Group arrivals and team dinners', 'Staff meals'],
    bookers: ['Director of Sales', 'Group Sales Manager', 'General Manager'],
    opener: 'Ask the sales team whether they refer outside catering for meetings; offer to be their preferred partner.', timing: 'Weekdays; sales teams plan groups weeks out.',
    why: 'Select-service hotels host meetings but often have no kitchen, so they refer caterers.' },
  event_venue: { label: 'Event venue', cateringScore: 34, size: 'large', tierFit: ['20_to_45', 'over_45'], serviceFit: ['buffet', 'full_service'],
    occasions: ['Weddings', 'Corporate events', 'Galas and fundraisers', 'Private parties'],
    bookers: ['Venue Manager', 'Events Director', 'Sales Manager'],
    opener: 'Apply to the venue’s preferred caterer list; offer a tasting for their sales team.', timing: 'Pitch in winter, before the spring and fall event seasons.',
    why: 'One preferred-caterer listing can send many events a year.' },
}

const TIER_LABEL: Record<string, string> = { under_20: 'under $20', '20_to_45': '$20–45', over_45: 'over $45' }

export type Fit = { score: number; reasons: string[] }

// Fit score 0-100 with plain-language reasons (top score is about 82). A first pass; tune with real results.
export function fitScore(r: Restaurant, p: Prospect): Fit {
  const b = BUYERS[p.buyer_type || '']
  if (!b) return { score: 30, reasons: ['Found by a general search; buyer type unknown.'] }
  const reasons: string[] = [b.why]
  let score = b.cateringScore
  const sizePts = { small: 4, medium: 8, large: 12 }[b.size]; score += sizePts
  if (b.size === 'large') reasons.push('Large organization: bigger orders and several people who can book.')
  // Distance matters more for drop-off and boxed meals than for full-service events.
  const longHaul = r.service_types.includes('full_service') || r.service_types.includes('buffet')
  const d = p.distance_miles
  const distPts = d <= 3 ? 20 : d <= 10 ? 15 : d <= 20 ? (longHaul ? 9 : 5) : (longHaul ? 5 : 1)
  score += distPts
  reasons.push(d <= 3 ? `${d} mi away: easy delivery and good for sample drops.` : d <= 10 ? `${d} mi away: within normal delivery range.` : longHaul ? `${d} mi away: far, but worth it for larger events.` : `${d} mi away: far for drop-off; best for big orders only.`)
  if (r.price_tier) {
    if (b.tierFit.includes(r.price_tier as 'under_20')) { score += 8; reasons.push(`Usually buys at the restaurant’s price point (${TIER_LABEL[r.price_tier]} per person).`) }
    else { score -= 5; reasons.push(`Usually spends at a different price point than ${TIER_LABEL[r.price_tier]} per person.`) }
  }
  if (r.service_types.length) {
    if (r.service_types.some(s => b.serviceFit.includes(s))) { score += 4 } else { score -= 6; reasons.push('Usually orders a style of service this restaurant doesn’t offer.') }
  }
  return { score: Math.max(0, Math.min(100, Math.round(score))), reasons }
}

export type ProspectPlan = { headline: string; occasions: string[]; bookers: string[]; opener: string; sample: string; followUp: string[]; timing: string; offer: string }

// Best-guess plan for one organization, written from what we know about its type and the restaurant.
export function prospectPlan(r: Restaurant, p: Prospect): ProspectPlan | null {
  const b = BUYERS[p.buyer_type || '']; if (!b) return null
  const nearEnough = p.distance_miles <= (r.service_types.includes('full_service') ? 20 : 10)
  const sample = nearEnough && b.size !== 'large'
    ? `Sample drop: lunch for the ${p.name} team, delivered by ${r.name}, with a short note and an ordering link. Counts toward the restaurant’s 4 a month.`
    : nearEnough
      ? `Sample drop for one group (one department, one team), not the whole organization. Use it to meet the person who books.`
      : `Too far for a routine sample drop. Lead with a tasting invitation at ${r.name} or a sample tied to a specific upcoming event.`
  const offer = b.size === 'large' && ['university', 'hospital', 'event_venue', 'hotel'].includes(p.buyer_type || '')
    ? 'Big relationship: aim for preferred-vendor status, then recurring orders across departments.'
    : b.cateringScore >= 30 ? 'Repeat buyer: aim for a standing weekly or monthly order.' : 'Occasional buyer: aim for their next event, then stay top of mind.'
  return {
    headline: `${b.label}, ${p.distance_miles} mi from ${r.name}`,
    occasions: b.occasions, bookers: b.bookers, opener: b.opener, sample, timing: b.timing, offer,
    followUp: [
      'Day 0: intro email from the sending inbox, naming one specific occasion above.',
      sample.startsWith('Sample drop') ? 'Day 2–5: sample drop, then a same-day thank-you email with the ordering link.' : 'Day 3: invite to a tasting or offer for a specific upcoming event.',
      'Day 10: follow-up with a simple menu for their most likely occasion.',
      'Day 30: check-in tied to the calendar (seasonal events, budgets).',
    ],
  }
}
