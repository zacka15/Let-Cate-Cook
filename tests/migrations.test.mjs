import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync,readdirSync} from 'node:fs'
import {PGlite} from '@electric-sql/pglite'

// Applies every migration to an in-memory Postgres with a minimal Supabase auth stand-in.
const dir=new URL('../supabase/migrations/',import.meta.url)
const MIGRATIONS=readdirSync(dir).filter(n=>n.endsWith('.sql')).sort().map(name=>readFileSync(new URL(name,dir),'utf8'))

// A stand-in for Cate's project: same role names, auth.uid(), and look-alike public/private objects.
async function cateLike(){
 const db=new PGlite()
 await db.exec(`create role anon; create role authenticated; create role service_role;
  create schema auth; create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.sub',true),'')::uuid $$;
  grant usage on schema auth to anon, authenticated, service_role; grant usage on schema public to anon, authenticated, service_role;
  create table auth.users(id uuid primary key, email text);
  create schema private; create table private.secret(id int); create function private.helper() returns int language sql as $$ select 1 $$;
  create table public.profiles(id uuid primary key, org_id uuid, auth_user_id uuid, role text, email text);
  alter table public.profiles enable row level security;
  create policy cate_profiles on public.profiles for select to authenticated using (auth_user_id = auth.uid());
  grant select on public.profiles to authenticated;
  create function private.on_user() returns trigger language plpgsql as $$ begin return new; end $$;
  create trigger on_user after insert on auth.users for each row execute function private.on_user();`)
 return db
}
async function database(){
 const db=await cateLike()
 for(const sql of MIGRATIONS)await db.exec(sql)
 return db
}

// Everything outside the beta's schemas: relations, columns, functions, schemas, privileges, policies, triggers.
const OUTSIDE=`select 'rel '||n.nspname||'.'||c.relname||' '||c.relkind::text||' '||coalesce(c.relacl::text,'')||' rls='||c.relrowsecurity x from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname not in ('lcc','lcc_private','pg_toast') and n.nspname not like 'pg_temp%'
 union all select 'col '||c.oid::regclass::text||'.'||a.attname||' '||format_type(a.atttypid,a.atttypmod)||' '||coalesce(a.attacl::text,'') from pg_attribute a join pg_class c on c.oid=a.attrelid join pg_namespace n on n.oid=c.relnamespace where a.attnum>0 and n.nspname not in ('lcc','lcc_private','pg_toast','pg_catalog','information_schema')
 union all select 'fn '||n.nspname||'.'||p.proname||'('||pg_get_function_identity_arguments(p.oid)||') '||coalesce(p.proacl::text,'')||' '||md5(coalesce(p.prosrc,'')) from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname not in ('lcc','lcc_private')
 union all select 'ns '||nspname||' '||coalesce(nspacl::text,'') from pg_namespace where nspname not in ('lcc','lcc_private')
 union all select 'pol '||schemaname||'.'||tablename||'.'||policyname||' '||coalesce(qual,'')||coalesce(with_check,'') from pg_policies where schemaname not in ('lcc','lcc_private')
 union all select 'trg '||t.tgrelid::regclass::text||'.'||t.tgname||' '||t.tgenabled::text from pg_trigger t join pg_class c on c.oid=t.tgrelid join pg_namespace n on n.oid=c.relnamespace where n.nspname not in ('lcc','lcc_private')
 union all select 'acl '||defaclrole::regrole::text||' '||defaclnamespace||' '||defaclobjtype::text||' '||defaclacl::text from pg_default_acl
 union all select 'role '||rolname||' '||rolsuper||rolinherit||rolcanlogin||rolbypassrls||' '||coalesce(array_to_string(rolconfig,','),'') from pg_roles
 order by 1`

test('the migration creates only lcc and lcc_private objects and changes nothing else',async()=>{
 const db=await cateLike()
 const before=(await db.query(OUTSIDE)).rows.map(r=>r.x)
 for(const sql of MIGRATIONS)await db.exec(sql)
 const after=(await db.query(OUTSIDE)).rows.map(r=>r.x)
 assert.deepEqual(after,before)
 const created=(await db.query(`select nspname from pg_namespace where nspname like 'lcc%' order by 1`)).rows.map(r=>r.nspname)
 assert.deepEqual(created,['lcc','lcc_private'])
})

