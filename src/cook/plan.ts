import type {PlaceRestaurant, TerritoryOrganization} from '../places'
import type {Research} from '../store'

export type Listing = PlaceRestaurant
export type Lead = TerritoryOrganization
export type Style = 'quick' | 'casual' | 'full'
export type Budget = 'value' | 'mid' | 'premium' | 'unknown'
export type Profile = {style: Style; budget: Budget; cuisine: string; portable: boolean; balanced: boolean; events: boolean}
export const styles = {quick:'Fast casual', casual:'Sit-down casual', full:'Upscale dining'}
export const budgets = {value:'Under $20',mid:'$20–45',premium:'Over $45',unknown:'Not set'}
export const labels = {office:'Offices',medical:'Medical',sports:'Sports teams',venue:'Event venues',campus:'Education',hotel:'Hotels'}
export type Group = keyof typeof labels
export type Audience = {group:Group; kinds:string[]; role:string; occasion:string; why:string; question:string}
export type Candidate = {lead: Lead; audience: Audience; score:number; hold:string; tasting:boolean; reason:string}
export const miles = [3,5,10,15,20,30]
export const trimAddress = (s:string) => s.replace(/, (USA|United States)$/,'')
export function normalizeQuery(raw:string) {
  const q=raw.trim().replace(/\s+/g,' ')
  if (/^[\d\s().+-]+$/.test(q) && q.length) {
    const digits=q.replace(/\D/g,'').replace(/^1(?=\d{10}$)/,'')
    if (digits.length!==10) throw new Error('Enter all 10 digits, including the area code.')
    return '+1 '+digits
  }
  if(q.length<2 || q.length>120) throw new Error('Enter your restaurant name and city, or its US phone number.')
  return q
}
export function safeURL(raw?:string|null) {
  if(!raw) return ''
  try { const url=new URL(raw); return ['http:','https:'].includes(url.protocol) && !url.username && !url.password ? url.href : '' }
  catch {return ''}
}
export function mapsLink(p:Pick<Lead,'placeId'|'name'|'address'>) {
  return 'https://www.google.com/maps/search/?api=1&query='+encodeURIComponent(p.name+' '+p.address)+'&query_place_id='+encodeURIComponent(p.placeId)
}
export function isClosed(p:Listing) {return p.businessStatus?.startsWith('CLOSED')}
export function inferProfile(p:Listing):Profile {
  const types=[...new Set([p.primaryType,...p.types].filter(Boolean))]
  const name=p.name.toLowerCase()
  const has=(...t:string[])=>t.some(k=>types.includes(k))
  const type=types.find(t=>t.endsWith('_restaurant')&&!['fast_food_restaurant','fine_dining_restaurant','brunch_restaurant','breakfast_restaurant','family_restaurant','takeout_restaurant'].includes(t))
  const cue=name.match(/\b(greek|mediterranean|italian|mexican|indian|thai|japanese|korean|chinese|pizza|barbecue|bbq|vegan|salad|seafood|sandwich|sushi)\b/)?.[0]
  const cuisine=(type?.replace('_restaurant','').replace(/_/g,' ')||cue||(has('steak_house')?'steakhouse':has('bakery')?'bakery':has('cafe')?'café':''))
    .replace(/\b\w/g,s=>s.toUpperCase()).replace('Bbq','BBQ')
  const budget:Budget=({PRICE_LEVEL_INEXPENSIVE:'value',PRICE_LEVEL_MODERATE:'mid',PRICE_LEVEL_EXPENSIVE:'premium',PRICE_LEVEL_VERY_EXPENSIVE:'premium'} as Record<string,Budget>)[p.priceLevel]||'unknown'
  const style:Style=has('fine_dining_restaurant','steak_house')||budget==='premium'?'full':
    budget==='value'||has('fast_food_restaurant','sandwich_shop','meal_takeaway','salad_shop')&&budget==='unknown'||/street food|\bbowls?\b|fast casual/.test(name)?'quick':'casual'
  const balanced=/\b(greek|mediterranean|salads?|healthy|grain bowls?|poke|vegan)\b/i.test(cuisine+' '+name)||has('salad_shop','health_food_restaurant')
  // Dining style is a suggestion. Verify actual catering formats before making an offer.
  return {cuisine,budget,style,balanced,portable:style!=='full',events:style==='full'||(style==='casual'&&/italian|trattoria|ristorante|banquet/i.test(cuisine+' '+name))}
}

