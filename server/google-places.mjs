// Google Places API (New) for restaurant lookup and nearby prospect search.
// Field masks are fixed here so every call stays in a known billing SKU:
// - Nearby Search uses only Pro fields (5,000 free calls a month).
// - Restaurant lookup uses Place Details Enterprise fields (1,000 free calls a month)
//   because phone, website, hours and price range are Enterprise fields.
// Every call reserves one unit of a monthly cap before the network request.

export const PLACES_ORIGIN='https://places.googleapis.com'
export const FREE_MONTHLY={nearby_pro:5000,details_enterprise:1000}
// Leave headroom under the free tier for retries and manual console tests.
export const DEFAULT_CAPS={nearby_pro:4500,details_enterprise:900}
export const NEARBY_FIELDS=['places.id','places.displayName','places.formattedAddress','places.location','places.types','places.primaryType','places.businessStatus','places.googleMapsUri'].join(',')
export const RESTAURANT_FIELDS=['id','displayName','formattedAddress','location','types','primaryType','businessStatus','googleMapsUri','nationalPhoneNumber','websiteUri','regularOpeningHours','priceLevel','priceRange'].join(',')

// Buyer segments from the catering plan, as Places Table A types (max 50 per request).
export const SEGMENT_TYPES={
 office:['corporate_office','business_center','coworking_space','accounting','lawyer','insurance_agency','real_estate_agency','bank','consultant','employment_agency','marketing_consultant','government_office','local_government_office','city_hall','courthouse','manufacturer','supplier'],
 medical:['dentist','dental_clinic','doctor','medical_clinic','medical_center','hospital','general_hospital','physiotherapist','chiropractor','veterinary_care'],
 school:['school','primary_school','secondary_school','university','preschool','educational_institution','child_care_agency','church','synagogue','mosque','non_profit_organization','association_or_organization'],
 partner:['event_venue','wedding_venue','banquet_hall','convention_center','hotel','extended_stay_hotel','resort_hotel'],
}
export const SEGMENTS=Object.keys(SEGMENT_TYPES)
const METERS_PER_MILE=1609.344
const placeIdPattern=/^[A-Za-z0-9_-]{10,300}$/

export class PlacesError extends Error{
 constructor(code,message){super(message);this.code=code}
}

export function monthlyCaps(env={}){
 // A configured cap may lower the default but never exceed the free tier.
 const cap=(name,sku)=>{const value=Number(env[name]);return Number.isInteger(value)&&value>=0?Math.min(value,FREE_MONTHLY[sku]):DEFAULT_CAPS[sku]}
 return {nearby_pro:cap('CATE_PLACES_NEARBY_MONTHLY_CAP','nearby_pro'),details_enterprise:cap('CATE_PLACES_DETAILS_MONTHLY_CAP','details_enterprise')}
}

export function milesBetween(a,b){
 const rad=d=>d*Math.PI/180,R=3958.8
 const dLat=rad(b.latitude-a.latitude),dLng=rad(b.longitude-a.longitude)
 const h=Math.sin(dLat/2)**2+Math.cos(rad(a.latitude))*Math.cos(rad(b.latitude))*Math.sin(dLng/2)**2
 return 2*R*Math.asin(Math.min(1,Math.sqrt(h)))
}

const text=(value,max=300)=>typeof value==='string'?value.slice(0,max):''
const point=value=>value&&Number.isFinite(value.latitude)&&Number.isFinite(value.longitude)&&Math.abs(value.latitude)<=90&&Math.abs(value.longitude)<=180?{latitude:value.latitude,longitude:value.longitude}:null
const segmentOf=types=>SEGMENTS.find(segment=>types.some(type=>SEGMENT_TYPES[segment].includes(type)))||null

async function call(url,init,{fetch,reserve,sku,timeoutMs=10000}){
 if(!(await reserve(sku)))throw new PlacesError('cap_reached','This month’s free-tier limit for this Google Places search is used up. It resets on the 1st.')
 let response
 try{response=await fetch(url,{...init,signal:AbortSignal.timeout(timeoutMs)})}catch{throw new PlacesError('unavailable','Google Places did not respond. Try again shortly.')}
 if(response.status===429)throw new PlacesError('google_quota','Google Places quota reached. Check the daily quota in Google Cloud.')
 if(response.status===400||response.status===403)throw new PlacesError('rejected','Google rejected the request. Check that Places API (New) is enabled and the key allows it.')
 if(response.status===404)throw new PlacesError('not_found','No Google place matches that Place ID.')
 if(!response.ok)throw new PlacesError('unavailable','Google Places is unavailable. Try again shortly.')
 try{return await response.json()}catch{throw new PlacesError('unavailable','Google Places returned an unreadable response.')}
}

