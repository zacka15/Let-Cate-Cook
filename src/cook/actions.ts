import type {Scored} from './engine'
import {safeBuyer,contactOptions,type Listing} from './plan'

export function kitchenName(listing:Listing){
 const [line,city='']=listing.address.split(',').map(s=>s.trim())
 const street=line.replace(/^\d+[\w-]*\s+/,'').replace(/\s+(?:#|suite|ste\.?|unit)\s*.*$/i,'').replace(/\bLn\.?$/i,'Lane').replace(/\bPike$/i,'Pike')
 let brand=listing.name.trim()
 const lower=brand.toLowerCase()
 for(const suffix of [city,street,'Donelson']){
   if(!suffix)continue
   for(const sep of [' - ',' – ',' — ',' | ',' in ',' • ',' ']){
     if(lower.endsWith(sep+suffix.toLowerCase())){brand=brand.slice(0,-(sep+suffix).length).trim();break}
   }
 }
 return {brand,subject:brand.replace(/\s+Italia$/i,''),street:/^\d/.test(line)?street:'',city}
}
export function draftEmail(listing:Listing,row:Scored,sample:boolean){
 const {brand,subject,street,city}=kitchenName(listing)
 const type=row.lead.buyerType
 const buyer=safeBuyer(row.prospect.research??undefined)
 const first=buyer?.name.split(' ')[0]
 const partner=['event_venue','wedding_venue','hotel'].includes(type)
 const occasion=type==='hospital'?'staff appreciation lunches and department meetings':
  ['university','school'].includes(type)?'campus events, faculty lunches and student programs':
  type==='athletics'?'pregame meals and team travel':
  type==='title_closing'?'closing days and client meetings':
  type==='law_firm'?'depositions and client meetings':
  row.vertical?.key==='healthcare'?'staff lunches and rep visits':'team lunches, meetings and events'
 const tasting=sample||/\s+Italia$/i.test(brand)
 const ask=partner?'Do you keep a list of catering partners for clients? We’d love to learn how to be considered and bring your events team a tasting.':
  tasting?'We’d love to bring lunch for you and a few of the team at '+row.lead.name+' to try, on us. If it’s a fit, we’d love to be an option for future '+occasion+'.':
  'Who coordinates '+occasion+' at '+row.lead.name+'? I’d be happy to share our menu.'
 const title=partner?'Catering partners':tasting?'Complimentary lunch':'Group meals'
 return 'Subject: '+subject+' catering: '+title+'\n\nHi '+(first||'there')+',\n\nI’m Zack with '+brand+(street?' on '+street:'')+'. We’re getting the word out about our catering'+(city?' in '+city:' around town')+'.\n\n'+ask+((partner||tasting)?'\n\nWould sometime early next week work?':'')+'\n\nThank you,\nZack'
}

export function staffLabel(row:Scored){
 const a=row.prospect.research?.assessment
 const h=a?.headcount
 return !a?.site_mismatch&&!a?.located_elsewhere?.length&&h&&/employees?|staff|team members?|workers?|personnel|associates?/i.test(h.what)?h.value+' '+h.what+' reported':''
}
export function csv(rows:Scored[]){
 const cell=(x:unknown)=>{
   const v=String(x??'')
   return '"'+(/^\s*[=+\-@]/.test(v)?"'":'')+v.replace(/"/g,'""')+'"'
 }
 return [['Organization','Buyer type','Locations','Fit','Reported size','Buyer','Role','Safe published email','Source','Phone','Sample status','Research'],
 ...rows.map(row=>{
   const r=row.prospect.research??undefined
   const buyer=row.opportunity.held?undefined:safeBuyer(r)
   const named=buyer??(row.opportunity.held?undefined:contactOptions(r).people[0])
   return [row.lead.name,row.label,row.locations.map(l=>l.address).join(' | '),row.score,staffLabel(row),named?.name,named?.title,buyer?.email,named?.source,r?.phone,row.drop.reason,row.opportunity.held?'Review':buyer?'Reoon safe':r?'Unverified':'Pending']
 })].map(line=>line.map(cell).join(',')).join('\r\n')
}
export function download(rows:Scored[]){
 const a=document.createElement('a')
 a.href=URL.createObjectURL(new Blob(['\uFEFF',csv(rows)],{type:'text/csv;charset=utf-8'}))
 a.download='cate-prospects.csv'
 a.click()
 setTimeout(()=>URL.revokeObjectURL(a.href),1000)
}
