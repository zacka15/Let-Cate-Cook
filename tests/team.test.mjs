import {test} from 'node:test'
import assert from 'node:assert/strict'
import {createClient} from '@supabase/supabase-js'
import {handleGooglePlaces} from '../server/google-places-http.mjs'

const config={url:'https://db.example.invalid',anonKey:'anon',serviceKey:'private',apiKey:'maps',reoonKey:'checker',env:{REOON_MONTHLY_CAP:'17'}}
const placeId='ChIJsamplebuyer001',email='k@agency.example'
const restaurantId='40000000-0000-4000-8000-000000000001',other='40000000-0000-4000-8000-000000000002'
const buyerCheck={action:'customers',restaurantId}
function team({allowed=true,member=true,fetch,accounts=[],prospects=[],claims=[],orders=[],pageLimit=2,failPage=-1,locationMap={[restaurantId]:'L1',[other]:'L2'}}={}){
 const calls=[],pages=[]
 const deps={
  fetch:fetch??(async()=>{throw new Error('Unexpected network call')}),
  makeClient:(_url,key,{db}={})=>({
   auth:{getUser:async()=>({data:{user:{id:'op'}}})},
   schema(schema){
    assert.equal(key,config.anonKey)
    assert.equal(schema,'lcc')
    return {from(table){
     assert.ok(['sales_prospects','sales_activities'].includes(table))
     let rows
     const q={
      select(cols){assert.ok(cols.includes(table==='sales_prospects'?'google_place_id':'contact_name'));return q},
      eq(field,v){
       if(field==='org_id'){assert.equal(v,'team-1');rows=prospects}
       else if(field==='kind'){assert.equal(v,'order');rows=orders}
       else {assert.equal(field,'restaurant_id');assert.equal(v,restaurantId);rows=prospects}
       return q
      },
      in(field,values){assert.equal(field,'status');assert.deepEqual(values,['queued','contacted','won']);rows=claims;return q},
      order(field){assert.equal(field,'id');return q},
      async range(a,b){
       if(a===failPage)return {error:{message:'failed page'}}
       return {data:rows.slice(a,Math.min(b+1,a+pageLimit)),count:rows.length}
      }
     }
     return q
    }}
   },
   from(table){
    if(table==='profiles'){
     const q={select:()=>q,eq:()=>q,in:()=>q,limit:async()=>({data:member?[{id:'p',org_id:'team-1'}]:[]})}
     return q
    }
    assert.equal(key,config.serviceKey)
    assert.equal(db.schema,'public')
    assert.equal(table,'accounts')
    const rows=accounts
    const q={
     select(cols){if(table==='accounts')assert.ok(cols.split(',').includes('status'));return q},
     or(filter){assert.match(filter,/status.eq.do_not_contact/);return q},
     order(id){assert.equal(id,'id');return q},
     async range(a,b){
      pages.push([table,a])
      if(a===failPage)return {error:{message:'failed page'}}
      return {data:rows.slice(a,Math.min(b+1,a+pageLimit)).map((row,i)=>({id:String(a+i),...row})),count:rows.length}
     },
    }
    return q
   },
   async rpc(name,args){
    calls.push([name,args])
    if(name==='team_location_map'){assert.deepEqual(args,{target_org:'team-1'});return {data:locationMap}}
    if(name==='google_places_usage_this_month')return {data:[{sku:'details_enterprise',used:8}]}
    if(name==='reoon_usage_this_month')return {data:5}
    return {data:allowed}
   }
  }),
 }
 const run=(body,overrides={})=>handleGooglePlaces(new Request('https://team.example/api/places',{
  method:'POST',headers:{authorization:'Bearer test','content-type':'application/json'},body:JSON.stringify(body),
 }),{...config,...overrides},deps)
 return {calls,pages,run}
}

