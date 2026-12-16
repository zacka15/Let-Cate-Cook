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

export function organizations(listing:Listing,leads:Lead[],facts:Record<string,Research>,radius:number,customers:CateCustomer[]=[]){
 const seen=new Set<string>()
 const valid=leads.filter(l=>{
   if(!l.placeId||l.placeId===listing.placeId||seen.has(l.placeId)||!(l.distanceMiles>=0&&l.distanceMiles<=radius)||competitor(l)||clean(l.name)===clean(listing.name))return false
   seen.add(l.placeId)
   return true
 })
 const alias=new Map<string,Set<string>>()
 for(const l of valid){
  const name=root(l)
  for(const key of [acronym(name),name.split(' ').map(w=>w[0]).join('')]){
    if(key.length<3||key.length>6)continue
    const set=alias.get(key)??new Set<string>()
    set.add(name);alias.set(key,set)
  }
 }
 const groups=new Map<string,Lead[]>()
 for(const l of valid){
  let key=root(l)
  if(!key)key=l.placeId
  const first=key.split(' ')[0],matches=alias.get(first)
  if(matches?.size===1&&(key===first||/^[A-Z]{3,6}\b/.test(l.name)))key=[...matches][0]
  if(/^med center\b/.test(key)&&l.buyerType==='hospital')key='med center '+clean(l.address.split(',')[1]||'')
  if(!key||/^(bank|university|college|hospital|clinic|community bank)$/.test(key))key=l.placeId
  const group=groups.get(key)??[]
  group.push(l);groups.set(key,group)
 }
 return [...groups.values()].filter(group=>!group.some(l=>customers.some(c=>c.placeId===l.placeId)||matchCustomer({name:l.name,website:facts[l.placeId]?.assessment?.site_mismatch?'':facts[l.placeId]?.website},customers))).map(group=>{
   // Prefer the parent listing to a branch, abbreviation or building.
   const weight=(l:Lead)=>Number(clean(l.name)===root(l)&&l.name.length>6)*3+Number(/headquarters|main campus/i.test(l.name))*2-Number(/^[A-Z]{3,6}\b/.test(l.name))
   group.sort((a,b)=>weight(b)-weight(a)||a.distanceMiles-b.distanceMiles)
   return group
 })
}
