import {test} from 'node:test'
import assert from 'node:assert/strict'
import {account,recordSale,totals,progress,classify} from '../src/cook/channels.ts'
const p=account('p','Hotel','Both'),b=account('b','Office','Buyer')
const start={accounts:[p,b],refs:[{id:'r',partner:'p',buyer:'b',event:'Gala'}],sales:[]}
const first={id:'A',buyer:'b',ref:'r',cents:15050}
test('distinct introductions, orders and direct revenue',()=>{
 const one=recordSale(start,first)
 const two=recordSale(one,{...first,id:'B'})
 const book=recordSale(two,{...first,id:'C',buyer:'p',ref:''})
 assert.equal(totals(book).converted,1)
 assert.equal(totals(book).referred,30100)
 assert.equal(totals(book).total,45150)
 assert.equal(progress(book,p,true),'Repeat bookings')
 assert.equal(progress(book,p,false),'First paid order')
 assert.equal(classify('hotel'),'Both')
})
test('reject duplicate IDs, wrong payer and nonpositive sales',()=>{
 assert.throws(()=>recordSale(recordSale(start,first),{...first,id:' a '}))
 assert.throws(()=>recordSale(start,{...first,buyer:'p'}))
 assert.throws(()=>recordSale(start,{...first,cents:0}))
})
