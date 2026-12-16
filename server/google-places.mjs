// Google Places API (New) for restaurant lookup and nearby prospect search.
// Field masks are fixed here so every call stays in a known billing SKU:
// - Nearby Search and Text Search use only Pro fields (5,000 free calls a month each).
// - Restaurant lookup uses Place Details Enterprise fields (1,000 free calls a month)
//   because phone, website, hours and price range are Enterprise fields.
// Every call reserves one unit of a monthly cap before the network request.

export const PLACES_ORIGIN='https://places.googleapis.com'
export const FREE_MONTHLY={nearby_pro:5000,details_enterprise:1000,text_pro:5000}
// Leave headroom under the free tier for retries and manual console tests.
export const DEFAULT_CAPS={nearby_pro:4500,details_enterprise:900,text_pro:4500}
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

// Buyer types that order catering, searched one by one across the whole territory.
// Each is one Text Search Pro request (20 most relevant places in the area).
export const BUYER_TYPES=[
 {key:'corporate_office',query:'corporate office',type:'corporate_office',segment:'office'},
 {key:'law_firm',query:'law firm',type:'lawyer',segment:'office'},
 {key:'accounting_firm',query:'accounting firm',type:'accounting',segment:'office'},
 {key:'insurance_agency',query:'insurance agency',type:'insurance_agency',segment:'office'},
 {key:'real_estate_office',query:'real estate brokerage',type:'real_estate_agency',segment:'office'},
 {key:'bank',query:'bank branch',type:'bank',segment:'office'},
 {key:'car_dealer',query:'car dealership',type:'car_dealer',segment:'office'},
 {key:'medical_practice',query:'medical practice',type:'doctor',segment:'medical'},
 {key:'dental_office',query:'dental office',type:'dentist',segment:'medical'},
 {key:'hospital',query:'hospital',type:'hospital',segment:'medical'},
 {key:'physical_therapy',query:'physical therapy clinic',type:'physiotherapist',segment:'medical'},
 {key:'school',query:'school',type:'school',segment:'school'},
 {key:'university',query:'university',type:'university',segment:'school'},
 {key:'church',query:'church',type:'church',segment:'school'},
 {key:'hotel',query:'hotel with meeting space',type:'hotel',segment:'partner'},
 {key:'event_venue',query:'event venue',type:'event_venue',segment:'partner'},
 {key:'athletics',query:'sports club team',type:'sports_club',segment:'school'},
]
const standardKeys=BUYER_TYPES.map(b=>b.key)
const ownerTypes=[
 {key:'title_closing',query:'title and escrow closing company',pattern:/\b(?:title|escrow|closings?|settlement services)\b/i,segment:'office'},
 {key:'finance',query:'wealth management investment advisors private equity',pattern:/\b(?:capital|financial|investments?|private equity|wealth|asset management|advisors?)\b/i,segment:'office'},
 {key:'architecture',query:'architecture engineering firm',pattern:/\b(?:architects?|architecture|engineering|engineers|design studio)\b/i,segment:'office'},
 {key:'construction',query:'general contractor construction company',pattern:/\b(?:construction|builders?|contractors?|contracting)\b/i,segment:'office'},
 {key:'software',query:'software technology company',pattern:/\b(?:software|technology|technologies|tech|digital solutions|systems|saas|computing)\b/i,segment:'office'},
 {key:'creative',query:'creative marketing agency film production',pattern:/\b(?:creative|marketing|productions?|media|film|advertising|agency|studios?)\b/i,segment:'office'},
 {key:'staffing',query:'staffing recruitment agency',pattern:/\b(?:staffing|recruiting|recruitment|personnel|workforce|talent)\b/i,segment:'office'},
 {key:'health_admin',query:'healthcare management health technology headquarters',pattern:/\b(?:healthcare|health tech|health systems?|medical management|health services|health administration|health solutions)\b/i,segment:'office'},
 {key:'nonprofit',query:'nonprofit foundation',pattern:/\b(?:foundation|nonprofit|charities|association|alliance|coalition|united way|network|outreach)\b/i,segment:'office'},
 {key:'government',query:'local government department office',pattern:/\b(?:county|city of|department|municipal|government|public works|city hall|state of)\b/i,segment:'office'},
{key:'wedding_venue',query:'wedding venue',type:'wedding_venue',segment:'partner'}]
export const BUYER_KEYS=[...standardKeys,...ownerTypes.map(b=>b.key)]
const METERS_PER_MILE=1609.344
const placeIdPattern=/^[A-Za-z0-9_-]{10,300}$/

export class PlacesError extends Error{
 constructor(code,message){super(message);this.code=code}
}

export function monthlyCaps(env={}){
 // Explicit Netlify budgets may exceed the free tier. Team SQL retains its own ceiling.
 const cap=(name,sku)=>{const value=Number(env[name]);return Number.isSafeInteger(value)&&value>=0?value:DEFAULT_CAPS[sku]}
 return {nearby_pro:cap('CATE_PLACES_NEARBY_MONTHLY_CAP','nearby_pro'),details_enterprise:cap('CATE_PLACES_DETAILS_MONTHLY_CAP','details_enterprise'),text_pro:cap('CATE_PLACES_TEXT_MONTHLY_CAP','text_pro')}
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
 if(!(await reserve(sku)))throw new PlacesError('cap_reached','This month’s configured limit for this Google Places search is used up. It resets on the 1st.')
 let response
 try{response=await fetch(url,{...init,signal:AbortSignal.timeout(timeoutMs)})}catch{throw new PlacesError('unavailable','Google Places did not respond. Try again shortly.')}
 if(response.status===429)throw new PlacesError('google_quota','Google Places quota reached. Check the daily quota in Google Cloud.')
 if(response.status===400||response.status===403)throw new PlacesError('rejected','Google rejected the request. Check that Places API (New) is enabled and the key allows it.')
 if(response.status===404)throw new PlacesError('not_found','No Google place matches that Place ID.')
 if(!response.ok)throw new PlacesError('unavailable','Google Places is unavailable. Try again shortly.')
 try{return await response.json()}catch{throw new PlacesError('unavailable','Google Places returned an unreadable response.')}
}