test('one portfolio read handles two kitchens and sends a known referral payer to review without merging identities',async()=>{
 const prospects=[{id:'x',name:'Elm Title',google_place_id:'p',restaurant_id:restaurantId},
  {id:'y',name:'Elm Title',google_place_id:'p',restaurant_id:other},
  {id:'z',name:'Tenant Association LLC',google_place_id:'z',restaurant_id:other}]
 const t=team({prospects,accounts:[{name:'Elm Title',toast_order_count:4,primary_location_id:'L1'}],
  orders:[{id:'o',contact_name:'Tenant Association'}]})
 const res=await t.run({action:'desk'})
 assert.equal(res.status,200)
 assert.deepEqual((await res.json()).decisions,[{id:'x',route:'reorder',history:'repeat',category:'title_closing'},{id:'y',route:'network'},{id:'z',route:'review'}])
 assert.equal(t.pages.filter(([table])=>table==='accounts').length,1)
 assert.equal((await t.run({action:'desk',restaurantId})).status,400)
 assert.equal((await team({member:false}).run({action:'desk'})).status,403)
 assert.equal((await team({prospects:[{...prospects[0],restaurant_id:'outside'}]}).run({action:'desk'})).status,409)
})

test('Team research looks up the selected place and bills one details call',async()=>{
 const urls=[]
 const t=team({fetch:async url=>{urls.push(String(url));return Response.json({nationalPhoneNumber:'555-0199'})}})
 const res=await t.run({action:'research',placeId})
 assert.equal(res.status,200)
 assert.equal((await res.json()).phone,'555-0199')
 assert.deepEqual(urls,['https://places.googleapis.com/v1/places/'+placeId])
 assert.deepEqual(t.calls,[['reserve_google_places_call',{target_sku:'details_enterprise',monthly_cap:900}]])
})

test('Team verification reserves a Reoon credit only, and an unsafe flag wins over status',async()=>{
 const urls=[]
 const t=team({fetch:async url=>{urls.push(new URL(url));return Response.json({status:'safe',is_safe_to_send:false})}})
 const res=await t.run({action:'verify',email})
 assert.equal(res.status,200)
 const result=await res.json()
 assert.equal(result.safe,false)
 assert.equal(result.email,email)
 assert.ok(!JSON.stringify(result).includes(config.reoonKey))
 assert.equal(urls[0].hostname,'emailverifier.reoon.com')
 assert.equal(urls[0].searchParams.get('key'),config.reoonKey)
 assert.deepEqual(t.calls,[['reserve_reoon_call',{monthly_cap:17}]])
})

test('Team enforces membership, missing keys, and exhausted budgets before calling providers',async()=>{
 let hits=0
 const fetch=async()=>{hits++;return Response.json({})}
 for(const command of [{action:'research',placeId},{action:'verify',email}]){
  const outside=team({member:false,fetch})
  assert.equal((await outside.run(command)).status,403)
  assert.deepEqual(outside.calls,[])
  assert.equal((await team({allowed:false,fetch}).run(command)).status,429)
 }
 const missing=team({fetch})
 assert.equal((await missing.run({action:'verify',email},{reoonKey:''})).status,503)
 assert.deepEqual(missing.calls,[])
 assert.equal(hits,0)
})
test('Team usage shows the configured Reoon budget and actual checks',async()=>{
 const res=await team().run({action:'usage'})
 const {usage,caps}=await res.json()
 assert.equal(usage.reoon,5)
 assert.equal(caps.reoon,17)
 assert.equal(usage.details_enterprise,8)
})
test('Team returns only ranked decisions for the selected restaurant, including zero-order opt-outs',async()=>{
 const accounts=[
  {name:'North Lab',domain:'north.example',status:'active',toast_order_count:3,primary_location_id:'L1'},
  {name:'West Clinic',status:'active',toast_order_count:8,primary_location_id:'L2'},
  {name:'Unlisted Office',status:'do_not_contact',toast_order_count:0}]
 const prospects=accounts.map((a,i)=>({name:a.name,id:'p'+i,google_place_id:'location'+i}))
 const t=team({accounts,prospects})
 const res=await t.run(buyerCheck)
 assert.equal(res.status,200)
 assert.deepEqual(await res.json(),{checked:true,decisions:[
  {id:'p1',route:'network'},{id:'p0',route:'reorder',history:'repeat'},{id:'p2',route:'blocked'}]})
 assert.ok(t.pages.some(([table,i])=>table==='accounts'&&i===2))
 const failed=await team({accounts,failPage:2}).run(buyerCheck)
 assert.equal(failed.status,503)
 assert.equal((await failed.json()).decisions,undefined)
})

