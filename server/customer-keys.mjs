// Matching prospects to organizations that already order from a Cate restaurant.
// Pure functions, shared by the server (which builds the index from Cate's accounts)
// and the browser (which matches prospects against it). No customer data lives here.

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
 if(account?.domain||/\(/.test(name)||ORG_HINT.test(name))return true
 const words=name.split(/\s+/).filter(Boolean)
 if(words.length===1)return /[a-z]/i.test(name)&&name.length>=3
 return !(words.length<=3&&words.every(w=>/^[A-Z][a-z'’.-]+$/.test(w)))
}

// Index entries: {key, domain, restaurant, orders, last}. Short keys ("kpmg") match only
// an identical name; keys under 4 letters ("csm") match only by website domain.
export function buildCustomerIndex(accounts,locationNames){
 const out=[]
 for(const a of accounts||[]){
  if(!(a?.toast_order_count>0)||!looksLikeOrganization(a))continue
  const key=orgKey(a.name),domain=domainKey(a.domain||a.website)
  if(!key&&!domain)continue
  out.push({key,domain,restaurant:locationNames[a.primary_location_id]||'a Cate restaurant',orders:a.toast_order_count,last:a.toast_last_ordered_at?String(a.toast_last_ordered_at).slice(0,10):null})
 }
 return out
}

// Best match for a prospect: same website domain, or names that start the same way
// ("Vanderbilt" matches "Vanderbilt Hospital"; "Campaignmonitor" matches "Campaign Monitor").
export function matchCustomer(prospect,index){
 const pk=orgKey(prospect?.name),pd=domainKey(prospect?.website)
 let best=null
 for(const e of index||[]){
  const byDomain=pd&&e.domain&&pd===e.domain
  const byName=pk&&e.key&&((e.key.length>=4&&pk===e.key)||e.key.length>=5&&pk.length>=5&&((e.key.length>=6&&pk.startsWith(e.key))||(pk.length>=6&&e.key.startsWith(pk))))
  if((byDomain||byName)&&(!best||e.orders>best.orders))best=e
 }
 return best
}