export async function lookupRestaurant(placeId,{apiKey,fetch=globalThis.fetch,reserve}){
 if(typeof placeId!=='string'||!placeIdPattern.test(placeId))throw new PlacesError('invalid','Enter a valid Google Place ID.')
 const place=await call(`${PLACES_ORIGIN}/v1/places/${encodeURIComponent(placeId)}`,{method:'GET',headers:{'X-Goog-Api-Key':apiKey,'X-Goog-FieldMask':RESTAURANT_FIELDS}},{fetch,reserve,sku:'details_enterprise'})
 const location=point(place?.location)
 if(!location||typeof place.id!=='string')throw new PlacesError('unavailable','Google returned an incomplete place.')
 return {
  placeId:place.id,name:text(place.displayName?.text,200),address:text(place.formattedAddress),location,
  primaryType:text(place.primaryType,80),types:Array.isArray(place.types)?place.types.filter(t=>typeof t==='string').slice(0,30):[],
  businessStatus:text(place.businessStatus,40),phone:text(place.nationalPhoneNumber,40),website:text(place.websiteUri,500),mapsUrl:text(place.googleMapsUri,500),
  hours:Array.isArray(place.regularOpeningHours?.weekdayDescriptions)?place.regularOpeningHours.weekdayDescriptions.filter(t=>typeof t==='string').slice(0,7).map(t=>t.slice(0,120)):[],
  priceLevel:text(place.priceLevel,40),
  priceRange:place.priceRange?{start:place.priceRange.startPrice?.units??null,end:place.priceRange.endPrice?.units??null,currency:text(place.priceRange.startPrice?.currencyCode,3)}:null,
 }
}

export async function searchNearbyOrganizations({center,radiusMiles,segments=SEGMENTS},{apiKey,fetch=globalThis.fetch,reserve}){
 const origin=point(center)
 if(!origin)throw new PlacesError('invalid','A valid restaurant location is required.')
 if(!Number.isFinite(radiusMiles)||radiusMiles<=0||radiusMiles>30)throw new PlacesError('invalid','Radius must be more than 0 and at most 30 miles.')
 if(!Array.isArray(segments)||!segments.length||segments.some(s=>!SEGMENTS.includes(s))||new Set(segments).size!==segments.length)throw new PlacesError('invalid','Choose segments from: '+SEGMENTS.join(', ')+'.')
 const radius=Math.min(50000,Math.round(radiusMiles*METERS_PER_MILE))
 const found=new Map(),warnings=[]
 // One request per segment: each returns at most 20 places, nearest first.
 for(const segment of segments){
  let body
  try{
   body=await call(`${PLACES_ORIGIN}/v1/places:searchNearby`,{method:'POST',headers:{'Content-Type':'application/json','X-Goog-Api-Key':apiKey,'X-Goog-FieldMask':NEARBY_FIELDS},
    body:JSON.stringify({includedTypes:SEGMENT_TYPES[segment],maxResultCount:20,rankPreference:'DISTANCE',locationRestriction:{circle:{center:origin,radius}}})},{fetch,reserve,sku:'nearby_pro'})
  }catch(error){
   if(error instanceof PlacesError&&error.code!=='unavailable'&&!found.size)throw error
   warnings.push(`${segment}: ${error instanceof PlacesError?error.message:'search failed'}`);continue
  }
  for(const place of Array.isArray(body?.places)?body.places:[]){
   const location=point(place?.location)
   if(!location||typeof place.id!=='string'||found.has(place.id))continue
   if(place.businessStatus==='CLOSED_PERMANENTLY'||place.businessStatus==='CLOSED_TEMPORARILY')continue
   const types=Array.isArray(place.types)?place.types.filter(t=>typeof t==='string').slice(0,30):[]
   const distance=milesBetween(origin,location)
   if(distance>radiusMiles)continue
   found.set(place.id,{placeId:place.id,name:text(place.displayName?.text,200),address:text(place.formattedAddress),location,
    segment:segmentOf([text(place.primaryType,80),...types])||segment,primaryType:text(place.primaryType,80),types,
    mapsUrl:text(place.googleMapsUri,500),distanceMiles:Math.round(distance*10)/10})
  }
 }
 const organizations=[...found.values()].sort((a,b)=>a.distanceMiles-b.distanceMiles)
 return {radiusMiles,segments,organizations,requests:segments.length,warnings}
}
