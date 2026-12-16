import test from 'node:test'
import assert from 'node:assert/strict'
import {researchProspect} from '../server/research.mjs'

test('official directory leads to a sourced individual email on a nested bio',async()=>{
 const pages={
  '/':'<a href="/team">Team</a>',
  '/team':'<p>Ana Park</p><p>Office Coordinator</p><a href="/bios/ana-park">Profile</a>',
  '/bios/ana-park':'<a href="mailto:%zz">Broken</a><a href="mailto:ana.park@firm.test">Email</a>'
 }
 const fetch=async url=>{
  const u=new URL(url)
  if(u.hostname==='places.googleapis.com')return Response.json({websiteUri:'https://firm.test'})
  return new Response(pages[u.pathname],{headers:{'Content-Type':'text/html'}})
 }
 const result=await researchProspect({placeId:'fictionalPlace123'},{apiKey:'example',fetch,lookup:async()=>[{address:'8.8.8.8'}],reserve:async()=>true})
 assert.equal(result.people[0].email,'ana.park@firm.test')
 assert.equal(result.emails[0].source,'https://firm.test/bios/ana-park')
})