test('Team requires an authorized restaurant, never an unscoped portfolio download',async()=>{
 const t=team({locationMap:{}})
 assert.equal((await t.run({action:'customers'})).status,400)
 assert.equal((await t.run(buyerCheck)).status,403)
 assert.equal(t.pages.length,0)
 assert.equal((await team({member:false}).run(buyerCheck)).status,403)
 assert.equal((await team({locationMap:null}).run(buyerCheck)).status,503)
})

test('Team reads every active location under the caller’s own permissions and fails closed on a missing page',async()=>{
 const claims=[1,2,3].map(n=>({id:'p'+n,restaurant_id:other,google_place_id:'place'+n,status:'contacted'}))
 const prospects=[{id:'our-id',name:'Example Clinic',google_place_id:'place3'}]
 const res=await team({claims,prospects}).run(buyerCheck)
 assert.equal(res.status,200)
 assert.deepEqual(await res.json(),{checked:true,decisions:[{id:'our-id',route:'reserved'}]})
 const failed=await team({claims,prospects,failPage:2}).run(buyerCheck)
 assert.equal(failed.status,503)
})

test('the Supabase SDK sends scoped buyer checks and no account details reach the team response',async()=>{
 const seen=[]
 const fake=async(input,init)=>{
  const url=new URL(input),headers=new Headers(init.headers)
  const table=url.pathname.split('/').at(-1)
  seen.push([table,headers.get('authorization'),headers.get('accept-profile')||headers.get('content-profile'),url.searchParams])
  if(url.pathname==='/auth/v1/user')return Response.json({id:'staff'})
  if(table==='profiles')return Response.json([{id:'member',org_id:'org1'}])
  if(table==='team_location_map')return Response.json({[restaurantId]:'a',[other]:'b'})
  const rows=table==='accounts'?[{id:'buyer-id',name:'West Clinic',domain:'other.test',primary_location_id:'b',toast_order_count:135}]:
   table==='sales_prospects'&&url.searchParams.has('restaurant_id')?[{id:'our-prospect',name:'West Clinic',google_place_id:'west'}]:[]
  return Response.json(rows,{headers:{'content-range':rows.length?'0-0/1':'*/0'}})
 }
 const makeClient=(url,key,opts)=>createClient(url,key,{...opts,global:{...opts.global,fetch:fake}})
 const req=new Request('https://team.example/api/places',{method:'POST',headers:{authorization:'Bearer staff-token','content-type':'application/json'},body:JSON.stringify(buyerCheck)})
 const res=await handleGooglePlaces(req,config,{makeClient})
 assert.equal(res.status,200)
 assert.deepEqual(await res.json(),{checked:true,decisions:[{id:'our-prospect',route:'network'}]})
 const reads=seen.filter(([table])=>table==='sales_prospects')
 assert.equal(reads.length,2)
 assert.ok(reads.every(([,auth,schema])=>auth==='Bearer staff-token'&&schema==='lcc'))
 assert.ok(reads.some(([, , ,params])=>params.get('restaurant_id')==='eq.'+restaurantId&&params.get('select').includes('website:research->>website')))
 const accountQuery=seen.find(([table])=>table==='accounts')
 assert.equal(accountQuery[2],'public')
 assert.match(accountQuery[3].get('or'),/status.eq.do_not_contact/)
})
