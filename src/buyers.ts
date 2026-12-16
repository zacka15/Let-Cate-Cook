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
  title_closing: {"label":"Title & closing","cateringScore":34,"size":"medium","tierFit":["under_20","20_to_45"],"serviceFit":["drop_off","boxed","buffet"],"bookers":["Closing coordinator","Office manager"],"occasions":["Closing-day lunches","Team meetings"],"opener":"Ask when back-to-back closings leave the team eating in.","timing":"Ahead of month end","why":"A closing calendar can turn one introduction into regular lunches."},
  finance: {"label":"Finance & investments","cateringScore":33,"size":"medium","tierFit":["under_20","20_to_45","over_45"],"serviceFit":["drop_off","boxed","buffet","full_service"],"bookers":["Executive assistant","Office manager"],"occasions":["Investor presentations","Team meetings"],"opener":"Offer a client lunch for the next portfolio review.","timing":"Before quarterly reviews","why":"Client visits and investor meetings can support higher spend."},
  architecture: {"label":"Architecture & engineering","cateringScore":29,"size":"medium","tierFit":["under_20","20_to_45","over_45"],"serviceFit":["drop_off","boxed","buffet","full_service"],"bookers":["Studio manager","Office manager"],"occasions":["Project reviews","Team meetings"],"opener":"Ask about the next client design review.","timing":"Before project deadlines","why":"Design presentations bring clients and project teams together."},
  construction: {"label":"Construction & contractors","cateringScore":30,"size":"large","tierFit":["under_20","20_to_45"],"serviceFit":["drop_off","boxed","buffet"],"bookers":["Project coordinator","Office manager"],"occasions":["Jobsite safety meetings","Team meetings"],"opener":"Confirm jobsite access and offer labeled crew meals.","timing":"Before the morning safety meeting","why":"Recurring safety meetings can bring crews together."},
  software: {"label":"Software & technology","cateringScore":32,"size":"large","tierFit":["under_20","20_to_45"],"serviceFit":["drop_off","boxed","buffet"],"bookers":["Workplace coordinator","Office manager"],"occasions":["Team onsite days","Team meetings"],"opener":"Find the day hybrid teams meet in person.","timing":"Before monthly onsite days","why":"Concentrated office days are an opening for team meals."},
  creative: {"label":"Creative & production","cateringScore":29,"size":"medium","tierFit":["under_20","20_to_45","over_45"],"serviceFit":["drop_off","boxed","buffet"],"bookers":["Producer","Office manager"],"occasions":["Production crew lunches","Team meetings"],"opener":"Confirm call times and offer individually labeled meals.","timing":"During preproduction","why":"A multi-day production can require several meal deliveries."},
  staffing: {"label":"Staffing & recruiting","cateringScore":28,"size":"medium","tierFit":["under_20","20_to_45"],"serviceFit":["drop_off","boxed","buffet"],"bookers":["Recruiting coordinator","Office manager"],"occasions":["Candidate orientations","Team meetings"],"opener":"Ask how often onboarding cohorts arrive.","timing":"Ahead of the next intake","why":"New-hire cohorts create repeat meal occasions."},
  health_admin: {"label":"Health administration & health tech","cateringScore":33,"size":"large","tierFit":["under_20","20_to_45"],"serviceFit":["drop_off","boxed","buffet"],"bookers":["Training coordinator","Office manager"],"occasions":["Regional staff trainings","Team meetings"],"opener":"Ask who hosts cross-clinic training days.","timing":"Before the next training cycle","why":"One coordinator may organize several sites."},
  nonprofit: {"label":"Nonprofits & foundations","cateringScore":27,"size":"medium","tierFit":["under_20","20_to_45","over_45"],"serviceFit":["drop_off","boxed","buffet","full_service"],"bookers":["Development coordinator","Office manager"],"occasions":["Volunteer appreciation meals","Team meetings"],"opener":"Ask about the next volunteer day and budget.","timing":"Ahead of campaign launches","why":"Volunteer days and board meetings suit different budgets."},
  government: {"label":"Government offices","cateringScore":26,"size":"large","tierFit":["under_20","20_to_45"],"serviceFit":["drop_off","boxed","buffet"],"bookers":["Department administrator","Office manager"],"occasions":["Department workshops","Team meetings"],"opener":"Check approved vendor rules and purchase order requirements.","timing":"Before a scheduled workshop","why":"Department training can recur once vendor requirements are met."},
  corporate_office: { label: 'Corporate & regional HQ', cateringScore: 38, size: 'large', tierFit: ['under_20','20_to_45', 'over_45'], serviceFit: ['drop_off', 'buffet', 'boxed'],
    occasions: ['Weekly team lunches', 'Board and client meetings', 'Trainings and onboarding', 'Quarterly all-hands', 'Holiday parties'],
    bookers: ['Office Manager', 'Executive Assistant', 'Workplace Experience Manager', 'Facilities Coordinator'],
    opener: 'Ask who arranges team lunches and whether they rotate restaurants.', timing: 'Tuesday to Thursday, late morning. Avoid Mondays and month-end.',
    why: 'Recurring meetings and staff lunches make offices the most dependable repeat buyers.' },
  law_firm: { label: 'Law firm', cateringScore: 34, size: 'medium', tierFit: ['under_20','20_to_45', 'over_45'], serviceFit: ['drop_off', 'boxed', 'buffet'],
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
  wedding_venue: { label: 'Wedding venue', cateringScore: 32, size: 'large', tierFit: ['20_to_45', 'over_45'], serviceFit: ['buffet', 'full_service'],
    occasions: ['Weddings', 'Rehearsal dinners', 'Engagement parties', 'Bridal showers'],
    bookers: ['Venue Coordinator', 'Owner', 'Sales Manager'],
    opener: 'Ask to join the preferred-caterer list; offer the coordinator a tasting.', timing: 'Pitch in winter, before spring and fall wedding season.',
    why: 'Venues that allow outside catering refer couples to a short list of caterers.' },
  athletics: { label: 'Athletics team', cateringScore: 26, size: 'medium', tierFit: ['under_20', '20_to_45'], serviceFit: ['drop_off', 'buffet', 'boxed'],
    occasions: ['Team meals before and after games', 'Tournament weekends', 'End-of-season banquets', 'Booster club events'],
    bookers: ['Team Manager', 'Head Coach', 'Athletic Director', 'Booster Club President'],
    opener: 'Offer a team meal for the next home game or tournament, with a per-player price.', timing: 'Early in the week, before game day. Plan around the season schedule.',
    why: 'Teams eat together every week in season, and parents or boosters pay per player.' },
}

