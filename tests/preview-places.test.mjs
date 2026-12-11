import {test} from 'node:test'
import assert from 'node:assert/strict'
import {blobReserve,handlePreviewPlaces} from '../server/preview-places.mjs'

// In-memory stand-in for a Netlify Blobs store with ETag compare-and-swap.
function memoryStore(){
 const data=new Map();let n=0
 return {data,
  async getWithMetadata(key){const v=data.get(key);return v?{data:JSON.parse(v.body),etag:v.etag,metadata:{}}:null},
  async get(key){const v=data.get(key);return v?JSON.parse(v.body):null},
  async setJSON(key,value,{onlyIfMatch,onlyIfNew}={}){
   const cur=data.get(key)
   if(onlyIfNew&&cur)return {modified:false}
   if(onlyIfMatch&&(!cur||cur.etag!==onlyIfMatch))return {modified:false}
   const etag=`e${++n}`;data.set(key,{body:JSON.stringify(value),etag});return {modified:true,etag}
  }}
}
const caps={nearby_pro:3,details_enterprise:1}
const now=()=>new Date('2026-12-15T12:00:00Z')

test('reserve stops at the cap, even when calls race',async()=>{
 const store=memoryStore(),reserve=blobReserve(store,caps,{now})
 const results=await Promise.all(Array.from({length:6},()=>reserve('nearby_pro')))
 assert.equal(results.filter(Boolean).length,3)
 assert.deepEqual(JSON.parse(store.data.get('2026-12/nearby_pro').body),{used:3})
 assert.equal(await reserve('details_enterprise'),true)
 assert.equal(await reserve('details_enterprise'),false)
})

test('months follow Pacific time',async()=>{
 const store=memoryStore()
 await blobReserve(store,caps,{now:()=>new Date('2027-01-01T05:00:00Z')})('nearby_pro')
 assert.ok(store.data.has('2026-12/nearby_pro'))
})

const config={apiKey:'fictional-key',accessCode:'fictional-beta-code',env:{}}
const req=(body,headers={})=>new Request('https://beta.example.invalid/api/places',{method:'POST',headers:{'Content-Type':'application/json','X-Beta-Code':'fictional-beta-code',...headers},body:JSON.stringify(body)})

test('without a beta code configured, preview runs (the Netlify site itself is private)',async()=>{
 const store=memoryStore(),lookup=async()=>({placeId:'x',name:'Fictional'})
 const res=await handlePreviewPlaces(req({action:'restaurant',placeId:'ChIJfictional0001'},{'X-Beta-Code':''}),{...config,accessCode:''},{store,lookup})
 assert.equal(res.status,200)
})

test('preview requires the beta code when one is configured, and a key',async()=>{
 const store=memoryStore(),lookup=async()=>assert.fail('Google must not be called')
 assert.equal((await handlePreviewPlaces(req({action:'restaurant',placeId:'ChIJfictional0001'},{'X-Beta-Code':'wrong'}),config,{store,lookup})).status,401)
 assert.equal((await handlePreviewPlaces(req({action:'restaurant',placeId:'ChIJfictional0001'},{'X-Beta-Code':''}),config,{store,lookup})).status,401)
 assert.equal((await handlePreviewPlaces(req({action:'restaurant',placeId:'ChIJfictional0001'}),{...config,accessCode:'short'},{store,lookup})).status,503)
 assert.equal((await handlePreviewPlaces(req({action:'restaurant',placeId:'ChIJfictional0001'}),{...config,apiKey:''},{store,lookup})).status,503)
 assert.equal((await handlePreviewPlaces(req({action:'delete'}),config,{store,lookup})).status,400)
})

test('preview looks up through the cap and reports usage',async()=>{
 const store=memoryStore(),calls=[]
 const lookup=async(placeId,{reserve})=>{calls.push(placeId);if(!(await reserve('details_enterprise')))throw new (await import('../server/google-places.mjs')).PlacesError('cap_reached','used up');return {placeId,name:'Fictional'}}
 const env={CATE_PLACES_DETAILS_MONTHLY_CAP:'1'}
 const ok=await handlePreviewPlaces(req({action:'restaurant',placeId:'ChIJfictional0001'}),{...config,env},{store,lookup})
 assert.equal(ok.status,200)
 assert.equal((await ok.json()).restaurant.name,'Fictional')
 assert.equal((await handlePreviewPlaces(req({action:'restaurant',placeId:'ChIJfictional0001'}),{...config,env},{store,lookup})).status,429)
 const usage=await (await handlePreviewPlaces(req({action:'usage'}),{...config,env},{store,lookup})).json()
 assert.deepEqual(usage,{usage:{nearby_pro:0,details_enterprise:1,text_pro:0,reoon:0},caps:{nearby_pro:4500,details_enterprise:1,text_pro:4500,reoon:300}})
})

test('preview mode never returns Cate customers',async()=>{
 const res=await handlePreviewPlaces(req({action:'customers'},{'X-Beta-Code':''}),{...config,accessCode:''},{store:memoryStore()})
 assert.equal(res.status,200)
 assert.deepEqual(await res.json(),{customers:[],preview:true})
})
