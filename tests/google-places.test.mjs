import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync,readdirSync} from 'node:fs'
import {lookupRestaurant,searchNearbyOrganizations,monthlyCaps,NEARBY_FIELDS,RESTAURANT_FIELDS,SEGMENT_TYPES,PlacesError} from '../server/google-places.mjs'
import {handleGooglePlaces} from '../server/google-places-http.mjs'

// All network and database access below is fake. No Google request is made.
const center={latitude:36.17,longitude:-86.68}
const near=(id,dLat,extra={})=>({id,displayName:{text:'Fictional '+id},formattedAddress:'1 Example St',location:{latitude:center.latitude+dLat,longitude:center.longitude},types:['corporate_office'],primaryType:'corporate_office',businessStatus:'OPERATIONAL',googleMapsUri:'https://maps.example.invalid/'+id,...extra})
function fakeFetch(responder){
 const calls=[]
 const fetch=async(url,init)=>{calls.push({url,init});const {status=200,body={}}=await responder(url,init,calls.length);return new Response(JSON.stringify(body),{status})}
 return {fetch,calls}
}
const allow=async()=>true

test('nearby search asks only for Pro-tier fields and one request per segment',async()=>{
 const enterprise=['nationalPhoneNumber','internationalPhoneNumber','websiteUri','regularOpeningHours','priceLevel','priceRange','rating']
 for(const field of enterprise)assert.ok(!NEARBY_FIELDS.includes(field),field)
 const f=fakeFetch(()=>({body:{places:[near('a',0.01)]}}))
 const result=await searchNearbyOrganizations({center,radiusMiles:10,segments:['office','medical']},{apiKey:'fictional-key',fetch:f.fetch,reserve:allow})
 assert.equal(f.calls.length,2)
 const body=JSON.parse(f.calls[0].init.body)
 assert.equal(f.calls[0].url,'https://places.googleapis.com/v1/places:searchNearby')
 assert.equal(f.calls[0].init.headers['X-Goog-FieldMask'],NEARBY_FIELDS)
 assert.ok(!/\s/.test(NEARBY_FIELDS))
 assert.deepEqual(body.includedTypes,SEGMENT_TYPES.office)
 assert.equal(body.maxResultCount,20);assert.equal(body.rankPreference,'DISTANCE')
 assert.equal(body.locationRestriction.circle.radius,16093)
 assert.equal(result.organizations.length,1,'duplicate place ids are merged')
})

test('every segment stays within the 50-type limit',()=>{
 for(const types of Object.values(SEGMENT_TYPES))assert.ok(types.length>0&&types.length<=50)
})

test('30 miles fits the 50 km maximum and larger radii are refused',async()=>{
 const f=fakeFetch(()=>({body:{places:[]}}))
 await searchNearbyOrganizations({center,radiusMiles:30,segments:['partner']},{apiKey:'k',fetch:f.fetch,reserve:allow})
 assert.equal(JSON.parse(f.calls[0].init.body).locationRestriction.circle.radius,48280)
 await assert.rejects(searchNearbyOrganizations({center,radiusMiles:31},{apiKey:'k',fetch:f.fetch,reserve:allow}),e=>e.code==='invalid')
 await assert.rejects(searchNearbyOrganizations({center,radiusMiles:10,segments:['restaurants']},{apiKey:'k',fetch:f.fetch,reserve:allow}),e=>e.code==='invalid')
 assert.equal(f.calls.length,1)
})

test('closed places and places outside the radius are dropped; results sort by distance',async()=>{
 const f=fakeFetch(()=>({body:{places:[near('far',0.2),near('close',0.01),near('shut',0.02,{businessStatus:'CLOSED_PERMANENTLY'}),near('outside',1)]}}))
 const result=await searchNearbyOrganizations({center,radiusMiles:15,segments:['office']},{apiKey:'k',fetch:f.fetch,reserve:allow})
 assert.deepEqual(result.organizations.map(o=>o.placeId),['close','far'])
 assert.equal(result.organizations[0].segment,'office')
})