const TIER_LABEL: Record<string, string> = { under_20: 'under $20', '20_to_45': '$20–45', over_45: 'over $45' }

export type Profile = { style: 'upscale' | 'casual' | 'mid'; cuisine: string; label: string }

// What kind of restaurant this is, from Cate's tier and Google's types and price level.
export function restaurantProfile(r: Restaurant): Profile {
  const t = r.google_types || []
  const cuisine = t.find(x => x.endsWith('_restaurant') && x !== 'restaurant')?.replace('_restaurant', '').replace(/_/g, ' ').replace(/\b\w/g, c => c.toUpperCase())
    ?? (t.includes('steak_house') ? 'steak' : t.includes('bakery') ? 'bakery' : t.includes('cafe') ? 'cafe' : '')
  const pricey = r.price_tier === 'over_45' || ['PRICE_LEVEL_EXPENSIVE', 'PRICE_LEVEL_VERY_EXPENSIVE'].includes(r.google_price_level || '') || t.includes('steak_house') || t.includes('fine_dining_restaurant')
  const cheap = r.price_tier === 'under_20' || ['PRICE_LEVEL_INEXPENSIVE'].includes(r.google_price_level || '') || ['fast_food_restaurant', 'barbecue_restaurant', 'pizza_restaurant', 'sandwich_shop', 'mexican_restaurant', 'hamburger_restaurant'].some(x => t.includes(x))
  const style = r.price_tier === 'over_45' ? 'upscale' : r.price_tier === 'under_20' ? 'casual' : pricey ? 'upscale' : cheap ? 'casual' : 'mid'
  const label = `${style === 'upscale' ? 'upscale' : style === 'casual' ? 'casual' : 'mid-priced'}${cuisine ? ' ' + cuisine : ''} restaurant`
  return { style, cuisine, label }
}

// How much each buyer type leans toward an upscale or a casual restaurant.
const STYLE_WEIGHT: Record<string, { upscale: number; casual: number }> = {
  corporate_office: { upscale: 14, casual: 2 }, law_firm: { upscale: 14, casual: -2 }, accounting_firm: { upscale: 6, casual: 2 },
  insurance_agency: { upscale: 0, casual: 4 }, real_estate_office: { upscale: 4, casual: 4 }, bank: { upscale: 2, casual: 2 },
  car_dealer: { upscale: -4, casual: 8 }, medical_practice: { upscale: -2, casual: 8 }, dental_office: { upscale: -4, casual: 6 },
  hospital: { upscale: -6, casual: 8 }, physical_therapy: { upscale: -10, casual: 4 }, school: { upscale: -14, casual: 10 },
  university: { upscale: 0, casual: 6 }, church: { upscale: -10, casual: 8 }, hotel: { upscale: 8, casual: -4 }, event_venue: { upscale: 8, casual: -6 }, wedding_venue: { upscale: 10, casual: -6 },
}

