import {test,after} from 'node:test'
import assert from 'node:assert/strict'
import {createServer} from 'vite'
import {handleGooglePlaces} from '../server/google-places-http.mjs'
import {blobReserve} from '../server/usage.mjs'

const vite=await createServer({configFile:false,appType:'custom',server:{middlewareMode:true,watch:null,hmr:false,ws:false},optimizeDeps:{noDiscovery:true}})
after(()=>vite.close())
const {verificationState,panelOnly,mergeResearch}=await vite.ssrLoadModule('/src/contactPolicy.ts')
const email='organizer@example.org', placeId='ChIJsamplebuyer001'
const research={action:'research',placeId},verify={action:'verify',email}
function setup({member=true,allowed=true,answer={status:'safe',is_safe_to_send:true}}={}){
 const calls=[],credits=[],rows=new Map()
 const store={
  async getWithMetadata(key){return rows.get(key)||null},
  async get(key){return rows.get(key)?.data??null},
  async setJSON(key,data,condition){
   const old=rows.get(key)
   if(condition.onlyIfNew?!!old:old?.etag!==condition.onlyIfMatch)return {modified:false}
   rows.set(key,{data,etag:'v'+data.used})
   return {modified:true}
  },
 }
 const config={url:'https://db.example.org',anonKey:'test',serviceKey:'example',apiKey:'maps',reoonKey:'checker',env:{REOON_MONTHLY_CAP:'2'},reoonStore:store}
 const deps={
  makeClient:()=>({
   auth:{getUser:async()=>({data:{user:{id:'user-id'}}})},
   from(table){
    assert.equal(table,'profiles')
    const q={select:()=>q,eq:()=>q,in:(col,roles)=>{assert.equal(col,'role');assert.deepEqual(roles,['owner','admin','member']);return q},
     limit:async()=>({data:member?[{id:'profile'}]:[]})}
    return q
   },
   rpc:async(name,args)=>{
    if(name==='google_places_usage_this_month')return {data:[{sku:'details_enterprise',used:credits.length}]}
    assert.equal(name,'reserve_google_places_call')
    credits.push(args.target_sku)
    return {data:allowed}
   },
  }),
  fetch:async address=>{
   const url=new URL(address)
   calls.push(url)
   if(url.hostname==='places.googleapis.com')return Response.json({nationalPhoneNumber:'555-0101'})
   if(url.hostname==='emailverifier.reoon.com')return Response.json(answer)
   throw new Error('Unexpected provider')
  },
 }
 const run=(body,overrides={},token='Bearer example')=>handleGooglePlaces(new Request('https://app.example.org/api/places',{
  method:'POST',headers:{authorization:token,'content-type':'application/json'},body:JSON.stringify(body),
 }),{...config,...overrides},deps)
 return {run,calls,credits,store,rows}
}

test('Team research accepts a place ID with no radius, uses one Details credit, and returns the result',async()=>{
 const s=setup(),res=await s.run(research)
 assert.equal(res.status,200)
 assert.equal((await res.json()).phone,'555-0101')
 assert.deepEqual(s.credits,['details_enterprise'])
 assert.equal(s.calls.length,1)
 assert.equal(s.calls[0].pathname,'/v1/places/'+placeId)
 assert.equal(s.rows.size,0)
})

test('Team verification uses only Reoon and requires both safety signals, including for previously saved data',async()=>{
 for(const [status,flag,expected] of [['safe',true,true],['safe',false,false],['invalid',true,false],['catch_all',true,false],['safe',undefined,false]]){
  const s=setup({answer:{status,is_safe_to_send:flag}})
  const res=await s.run(verify,{apiKey:''})
  assert.equal(res.status,200)
  const v=await res.json()
  assert.equal(v.safe,expected)
  assert.equal(verificationState({status,safe:flag})==='safe',expected)
  assert.equal(s.calls[0].searchParams.get('email'),email)
  assert.equal(s.calls[0].searchParams.get('mode'),'power')
  assert.deepEqual(s.credits,[])
  assert.deepEqual([...s.rows.values()].map(x=>x.data),[{used:1}])
 }
})

test('shared monthly budget allows exactly one concurrent check at the last credit',async()=>{
 const s=setup()
 await blobReserve(s.store,{reoon:2})('reoon')
 const results=await Promise.all([s.run(verify),s.run(verify)])
 assert.deepEqual(results.map(r=>r.status).sort(),[200,429])
 assert.equal(s.calls.length,1)
 const {usage,caps}=await (await s.run({action:'usage'})).json()
 assert.equal(usage.reoon,2)
 assert.equal(caps.reoon,2)
 assert.equal(usage.details_enterprise,0)
})

test('Team checks reject missing access, malformed input and unavailable budgets before provider calls',async()=>{
 const s=setup({allowed:false}),other=setup({member:false})
 for(const action of [verify,research]){
  assert.equal((await s.run(action,{},'')).status,401)
  assert.equal((await other.run(action)).status,403)
 }
 assert.equal((await s.run({...research,placeId:'bad'})).status,400)
 assert.equal((await s.run({...verify,email:'bad'})).status,400)
 assert.equal((await s.run(verify,{reoonKey:''})).status,503)
 assert.equal((await s.run(verify,{reoonStore:null})).status,503)
 assert.equal((await s.run(research,{apiKey:''})).status,503)
 assert.equal((await s.run(research)).status,429)
 for(const cap of ['0','wrong','10001','-1'])assert.equal((await s.run(verify,{env:{REOON_MONTHLY_CAP:cap}})).status,429)
 assert.equal((await s.run(verify,{reoonStore:{getWithMetadata:async()=>({data:{used:'bad'}})}})).status,503)
 assert.equal(s.calls.length+other.calls.length,0)
 assert.equal(s.rows.size,0)
})

test('the original Team schema can show a contact without attempting a missing column write',()=>{
 assert.equal(panelOnly('team',{id:'a'}),true)
 assert.equal(panelOnly('team',{id:'b',research:null}),false)
 assert.equal(panelOnly('preview',{id:'c'}),false)
 const previous={verified:{[email]:{status:'safe',safe:true},'different@example.org':{status:'invalid',safe:false}}}
 assert.deepEqual(mergeResearch({people:[],emails:[{email}]},previous).verified,{[email]:previous.verified[email]})
 assert.equal(verificationState({status:'pending',safe:false}),'retry')
 assert.equal(verificationState({status:'unknown',safe:false}),'retry')
})
