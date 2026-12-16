import {orgKey,matchCustomer} from '../../server/customer-keys.mjs'
import {configured,supabase} from '../supabase'
import {cateCustomers,type CateCustomer} from '../places'
import type {Scored} from './engine'
import {safeBuyer,type Listing} from './plan'

export const teamMode=configured
export const connected=teamMode&&import.meta.env.VITE_CATE_COOK_HANDOFF==='true'
async function request(body:Record<string,unknown>){
 if(!connected)throw Error('Cate handoff is not connected.')
 const {data,error}=await supabase.functions.invoke('cook-handoff',{body})
 if(error||data?.ok!==true)throw Error('Cate could not confirm this action. Check the connection and account history.')
 return data
}
export async function exclusions(location:string):Promise<CateCustomer[]>{
 if(!teamMode)return []
 const {customers}=await cateCustomers()
 if(!Array.isArray(customers))throw Error('Customer history unavailable. Retry before prospecting.')
 for(let start=0;;start+=500){
  const {data,error}=await supabase.from('sales_prospects').select('name,google_place_id').in('status',['contacted','queued','won','not_a_fit','opted_out','blocked','do_not_contact']).order('id').range(start,start+499)
  if(error||!data)throw Error('Could not check contacted accounts. Retry before prospecting.')
  for(const row of data)customers.push({key:orgKey(row.name),placeId:row.google_place_id,domain:'',restaurant:'',orders:0,last:null})
  if(data.length<500)break
 }
 if(!connected)return customers
 const data=await request({action:'exclusions',location})
 if(!Array.isArray(data.accounts)||!data.complete||!data.accounts.every((a:CateCustomer)=>typeof a?.key==='string'&&typeof a.domain==='string'&&(a.key||a.domain)))throw Error('Incomplete contact history. Retry before prospecting.')
 return [...customers,...data.accounts]
}
export async function handoff(listing:Listing,row:Scored,copy?:string){
 const buyer=safeBuyer(row.prospect.research??undefined)
 if(row.opportunity.held||!row.prospect.research||(!buyer&&copy!==undefined))throw Error('Check this buyer first.')
 if(!teamMode)throw Error('Sign in to the Cate team first.')
 const previous=await exclusions(listing.placeId)
 if(row.locations.some(l=>previous.some(x=>x.placeId===l.placeId)||matchCustomer({name:l.name,website:row.prospect.research?.website},previous)))throw Error('Existing customer or prior outreach. Review in Cate.')
 if(copy===undefined&&!connected){
  const {data:location,error}=await supabase.from('sales_restaurants').select('id,org_id').eq('google_place_id',listing.placeId).single()
  if(error||!location)throw Error('Match this restaurant to a single onboarded Cate location first.')
  const {data:existing,error:readError}=await supabase.from('sales_prospects').select('id').eq('restaurant_id',location.id).in('google_place_id',row.locations.map(l=>l.placeId)).limit(1)
  if(readError)throw Error('Could not check the pipeline.')
  if(existing?.length)return 'Already in the Cate pipeline'
  const l=row.lead
  const {error:writeError}=await supabase.from('sales_prospects').insert({org_id:location.org_id,restaurant_id:location.id,google_place_id:l.placeId,name:l.name,address:l.address,google_maps_uri:l.mapsUrl,primary_type:l.primaryType,segment:l.segment,buyer_type:l.buyerType,fit_score:row.score,distance_miles:l.distanceMiles,radius_band:l.distanceMiles<=10?10:l.distanceMiles<=20?20:30,status:'new'})
  if(writeError)throw Error('Could not confirm a new pipeline record. Check Cate before retrying.')
  return 'Saved to the Cate team pipeline'
 }
 const action=copy===undefined?'pipeline':'gmail_draft'
 const key=[action,listing.placeId,row.lead.placeId].join(':')
 const result=await request({action,key,location:listing.placeId,organization:row.lead.name,buyerType:row.lead.buyerType,
  locations:row.locations.map(l=>({id:l.placeId,address:l.address})),score:row.score,
  buyer:buyer&&{name:buyer.name,title:buyer.title,email:buyer.email,source:buyer.source},copy,
  requireHistoryCheck:true,requireLocationMenu:!!copy,requireSignature:!!copy,draftOnly:true})
 if(!result.id||!result.historyChecked||(copy!==undefined&&(!result.menuAttached||!result.signatureAdded||!result.senderMatched)))throw Error('Incomplete confirmation from Cate. Check before retrying.')
 return copy===undefined?'Saved to Cate':'Gmail draft created for review'
}
