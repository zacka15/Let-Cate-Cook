// Connects the restaurant preview (/cook/) to the original scoring engine in src/buyers.ts
// and src/strategy.ts: per-buyer-type fit scores with reasons, sample drop candidates
// and the short prospect brief. The preview keeps no history; nothing here is stored.
import { BUYERS, fitScore, prospectBrief } from '../buyers'
import { buildStrategy, samplePriority } from '../strategy'
import type { Prospect, Research, Restaurant } from '../store'
import type { Lead, Listing, Profile } from './plan'

// The verticals a restaurant chooses from on screen 2. Each searches several buyer types.
export type Vertical = { key: string; label: string; types: string[]; partner?: boolean }
export const VERTICALS: Vertical[] = [
  { key: 'offices', label: 'Offices & professional firms', types: ['corporate_office', 'law_firm', 'accounting_firm', 'real_estate_office', 'insurance_agency', 'car_dealer', 'bank'] },
  { key: 'healthcare', label: 'Medical & dental practices', types: ['medical_practice', 'dental_office', 'physical_therapy'] },
  { key: 'hospitals', label: 'Hospitals', types: ['hospital'] },
  { key: 'campus', label: 'Universities & schools', types: ['university', 'school'] },
  { key: 'athletics', label: 'Athletics teams', types: ['athletics'] },
  { key: 'community', label: 'Churches & community groups', types: ['church'] },
  { key: 'events', label: 'Event venues & weddings', types: ['event_venue', 'wedding_venue'], partner: true },
  { key: 'hotels', label: 'Hotels', types: ['hotel'], partner: true },
]
export const verticalOf = (buyerType: string) => VERTICALS.find(v => v.types.includes(buyerType))

// The original engine works on a saved restaurant and prospects; the preview builds them on the fly.
export function asRestaurant(listing: Listing, p: Profile): Restaurant {
  const tier = p.budget === 'value' ? 'under_20' : p.budget === 'mid' ? '20_to_45' : p.budget === 'premium' ? 'over_45'
    : p.style === 'full' ? 'over_45' : p.style === 'quick' ? 'under_20' : null
  const services = [...(p.portable ? ['drop_off', 'boxed'] : []), ...(p.balanced ? ['buffet'] : []), ...(p.events ? ['full_service', 'buffet', 'group_dining'] : [])]
  const cuisineType = p.cuisine.trim() ? p.cuisine.trim().toLowerCase().replace(/[^a-z]+/g, '_') + '_restaurant' : null
  return {
    id: 'preview', org_id: 'preview', google_place_id: listing.placeId, name: listing.name, address: listing.address, phone: listing.phone || null,
    website: listing.website || null, google_maps_uri: listing.mapsUrl || null, google_price_level: listing.priceLevel || null,
    google_types: [...(cuisineType ? [cuisineType] : []), ...listing.types.filter(t => !t.endsWith('_restaurant') || t === 'fine_dining_restaurant' || t === 'fast_food_restaurant')],
    price_tier: tier, service_types: [...new Set(services)], cate_offer: null, volume_band: null, sending_mode: 'cate_portfolio',
    latitude: listing.location.latitude, longitude: listing.location.longitude, location_fetched_at: null, created_at: new Date().toISOString(),
  }
}
export function asProspect(lead: Lead, research?: Research): Prospect {
  return {
    id: lead.placeId, restaurant_id: 'preview', google_place_id: lead.placeId, name: lead.name, address: lead.address, google_maps_uri: null,
    primary_type: null, segment: lead.segment, buyer_type: lead.buyerType, fit_score: null, distance_miles: lead.distanceMiles,
    radius_band: Math.ceil(lead.distanceMiles), status: 'new', latitude: lead.location.latitude, longitude: lead.location.longitude,
    location_fetched_at: null, research: research ?? null,
  }
}