test('the migration text names no schema but lcc, lcc_private and auth.uid()',()=>{
 const code=MIGRATIONS.join('\n').replace(/--.*$/gm,'')
 const qualified=[...code.matchAll(/\b([a-z_]+)\.[a-z_]+/g)].map(m=>m[0]).filter(n=>!/^(lcc|lcc_private|p|r|u|old|new|sales_prospects)\./.test(n))
 assert.deepEqual([...new Set(qualified)],['auth.uid'])
 assert.doesNotMatch(code,/\b(alter|drop)\s+(table|function|schema|role|policy|extension|trigger|default)\b(?!.*\blcc)/i)
 assert.doesNotMatch(code,/create\s+extension|alter\s+role|alter\s+default\s+privileges|\btruncate\b|\bdelete\s+from\b|\bupdate\s+auth\./i)
})
const ORG_A='a0000000-0000-4000-8000-000000000001',ORG_B='a0000000-0000-4000-8000-000000000002'
const USER_A='b0000000-0000-4000-8000-000000000001',USER_B='b0000000-0000-4000-8000-000000000002'
async function as(db,user,sql,params){
 await db.exec(`set role authenticated; select set_config('request.jwt.sub','${user}',false);`)
 try{return await db.query(sql,params)}finally{await db.exec('reset role;')}
}

test('team members only see and change their own org',async()=>{
 const db=await database()
 await db.exec(`insert into lcc.orgs(id,name) values('${ORG_A}','A'),('${ORG_B}','B');
  insert into lcc.profiles(org_id,auth_user_id,role) values('${ORG_A}','${USER_A}','member'),('${ORG_B}','${USER_B}','member');
  insert into lcc.sales_restaurants(org_id,google_place_id,name) values('${ORG_B}','ChIJfictionalB000','B Grill');`)
 const inserted=await as(db,USER_A,`insert into lcc.sales_restaurants(org_id,google_place_id,name) values($1,'ChIJfictionalA000','A Deli') returning id`,[ORG_A])
 assert.equal(inserted.rows.length,1)
 const {rows:[prospect]}=await as(db,USER_A,
  `insert into lcc.sales_prospects(org_id,restaurant_id,google_place_id,name,segment,distance_miles,radius_band)
   values($1,$2,'test-office','Example office','office',2,10) returning id`,[ORG_A,inserted.rows[0].id])
 const research={people:[],verified:{'buyer@example.test':{status:'safe',safe:true}}}
 await as(db,USER_A,'update lcc.sales_prospects set research=$1 where id=$2',[JSON.stringify(research),prospect.id])
 assert.deepEqual((await as(db,USER_A,'select research from lcc.sales_prospects')).rows,[{research}])
 assert.deepEqual((await as(db,USER_B,'select research from lcc.sales_prospects')).rows,[])
 const seen=await as(db,USER_A,'select name from lcc.sales_restaurants')
 assert.deepEqual(seen.rows.map(r=>r.name),['A Deli'])
 await assert.rejects(as(db,USER_A,`insert into lcc.sales_restaurants(org_id,google_place_id,name) values($1,'ChIJfictionalX000','X')`,[ORG_B]))
 const restaurantB=(await db.query(`select id from lcc.sales_restaurants where org_id=$1`,[ORG_B])).rows[0].id
 await assert.rejects(as(db,USER_A,`insert into lcc.sales_prospects(org_id,restaurant_id,google_place_id,name,segment,distance_miles,radius_band) values($1,$2,'p1','Office','office',1,10)`,[ORG_A,restaurantB]))
 const r=inserted.rows[0].id,location='a2222222-0000-4000-8000-000000000011'
 await db.query('insert into lcc_private.cate_location_links values ($1,$2)',[r,location])
 await assert.rejects(as(db,USER_A,'select * from lcc_private.cate_location_links'))
 await assert.rejects(as(db,USER_A,'select lcc.team_location_map($1)',[ORG_A]))
 await db.exec('set role service_role')
 const mapping=async org=>(await db.query('select lcc.team_location_map($1) as links',[org])).rows[0].links
 assert.deepEqual(await mapping(ORG_A),{[r]:location})
 assert.deepEqual(await mapping(ORG_B),{[restaurantB]:null})
 await db.close()
})

