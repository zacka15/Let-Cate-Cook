import {createClient} from '@supabase/supabase-js'
import {buildCustomerIndex,orgKey,routeBuyers} from './customer-keys.mjs'
import {checkInbox} from './buyer-inbox.mjs'
import {researchProspect,verifyEmail} from './research.mjs'
import {blobReserve,reoonCap,reoonUsage} from './usage.mjs'
import {lookupRestaurant,findRestaurants,searchNearbyOrganizations,searchTerritory,monthlyCaps,PlacesError,SEGMENTS,BUYER_KEYS} from './google-places.mjs'

export const json=(body,status=200)=>new Response(JSON.stringify(body),{status,headers:{'Content-Type':'application/json','Cache-Control':'no-store'}})
export const STATUS={invalid:400,not_found:404,cap_reached:429,google_quota:503,rejected:502,unavailable:503}
const INTERNAL_ROLES=['owner','admin','member']

export async function readCommand(request){
 const reader=request.body?.getReader();if(!reader)throw new Error('Missing body')
 let size=0;const chunks=[]
 try{for(;;){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>2048)throw new RangeError('Body too large');chunks.push(value)}}catch(error){await reader.cancel().catch(()=>{});throw error}finally{reader.releaseLock()}
 const value=JSON.parse(Buffer.concat(chunks).toString('utf8'))
 if(!value||typeof value!=='object'||Array.isArray(value))throw new Error('Invalid command')
 const keys=Object.keys(value).sort().join(',')
 if(value.action==='usage'&&keys==='action')return value
 if(value.action==='desk'&&keys==='action')return value
 if(value.action==='inbox'&&keys==='action,prospectId,restaurantId'&&[value.restaurantId,value.prospectId].every(id=>
    typeof id==='string'&&/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i.test(id)))return value
 if(value.action==='customers'&&(keys==='action'||(keys==='action,restaurantId'&&typeof value.restaurantId==='string'&&/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i.test(value.restaurantId))))return value
 if(value.action==='research'&&keys==='action,placeId'&&typeof value.placeId==='string')return value
 if(value.action==='verify'&&keys==='action,email'&&typeof value.email==='string')return value
 if(value.action==='territory'&&['action,latitude,longitude,radiusMiles','action,buyerTypes,latitude,longitude,radiusMiles'].includes(keys)
  &&[value.latitude,value.longitude,value.radiusMiles].every(Number.isFinite)&&(value.buyerTypes===undefined||Array.isArray(value.buyerTypes)&&value.buyerTypes.length<=BUYER_KEYS.length))return value
 if(value.action==='restaurant'&&keys==='action,placeId'&&typeof value.placeId==='string')return value
 if(value.action==='find'&&keys==='action,query'&&typeof value.query==='string')return value
 if(value.action==='nearby'&&['action,latitude,longitude,radiusMiles','action,latitude,longitude,radiusMiles,segments'].includes(keys)
  &&[value.latitude,value.longitude,value.radiusMiles].every(Number.isFinite)&&(value.segments===undefined||Array.isArray(value.segments)&&value.segments.length<=SEGMENTS.length))return value
 throw new Error('Invalid command')
}

// Supabase can return fewer rows than requested. A short page is not proof
// of completion. Discard the whole index if any page is missing or changes.
async function completeRows(query){
 const rows=[]
 let total
 do{
  const {data,count,error}=await query().order('id').range(rows.length,rows.length+499)
  if(error||!Array.isArray(data)||!Number.isSafeInteger(count)||count<0||
    (total!==undefined&&count!==total)||(!data.length&&rows.length<count)){
   throw new PlacesError('unavailable','Customer and opt-out checks could not be completed.')
  }
  total=count
  rows.push(...data)
 }while(rows.length<total)
 if(rows.length!==total||rows.some(row=>!row?.id)||new Set(rows.map(row=>row.id)).size!==total)
  throw new PlacesError('unavailable','Customer data changed. Retry the check.')
 return rows
}