// Restaurant-specific angle for each buyer type.
function angle(p: Profile, buyerType: string, restaurant: string): string | null {
  const up = p.style === 'upscale', food = p.cuisine ? `${p.cuisine} ` : ''
  const lines: Record<string, [string, string]> = {
    corporate_office: [`Client and board dinners, executive lunches and holiday parties catered by ${restaurant}, plus private dining for the leadership team.`, `Crowd-pleasing ${food}lunches for all-hands, trainings and staff appreciation at a per-person price that fits office budgets.`],
    law_firm: [`Partner and client entertainment: private dining at ${restaurant}, closing dinners, and upscale boxed lunches for depositions.`, `Reliable ${food}boxed lunches for depositions and mediations, ordered on short notice.`],
    accounting_firm: [`Client appreciation dinners after tax season and partner meetings at ${restaurant}.`, `Tax-season ${food}dinners and Saturday lunches for staff working late.`],
    hotel: [`Be the hotel's recommended restaurant for group dinners and VIP guests, and cater meetings in hotels without a kitchen.`, `Cater meeting breaks and team meals in hotels without their own kitchen.`],
    event_venue: [`Join the venue's preferred-caterer list for weddings, galas and corporate events.`, `Offer a casual ${food}option for the venue's lower-budget events and rehearsal dinners.`],
    hospital: [`Physician and leadership meetings, donor events.`, `${food}meals for night shifts, nurse appreciation and department meetings; easy to feed a big unit.`],
    school: [`Faculty and donor events.`, `Teacher appreciation, in-service days and team meals with ${food}food kids and staff both like.`],
    church: [`Weddings and milestone events.`, `Volunteer meals, repasts and youth events with ${food}food that feeds a crowd.`],
    medical_practice: [`Physician meetings and practice holiday dinners.`, `Rep lunches and staff lunches: ${food}food that travels well and arrives on time.`],
    car_dealer: [`VIP customer events and manager dinners.`, `${food}food for Saturday sales events and monthly staff lunches.`],
    university: [`Donor, dean's office and conference dinners.`, `${food}food for athletics, orientation and department events.`],
  }
  const pair = lines[buyerType]; if (!pair) return null
  return up ? pair[0] : p.style === 'casual' ? pair[1] : pair[1]
}

export type Fit = { breakdown?:string; score: number; reasons: string[] }

