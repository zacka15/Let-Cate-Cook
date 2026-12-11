import {timingSafeEqual,createHash} from 'node:crypto'
import {lookupRestaurant,findRestaurants,searchNearbyOrganizations,searchTerritory,monthlyCaps,PlacesError} from './google-places.mjs'
import {researchProspect,verifyEmail} from './research.mjs'
import {readCommand,json,STATUS} from './google-places-http.mjs'

// Preview mode: no database. Access is a shared beta code; the monthly cap is a
// counter in Netlify Blobs, updated with compare-and-swap so two calls can't both
// take the last unit. Same free-tier caps as the database version.
const billingMonth=(now=new Date())=>new Intl.DateTimeFormat('en-CA',{timeZone:'America/Los_Angeles',year:'numeric',month:'2-digit'}).format(now)

export function blobReserve(store,caps,{now=()=>new Date(),attempts=8}={}){
 return async sku=>{
  const key=`${billingMonth(now())}/${sku}`
  for(let i=0;i<attempts;i++){
   const current=await store.getWithMetadata(key,{type:'json',consistency:'strong'})
   const used=Number.isInteger(current?.data?.used)?current.data.used:0
   if(used>=caps[sku])return false
   const write=current
    ?await store.setJSON(key,{used:used+1},{onlyIfMatch:current.etag})
    :await store.setJSON(key,{used:1},{onlyIfNew:true})
   if(write.modified)return true
  }
  throw new PlacesError('unavailable','Usage limit could not be checked, so Google was not called.')
 }
}

export async function usageThisMonth(store,now=new Date()){
 const month=billingMonth(now),out={}
 for(const sku of ['nearby_pro','details_enterprise','text_pro','reoon']){const v=await store.get(`${month}/${sku}`,{type:'json',consistency:'strong'});out[sku]=Number.isInteger(v?.used)?v.used:0}
 return out
}

// Reoon is paid per check: default 300 a month, adjustable with REOON_MONTHLY_CAP.
export const reoonCap=env=>{const v=Number(env.REOON_MONTHLY_CAP);return Number.isInteger(v)&&v>=0&&v<=10000?v:300}

const digest=value=>createHash('sha256').update(String(value)).digest()
const codeMatches=(given,expected)=>timingSafeEqual(digest(given),digest(expected))

// POST /api/places in preview mode. If BETA_ACCESS_CODE is set, header X-Beta-Code must match it.
// Without it, access relies on the Netlify site being private (team login required).
export async function handlePreviewPlaces(request,config,{store,fetch=globalThis.fetch,lookup=lookupRestaurant,search=searchNearbyOrganizations,territory=searchTerritory,research=researchProspect,verify=verifyEmail}={}){
 if(request.method!=='POST')return json({error:'POST required'},405)
 if((config.accessCode&&config.accessCode.length<12)||!config.apiKey||!store)return json({error:'Google Places preview is not configured'},503)
 if(config.accessCode){
  const code=request.headers.get('x-beta-code')||''
  if(!code||code.length>200||!codeMatches(code,config.accessCode))return json({error:'Enter the beta access code'},401)
 }
 if(request.headers.get('content-type')?.split(';')[0].trim().toLowerCase()!=='application/json')return json({error:'JSON required'},415)
 let command
 try{command=await readCommand(request)}catch(error){return json({error:error instanceof RangeError?'Request too large':'Invalid Google Places request'},error instanceof RangeError?413:400)}
 const caps={...monthlyCaps(config.env||{}),reoon:reoonCap(config.env||{})}
 try{
  if(command.action==='usage')return json({usage:await usageThisMonth(store),caps})
  // Cate's customer list stays out of preview mode: it's only matched for signed-in team members.
  if(command.action==='customers')return json({customers:[],preview:true})
  if(command.action==='research')return json(await research({placeId:command.placeId},{apiKey:config.apiKey,fetch,reserve:blobReserve(store,caps)}))
  if(command.action==='verify')return json(await verify(command.email,{reoonKey:config.reoonKey,fetch,reserve:blobReserve(store,caps)}))
  const options={apiKey:config.apiKey,fetch,reserve:blobReserve(store,caps)}
  const center={latitude:command.latitude,longitude:command.longitude}
  const result=command.action==='find'?await findRestaurants(command.query,options)
   :command.action==='restaurant'?{restaurant:await lookup(command.placeId,options)}
   :command.action==='territory'?await territory({center,radiusMiles:command.radiusMiles,buyerTypes:command.buyerTypes},options)
   :await search({center:{latitude:command.latitude,longitude:command.longitude},radiusMiles:command.radiusMiles,segments:command.segments},options)
  return json(result)
 }catch(error){
  if(error instanceof PlacesError)return json({error:error.message,code:error.code},STATUS[error.code]||503)
  return json({error:'Google Places search failed'},503)
 }
}