// Find a restaurant by name ("Salento Italia Nashville") so nobody needs a Place ID.
// Text Search with Pro fields only (id, name, address): the text_pro cap, 5 results.
export const FIND_FIELDS=['places.id','places.displayName','places.formattedAddress','places.primaryType'].join(',')
const NASHVILLE={latitude:36.1627,longitude:-86.7816}
export async function findRestaurants(query,{apiKey,fetch=globalThis.fetch,reserve,near=NASHVILLE}){
 const q=typeof query==='string'?query.trim():''
 if(q.length<2||q.length>120)throw new PlacesError('invalid','Type at least two characters of the restaurant name.')
 const body=await call(`${PLACES_ORIGIN}/v1/places:searchText`,{method:'POST',headers:{'Content-Type':'application/json','X-Goog-Api-Key':apiKey,'X-Goog-FieldMask':FIND_FIELDS},
  body:JSON.stringify({textQuery:q,pageSize:5,...(/^\+1 \d{10}$/.test(q)?{regionCode:'US'}:{locationBias:{circle:{center:near,radius:50000}}})})},{fetch,reserve,sku:'text_pro'})
 const places=Array.isArray(body?.places)?body.places:[]
 return {matches:places.filter(x=>typeof x?.id==='string'&&placeIdPattern.test(x.id)).slice(0,5).map(x=>({placeId:x.id,name:text(x.displayName?.text,200),address:text(x.formattedAddress),primaryType:text(x.primaryType,80)}))}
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

// Territory search: one Text Search per buyer type, restricted to the box around the
// radius and ranked by relevance, so results spread across the area instead of
// bunching next to the restaurant. Places outside the circle are dropped.
export async function searchTerritory({center,radiusMiles,buyerTypes=standardKeys},{apiKey,fetch=globalThis.fetch,reserve}){
 const origin=point(center)
 if(!origin)throw new PlacesError('invalid','A valid restaurant location is required.')
 if(!Number.isFinite(radiusMiles)||radiusMiles<=0||radiusMiles>30)throw new PlacesError('invalid','Radius must be more than 0 and at most 30 miles.')
 if(!Array.isArray(buyerTypes)||!buyerTypes.length||buyerTypes.some(k=>!BUYER_KEYS.includes(k))||new Set(buyerTypes).size!==buyerTypes.length)throw new PlacesError('invalid','Unknown buyer type.')
 const dLat=radiusMiles/69.0,dLng=radiusMiles/(69.0*Math.max(0.2,Math.cos(origin.latitude*Math.PI/180)))
 const rectangle={low:{latitude:origin.latitude-dLat,longitude:origin.longitude-dLng},high:{latitude:origin.latitude+dLat,longitude:origin.longitude+dLng}}
 const found=new Map(),warnings=[]
 for(const buyer of [...ownerTypes,...BUYER_TYPES].filter(b=>buyerTypes.includes(b.key)).sort((a,b)=>Number(a.key==='corporate_office')-Number(b.key==='corporate_office'))){
  let body
  try{
   body=await call(`${PLACES_ORIGIN}/v1/places:searchText`,{method:'POST',headers:{'Content-Type':'application/json','X-Goog-Api-Key':apiKey,'X-Goog-FieldMask':NEARBY_FIELDS},
    body:JSON.stringify({textQuery:buyer.query,...(buyer.type?{includedType:buyer.type,strictTypeFiltering:true}:{}),pageSize:20,locationRestriction:{rectangle}})},{fetch,reserve,sku:'text_pro'})
  }catch(error){
   if(error instanceof PlacesError&&error.code!=='unavailable'&&!found.size)throw error
   warnings.push(`${buyer.query}: ${error instanceof PlacesError?error.message:'search failed'}`);continue
  }
  for(const place of Array.isArray(body?.places)?body.places:[]){
   const location=point(place?.location)
   if(!location||typeof place.id!=='string'||found.has(place.id))continue
   if(place.businessStatus==='CLOSED_PERMANENTLY'||place.businessStatus==='CLOSED_TEMPORARILY')continue
   const distance=milesBetween(origin,location)
   if(distance>radiusMiles)continue
   const types=Array.isArray(place.types)?place.types.filter(t=>typeof t==='string').slice(0,30):[]
   if(buyer.pattern && (!buyer.pattern.test(place.displayName?.text||'')||/restaurant|cafe|lodging|hospital|dentist|retail|store/.test(place.primaryType||'')||/title (loans?|pawn)|auto title/i.test(place.displayName?.text||'')))continue
   found.set(place.id,{placeId:place.id,name:text(place.displayName?.text,200),address:text(place.formattedAddress),location,
    segment:buyer.segment,buyerType:buyer.key,primaryType:text(place.primaryType,80),types,mapsUrl:text(place.googleMapsUri,500),distanceMiles:Math.round(distance*10)/10})
  }
 }
 const organizations=[...found.values()].sort((a,b)=>a.distanceMiles-b.distanceMiles)
 return {radiusMiles,buyerTypes,organizations,requests:buyerTypes.length,warnings}
}