// Fit score 0-100 with plain-language reasons (top score is about 82). A first pass; tune with real results.
export function fitScore(r: Restaurant, p: Prospect): Fit {
  const b = BUYERS[p.buyer_type || '']
  if (!b) return { score: 30, reasons: ['Found by a general search; buyer type unknown.'] }
  const reasons: string[] = [b.why]
  const parts = [b.cateringScore+' buyer type']
  let score = b.cateringScore
  if (r.balanced_menu && p.buyer_type==='athletics'){
    score+=8
    parts.push('+8 team menu')
    reasons.push('Balanced meals with protein and sides fit team travel.')
  }
  const profile = restaurantProfile(r), weight = STYLE_WEIGHT[p.buyer_type || '']
  if (weight && profile.style !== 'mid') {
    const w = weight[profile.style]; score += w; if(w)parts.push((w>0?'+':'')+w+' style')
    if (w >= 8) reasons.unshift(`Strong match for an ${profile.label}: this kind of organization usually buys at your level.`)
    else if (w <= -8) reasons.unshift(`Weaker match for an ${profile.label}: this kind of organization usually spends less per person.`)
  }
  const sizePts = { small: 4, medium: 10, large: 17 }[b.size]; score += sizePts; parts.push('+'+sizePts+' typical size')
  if (b.size === 'large') reasons.push('Large organization: bigger orders and several people who can book.')
  // Distance matters more for drop-off and boxed meals than for full-service events.
  const longHaul = r.service_types.includes('full_service') || r.service_types.includes('buffet')
  const d = p.distance_miles
  const distPts = 9 * Math.exp(-Math.max(0,d)/(longHaul ? 22 : 13))
  score += distPts; parts.push('+'+distPts.toFixed(1)+' distance')
  reasons.push(d <= 3 ? `${d} mi away: easy delivery and good for sample drops.` : d <= 10 ? `${d} mi away: within normal delivery range.` : longHaul ? `${d} mi away: far, but worth it for larger events.` : `${d} mi away: far for drop-off; best for big orders only.`)
  if (r.price_tier) {
    if ((r.catering_tiers || [r.price_tier]).some(t=>b.tierFit.includes(t as 'under_20'))) { score += 8; parts.push('+8 price'); reasons.push(`A selected catering price fits this buyer type.`) }
    else { score -= 5; parts.push('-5 price'); reasons.push(`Usually spends at a different price point than ${TIER_LABEL[r.price_tier]} per person.`) }
  }
  if (r.service_types.length) {
    if (r.service_types.some(s => b.serviceFit.includes(s))) { score += 4; parts.push('+4 service') } else { score -= 6; parts.push('-6 service'); reasons.push('Usually orders a style of service this restaurant doesn’t offer.') }
  }
  // Evidence from the organization's own website, once contacts have been researched.
  const a = p.research?.assessment
  if(p.research){
    const research=p.research
    const count=a?.headcount
    const size=count&&/staff|employees?|workers?|associates?|personnel|team members?/i.test(count.what)?count.value:0
    const scale=size>=250?16:size>=100?12:size>=25?6:0
    const blocked=a?.site_mismatch||a?.located_elsewhere?.length||a?.buys_food==='against'
    const safe=research.people?.some(person=>person.email&&research.verified?.[person.email]?.safe===true&&research.verified[person.email].status==='safe')
    const reach=blocked?-30:safe?15:research.people?.length?8:research.phone||research.phones?.length?4:research.website?0:-23
    score+=reach;parts.push((reach>=0?'+':'')+reach+' reachability')
    if(scale&&!blocked){score+=scale;parts.push('+'+scale+' reported staff')}
    if(reach<0)reasons.push(blocked?'Check the listing and food policy before outreach.':'No website or phone on this listing.')
  }
  if (a && a.buys_food !== 'unknown') {
    const adjustment=Number.isFinite(a.score_adjust)?a.score_adjust:0
    score += adjustment; parts.push((adjustment>=0?'+':'')+adjustment+' website')
    const quote = a.signals.find(s => s.weight > 0)?.quote
    reasons.unshift(a.buys_food === 'strong' || a.buys_food === 'some'
      ? `Their website: ${a.summary}${quote ? ` (“${quote}”)` : ''}`
      : `Their website: ${a.summary}`)
  }
  return { score: Math.max(0, Math.min(100, Math.round(score))), reasons, breakdown:parts.join(' · ') }
}

export type ProspectPlan = { headline: string; occasions: string[]; bookers: string[]; opener: string; sample: string; followUp: string[]; timing: string; offer: string }

// Best-guess plan for one organization, written from what we know about its type and the restaurant.
export function prospectPlan(r: Restaurant, p: Prospect): ProspectPlan | null {
  const b = BUYERS[p.buyer_type || '']; if (!b) return null
  const nearEnough = p.distance_miles <= (r.service_types.includes('full_service') ? 20 : 10)
  const upscale = restaurantProfile(r).style === 'upscale'
  const sample = upscale && nearEnough
    ? `Instead of a drop-off, invite the person who books (and a decision-maker) to a tasting at ${r.name}. For offices nearby, a small appetizer or dessert drop works too.`
    : nearEnough && b.size !== 'large'
    ? `Sample drop: lunch for the ${p.name} team, delivered by ${r.name}, with a short note and an ordering link. Counts toward the restaurant’s 4 a month.`
    : nearEnough
      ? `Sample drop for one group (one department, one team), not the whole organization. Use it to meet the person who books.`
      : `Too far for a routine sample drop. Lead with a tasting invitation at ${r.name} or a sample tied to a specific upcoming event.`
  const offer = b.size === 'large' && ['university', 'hospital', 'event_venue', 'hotel'].includes(p.buyer_type || '')
    ? 'Big relationship: aim for preferred-vendor status, then recurring orders across departments.'
    : b.cateringScore >= 30 ? 'Repeat buyer: aim for a standing weekly or monthly order.' : 'Occasional buyer: aim for their next event, then stay top of mind.'
  const profile = restaurantProfile(r)
  const pitch = angle(profile, p.buyer_type || '', r.name)
  return {
    headline: `${b.label}, ${p.distance_miles} mi from ${r.name}`,
    occasions: evidenceOccasions(p).concat(b.occasions.filter(o => !evidenceOccasions(p).includes(o))), bookers: b.bookers, opener: pitch ? `${pitch} ${b.opener}` : b.opener, sample, timing: b.timing, offer,
    followUp: [
      'Day 0: intro email from the sending inbox, naming one specific occasion above.',
      sample.startsWith('Sample drop') ? 'Day 2–5: sample drop, then a same-day thank-you email with the ordering link.' : 'Day 3: invite to a tasting or offer for a specific upcoming event.',
      'Day 10: follow-up with a simple menu for their most likely occasion.',
      'Day 30: check-in tied to the calendar (seasonal events, budgets).',
    ],
  }
}