test('only one kitchen per team can have active outreach to the same place, even from stale tabs',async()=>{
 const db=await database()
 try{
  await db.exec(`insert into lcc.orgs(id,name) values('${ORG_A}','A'),('${ORG_B}','B');
   insert into lcc.profiles(org_id,auth_user_id,role) values('${ORG_A}','${USER_A}','member'),('${ORG_B}','${USER_B}','member');`)
  const create=async(user,org,name)=>{
   const {rows:[r]}=await as(db,user,'insert into lcc.sales_restaurants(org_id,google_place_id,name) values($1,$2,$3) returning id',[org,'ChIJfictional'+name,name])
   const {rows:[p]}=await as(db,user,`insert into lcc.sales_prospects(org_id,restaurant_id,google_place_id,name,segment,distance_miles,radius_band)
    values($1,$2,'shared-place','Test Office','office',1,10) returning id`,[org,r.id])
   return (status)=>as(db,user,'update lcc.sales_prospects set status=$1 where id=$2 returning id',[status,p.id])
  }
  const first=await create(USER_A,ORG_A,'Kitchen1'),second=await create(USER_A,ORG_A,'Kitchen2')
  const otherTeam=await create(USER_B,ORG_B,'Kitchen3')
  await first('queued')
  await assert.rejects(second('queued'),{code:'23505'})
  await first('contacted')
  await assert.rejects(second('contacted'),{code:'23505'})
  assert.equal((await otherTeam('queued')).rows.length,1)
  await first('not_a_fit')
  assert.equal((await second('queued')).rows.length,1)
 }finally{await db.close()}
})

test('viewers and strangers see nothing; email checks are read-only',async()=>{
 const db=await database()
 await db.exec(`insert into lcc.orgs(id,name) values('${ORG_A}','A');
  insert into lcc.profiles(org_id,auth_user_id,role) values('${ORG_A}','${USER_B}','viewer');
  insert into lcc.sales_restaurants(org_id,google_place_id,name) values('${ORG_A}','ChIJfictionalA000','A Deli');`)
 assert.equal((await as(db,USER_B,'select * from lcc.sales_restaurants')).rows.length,0)
 assert.equal((await as(db,USER_A,'select * from lcc.sales_restaurants')).rows.length,0)
 await db.exec(`update lcc.profiles set role='member'`)
 await assert.rejects(as(db,USER_B,`insert into lcc.sales_email_checks(org_id,email,status) values($1,'a@example.com','safe')`,[ORG_A]))
})

test('Places usage cap stops at the cap and is not callable by signed-in users',async()=>{
 const db=await database()
 await db.exec('set role service_role')
 const calls=[]
 for(let i=0;i<3;i++)calls.push((await db.query(`select lcc.reserve_google_places_call('nearby_pro',2) ok`)).rows[0].ok)
 assert.deepEqual(calls,[true,true,false])
 await assert.rejects(db.query(`select lcc.reserve_google_places_call('nearby_pro',6000)`))
 await db.exec('reset role')
 await assert.rejects(as(db,USER_A,`select lcc.reserve_google_places_call('nearby_pro',2)`))
})

test('Team Reoon credits are independent, service-only and stop at the configured budget',async()=>{
 const db=await database()
 await db.exec('set role service_role')
 const check=async n=>(await db.query('select lcc.reserve_reoon_call($1) as ok',[n])).rows[0].ok
 const used=async()=>(await db.query('select lcc.reoon_usage_this_month() as count')).rows[0].count
 assert.equal(await used(),0)
 assert.equal(await check(0),false)
 assert.deepEqual(await Promise.all([check(2),check(2),check(2)]),[true,true,false])
 assert.equal(await used(),2)
 assert.equal(await check(3),true)
 await assert.rejects(check(10001))
 await db.exec('reset role')
 await assert.rejects(as(db,USER_A,'select lcc.reserve_reoon_call(3)'))
 await assert.rejects(as(db,USER_A,'select lcc.reoon_usage_this_month()'))
 await db.close()
})

