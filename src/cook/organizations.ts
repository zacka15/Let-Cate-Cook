import type {Lead,Listing} from './plan'
import type {Research} from '../store'
import type {CateCustomer} from '../places'
import {matchCustomer} from '../../server/customer-keys.mjs'

const clean=(s:string)=>s.toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g,' ').trim()
const acronym=(s:string)=>s.split(' ').filter(w=>w&&!['the','of','and','at'].includes(w)).map(w=>w[0]).join('')
const vendor=/\b(?:restaurant|pizzeria|steakhouse|catering|caterers?|taqueria|bar and grill|bakery|bistro|cafe|food truck)\b/i
const competitor=(l:Lead)=>[l.primaryType,...l.types].some(x=>/(?:^|_)(restaurant|catering|caterer|cafe|bakery|meal_takeaway|meal_delivery|food_truck)$/.test(x))||vendor.test(l.name)
function root(l:Lead){
 let n=clean(l.name.split(/\s+[-–—|]\s+/)[0]).replace(/\s+(?:inc|llc|pllc|corp|ltd|corporation|branch|atm|headquarters|hq|main campus)$/,'')
 const bank=n.match(/^(.+?\b(?:bank|credit union))\b/)
 if(bank&&l.buyerType==='bank')return bank[1].replace(/\s+branch$/,'')
 const campus=n.match(/^(.+?\b(?:university|college|medical center|med center|regional hospital|regional medical center))\b/)
 if(campus&&!/^(?:university|college) of /.test(n))n=campus[1]
 return n.replace(/^the /,'').replace(/\bmedical center\b/g,'med center').replace(/\s+(?:building|pavilion|campus|tower|location|department|office|branch)\b.*$/,'').trim()
}

// Google listing labels that describe the entrance, not the organization.
export const tidyName=(name:string)=>name.replace(/\s*[([]\s*(?:employees?|staff|associates?|personnel)\s+(?:only|entrance|access)\s*[)\]]/gi,'').replace(/\s+[-–—|]\s+(?:employees?|staff)\s+(?:only|entrance)\s*$/i,'').trim()||name
export function organizations(listing:Listing,leads:Lead[],facts:Record<string,Research>,radius:number,customers:CateCustomer[]=[]){
 const seen=new Set<string>()
 const valid=leads.map(l=>({...l,name:tidyName(l.name)})).filter(l=>{
   if(!l.placeId||l.placeId===listing.placeId||seen.has(l.placeId)||!(l.distanceMiles>=0&&l.distanceMiles<=radius)||competitor(l)||clean(l.name)===clean(listing.name))return false
   seen.add(l.placeId)
   return true
 })
 const local=clean(listing.address.split(',')[1]||'')
 const known=new Set(valid.map(root))
 const alias=new Map<string,Set<string>>()
 for(const l of valid){
  const name=root(l)
  for(const key of [acronym(name),name.split(' ').map(w=>w[0]).join('')]){
    if(key.length<3||key.length>6)continue
    const set=alias.get(key)??new Set<string>()
    set.add(name);alias.set(key,set)
  }
 }
 // Campus initials are only resolved against unambiguous full school names.
 const campuses=new Map<string,Set<string>>()
 for(const l of valid){
  const name=root(l)
  if(!/\b(university|college)$/.test(name))continue
  const key=acronym(name)
  if(key.length<3)continue
  const names=campuses.get(key)??new Set<string>()
  names.add(name);campuses.set(key,names)
 }
 // An abbreviated state in the campus name can produce two expansions
 // of the same initials. Resolve only when all other words match and the
 // abbreviation is a subsequence of the expanded word.
 const campusNames=new Map<string,string>()
 for(const [initials,names] of campuses){
   const [longest,...rest]=[...names].sort((a,b)=>b.length-a.length)
   const expanded=longest.split(' ')
   if(rest.every(name=>{
     const words=name.split(' ')
     return words.length===expanded.length&&words.every((word,i)=>word===expanded[i]||
       (word.length===2&&expanded[i].startsWith(word[0])&&expanded[i].endsWith(word[1])))
   }))campusNames.set(initials,longest)
 }
 const groups=new Map<string,Lead[]>()
 for(const l of valid){
  let key=root(l)
  if(!key)key=l.placeId
  if(local&&key.endsWith(' of '+local)){
   const short=key.slice(0,-(local.length+4))
   if(short.length>=6&&known.has(short))key=short
  }
  const first=key.split(' ')[0],matches=alias.get(first)
  if(matches?.size===1&&(key===first||/^[A-Z]{3,6}\b/.test(l.name)))key=[...matches][0]
  const city=clean(l.address.split(',').map(x=>x.trim()).filter(Boolean).reverse().find((_,i,a)=>i>0&&/^[A-Z]{2}\s+\d{5}/.test(a[i-1]))||l.address.split(',')[1]||'')
  const full=clean(l.name)
  const medical=/^(?:the )?med(?:ical)? center\b/.test(full)||/\btower med center\b/.test(full)
  if(medical&&['hospital','university','medical_practice','corporate_office','health_admin'].includes(l.buyerType)){
   key='med center '+city
  }else if(/\bhospital\b/.test(full)&&l.buyerType==='hospital'){
   // A parent brand may precede the local hospital name.
   const brand=full.match(/\b([a-z]{5,}) (?:regional )?hospital\b/)?.[1]
   if(brand&&!/^(general|regional|county|memorial|community|children|childrens|specialty|veterinary|health|animal|state|medical|rehabilitation|surgical|teaching|university)$/.test(brand))key='hospital '+brand+' '+city
  }else if(l.buyerType==='university'||l.buyerType==='school'||l.buyerType==='athletics'){
   const initials=(l.name.match(/@\s*([A-Z]{3,6})\b/)||l.name.match(/^([A-Z]{3,6})\b/))?.[1]?.toLowerCase()
   const resolved=campusNames.get(initials||acronym(root(l)))
   if(resolved&&(initials||campuses.get(acronym(root(l)))?.has(root(l))))key=resolved
  }
  if(!key||/^(bank|university|college|hospital|clinic|community bank)$/.test(key))key=l.placeId
  const group=groups.get(key)??[]
  group.push(l);groups.set(key,group)
 }
 return [...groups.values()].filter(group=>!group.some(l=>customers.some(c=>c.placeId===l.placeId)||matchCustomer({name:l.name,website:facts[l.placeId]?.assessment?.site_mismatch?'':facts[l.placeId]?.website},customers))).map(group=>{
   // Prefer the parent listing to a branch, abbreviation or building.
   const weight=(l:Lead)=>Number(clean(l.name)===root(l)&&l.name.length>6)*3+Number(/headquarters|main campus|regional hospital|^med center health\b/i.test(l.name))*4+Number(/^(?:the )?med(?:ical)? center\b/i.test(l.name))*2-Number(/^[A-Z]{3,6}\b/.test(l.name))
   group.sort((a,b)=>weight(b)-weight(a)||a.distanceMiles-b.distanceMiles)
   return group
 })
}