// The prior lunch pilot supports testing office repeat occasions first.
// Imported segments were sparse. These are hypotheses, never order probabilities.
export function audiences(p:Profile):Audience[] {
  const elevated=p.style==='full'||p.budget==='premium'
  const value=p.budget==='value'
  const office:Audience={group:'office',kinds:['corporate_office','law_firm'],role:elevated?'Executive assistant':'Office manager',
    occasion:elevated?'Client dinners and leadership meetings':value?'Recurring team lunches':'Client meetings and staff lunches',
    why:elevated?'A hosted client meeting can support a higher spend per guest. Ask about their next presentation.':
      value?'A lower per-person price makes a standing lunch easier to repeat. Ask which day the team is together.':
      'One organizer can book several departments. Start with the next meeting and ask how often they order.',
    question:elevated?'Who coordinates meals for client visits or leadership meetings?':'Who handles team lunches, and which days bring the most people into the office?'}
  const medical:Audience={group:'medical',kinds:['medical_practice','dental_office'],role:'Practice manager',
    occasion:'Staff lunches and rep visits',why:'A short lunch window favors individually packed meals. Confirm the practice’s outside-food and rep policies.',
    question:'Does the practice accept catered staff lunches, and who coordinates them?'}
  const sports:Audience={group:'sports',kinds:['athletics'],role:'Team operations director',occasion:'Training days and travel meals',
    why:'Portable meals with protein and sides could fit training schedules. Confirm portions, dietary needs and delivery windows with team staff.',
    question:'Who plans team meals for training days or away trips? I’d like to learn about portions and timing before suggesting a menu.'}
  const venue:Audience={group:'venue',kinds:['wedding_venue','event_venue'],role:'Venue sales director',occasion:'Weddings and rehearsal dinners',
    why:'A venue that allows outside catering may refer multiple events. Confirm its vendor rules and staffing needs before offering a tasting.',
    question:'Are you reviewing outside caterers for weddings or rehearsal dinners? Who manages your preferred vendor list?'}
  const campus:Audience={group:'campus',kinds:['university'],role:'Department events coordinator',
    occasion:elevated?'Alumni and donor receptions':'Department meetings and orientations',
    why:'Ask one department about its next gathering. Campus dining contracts can limit outside catering.',
    question:'Which department coordinates upcoming events, and are outside caterers eligible?'}
  const hotel:Audience={group:'hotel',kinds:['hotel'],role:'Group sales manager',occasion:'Group dinners and guest referrals',
    why:'Look for properties that refer private groups off-site or allow outside food in meeting rooms.',
    question:'When a visiting group needs a dinner or a meeting meal, do you recommend local restaurant partners?'}
  const menu = [office]
  if(p.portable && !elevated) menu.push(medical)
  if(p.balanced && p.portable && !elevated) menu.push(sports)
  if(p.events) menu.push(venue)
  if(p.events || elevated) menu.push(hotel)
  menu.push(campus)
  // Cover three distinct paths while keeping provider use predictable.
  const priority:Group[] = p.events && (elevated||p.style==='casual') ? ['venue','office',...(p.balanced && p.portable && !elevated ? ['sports' as const] : []),'hotel','campus','medical']
    : ['office','medical','sports','venue','campus','hotel']
  return menu.sort((a,b)=>priority.indexOf(a.group)-priority.indexOf(b.group)).slice(0,3)
}

export function decision(a:Audience, lead:Lead, research?:Research) {
  const evidence=research?.assessment
  const mismatch=evidence?.site_mismatch || evidence?.located_elsewhere?.length
  const hold=mismatch?'The website may describe another location. Confirm this branch before outreach.':
    evidence?.buys_food==='against'?'Check the outside-food policy or business status before any outreach.':''
  const size=evidence?.headcount
  const meal=evidence?.signals?.some(s=>['catering','rep_lunch','staff_meals','vendor_list'].includes(s.kind)&&s.weight>0)
  const headcount=size && /^(employees|staff|people|attendees|team members|participants)$/i.test(size.what) && size.value>=25
  const partner=a.group==='venue'||a.group==='hotel'
  const tasting=!!(!hold&&!partner&&lead.distanceMiles<=10&&(meal||headcount))
  const reason=hold||(partner?'Ask about outside vendors before spending money on a tasting.':
    tasting?(meal?'Their website mentions catered meals or food vendors.':'Their website signals a group of at least 25. ')+
    ' Confirm the organizer, next date and budget before bringing samples.':
    'Start with a menu. Confirm an upcoming occasion, group size and decision-maker before offering food.')
  return {hold,tasting,reason,meal,headcount}
}