test('history is team-only, append-only, versioned, and credits orders to the right tasting',async t=>{
 const db=await database()
 t.after(()=>db.close())
 await db.exec(`insert into lcc.orgs(id,name) values('${ORG_A}','A'),('${ORG_B}','B');
  insert into lcc.profiles(org_id,auth_user_id,role) values('${ORG_A}','${USER_A}','member'),('${ORG_B}','${USER_B}','member');
  insert into lcc.sales_restaurants(org_id,google_place_id,name) values
   ('${ORG_A}','ChIJfictionalA000','Deli'),('${ORG_A}','ChIJfictionalA001','Grill');
  insert into lcc.sales_prospects(org_id,restaurant_id,google_place_id,name,segment,distance_miles,radius_band)
   select org_id,id,'test-office','Sample host','office',2,10 from lcc.sales_restaurants`)
 const [a,b]=(await as(db,USER_A,'select id from lcc.sales_prospects')).rows.map(x=>x.id)
 async function log(id,entry,user=USER_A,version) {
   const {rows:[p]}=await db.query('select status,(select coalesce(max(seq),0) from lcc.sales_activities where prospect_id=$1) seq from lcc.sales_prospects where id=$1',[id])
   return (await as(db,user,'select lcc.record_activity($1,$2,$3,$4) id',[id,p.status,version??p.seq,JSON.stringify({happened_on:'2025-11-10',...entry})])).rows[0].id
 }
 await assert.rejects(log(a,{kind:'note',note:'private'},USER_B),/Unknown prospect/)
 await assert.rejects(log(a,{kind:'approved',recipient:'admin@example.org',note:'Draft'}),/Verify/)
 await as(db,USER_A,`update lcc.sales_prospects set research='{"verified":{"admin@example.org":{"status":"safe","safe":true}}}' where id=$1`,[a])
 await assert.rejects(log(a,{kind:'approved',recipient:'admin@example.org',note:'Guessed mailbox'}),/Verify/)
 await as(db,USER_A,`update lcc.sales_prospects set research=research||'{"emails":[{"email":"admin@example.org","onDomain":true}]}'::jsonb where id=$1`,[a])
 await log(a,{kind:'approved',recipient:'admin@example.org',note:'Draft'})
 await assert.rejects(log(a,{kind:'outbound'},USER_A,0),/Refresh/)
 await assert.rejects(log(b,{kind:'outbound'}),/unique/)
 await log(a,{kind:'reply',source_key:'inbound-123'})
 await assert.rejects(log(a,{kind:'reply',source_key:'inbound-123'}),/unique/)
 await log(a,{kind:'hold'})
 await assert.rejects(log(a,{kind:'scheduled',next_on:'2025-11-11'}),/on hold/)
 await log(a,{kind:'resume'})
 const sample_id=await log(a,{kind:'drop',amount_cents:2250})
 const paid={kind:'order',sample_id,amount_cents:110000,order_ref:'ABC-1',contact_name:'Different organizer'}
 for(const contact_name of [null,'   ','\t'])await assert.rejects(log(a,{...paid,contact_name}),/lcc_order_requires_payer/)
 await assert.rejects(log(b,paid),/tasting/)
 await assert.rejects(log(a,{...paid,happened_on:'2025-11-09'}),/tasting/)
 await assert.rejects(log(a,{...paid,amount_cents:-1}),/check constraint/)
 await log(a,paid)
 await assert.rejects(log(a,{...paid,order_ref:' abc-1 '}),/unique/)
 await log(a,{...paid,order_ref:'ABC-2'})
 assert.equal((await as(db,USER_B,'select * from lcc.sales_activities')).rows.length,0)
 const orders=(await as(db,USER_A,"select * from lcc.sales_activities where kind='order'")).rows
 assert.equal(orders.length,2)
 assert.ok(orders.every(x=>x.sample_id===sample_id&&x.recorded_by===USER_A))
 assert.equal((await as(db,USER_A,'select status from lcc.sales_prospects where id=$1',[a])).rows[0].status,'won')
 await assert.rejects(as(db,USER_A,'delete from lcc.sales_activities'),/permission/)
 await assert.rejects(as(db,USER_A,'update lcc.sales_activities set note=$1',['changed']),/permission/)
 await log(b,{kind:'outbound'})
 await log(b,{kind:'closed'})
 assert.equal((await as(db,USER_A,'select status from lcc.sales_prospects where id=$1',[a])).rows[0].status,'won')
 assert.equal((await as(db,USER_A,'select status from lcc.sales_prospects where id=$1',[b])).rows[0].status,'not_a_fit')
 await as(db,USER_A,"update lcc.sales_prospects set status='new' where id=$1",[b])
 await log(a,{kind:'opt_out'})
 assert.ok((await as(db,USER_A,'select status from lcc.sales_prospects')).rows.every(row=>row.status==='not_a_fit'))
 await assert.rejects(as(db,USER_A,"update lcc.sales_prospects set status='new' where id=$1",[b]),/opted out/)
 await assert.rejects(log(b,{kind:'outbound'}),/stopped/)
})

test('stale Google coordinates are cleared after 30 days',async()=>{
 const db=await database()
 await db.exec(`insert into lcc.orgs(id,name) values('${ORG_A}','A');
  insert into lcc.sales_restaurants(org_id,google_place_id,name,latitude,longitude,location_fetched_at) values
   ('${ORG_A}','ChIJfictionalOld0','Old',1,1,now()-interval '31 days'),('${ORG_A}','ChIJfictionalNew0','New',1,1,now());`)
 assert.equal((await db.query('select lcc_private.forget_stale_google_locations() n')).rows[0].n,1)
 const rows=(await db.query('select name,latitude from lcc.sales_restaurants order by name')).rows
 assert.deepEqual(rows,[{name:'New',latitude:1},{name:'Old',latitude:null}])
})