test('a refused reservation means Google is never called',async()=>{
 const f=fakeFetch(()=>({body:{places:[]}}))
 await assert.rejects(searchNearbyOrganizations({center,radiusMiles:10,segments:['office']},{apiKey:'k',fetch:f.fetch,reserve:async()=>false}),e=>e.code==='cap_reached')
 await assert.rejects(lookupRestaurant('ChIJfictional123',{apiKey:'k',fetch:f.fetch,reserve:async()=>false}),e=>e.code==='cap_reached')
 assert.equal(f.calls.length,0)
})

test('restaurant lookup uses the Details SKU and returns listing facts',async()=>{
 const reserved=[]
 const f=fakeFetch(()=>({body:{...near('ChIJfictional123',0),nationalPhoneNumber:'(615) 555-0100',websiteUri:'https://restaurant.example.invalid',regularOpeningHours:{weekdayDescriptions:['Monday: 11 AM to 9 PM']},priceRange:{startPrice:{units:'10',currencyCode:'USD'},endPrice:{units:'20',currencyCode:'USD'}}}}))
 const r=await lookupRestaurant('ChIJfictional123',{apiKey:'k',fetch:f.fetch,reserve:async sku=>{reserved.push(sku);return true}})
 assert.deepEqual(reserved,['details_enterprise'])
 assert.equal(f.calls[0].url,'https://places.googleapis.com/v1/places/ChIJfictional123')
 assert.equal(f.calls[0].init.headers['X-Goog-FieldMask'],RESTAURANT_FIELDS)
 assert.equal(r.phone,'(615) 555-0100');assert.equal(r.website,'https://restaurant.example.invalid');assert.deepEqual(r.priceRange,{start:'10',end:'20',currency:'USD'})
 await assert.rejects(lookupRestaurant('../other',{apiKey:'k',fetch:f.fetch,reserve:allow}),e=>e.code==='invalid')
})

test('Google errors map to plain messages without leaking details',async()=>{
 for(const [status,code] of [[403,'rejected'],[429,'google_quota'],[404,'not_found'],[500,'unavailable']]){
  const f=fakeFetch(()=>({status,body:{error:{message:'secret internal detail'}}}))
  await assert.rejects(lookupRestaurant('ChIJfictional123',{apiKey:'k',fetch:f.fetch,reserve:allow}),e=>e instanceof PlacesError&&e.code===code&&!e.message.includes('secret'))
 }
})

test('configured caps can lower the default but never exceed the free tier',()=>{
 assert.deepEqual(monthlyCaps({}),{nearby_pro:4500,details_enterprise:900,text_pro:4500})
 assert.deepEqual(monthlyCaps({CATE_PLACES_NEARBY_MONTHLY_CAP:'',CATE_PLACES_DETAILS_MONTHLY_CAP:'  ',CATE_PLACES_TEXT_MONTHLY_CAP:'0'}),{nearby_pro:4500,details_enterprise:900,text_pro:0})
 assert.deepEqual(monthlyCaps({CATE_PLACES_NEARBY_MONTHLY_CAP:'100',CATE_PLACES_DETAILS_MONTHLY_CAP:'50'}),{nearby_pro:100,details_enterprise:50,text_pro:4500})
 assert.deepEqual(monthlyCaps({CATE_PLACES_NEARBY_MONTHLY_CAP:'99999',CATE_PLACES_DETAILS_MONTHLY_CAP:'-1'}),{nearby_pro:5000,details_enterprise:900,text_pro:4500})
})

test('the usage cap migration is service-only and bounded by the free tier',()=>{
 const dir=new URL('../supabase/migrations/',import.meta.url)
 const sql=readFileSync(new URL(readdirSync(dir).find(n=>n.endsWith('_lcc_beta_schema.sql')),dir),'utf8')
 assert.match(sql,/grant execute on function lcc\.reserve_google_places_call\(text, integer\) to service_role;/)
 assert.match(sql,/revoke all on function lcc\.reserve_google_places_call\(text, integer\) from public, anon, authenticated;/)
 assert.match(sql,/when 'details_enterprise' then 1000 else 5000/)
 assert.match(sql,/used < monthly_cap/)
})

