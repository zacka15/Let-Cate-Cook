import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync,readdirSync} from 'node:fs'
import {PGlite} from '@electric-sql/pglite'

// Applies every migration to an in-memory Postgres with a minimal Supabase auth stand-in.
async function database(){
 const db=new PGlite()
 await db.exec(`create role anon; create role authenticated; create role service_role;
  create schema auth; create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.sub',true),'')::uuid $$;
  grant usage on schema auth to anon, authenticated, service_role; grant usage on schema public to anon, authenticated, service_role;`)
 const dir=new URL('../supabase/migrations/',import.meta.url)
 for(const name of readdirSync(dir).filter(n=>n.endsWith('.sql')).sort())await db.exec(readFileSync(new URL(name,dir),'utf8'))
 return db
}
const ORG_A='a0000000-0000-4000-8000-000000000001',ORG_B='a0000000-0000-4000-8000-000000000002'
const USER_A='b0000000-0000-4000-8000-000000000001',USER_B='b0000000-0000-4000-8000-000000000002'
async function as(db,user,sql,params){
 await db.exec(`set role authenticated; select set_config('request.jwt.sub','${user}',false);`)
 try{return await db.query(sql,params)}finally{await db.exec('reset role;')}
}

test('team members only see and change their own org',async()=>{
 const db=await database()
 await db.exec(`insert into public.orgs(id,name) values('${ORG_A}','A'),('${ORG_B}','B');
  insert into public.profiles(org_id,auth_user_id,role) values('${ORG_A}','${USER_A}','member'),('${ORG_B}','${USER_B}','member');
  insert into public.sales_restaurants(org_id,google_place_id,name) values('${ORG_B}','ChIJfictionalB000','B Grill');`)
 const inserted=await as(db,USER_A,`insert into public.sales_restaurants(org_id,google_place_id,name) values($1,'ChIJfictionalA000','A Deli') returning id`,[ORG_A])
 assert.equal(inserted.rows.length,1)
 const seen=await as(db,USER_A,'select name from public.sales_restaurants')
 assert.deepEqual(seen.rows.map(r=>r.name),['A Deli'])
 await assert.rejects(as(db,USER_A,`insert into public.sales_restaurants(org_id,google_place_id,name) values($1,'ChIJfictionalX000','X')`,[ORG_B]))
 const restaurantB=(await db.query(`select id from public.sales_restaurants where org_id=$1`,[ORG_B])).rows[0].id
 await assert.rejects(as(db,USER_A,`insert into public.sales_prospects(org_id,restaurant_id,google_place_id,name,segment,distance_miles,radius_band) values($1,$2,'p1','Office','office',1,10)`,[ORG_A,restaurantB]))
})

test('viewers and strangers see nothing; email checks are read-only',async()=>{
 const db=await database()
 await db.exec(`insert into public.orgs(id,name) values('${ORG_A}','A');
  insert into public.profiles(org_id,auth_user_id,role) values('${ORG_A}','${USER_B}','viewer');
  insert into public.sales_restaurants(org_id,google_place_id,name) values('${ORG_A}','ChIJfictionalA000','A Deli');`)
 assert.equal((await as(db,USER_B,'select * from public.sales_restaurants')).rows.length,0)
 assert.equal((await as(db,USER_A,'select * from public.sales_restaurants')).rows.length,0)
 await db.exec(`update public.profiles set role='member'`)
 await assert.rejects(as(db,USER_B,`insert into public.sales_email_checks(org_id,email,status) values($1,'a@example.com','safe')`,[ORG_A]))
})

test('Places usage cap stops at the cap and is not callable by signed-in users',async()=>{
 const db=await database()
 await db.exec('set role service_role')
 const calls=[]
 for(let i=0;i<3;i++)calls.push((await db.query(`select public.reserve_google_places_call('nearby_pro',2) ok`)).rows[0].ok)
 assert.deepEqual(calls,[true,true,false])
 await assert.rejects(db.query(`select public.reserve_google_places_call('nearby_pro',6000)`))
 await db.exec('reset role')
 await assert.rejects(as(db,USER_A,`select public.reserve_google_places_call('nearby_pro',2)`))
})

test('stale Google coordinates are cleared after 30 days',async()=>{
 const db=await database()
 await db.exec(`insert into public.orgs(id,name) values('${ORG_A}','A');
  insert into public.sales_restaurants(org_id,google_place_id,name,latitude,longitude,location_fetched_at) values
   ('${ORG_A}','ChIJfictionalOld0','Old',1,1,now()-interval '31 days'),('${ORG_A}','ChIJfictionalNew0','New',1,1,now());`)
 assert.equal((await db.query('select private.forget_stale_google_locations() n')).rows[0].n,1)
 const rows=(await db.query('select name,latitude from public.sales_restaurants order by name')).rows
 assert.deepEqual(rows,[{name:'New',latitude:1},{name:'Old',latitude:null}])
})
