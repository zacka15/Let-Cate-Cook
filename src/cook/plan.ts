import {sharedMailbox, personalForms} from '../../server/mailbox.mjs'
import type {PlaceRestaurant, TerritoryOrganization} from '../places'
import type {Research} from '../store'

export type Listing = PlaceRestaurant & { kitchen?: {perPerson?:number; minimum?:number; radius?:number; portable?:boolean; events?:boolean; sources:string[]} }
export type Lead = TerritoryOrganization
export type Style = 'quick' | 'casual' | 'full'
export type Budget = 'value' | 'mid' | 'premium' | 'unknown'
export type Profile = {style: Style; budget: Budget; additional?: Budget[]; cuisine: string; portable: boolean; balanced: boolean; events: boolean}
export const styles = {quick:'Fast casual', casual:'Sit-down casual', full:'Upscale dining'}
export const budgets = {value:'Under $20',mid:'$20–45',premium:'Over $45',unknown:'Not set'}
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
  const k=p.kitchen, price=k?.perPerson
  return {cuisine,budget:price?(price<20?'value':price<=45?'mid':'premium'):budget,style,balanced,portable:k?.portable??(style!=='full'),events:k?.events??(style==='full'||(style==='casual'&&/italian|trattoria|ristorante|banquet/i.test(cuisine+' '+name)))}
}

// Published addresses must match both the website and the organization domain.
export function contacts(r?:Research) {
  if (!r || r.assessment?.buys_food==='against' || r.assessment?.site_mismatch || r.assessment?.located_elsewhere?.length) return []
  const unique=new Map<string,Research['emails'][number]>()
  for(const item of r.emails) {
    const email=item.email.trim().toLowerCase()
    const domain=email.split('@')[1]
    const source=safeURL(item.source)
    if(!source||item.role||sharedMailbox(email)||!item.onDomain||!/^[^\s@]+@[^\s@]+\.[a-z]{2,}$/i.test(email))continue
    const host=new URL(source).hostname.replace(/^www\./,'')
    if(!domain||!r.domain||!(host===r.domain||host.endsWith('.'+r.domain))||!(domain===r.domain||domain.endsWith('.'+r.domain))) continue
    unique.set(email,{...item,email,source})
  }
  return [...unique.values()].sort((a,b)=>Number(!!r.people.find(p=>p.email===b.email))-Number(!!r.people.find(p=>p.email===a.email)))
}


export type ContactOption = {email:string; source:string; kind:'Published'|'Guessed'|'Web source'}
export function contactOptions(r?:Research) {
  const people: {name:string; title:string; source:string; options:ContactOption[]}[]=[]
  if(!r?.domain||r.assessment?.site_mismatch||r.assessment?.located_elsewhere?.length||r.assessment?.buys_food==='against') return {people}
  const listed=contacts(r)
  const onSite=(url:string)=>{
    const link=safeURL(url)
    if(!link)return false
    const host=new URL(link).hostname
    return host===r.domain||host.endsWith('.'+r.domain)
  }
  const owners=new Map<string,Set<number>>()
  r.people.forEach((p,i)=>{
    for(const value of [p.email,...(p.guesses||[])]){
      if(!value)continue
      const email=value.trim().toLowerCase()
      const indices=owners.get(email)||new Set<number>()
      indices.add(i)
      owners.set(email,indices)
    }
  })
  // Re-validate old results. A vendor guess or a cached pattern alone is insufficient.
  const formats=new Set<string>()
  for(const p of r.people){
    if(!onSite(p.source)||!p.email||!listed.some(e=>e.email===p.email)||owners.get(p.email)?.size!==1)continue
    for(const [format,local] of Object.entries(personalForms(p.name))){
      if(p.email===local+'@'+r.domain)formats.add(format)
    }
  }
  const pattern=formats.size===1?[...formats][0]:null
  for(const person of r.people){
    const forms=personalForms(person.name)
    if(!Object.keys(forms).length)continue
    if(!person.name?.trim()||!person.title?.trim()||!onSite(person.source))continue
    const options:ContactOption[]=[]
    const found=listed.find(e=>Object.values(forms).includes(e.email.split('@')[0])&&e.email===person.email?.toLowerCase()&&owners.get(e.email)?.size===1)
    if(found) options.push({email:found.email,source:found.source,kind:'Published'})
    else for(const candidate of person.guesses||[]){
      const email=candidate.toLowerCase().trim()
      if(!pattern||email!==forms[pattern]+'@'+r.domain||sharedMailbox(email))continue
      if(!/^[a-z0-9._-]+@[a-z0-9.-]+\.[a-z]{2,}$/i.test(email)||email.split('@')[1]!==r.domain||
        owners.get(email)?.size!==1||listed.some(e=>e.email===email)||options.some(e=>e.email===email))continue
      options.push({email,source:person.source,kind:'Guessed'})
    }
    people.push({name:person.name,title:person.title,source:person.source,options})
  }
  return {people}
}

export function canCheck(r:Research|undefined,address:string){
  const {people}=contactOptions(r)
  return people.flatMap(p=>p.options).some(x=>x.email===address)
}

// A user-sourced match stays separate from the website's published contacts.
export type WebContact={name:string;email:string;source:string}
export function webMatch(r:Research|undefined,input:WebContact){
  if(!r?.domain||r.assessment?.site_mismatch||r.assessment?.located_elsewhere?.length||r.assessment?.buys_food==='against')return false
  const source=safeURL(input.source)
  const email=input.email.trim().toLowerCase()
  if(!source||sharedMailbox(email)||!Object.values(personalForms(input.name)).some(local=>email===local+'@'+r.domain))return false
  const host=new URL(source).hostname
  return (host===r.domain||host.endsWith('.'+r.domain))&&!r.people.some(p=>p.email?.toLowerCase()===email&&p.name.toLowerCase()!==input.name.trim().toLowerCase())
}

export function safeBuyer(r?:Research){
 for(const p of contactOptions(r).people){
   const option=p.options.find(o=>o.kind==='Published'&&r?.verified?.[o.email]?.safe===true&&r.verified[o.email].status==='safe')
   if(option)return {...p,email:option.email,source:option.source}
 }
}
