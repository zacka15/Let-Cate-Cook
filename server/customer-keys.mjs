import {specialtyFor} from './buyer-segments.mjs'
// Matching prospects to organizations that already order from a Cate restaurant.
// All customer matching happens on the server. Never send the index to the browser.

// Words that don't identify an organization.
const NOISE=new Set(['the','inc','llc','llp','pllc','pc','co','corp','corporation','company','ltd','group','nashville','tn','tennessee','of','and','at'])
const ORG_HINT=/\b(inc|llc|llp|pllc|corp|company|group|partners|associates|capital|law|title|bank|church|school|university|college|hospital|health|healthcare|medical|clinic|foundation|institute|association|alliance|society|agency|studio|creative|design|consulting|realty|insurance|cpa|cpas|services|solutions|systems|labs|media|ministries)\b/i

// "Campaignmonitor (Teresa Travis)" -> "campaignmonitor"; "Wagon Wheel Title" -> "wagonwheeltitle"
export function orgKey(name){
 const base=String(name||'').replace(/\([^)]*\)/g,' ').replace(/[—–-].*$/,' ').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g,'')
 return base.replace(/[^a-z0-9 ]/g,' ').split(/\s+/).filter(w=>w&&!NOISE.has(w)).join('')
}
// "https://www.campaignmonitor.com/x" or "campaignmonitor.com" -> "campaignmonitor"
export function domainKey(value){
 const v=String(value||'').trim().toLowerCase();if(!v)return ''
 let host=v;try{host=new URL(v.includes('://')?v:`https://${v}`).hostname}catch{return ''}
 host=host.replace(/^www\./,'')
 if(/^(gmail|yahoo|hotmail|outlook|icloud|aol|me|live|msn|comcast|att|protonmail)\./.test(host))return ''
 const parts=host.split('.');return parts.length>=2?parts[parts.length-2].replace(/[^a-z0-9]/g,''):''
}
// Accounts named after a person ("Kathryn Cox") are private events, not organizations.
export function looksLikeOrganization(account){
 const name=String(account?.name||'').trim()
 if(account?.domain||/\(/.test(name)||ORG_HINT.test(name)||specialtyFor(account||{}))return true
 const words=name.split(/\s+/).filter(Boolean)
 if(words.length===1)return /[a-z]/i.test(name)&&name.length>=3
 return !(words.length<=3&&words.every(w=>/^[A-Z][a-z'’.-]+$/.test(w)))
}

// Index entries: {key, domain, restaurant, orders, last}. Short keys ("kpmg") match only
// an identical name; keys under 4 letters ("csm") match only by website domain.
export function buildCustomerIndex(accounts,locationNames){
 const out=[]
 for(const a of accounts||[]){
  const blocked=a?.status==='do_not_contact'
  const known=a?.status==='active'||a?.status==='churned'||a?.toast_order_count>0
  if(!blocked&&(!known||(!a.website&&!looksLikeOrganization(a))))continue
  const key=orgKey(a.name),domain=domainKey(a.domain)||domainKey(a.website)
  if(!key&&!domain)continue
  // An opt-out is an instruction, even when there is no transaction history.
  if(blocked){out.push({key,domain,blocked:true});continue}
  out.push({key,domain,locationId:a.primary_location_id||null,restaurant:locationNames[a.primary_location_id]||'a Cate restaurant',orders:Number(a.toast_order_count)||0,last:a.toast_last_ordered_at?String(a.toast_last_ordered_at).slice(0,10):null,
   category:specialtyFor(a),lapsed:a.status==='churned'})
 }
 return out
}

// Best match for a prospect: same website domain, or names that start the same way
// ("Vanderbilt" matches "Vanderbilt Hospital"; "Campaignmonitor" matches "Campaign Monitor").
function matchesFor(prospect,index){
 const pk=orgKey(prospect?.name),pd=domainKey(prospect?.website)
 const hits=[]
 for(const e of index||[]){
  const byDomain=pd&&e.domain&&pd===e.domain
  const byName=pk&&e.key&&((e.key.length>=4&&pk===e.key)||e.key.length>=5&&pk.length>=5&&((e.key.length>=6&&pk.startsWith(e.key))||(pk.length>=6&&e.key.startsWith(pk))))
  if(e.blocked){
   if(byDomain||byName||(pk&&pk===e.key))return [{entry:e,exact:true}]
   continue
  }
  if(byDomain||byName)hits.push({entry:e,exact:Boolean(byDomain||pk===e.key)})
 }
 return hits.sort((a,b)=>b.entry.orders-a.entry.orders||(b.entry.last||'').localeCompare(a.entry.last||''))
}

export function matchCustomer(prospect,index){
 return matchesFor(prospect,index)[0]?.entry??null
}

// Only return the next internal decision for prospects belonging to one restaurant.
// A historical account is never evidence of a Cate login or marketing permission.
export function routeBuyers({restaurantId,locationMap,accounts,prospects,claims,index=buildCustomerIndex(accounts,{}),payers=new Set()}){
 const own=locationMap[restaurantId]
 const linked=new Set(Object.values(locationMap).filter(Boolean))
 const busy=new Set(),won=new Set()
 for(const row of claims){
  if(row.restaurant_id===restaurantId)continue
  if(row.status==='won')won.add(row.google_place_id)
  else busy.add(row.google_place_id)
 }
 return prospects.map(p=>{
  const hits=matchesFor(p,index)
  const candidates=hits.filter(h=>h.exact&&own&&h.entry.locationId===own)
  const local=candidates[0]
  const partner=hits.find(h=>h.exact&&own&&linked.has(h.entry.locationId)&&h.entry.locationId!==own)
  const route=hits[0]?.entry.blocked?'blocked'
   :busy.has(p.google_place_id)?'reserved'
   :candidates.length>1?'review'
   :local?.entry.orders>0?'reorder'
   :local?'review'
   :partner?.entry.orders>0||won.has(p.google_place_id)?'network'
   :hits.length||payers.has(orgKey(p.name))?'review':'new'
  const history=(local??partner)?.entry
  // Only this kitchen receives a broad relationship stage. Never expose names,
  // transaction counts, dates or another restaurant's buying patterns.
  const stage=route==='reorder'?{history:history.lapsed?'lapsed':history.orders>1?'repeat':'once',
   ...(history.category?{category:history.category}:{})}:{}
  return {id:p.id,route,orders:history?.orders||0,last:history?.last||'',stage}
 }).sort((a,b)=>b.orders-a.orders||b.last.localeCompare(a.last)||a.id.localeCompare(b.id))
   .map(({id,route,stage})=>({id,route,...stage}))
}
