// Read via the caller's session only. Never copy message bodies, subjects,
// addresses, customer IDs or another branch's activity into the sales history.
export async function checkInbox(caller,restaurantId,locationId,prospectId) {
 const saved=await caller.schema('lcc').from('sales_prospects').select('research')
  .eq('restaurant_id',restaurantId).eq('id',prospectId).maybeSingle()
 if(saved.error||!saved.data)throw new Error('Unknown prospect')
 const research=saved.data.research
 const published=new Set((research?.emails||[]).filter(e=>e.onDomain).map(e=>e.email))
 const addresses=[...published].filter(e=>e&&research.verified?.[e]?.status==='safe'&&research.verified[e].safe===true)
 if(!addresses.length)return {matches:[],checked:0,partial:false}
 const matches=new Map()
 let partial=addresses.length>3
 for(const email of addresses.slice(0,3)){
  const {data,error}=await caller.schema('public').rpc('catering_mail_feed',{
   loc:locationId,query:email,status_filter:'all',source_filter:'email',visibility:'incoming',
   before_at:null,before_key:null,selected_key:null,
  })
  if(error||!Array.isArray(data?.rows))throw new Error('Mailbox unavailable')
  if(data.rows.length>30||data.has_more===true||data.next_cursor)partial=true
  for(const row of data.rows.slice(0,30)){
   if(!row||row.location_id!==locationId||row.bounced||row.relevance==='hidden'||!row.all_sources?.includes('email'))continue
   if(!row.received_at||!Number.isFinite(Date.parse(row.received_at))||typeof row.item_key!=='string'||!row.item_key.startsWith('email:'))continue
   if(String(row.email||'').trim().toLowerCase()!==email.toLowerCase())continue
   const key=locationId+'/'+row.item_key+'/'+new Date(row.received_at).toISOString()
   if(key.length>500)continue
   matches.set(key,{key,receivedAt:row.received_at})
  }
 }
 return {matches:[...matches.values()].sort((a,b)=>Date.parse(b.receivedAt)-Date.parse(a.receivedAt)),checked:Math.min(addresses.length,3),partial}
}
