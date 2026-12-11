import {test} from 'node:test'
import assert from 'node:assert/strict'
import {orgKey,domainKey,looksLikeOrganization,buildCustomerIndex,matchCustomer} from '../server/customer-keys.mjs'

// Fictional accounts shaped like Cate's (Toast customers named by email domain or by person).
const LOC={L1:'Example Greek'}
const accounts=[
 {name:'Brightpath (Jane Roe)',domain:null,primary_location_id:'L1',toast_order_count:12,toast_last_ordered_at:'2026-05-01T00:00:00Z'},
 {name:'Riverbend Title',primary_location_id:'L1',toast_order_count:9,toast_last_ordered_at:'2025-04-17'},
 {name:'Northfield University',primary_location_id:'L1',toast_order_count:23,toast_last_ordered_at:'2026-05-06'},
 {name:'Kpmx (Sam Lee)',primary_location_id:'L1',toast_order_count:3,toast_last_ordered_at:'2025-03-10'},
 {name:'Jordan Blake',primary_location_id:'L1',toast_order_count:1,toast_last_ordered_at:'2024-01-01'},
 {name:'Acme Widgets',domain:'acmewidgets.com',primary_location_id:'L1',toast_order_count:2,toast_last_ordered_at:'2024-02-02'},
 {name:'Ghost Co',primary_location_id:'L1',toast_order_count:0},
]
const index=buildCustomerIndex(accounts,LOC)

test('keys: people in parentheses, suffixes and city names are dropped',()=>{
 assert.equal(orgKey('Brightpath (Jane Roe)'),'brightpath')
 assert.equal(orgKey('Riverbend Title, LLC'),'riverbendtitle')
 assert.equal(orgKey('Bradford — Nashville'),'bradford')
 assert.equal(domainKey('https://www.acmewidgets.com/team'),'acmewidgets')
 assert.equal(domainKey('someone@gmail.com'.split('@')[1]),'')
})

test('only organizations that have ordered go in the index',()=>{
 assert.equal(looksLikeOrganization({name:'Jordan Blake'}),false)
 assert.equal(looksLikeOrganization({name:'Riverbend Title'}),true)
 assert.deepEqual(index.map(e=>e.key).sort(),['acmewidgets','brightpath','kpmx','northfielduniversity','riverbendtitle'])
 assert.equal(index.find(e=>e.key==='brightpath').restaurant,'Example Greek')
})

test('matching: same start of name, same website, or an identical short name',()=>{
 assert.equal(matchCustomer({name:'Bright Path Health Partners'},index)?.key,'brightpath')
 assert.equal(matchCustomer({name:'Northfield University Medical Center'},index)?.orders,23)
 assert.equal(matchCustomer({name:'KPMX'},index)?.key,'kpmx')
 assert.equal(matchCustomer({name:'Totally Different Inc',website:'https://acmewidgets.com'},index)?.key,'acmewidgets')
 assert.equal(matchCustomer({name:'KPMX Consulting Group'},index),null) // 4-letter keys need an exact name
 assert.equal(matchCustomer({name:'Riverside Clinic'},index),null)
 assert.equal(matchCustomer({name:'Jordan Blake Law'},index),null) // people never match
})