// HTTP handler
const config={url:'https://database.example.invalid',anonKey:'public',serviceKey:'private',apiKey:'fictional-key',env:{}}
const request=(body,headers={})=>new Request('https://cate.example.invalid/api/places',{method:'POST',headers:{Authorization:'Bearer fictional-token','Content-Type':'application/json',...headers},body:JSON.stringify(body)})
function deps({authenticated=true,internal=true,reserveOk=true}={}){
 const rpc=[],lookups=[]
 return {rpc,lookups,deps:{
  makeClient:(_url,key)=>({
   auth:{getUser:async()=>authenticated?{data:{user:{id:'b0000000-0000-4000-8000-000000000001'}}}:{error:{message:'no'}}},
   from(table){assert.equal(key,'private');assert.equal(table,'profiles');const q={select:()=>q,eq:()=>q,in:(col,roles)=>{assert.deepEqual(roles,['owner','admin','member']);return q},limit:async()=>({data:internal?[{id:'p'}]:[],error:null})};return q},
   rpc:async(name,args)=>{rpc.push({name,args});return {data:reserveOk,error:null}},
  }),
  lookup:async(placeId,options)=>{lookups.push(placeId);if(!(await options.reserve('details_enterprise')))throw new PlacesError('cap_reached','limit');return {placeId}},
  search:async(command,options)=>{await options.reserve('nearby_pro');return {organizations:[],command}},
 }}
}
test('only signed-in Cate team members reach Google, and the key never leaves the server',async()=>{
 const ok=deps(),res=await handleGooglePlaces(request({action:'restaurant',placeId:'ChIJfictional123'}),config,ok.deps)
 assert.equal(res.status,200);const text=await res.text();assert.ok(!text.includes('fictional-key'))
 assert.deepEqual(ok.rpc,[{name:'reserve_google_places_call',args:{target_sku:'details_enterprise',monthly_cap:900}}])
 const outsider=deps({internal:false});assert.equal((await handleGooglePlaces(request({action:'restaurant',placeId:'ChIJfictional123'}),config,outsider.deps)).status,403);assert.equal(outsider.lookups.length,0)
 const anon=deps({authenticated:false});assert.equal((await handleGooglePlaces(request({action:'restaurant',placeId:'ChIJfictional123'}),config,anon.deps)).status,401)
 const capped=deps({reserveOk:false});assert.equal((await handleGooglePlaces(request({action:'restaurant',placeId:'ChIJfictional123'}),config,capped.deps)).status,429)
 assert.equal((await handleGooglePlaces(request({action:'restaurant',placeId:'x'}),{...config,apiKey:''},ok.deps)).status,503)
})
test('the browser cannot send arbitrary types, keys or extra fields',async()=>{
 for(const body of [{action:'nearby',latitude:1,longitude:1,radiusMiles:10,includedTypes:['night_club']},{action:'restaurant',placeId:'ChIJx',key:'other'},{action:'other'},null,[],{}]){
  const d=deps();assert.equal((await handleGooglePlaces(request(body),config,d.deps)).status,400)
 }
 const d=deps(),res=await handleGooglePlaces(request({action:'nearby',latitude:36.1,longitude:-86.7,radiusMiles:20,segments:['office']}),config,d.deps)
 assert.equal(res.status,200);assert.deepEqual((await res.json()).command,{center:{latitude:36.1,longitude:-86.7},radiusMiles:20,segments:['office']})
})

test('specialty searches are opt-in, radius bounded, and require a supporting listing name',async()=>{
 const {searchTerritory}=await import('../server/google-places.mjs')
 const payloads=[]
 const place={id:'title-near',displayName:{text:'Juniper Title'},location:center}
 const fetch=async(_,init)=>{
  payloads.push(JSON.parse(init.body))
  return Response.json({places:[place,{...place,id:'unrelated',displayName:{text:'Generic Office'}},{...place,id:'far',location:{latitude:35,longitude:-86}}]})
 }
 const options={apiKey:'k',fetch,reserve:async()=>true}
 const result=await searchTerritory({center,radiusMiles:10,buyerTypes:['title_closing']},options)
 assert.deepEqual(result.organizations.map(x=>x.buyerType),['title_closing'])
 assert.equal(payloads.length,1)
 assert.equal(payloads[0].includedType,undefined)
 assert.equal((await searchTerritory({center,radiusMiles:10},options)).requests,17)
})