// POST /api/places - internal Cate team only. The API key and usage caps stay server-side.
export async function handleGooglePlaces(request,config,{makeClient=createClient,fetch=globalThis.fetch,lookup=lookupRestaurant,search=searchNearbyOrganizations,territory=searchTerritory}={}){
 if(request.method!=='POST')return json({error:'POST required'},405)
 const authorization=request.headers.get('authorization')||''
 if(!/^Bearer [^\s]+$/i.test(authorization)||authorization.length>10000)return json({error:'Sign in to use Google Places search'},401)
 if(request.headers.get('content-type')?.split(';')[0].trim().toLowerCase()!=='application/json')return json({error:'JSON required'},415)
 let command
 try{command=await readCommand(request)}catch(error){return json({error:error instanceof RangeError?'Request too large':'Invalid Google Places request'},error instanceof RangeError?413:400)}
 if(!config.url||!config.anonKey||!config.serviceKey)return json({error:'Team access is not configured'},503)
 let service,caller,teamId
 try{
  caller=makeClient(config.url,config.anonKey,{auth:{persistSession:false,autoRefreshToken:false},global:{headers:{Authorization:authorization}}})
  const auth=await caller.auth.getUser(authorization.slice(7))
  const userId=auth.data?.user?.id
  if(auth.error||!userId)return json({error:'Sign in to use Google Places search'},401)
  service=makeClient(config.url,config.serviceKey,{db:{schema:'lcc'},auth:{persistSession:false,autoRefreshToken:false}})
  const member=await service.from('profiles').select('id,org_id').eq('auth_user_id',userId).in('role',INTERNAL_ROLES).limit(1)
  if(member.error)return json({error:'Unable to verify team access'},503)
  if(!member.data?.length)return json({error:'Google Places search is for the Cate team'},403)
  teamId=member.data[0].org_id
 }catch{return json({error:'Unable to verify team access'},503)}
 const caps={...monthlyCaps(config.env),reoon:reoonCap(config.env)}
 // Netlify and Vite share a single Reoon ledger with Preview. Server-only
 // installations without a Blob adapter use the database ledger. Never
 // switch ledgers on an error or when a configured store is unavailable.
 const sharedBudget=Object.hasOwn(config,'reoonStore')
 const reserve=async sku=>{
  if(sku==='reoon'&&sharedBudget){
   if(!config.reoonStore)throw new PlacesError('unavailable','Cannot check the verification budget.')
   return blobReserve(config.reoonStore,caps)(sku)
  }
  const result=sku==='reoon'
   ?await service.rpc('reserve_reoon_call',{monthly_cap:caps.reoon})
   :await service.rpc('reserve_google_places_call',{target_sku:sku,monthly_cap:caps[sku]})
  if(result.error||typeof result.data!=='boolean')throw new PlacesError('unavailable','Unable to check the usage budget. No credits were requested.')
  return result.data===true
 }
 try{
  if(command.action==='customers'||command.action==='inbox'||command.action==='desk'){
   const {restaurantId}=command
   const desk=command.action==='desk'
   if(!desk&&!restaurantId)return json({error:'Choose a restaurant before checking buyers.'},400)
   if(!teamId)return json({error:'Cannot verify your team.'},403)
   const {data:locationMap,error}=await service.rpc('team_location_map',{target_org:teamId})
   if(error||!locationMap||Array.isArray(locationMap)||typeof locationMap!=='object')
    throw new PlacesError('unavailable','The portfolio check could not be completed.')
   if(!desk&&!Object.hasOwn(locationMap,restaurantId))return json({error:'Restaurant is outside your team.'},403)
   if(command.action==='inbox'){
    if(!locationMap[restaurantId])return json({error:'Link this restaurant to its Cate location before checking mail.'},409)
    try{return json(await checkInbox(caller,restaurantId,locationMap[restaurantId],command.prospectId))}
    catch{return json({error:'Could not check the linked Cate mailbox. Open Cate to review the conversation.'},503)}
   }
   // The existing Cate account lookup stays server-side. Only check saved
   // prospects visible under the caller's own row-level policies.
   const cate=makeClient(config.url,config.serviceKey,{db:{schema:'public'},auth:{persistSession:false,autoRefreshToken:false}})
   const team=caller.schema('lcc')
   const [accounts,prospects,claims,orders]=await Promise.all([
    completeRows(()=>cate.from('accounts')
     .select('id,name,status,segment,domain,website,primary_location_id,toast_order_count,toast_last_ordered_at',{count:'exact'})
     .or('toast_order_count.gt.0,status.eq.do_not_contact,status.eq.active,status.eq.churned')),
    completeRows(()=>team.from('sales_prospects')
     .select('id,name,restaurant_id,google_place_id,website:research->>website',{count:'exact'})
     .eq(desk?'org_id':'restaurant_id',desk?teamId:restaurantId)),
    completeRows(()=>team.from('sales_prospects')
     .select('id,restaurant_id,google_place_id,status',{count:'exact'}).eq('org_id',teamId).in('status',['queued','contacted','won'])),
    completeRows(()=>team.from('sales_activities')
     .select('id,contact_name',{count:'exact'}).eq('org_id',teamId).eq('kind','order'))])
   const payers=new Set(orders.map(o=>orgKey(o.contact_name)).filter(Boolean))
   const index=buildCustomerIndex(accounts,{})
   const grouped=new Map()
   for(const p of prospects){
    const kitchen=desk?p.restaurant_id:restaurantId
    if(!Object.hasOwn(locationMap,kitchen))return json({error:'Refresh the portfolio to check every branch.'},409)
    if(!grouped.has(kitchen))grouped.set(kitchen,[])
    grouped.get(kitchen).push(p)
   }
   const decisions=[...grouped].flatMap(([id,rows])=>routeBuyers({restaurantId:id,locationMap,index,prospects:rows,claims,payers}))
   return json({checked:true,decisions})
  }
  if(command.action==='usage'){
   const [usage,checks]=await Promise.all([service.rpc('google_places_usage_this_month'),sharedBudget
    ?reoonUsage(config.reoonStore).then(data=>({data})):service.rpc('reoon_usage_this_month')])
   if(usage.error||checks.error||!Number.isSafeInteger(checks.data)||checks.data<0)throw new PlacesError('unavailable','Usage could not be loaded.')
   return json({usage:{...Object.fromEntries((usage.data||[]).map(r=>[r.sku,r.used])),reoon:checks.data},caps})
  }
  if(command.action==='verify')return json(await verifyEmail(command.email,{reoonKey:config.reoonKey,fetch,reserve}))
  if(!config.apiKey)return json({error:'Google Places is not configured'},503)
  const options={apiKey:config.apiKey,fetch,reserve}
  if(command.action==='research')return json(await researchProspect({placeId:command.placeId},options))
  const center={latitude:command.latitude,longitude:command.longitude}
  const result=command.action==='find'?await findRestaurants(command.query,options)
   :command.action==='restaurant'?{restaurant:await lookup(command.placeId,options)}
   :command.action==='territory'?await territory({center,radiusMiles:command.radiusMiles,buyerTypes:command.buyerTypes},options)
   :await search({center:{latitude:command.latitude,longitude:command.longitude},radiusMiles:command.radiusMiles,segments:command.segments},options)
  return json(result)
 }catch(error){
  if(error instanceof PlacesError)return json({error:error.message,code:error.code},STATUS[error.code]||503)
  return json({error:'The provider or usage counter is unavailable. Try again later.'},503)
 }
}
