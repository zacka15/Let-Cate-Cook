import {readKitchen} from './research.mjs'
import {createClient} from '@supabase/supabase-js'
import {buildCustomerIndex} from './customer-keys.mjs'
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
 if(value.action==='customers'&&keys==='action')return value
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

// POST /api/places — internal Cate team only. The API key and usage caps stay server-side.
export async function handleGooglePlaces(request,config,{makeClient=createClient,fetch=globalThis.fetch,lookup=lookupRestaurant,search=searchNearbyOrganizations,territory=searchTerritory}={}){
 if(request.method!=='POST')return json({error:'POST required'},405)
 const authorization=request.headers.get('authorization')||''
 if(!/^Bearer [^\s]+$/i.test(authorization)||authorization.length>10000)return json({error:'Sign in to use Google Places search'},401)
 if(request.headers.get('content-type')?.split(';')[0].trim().toLowerCase()!=='application/json')return json({error:'JSON required'},415)
 let command
 try{command=await readCommand(request)}catch(error){return json({error:error instanceof RangeError?'Request too large':'Invalid Google Places request'},error instanceof RangeError?413:400)}
 if(!config.url||!config.anonKey||!config.serviceKey)return json({error:'Team access is not configured'},503)
 let service
 try{
  const caller=makeClient(config.url,config.anonKey,{auth:{persistSession:false,autoRefreshToken:false},global:{headers:{Authorization:authorization}}})
  const auth=await caller.auth.getUser(authorization.slice(7))
  const userId=auth.data?.user?.id
  if(auth.error||!userId)return json({error:'Sign in to use Google Places search'},401)
  service=makeClient(config.url,config.serviceKey,{db:{schema:'lcc'},auth:{persistSession:false,autoRefreshToken:false}})
  const member=await service.from('profiles').select('id').eq('auth_user_id',userId).in('role',INTERNAL_ROLES).limit(1)
  if(member.error)return json({error:'Unable to verify team access'},503)
  if(!member.data?.length)return json({error:'Google Places search is for the Cate team'},403)
 }catch{return json({error:'Unable to verify team access'},503)}
 const caps={...monthlyCaps(config.env||{}),reoon:reoonCap(config.env)}
 const reserve=async sku=>{
  const result=await service.rpc('reserve_google_places_call',{target_sku:sku,monthly_cap:caps[sku]})
  if(result.error||typeof result.data!=='boolean')throw new PlacesError('unavailable','Usage limit could not be checked, so Google was not called.')
  return result.data===true
 }
 try{
  if(command.action==='customers'){
   // Organizations that already order from a Cate restaurant, for the team only (never in preview).
   const cate=makeClient(config.url,config.serviceKey,{db:{schema:'public'},auth:{persistSession:false,autoRefreshToken:false}})
   const [accounts,locations]=await Promise.all([
    cate.from('accounts').select('name,domain,website,primary_location_id,toast_order_count,toast_last_ordered_at').gt('toast_order_count',0).limit(5000),
    cate.from('locations').select('id,name')])
   if(accounts.error||locations.error)throw new PlacesError('unavailable','Cate customers could not be loaded.')
   return json({customers:buildCustomerIndex(accounts.data,Object.fromEntries((locations.data||[]).map(l=>[l.id,l.name])))})
  }
  if(command.action==='usage'){
   const usage=await service.rpc('google_places_usage_this_month')
   if(usage.error)throw new PlacesError('unavailable','Usage could not be loaded.')
   const reoon=await reoonUsage(config.reoonStore)
   return json({usage:{...Object.fromEntries((usage.data||[]).map(r=>[r.sku,r.used])),reoon},caps})
  }
  // Neither command is a coordinate search. Keep these behind membership
  // validation and reserve credits from the correct provider's counter.
  if(command.action==='verify'){
   if(!config.reoonStore)throw new PlacesError('unavailable','Cannot check the verification budget.')
   return json(await verifyEmail(command.email,{reoonKey:config.reoonKey,fetch,reserve:blobReserve(config.reoonStore,caps)}))
  }
  if(!config.apiKey)throw new PlacesError('unavailable','Google Places is not configured')
  const options={apiKey:config.apiKey,fetch,reserve}
  if(command.action==='research')return json(await researchProspect({placeId:command.placeId},options))
  const center={latitude:command.latitude,longitude:command.longitude}
  const result=command.action==='find'?await findRestaurants(command.query,options)
   :command.action==='restaurant'?{restaurant:await readKitchen(await lookup(command.placeId,options),{fetch})}
   :command.action==='territory'?await territory({center,radiusMiles:command.radiusMiles,buyerTypes:command.buyerTypes},options)
   :await search({center:{latitude:command.latitude,longitude:command.longitude},radiusMiles:command.radiusMiles,segments:command.segments},options)
  return json(result)
 }catch(error){
  if(error instanceof PlacesError)return json({error:error.message,code:error.code},STATUS[error.code]||503)
  return json({error:'The provider or usage counter is unavailable. Try again later.'},503)
 }
}
