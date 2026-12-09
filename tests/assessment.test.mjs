import {test} from 'node:test'
import assert from 'node:assert/strict'
import {assessOrganization} from '../server/assessment.mjs'

const page=(url,body)=>({url,html:`<html><body>${body}</body></html>`})

test('a law firm with seminars, client meetings and 45 attorneys is a strong food buyer',()=>{
 const a=assessOrganization({website:'https://doelaw.example/',pages:[
  page('https://doelaw.example/',`<nav><a href="/events">Events</a></nav><p>Our 45 attorneys serve clients across Middle Tennessee.</p>`),
  page('https://doelaw.example/events',`<h2>Upcoming events</h2><p>Join us for our quarterly CLE seminar on employment law. Lunch will be provided.</p><p>Our conference rooms host client meetings every week.</p>`),
 ],people:[{name:'Jane Doe',title:'Office Manager',email:'jdoe@doelaw.example',source:'https://doelaw.example/team'}]})
 assert.equal(a.method,'rules')
 assert.equal(a.buys_food,'strong')
 assert.deepEqual(a.headcount&&[a.headcount.value,a.headcount.what],[45,'attorneys'])
 assert.ok(a.occasions.includes('training')&&a.occasions.includes('meetings'))
 assert.ok(a.signals.some(s=>s.kind==='catering'&&/Lunch will be provided/.test(s.quote)))
 assert.equal(a.booker.name,'Jane Doe')
 assert.equal(a.score_adjust,12) // strong +10, 25+ people +2
 assert.match(a.summary,/Already buys food for groups\..*About 45 attorneys\..*Likely booker: Jane Doe, Office Manager\./)
})

test('a medical practice that hosts rep lunches says so',()=>{
 const a=assessOrganization({pages:[page('https://clinic.example/',`<p>We welcome pharmaceutical reps for lunch on Tuesdays and Thursdays. Please call ahead to schedule.</p><p>We have 3 locations in Nashville.</p>`)]})
 assert.equal(a.buys_food,'strong')
 assert.deepEqual(a.occasions,['rep_lunch'])
 assert.equal(a.locations.value,3)
 assert.match(a.summary,/^Hosts rep lunches\./)
})

test('a venue with an exclusive caterer counts against',()=>{
 const a=assessOrganization({pages:[page('https://hall.example/',`<p>Our executive chef and in-house catering team create every menu.</p><p>No outside food or beverage is permitted, with the exception of wedding cakes.</p>`)]})
 assert.equal(a.buys_food,'against')
 assert.ok(a.score_adjust<0)
 assert.ok(a.signals.every(s=>s.weight<0))
})

test('a venue with a preferred-caterer list is an opening',()=>{
 const a=assessOrganization({pages:[page('https://barn.example/',`<p>Choose from our list of preferred caterers, or bring your own caterer with approval.</p>`)]})
 assert.equal(a.buys_food,'strong')
 assert.ok(a.occasions.includes('preferred_vendor'))
 assert.match(a.summary,/^Works with outside caterers\./)
})

test('navigation words alone are not evidence',()=>{
 const a=assessOrganization({pages:[
  page('https://x.example/',`<a href="/events">Events</a><a href="/training">Training</a><a href="/meetings">Meetings</a><p>Welcome.</p>`),
  page('https://x.example/about',`<p>Family owned since 1998.</p>`),
  page('https://x.example/contact',`<p>Call us.</p>`),
 ]})
 assert.equal(a.buys_food,'none_found')
 assert.equal(a.headcount,null) // "since 1998" is a year, not a headcount
 assert.equal(a.score_adjust,-3)
})

test('gatherings without food are some evidence',()=>{
 const a=assessOrganization({pages:[page('https://church.example/',`<p>Our annual fundraiser gala is October 12 at the parish hall.</p><p>Over 1,200 families call us home.</p>`)]})
 assert.equal(a.buys_food,'some')
 assert.equal(a.headcount.value,1200)
 assert.equal(a.score_adjust,4) // families don't add size points: they aren't staff who eat lunch
})

test('a possibly closed organization is marked down hard',()=>{
 const a=assessOrganization({pages:[page('https://gone.example/',`<p>After 20 years we have closed our doors. Thank you, Nashville. Our staff meetings and events were the best.</p>`)]})
 assert.equal(a.buys_food,'against')
 assert.equal(a.score_adjust,-20)
})

test('no website or an unreadable one is unknown, not negative',()=>{
 assert.equal(assessOrganization({}).buys_food,'unknown')
 assert.equal(assessOrganization({}).score_adjust,0)
 assert.match(assessOrganization({website:'https://x.example'}).summary,/could not be read/)
})

test('one sentence counts once per kind; at most two quotes per kind',()=>{
 const body=Array.from({length:5},(_,i)=>`<p>Our team lunch number ${i} was catered by a local favorite.</p>`).join('')
 const a=assessOrganization({pages:[page('https://y.example/',body+body)]})
 assert.ok(a.signals.filter(s=>s.kind==='catering').length<=2)
 assert.ok(a.signals.filter(s=>s.kind==='staff_meals').length<=2)
})