export function rank(listing:Listing,profile:Profile,radius:number,results:Lead[],facts:Record<string,Research>) {
  const mix=audiences(profile), seen=new Set<string>(), ranked:Candidate[]=[]
  for(const lead of results) {
    if(!lead.placeId||!lead.name||lead.placeId===listing.placeId||seen.has(lead.placeId)||!Number.isFinite(lead.distanceMiles)||lead.distanceMiles<0||lead.distanceMiles>radius) continue
    if(!Number.isFinite(lead.location?.latitude)||!Number.isFinite(lead.location?.longitude))continue
    const audience=mix.find(a=>a.kinds.includes(lead.buyerType))
    if(!audience) continue
    seen.add(lead.placeId)
    const research=facts[lead.placeId]
    const {hold,tasting,reason,meal,headcount}=decision(audience,lead,research)
    const score=30-6*mix.indexOf(audience)+Math.max(0,10-lead.distanceMiles)+(meal?10:0)+(headcount?4:0)+(research?.people?.length?2:0)-(hold?100:0)
    ranked.push({lead,audience,score,hold,tasting,reason})
  }
  const sorted=ranked.sort((a,b)=>b.score-a.score || a.lead.name.localeCompare(b.lead.name))
  // Show one viable starting point per audience before the rest of the ranked list.
  const first=mix.map(a=>sorted.find(row=>row.audience===a&&!row.hold)).filter((x):x is Candidate=>!!x)
  return [...first,...sorted.filter(x=>!first.includes(x))]
}

export function contacts(r?:Research) {
  if (!r || r.assessment?.site_mismatch || r.assessment?.located_elsewhere?.length) return []
  const unique=new Map<string,Research['emails'][number]>()
  for(const item of r.emails) {
    const email=item.email.trim().toLowerCase()
    const domain=email.split('@')[1]
    const source=safeURL(item.source)
    if(!source||!item.onDomain||!/^[^\s@]+@[^\s@]+\.[a-z]{2,}$/i.test(email))continue
    const host=new URL(source).hostname.replace(/^www\./,'')
    if(!domain||!r.domain||!(host===r.domain||host.endsWith('.'+r.domain))||!(domain===r.domain||domain.endsWith('.'+r.domain))) continue
    unique.set(email,{...item,email,source})
  }
  return [...unique.values()].sort((a,b)=>Number(!!r.people.find(p=>p.email===b.email))-Number(!!r.people.find(p=>p.email===a.email)))
}

export function offer(p:Profile, group:Group) {
  const food=p.cuisine.trim()?p.cuisine.trim()+' ':''
  if(group==='sports') return food+'team meals with protein and sides'
  if(group==='venue') return food+'menus for private events'
  if(group==='hotel') return food+'group dining options'
  if(p.style==='full'||p.budget==='premium')return food+'menus for hosted meetings and receptions'
  if(p.portable)return (p.budget==='value'?'budget-friendly ':'')+food+'lunches for groups'
  return food+'group menus'
}
export function message(listing:Listing,p:Profile,row:Candidate) {
  if(row.hold)return ''
  const {audience:a,lead}=row
  const proposal=row.tasting?'If there’s a date coming up, I’d be happy to discuss a small tasting with the organizer.':
    a.group==='venue'?'I can share a sample event menu and learn what your vendor review requires.':
    'I’d be happy to send a menu tailored to your group size and budget.'
  return 'Subject: '+a.occasion+' at '+lead.name+'\n\nHi '+lead.name+' team,\n\nI’m reaching out from '+listing.name+'. We offer '+offer(p,a.group)+'. '+a.question+'\n\n'+proposal+'\n\nThank you,\n'+listing.name
}
