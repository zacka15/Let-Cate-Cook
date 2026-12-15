import {test} from 'node:test'
import assert from 'node:assert/strict'
import {handlePlacesRequest} from '../server/places-endpoint.mjs'
import {verifyEmail} from '../server/research.mjs'

function request(env,store) {
 const req=new Request('https://example.org/api/places',{method:'POST',headers:{'content-type':'application/json'},body:'{"action":"usage"}'})
 return handlePlacesRequest(req,key=>env[key],store)
}

test('all six partial Team configurations refuse Preview, even if Google is enabled',async()=>{
 const keys=['VITE_SUPABASE_URL','VITE_SUPABASE_ANON_KEY','SUPABASE_SERVICE_ROLE_KEY']
 let calls=0
 for(let mask=1;mask<7;mask++){
  const env={GOOGLE_PLACES_API_KEY:'test'}
  keys.forEach((key,i)=>{env[key]=mask&(1<<i)?'test':'  '})
  const res=await request(env,{get(){calls++}})
  assert.equal(res.status,503)
  assert.match((await res.json()).error,/Team access is incomplete/)
 }
 assert.equal(calls,0)
 assert.equal((await request(Object.fromEntries(keys.map(key=>[key,'test'])),{})).status,401)
})

test('Preview rejects malformed usage counters instead of displaying an unused budget',async()=>{
 const config={GOOGLE_PLACES_API_KEY:'test'}
 assert.equal((await request(config,{get:()=>null})).status,200)
 for(const used of [-1,1.3,'0',Number.MAX_SAFE_INTEGER+1]) {
  assert.equal((await request(config,{get:()=>({used})})).status,503)
 }
})

test('a successful verifier response for a different mailbox cannot be credited to the request',async()=>{
 await assert.rejects(verifyEmail('host@example.org',{
  reoonKey:'test',reserve:async()=>true,
  fetch:async()=>Response.json({email:'someone-else@example.org',status:'safe',is_safe_to_send:true}),
 }),/different address/)
})