// Screen 2: how well each vertical fits this restaurant, before any search.
// Uses the same points as the fit score, without distance or website evidence.
export type VerticalFit = { vertical: Vertical; level: 'strong' | 'good' | 'weak'; why: string; occasions: string[] }
export function verticalFits(listing: Listing, p: Profile): VerticalFit[] {
  const r = asRestaurant(listing, p)
  const food = p.cuisine.trim() ? p.cuisine.trim() + ' ' : ''
  return VERTICALS.map(vertical => {
    const scores = vertical.types.map(t => fitScore(r, { ...asProspect({ placeId: t, name: t, address: '', location: { latitude: 0, longitude: 0 }, segment: 'office', buyerType: t, distanceMiles: 5, primaryType: '', types: [], mapsUrl: '' }) }).score)
    const best = Math.max(...scores)
    const b = BUYERS[vertical.types[0]]
    const fitsService = r.service_types.some(s => vertical.types.some(t => BUYERS[t]?.serviceFit.includes(s)))
    const level: VerticalFit['level'] = !fitsService ? 'weak' : best >= 72 ? 'strong' : best >= 60 ? 'good' : 'weak'
    return { vertical, level, why: whyFits(vertical.key, food, p, r.price_tier, fitsService), occasions: b?.occasions.slice(0, 3) ?? [] }
  }).sort((a, b) => order(a.level) - order(b.level))
}
const order = (l: VerticalFit['level']) => ({ strong: 0, good: 1, weak: 2 })[l]
const PRICE: Record<string, string> = { under_20: 'under-$20', '20_to_45': '$20–45', over_45: 'premium' }
function whyFits(key: string, food: string, p: Profile, tier: string | null, fitsService: boolean): string {
  const price = tier ? PRICE[tier] + ' ' : ''
  if (!fitsService) return key === 'events' || key === 'hotels' ? 'Needs full-service or buffet catering. Turn on formal events below if your kitchen can staff them.' : 'Usually orders drop-off or boxed meals. Turn on boxed meals below if you offer them.'
  switch (key) {
    case 'offices': return `Your ${price}${food}menu fits client meetings and team lunches. Law, accounting and title firms reorder most often.`
    case 'healthcare': return `Practices feed staff and host rep lunches every week. ${p.portable ? 'Boxed meals fit their short lunch window.' : 'Ask whether they take buffet setups.'}`
    case 'hospitals': return 'Units and departments order on their own. One good department lunch leads to the next. Worth a sample drop.'
    case 'campus': return 'Departments, athletics and orientations order through the year. Start with one department; check campus dining rules.'
    case 'athletics': return `Team meals before and after games, paid per player. ${p.balanced ? 'Balanced plates with protein fit what coaches want.' : ''}`.trim()
    case 'community': return 'Volunteer meals, events and celebrations that need to feed a crowd on a budget.'
    case 'events': return p.events ? `Your food fits full-service events. Generate partnerships: get on preferred-caterer lists so venues send you weddings and galas.` : 'Venues send weddings and galas to a short list of caterers.'
    case 'hotels': return 'Hotels without a kitchen refer group dinners and meeting meals to local restaurants.'
    default: return ''
  }
}

// Screen 3: every lead scored with the original engine, plus sample drop candidates.
export type Scored = { lead: Lead; prospect: Prospect; drop: ReturnType<typeof samplePriority>; score: number; reasons: string[]; label: string; vertical: Vertical | undefined }
export function scoreLeads(listing: Listing, p: Profile, leads: Lead[], facts: Record<string, Research>, radius: number) {
  const r = asRestaurant(listing, p)
  const seen = new Set<string>()
  const rows: Scored[] = []
  for (const lead of leads) {
    if (!lead.placeId || lead.placeId === listing.placeId || seen.has(lead.placeId) || !(lead.distanceMiles >= 0) || lead.distanceMiles > radius) continue
    seen.add(lead.placeId)
    const prospect = asProspect(lead, facts[lead.placeId])
    const fit = fitScore(r, prospect)
    rows.push({ lead, prospect, drop: samplePriority(r,{...prospect,fit:fit.score}), score: fit.score, reasons: fit.reasons, label: BUYERS[lead.buyerType]?.label ?? 'Organization', vertical: verticalOf(lead.buyerType) })
  }
  rows.sort((a, b) => b.score - a.score || a.lead.distanceMiles - b.lead.distanceMiles)
  const plays = buildStrategy(r, rows.map(x => x.prospect))
  const samples = new Set((plays.find(x => x.key === 'samples')?.prospects ?? []).map(x => x.id))
  return { rows, samples, restaurant: r }
}
export const brief = (r: Restaurant, p: Prospect) => prospectBrief(r, p)