const OCCASION_SEEN: Record<string, string> = {
  rep_lunch: 'Rep lunches (seen on their site)', staff_appreciation: 'Staff and team meals (seen on their site)',
  training: 'Trainings and seminars (seen on their site)', meetings: 'Meetings on site (seen on their site)',
  events: 'Events (seen on their site)', preferred_vendor: 'Preferred-caterer list (seen on their site)',
}
function evidenceOccasions(p: Prospect): string[] {
  const a = p.research?.assessment
  return a && a.buys_food !== 'against' ? a.occasions.map(o => OCCASION_SEEN[o]).filter(Boolean) : []
}

// The short version of one prospect: what to aim for, the few reasons that matter,
// and the next move. Everything longer stays in prospectPlan for the "More" section.
export type Brief = { offer: string; goal: string; reasons: string[]; facts: string[]; warnings: string[]; move: string; askFor: string[] }
export function prospectBrief(r: Restaurant, p: Prospect): Brief | null {
  const b = BUYERS[p.buyer_type || '']; if (!b) return null
  const profile = restaurantProfile(r)
  const large = ['university', 'hospital', 'event_venue', 'hotel'].includes(p.buyer_type || '') && b.size === 'large'
  const [offer, goal] = large ? ['Big relationship', 'preferred-vendor status'] : b.cateringScore >= 30 ? ['Repeat buyer', 'a standing weekly or monthly order'] : ['Occasional buyer', 'their next event']
  const a = p.research?.assessment
  const reasons: string[] = []
  if (a && a.buys_food !== 'unknown') reasons.push(a.summary.split(/(?<=\.)\s/)[0])
  else if (a?.site_mismatch || a?.located_elsewhere) reasons.push(a.summary.split(/(?<=\.)\s/)[0])
  // Plain facts, not pitch copy: what this kind of organization usually orders.
  reasons.push(`Usually orders for: ${b.occasions.slice(0, 3).map((o, i) => i && !/^[A-Z]{2}/.test(o) ? o.charAt(0).toLowerCase() + o.slice(1) : o).join(', ')}.`)
  const facts = [`${p.distance_miles} mi`, b.label]
  if (b.size === 'large') facts.push('Large')
  const warnings: string[] = []
  if (r.price_tier) { if ((r.catering_tiers || [r.price_tier]).some(t=>b.tierFit.includes(t as 'under_20'))) facts.push("Price fit"); else warnings.push(`Usually spends outside ${TIER_LABEL[r.price_tier]}`) }
  if (r.service_types.length && !r.service_types.some(s => b.serviceFit.includes(s))) warnings.push('Wants a service you don’t offer')
  if (a?.buys_food === 'against') warnings.push('Website evidence against')
  const near = p.distance_miles <= (r.service_types.includes('full_service') ? 20 : 10)
  const move = profile.style === 'upscale' && near ? `Invite the booker to a tasting at ${r.name}.`
    : near && b.size !== 'large' ? `Sample drop: lunch for the ${p.name} team.`
    : near ? 'Sample drop for one department or team, to meet the person who books.'
    : 'Too far for routine samples: offer a tasting or a quote for one event.'
  return { offer, goal, reasons: reasons.slice(0, 2), facts, warnings, move, askFor: b.bookers.slice(0, 2) }
}

// Prospect types for filtering the territory list.
export const GROUPS: Array<{ key: string; label: string; types: string[] }> = [
  { key: 'offices', label: 'Corporate & offices', types: ['title_closing','finance','architecture','construction','software','creative','staffing','health_admin','nonprofit','government','corporate_office', 'law_firm', 'accounting_firm', 'insurance_agency', 'real_estate_office', 'bank', 'car_dealer'] },
  { key: 'healthcare', label: 'Healthcare', types: ['medical_practice', 'dental_office', 'physical_therapy'] },
  { key: 'hospitals', label: 'Hospitals', types: ['hospital'] },
  { key: 'partnerships', label: 'Partnerships', types: ['hotel', 'event_venue', 'wedding_venue', 'university'] },
  { key: 'athletics', label: 'Athletics teams', types: ['athletics'] },
  { key: 'schools', label: 'Schools & churches', types: ['school', 'church'] },
]
export const groupOf = (buyerType: string | null) => GROUPS.find(g => g.types.includes(buyerType || ''))?.key ?? 'other'
