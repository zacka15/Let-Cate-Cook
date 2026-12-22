// The operator's own customer list for one restaurant (for example a Toast customer export).
// It is parsed and kept in this browser only: never sent to the server, Google or Reoon.
// Matches are flagged as existing customers (win-back), not hidden and not offered samples.
import type {CateCustomer} from '../places'
import {orgKey,domainKey,looksLikeOrganization} from '../../server/customer-keys.mjs'

export type OwnCustomer = CateCustomer & {name:string}

function rows(text:string){
 const out:string[][]=[];let row:string[]=[],cell='',quoted=false
 for(let i=0;i<text.length;i++){
  const c=text[i]
  if(quoted){if(c==='"'&&text[i+1]==='"'){cell+='"';i++}else if(c==='"')quoted=false;else cell+=c;continue}
  if(c==='"')quoted=true
  else if(c===','||c==='\t'){row.push(cell);cell=''}
  else if(c==='\n'||c==='\r'){if(c==='\r'&&text[i+1]==='\n')i++;row.push(cell);if(row.some(x=>x.trim()))out.push(row);row=[];cell=''}
  else cell+=c
 }
 row.push(cell);if(row.some(x=>x.trim()))out.push(row)
 return out
}
const find=(head:string[],re:RegExp)=>head.findIndex(h=>re.test(h))

// Accepts a header row with columns like Company / Customer / Account, Email / Domain / Website,
// Orders, Last order. Without a recognizable header, the first column is the organization name.
export function parseCustomers(text:string,restaurant:string):OwnCustomer[]{
 const all=rows(text.replace(/^\uFEFF/,''));if(!all.length)return []
 const head=all[0].map(h=>h.trim().toLowerCase())
 let name=find(head,/^(company|organi[sz]ation|account|customer|client|business)( name)?$/)
 if(name<0)name=find(head,/company|organi[sz]ation|account name|customer name|client/)
 if(name<0)name=find(head,/^name$/)
 const email=find(head,/e-?mail|domain|website|url/),orders=find(head,/orders?( count)?$|# ?orders|order count|visits/),last=find(head,/last/)
 const hasHead=name>=0||email>=0
 const body=hasHead?all.slice(1):all,col=name>=0?name:0
 const seen=new Set<string>(),out:OwnCustomer[]=[]
 for(const r of body){
  const n=(r[col]||'').trim(),site=email>=0?(r[email]||'').trim():''
  const domain=domainKey(site.includes('@')?site.split('@').pop():site)
  if(!n&&!domain)continue
  if(!looksLikeOrganization({name:n,domain}))continue
  const key=orgKey(n),id=key+'|'+domain
  if((!key&&!domain)||seen.has(id))continue
  seen.add(id)
  const count=orders>=0?parseInt((r[orders]||'').replace(/[^0-9]/g,''),10):NaN
  out.push({name:n,key,domain,restaurant,orders:Number.isFinite(count)?count:1,last:last>=0&&r[last]?.trim()?r[last].trim().slice(0,10):null})
 }
 return out
}

const storeKey=(placeId:string)=>'lcc.own-customers.'+placeId
export function loadCustomers(placeId:string):OwnCustomer[]{
 try{const v=JSON.parse(localStorage.getItem(storeKey(placeId))||'[]');return Array.isArray(v)?v:[]}catch{return []}
}
export function saveCustomers(placeId:string,list:OwnCustomer[]){
 try{if(list.length)localStorage.setItem(storeKey(placeId),JSON.stringify(list));else localStorage.removeItem(storeKey(placeId));return true}catch{return false}
}