test('territory search: one strict Text Search per buyer type over the radius box, Pro fields only',async()=>{
 const {searchTerritory}=await import('../server/google-places.mjs')
 const center={latitude:36.15,longitude:-86.78},bodies=[],reserved=[]
 const near={id:'p_near',displayName:{text:'Near Law'},formattedAddress:'A',location:{latitude:36.16,longitude:-86.78},types:['lawyer'],businessStatus:'OPERATIONAL'}
 const far={id:'p_far',displayName:{text:'Far Law'},formattedAddress:'B',location:{latitude:36.30,longitude:-86.60},types:['lawyer'],businessStatus:'OPERATIONAL'}
 const closed={...near,id:'p_closed',businessStatus:'CLOSED_PERMANENTLY'}
 const fetch=async(url,init)=>{assert.equal(url,'https://places.googleapis.com/v1/places:searchText');assert.doesNotMatch(init.headers['X-Goog-FieldMask'],/websiteUri|rating|nextPageToken/);bodies.push(JSON.parse(init.body));return new Response(JSON.stringify({places:[far,near,closed]}),{status:200})}
 const result=await searchTerritory({center,radiusMiles:10,buyerTypes:['law_firm','hospital']},{apiKey:'k',fetch,reserve:async sku=>{reserved.push(sku);return true}})
 assert.deepEqual(reserved,['text_pro','text_pro'])
 assert.deepEqual(bodies.map(b=>[b.textQuery,b.includedType,b.strictTypeFiltering,b.pageSize]),[['law firm','lawyer',true,20],['hospital','hospital',true,20]])
 const box=bodies[0].locationRestriction.rectangle
 assert.ok(box.low.latitude<center.latitude&&box.high.latitude>center.latitude&&Math.abs(box.high.latitude-center.latitude-10/69)<1e-9)
 assert.deepEqual(result.organizations.map(o=>[o.placeId,o.buyerType,o.segment]),[['p_near','law_firm','office']])
 await assert.rejects(searchTerritory({center,radiusMiles:31},{apiKey:'k',fetch,reserve:async()=>true}),/at most 30/)
 await assert.rejects(searchTerritory({center,radiusMiles:5,buyerTypes:['pizza']},{apiKey:'k',fetch,reserve:async()=>true}),/Unknown buyer/)
})

test('find a restaurant by name: Text Search Pro fields only, five matches, Nashville bias',async()=>{
 const {findRestaurants,FIND_FIELDS}=await import('../server/google-places.mjs')
 const calls=[],skus=[]
 const fetch=async(url,init)=>{calls.push({url,init});return Response.json({places:[{id:'ChIJK7AT1qZpZIgRqwAtqA8t0kg',displayName:{text:'Salento Italia - Nashville'},formattedAddress:'329 Donelson Pike #303, Nashville, TN 37214, USA',primaryType:'italian_restaurant'},{id:'bad id!'}]})}
 const r=await findRestaurants('Salento Italia',{apiKey:'k',fetch,reserve:async sku=>{skus.push(sku);return true}})
 assert.deepEqual(r.matches.map(m=>m.name),['Salento Italia - Nashville'])
 assert.deepEqual(skus,['text_pro'])
 assert.equal(calls[0].init.headers['X-Goog-FieldMask'],FIND_FIELDS)
 assert.ok(!/websiteUri|nationalPhoneNumber|priceLevel/.test(FIND_FIELDS))
 assert.equal(JSON.parse(calls[0].init.body).pageSize,5)
 await assert.rejects(findRestaurants('x',{apiKey:'k',fetch,reserve:async()=>true}),/two characters/)
})
