import {organizations} from './organizations'
import {matchCustomer} from '../../server/customer-keys.mjs'
import type {CateCustomer} from '../places'
// Connects the restaurant preview (/cook/) to the original scoring engine in src/buyers.ts
// and src/strategy.ts: per-buyer-type fit scores with reasons, sample drop candidates
// and the short prospect brief. The preview keeps no history; nothing here is stored.
import { BUYERS, fitScore, prospectBrief } from '../buyers'
import { buildStrategy, samplePriority } from '../strategy'
import type { Prospect, Research, Restaurant } from '../store'
import {safeBuyer,contactOptions} from './plan'
import type { Lead, Listing, Profile } from './plan'

// The verticals a restaurant chooses from on screen 2. Each searches several buyer types.
export type Vertical = { key: string; label: string; types: string[]; partner?: boolean }
export const VERTICALS: Vertical[] = [
  { key: 'offices', label: 'Offices & professional firms', types: ['title_closing','corporate_office', 'law_firm', 'accounting_firm', 'real_estate_office', 'insurance_agency', 'car_dealer', 'bank'] },
  { key: 'business', label:'Finance, technology & health administration',types:['finance','software','health_admin'] },
  { key: 'projects', label:'Design, construction, creative & staffing',types:['architecture','construction','creative','staffing'] },
  { key: 'civic', label:'Nonprofits & government',types:['nonprofit','government'] },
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
  const services = [...(p.portable ? ['drop_off', 'boxed'] : []), ...(p.events ? ['full_service', 'buffet', 'group_dining'] : [])]
  const cuisineType = p.cuisine.trim() ? p.cuisine.trim().toLowerCase().replace(/[^a-z]+/g, '_') + '_restaurant' : null
  return {
    id: 'preview', org_id: 'preview', google_place_id: listing.placeId, name: listing.name, address: listing.address, phone: listing.phone || null,
    website: listing.website || null, google_maps_uri: listing.mapsUrl || null, google_price_level: listing.priceLevel || null,
    google_types: [...(cuisineType ? [cuisineType] : []), ...listing.types.filter(t => !t.endsWith('_restaurant') || t === 'fine_dining_restaurant' || t === 'fast_food_restaurant')],
    balanced_menu:p.balanced, catering_tiers:[...(tier?[tier]:[]),...(p.additional||[]).map(t=>t==='value'?'under_20':t==='mid'?'20_to_45':'over_45')], price_tier: tier, service_types: [...new Set(services)], cate_offer: null, volume_band: null, sending_mode: 'cate_portfolio',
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
    const fitsService = (vertical.key !== 'events'||p.events) && r.service_types.some(s => vertical.types.some(t => BUYERS[t]?.serviceFit.includes(s)))
    const level: VerticalFit['level'] = !fitsService ? 'weak' : best >= 65 ? 'strong' : best >= 55 ? 'good' : 'weak'
    return { vertical, level, why: whyFits(vertical.key, food, p, r.price_tier, fitsService), occasions: b?.occasions.slice(0, 3) ?? [] }
  }).sort((a, b) => order(a.level) - order(b.level))
}
const order = (l: VerticalFit['level']) => ({ strong: 0, good: 1, weak: 2 })[l]
const PRICE: Record<string, string> = { under_20: 'under-$20', '20_to_45': '$20–45', over_45: 'premium' }
function whyFits(key: string, food: string, p: Profile, tier: string | null, fitsService: boolean): string {
  const price = tier ? PRICE[tier] + ' ' : ''
  if (!fitsService) return key === 'events' || key === 'hotels' ? 'Needs full-service or buffet catering. Turn on formal events below if your kitchen can staff them.' : 'Usually orders drop-off or boxed meals. Turn on boxed meals below if you offer them.'
  switch (key) {
    case 'offices': return `Your ${price}${food}menu fits client meetings and team lunches. Test recurring closing days, training sessions and depositions.`
    case 'business': return 'Look for investor presentations, onsite days and regional training.'
    case 'projects': return 'Offer crew lunches, design reviews or orientation meals.'
    case 'civic': return 'Check vendor approval and budget before a board or department meeting.'
    case 'healthcare': return `Ask about staff meals and rep lunches. ${p.portable ? 'Boxed meals fit their short lunch window.' : 'Ask whether they take buffet setups.'}`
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
export type Scored = { customer:CateCustomer|null; locations:Lead[]; opportunity:ReturnType<typeof opportunity>; lead: Lead; prospect: Prospect; drop: ReturnType<typeof samplePriority>; score: number; reasons: string[]; breakdown?:string; label: string; vertical: Vertical | undefined }
export function scoreLeads(listing: Listing, p: Profile, leads: Lead[], facts: Record<string, Research>, radius: number,customers:CateCustomer[]=[],own:CateCustomer[]=[]) {
  const r = asRestaurant(listing, p)
  const rows:Scored[]=[]
  for (const locations of organizations(listing,leads,facts,radius,customers)) {
    const first=locations[0]
    const system=first.name.match(/^(?:the )?(?:medical|med) center health\b/i)?.[0]
    const lead=system&&locations.length>1?{...first,name:system}:first
    const prospect = asProspect(lead, facts[lead.placeId])
    const fit = fitScore(r, prospect)
    const opp=opportunity(r,prospect,fit.score)
    const drop=samplePriority(r,{...prospect,fit:fit.score})
    if(opp.held&&drop.eligible){
      drop.eligible=false;drop.reason=opp.evidence;drop.score=0;drop.points=0
    }
    // The operator's own customer list: flag, never hide. Existing buyers get a win-back, not a free sample.
    const customer=own.length?locations.map(l=>matchCustomer({name:l.name,website:facts[l.placeId]?.assessment?.site_mismatch?'':facts[l.placeId]?.website},own)).find(Boolean)||null:null
    if(customer){
      drop.eligible=false;drop.score=0;drop.points=0
      drop.reason='Already a customer ('+customer.orders+(customer.orders===1?' order':' orders')+(customer.last?', last '+customer.last:'')+'). Win them back with a reorder offer, not a free sample.'
    }
    rows.push({ customer, locations, opportunity:opp, lead, prospect, drop, score: fit.score, reasons: fit.reasons, breakdown:fit.breakdown, label: BUYERS[lead.buyerType]?.label ?? 'Organization', vertical: verticalOf(lead.buyerType) })
  }
  rows.sort((a, b) => b.score - a.score || a.lead.distanceMiles - b.lead.distanceMiles)
  const plays = buildStrategy(r, rows.filter(x=>!x.opportunity.held&&!x.customer).map(x => x.prospect))
  const samples = new Set((plays.find(x => x.key === 'samples')?.prospects ?? []).map(x => x.id))
  return { rows, samples, restaurant: r, picks:mustWin(rows) }
}
export const brief = (r: Restaurant, p: Prospect) => prospectBrief(r, p)

// Pilot takeaway: recurring office lunches deserve a dedicated discovery lane.
// Never assign a private customer's past purchases to a new account.
function opportunity(r:Restaurant,p:Prospect,fit:number){
  const type=p.buyer_type||'', buyer=BUYERS[type], a=p.research?.assessment
  const service=(!['event_venue','wedding_venue'].includes(type)||r.service_types.includes('full_service'))&&buyer?.serviceFit.some(x=>r.service_types.includes(x))
  const unreachable=!!p.research&&!p.research.website&&!p.research.phone&&!p.research.phones?.length&&!p.research.people?.length
  const held=unreachable||!service||!!(a?.site_mismatch||a?.located_elsewhere?.length||a?.buys_food==='against')
  const signals=(a?.signals||[]).filter(s=>s.weight>0)
  const regular=signals.find(s=>['training','staff_meals','rep_lunch','meetings'].includes(s.kind))
  const partner=signals.find(s=>s.kind==='vendor_list')
  const multi=a?.locations&&a.locations.value>=2?a.locations:null
  const staff=a?.headcount && !/rooms?|beds?|families|^members$|congregants/i.test(a.headcount.what)?a.headcount:null
  const who=safeBuyer(p.research??undefined)??contactOptions(p.research||undefined).people.sort((a,b)=>Number(b.options.some(e=>e.kind==='Published'))-Number(a.options.some(e=>e.kind==='Published')))[0]
  const lunch=type==='corporate_office'||type==='title_closing'||type==='law_firm'
  const office=lunch&&r.service_types.includes('drop_off')&&r.catering_tiers?.some(t=>t!=='over_45')
  const referral=!!partner||!!multi
  const potential=held?'Review':referral||staff&&staff.value>=100?'High':regular||a?.buys_food==='strong'||staff&&staff.value>=25?'Promising':'Unconfirmed'
  const evidence=unreachable?'No website or phone found. Confirm a contact before outreach.':held?'Check service, location and food restrictions.':[
    partner?.label,multi&&multi.value+' '+multi.what+' mentioned',regular?.label,staff&&staff.value+' '+staff.what+' mentioned',
    a?.buys_food==='strong'&&'Strong meal evidence'
  ].filter(Boolean).join(' · ')||buyer?.why||'Confirm the buying occasion.'
  const contact=!p.research?'Research pending':who?who.name+' · '+who.title:'Ask for the '+(buyer?.bookers[0]||'organizer')
  const reach=safeBuyer(p.research??undefined)?4:who?2:p.research?.phone?1:0
  const large=referral?3:staff&&staff.value>=100?2:buyer?.size==='large'||['event_venue','wedding_venue','hotel'].includes(type)?1:0
  return {held,contact,potential,evidence,referral:!held&&referral,office,reach,large,fit,regular:!!regular}
}

export function mustWin(rows:Scored[]){
  const available=rows.filter(x=>!x.opportunity.held&&!x.customer&&x.score>=50&&!!x.prospect.research&&(x.opportunity.reach>0||!!x.prospect.research.website))
  const picks:{row:Scored; goal:string; why:string; move:string}[]=[]
  const used=new Set<string>()
  const family=(x:Scored)=>x.lead.name.toLowerCase().replace(/[^a-z0-9 ]/g,'').split(/\s+/).slice(0,2).join(' ')
  function choose(goal:string,priority:(x:Scored)=>number,reason:(x:Scored)=>string){
    const row=available.filter(x=>!used.has(family(x))&&priority(x)>0)
      .sort((a,b)=>priority(b)-priority(a)||b.score-a.score||a.lead.distanceMiles-b.lead.distanceMiles)[0]
    if(!row)return
    used.add(family(row))
    picks.push({row,goal,why:reason(row),move:row.prospect.research?BUYERS[row.lead.buyerType].opener:'Check the official site for a buyer.'})
  }
  choose('Repeat orders',x=>x.opportunity.regular?3:x.opportunity.office?2:BUYERS[x.lead.buyerType].cateringScore>=30?1:0,
    x=>x.opportunity.regular?x.opportunity.evidence:x.opportunity.office?'Potential recurring lunch account. Confirm the meeting schedule and who places orders.':BUYERS[x.lead.buyerType].why)
  choose('Account value',x=>x.opportunity.large,x=>x.opportunity.evidence)
  choose('First order',x=>x.opportunity.reach+1,x=>x.opportunity.reach>=2?'A named contact is listed on the website.':x.opportunity.evidence)
  while(picks.length<3){
    const n=picks.length
    choose('Strong fit',x=>x.score,x=>x.opportunity.evidence)
    if(n===picks.length)break
  }
  return picks
}

export function inVertical(row:Scored,key:string){
  if(!key||row.vertical?.key===key)return true
  // Medical offices also appear in the office drill-down. Never duplicate a place.
  return key==='offices'&&['medical_practice','dental_office','physical_therapy'].includes(row.lead.buyerType)
}
export function buyerCounts(rows:Scored[]){
 const counts=new Map<string,number>()
 for(const {lead} of rows)counts.set(lead.buyerType,(counts.get(lead.buyerType)||0)+1)
 return [...counts].sort(([a],[b])=>BUYERS[a].label.localeCompare(BUYERS[b].label))
}

export function searchTypes(chosen:string[]){
 const types=VERTICALS.filter(v=>chosen.includes(v.key)).flatMap(v=>v.types)
 if(chosen.includes('offices'))types.push('dental_office')
 // Let a specific professional listing win over a generic HQ result.
 return [...new Set(types)].sort((a,b)=>Number(a==='corporate_office')-Number(b==='corporate_office'))
}
