import {timingSafeEqual,createHash} from 'node:crypto'
import {lookupRestaurant,findRestaurants,searchNearbyOrganizations,searchTerritory,monthlyCaps,PlacesError} from './google-places.mjs'
import {researchProspect,verifyEmail} from './research.mjs'
import {readCommand,json,STATUS} from './google-places-http.mjs'

import {blobReserve,usageThisMonth,reoonCap} from './usage.mjs'
export {blobReserve,usageThisMonth,reoonCap} from './usage.mjs'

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
  if(command.action==='inbox'||command.action==='desk')return json({error:'Sign in to the Cate team to check relationships.'},403)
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
