import {PlacesError} from './google-places.mjs'

// Keep one site-wide Reoon counter across Preview and Team. Only the
// monthly count goes to Blobs. Team Google usage stays in Supabase.
const billingMonth=(now=new Date())=>new Intl.DateTimeFormat('en-CA',{timeZone:'America/Los_Angeles',year:'numeric',month:'2-digit'}).format(now)

export function blobReserve(store,caps,{now=()=>new Date(),attempts=8}={}){
 return async sku=>{
  const key=`${billingMonth(now())}/${sku}`
  for(let i=0;i<attempts;i++){
   const current=await store.getWithMetadata(key,{type:'json',consistency:'strong'})
   if(current&&(!current.etag||!Number.isSafeInteger(current.data?.used)||current.data.used<0))throw new PlacesError('unavailable','Usage counter is unavailable.')
   const used=current?.data.used??0
   if(used>=caps[sku])return false
   const write=current
    ?await store.setJSON(key,{used:used+1},{onlyIfMatch:current.etag})
    :await store.setJSON(key,{used:1},{onlyIfNew:true})
   if(write.modified)return true
  }
  throw new PlacesError('unavailable','Usage limit could not be checked, so no provider call was made.')
 }
}

export async function usageThisMonth(store,now=new Date()){
 const month=billingMonth(now),out={}
 for(const sku of ['nearby_pro','details_enterprise','text_pro','reoon']){const v=await store.get(`${month}/${sku}`,{type:'json',consistency:'strong'});out[sku]=Number.isInteger(v?.used)?v.used:0}
 return out
}

export async function reoonUsage(store){
 const data=await store.get(billingMonth()+'/reoon',{type:'json',consistency:'strong'})
 if(data==null)return 0
 if(!Number.isSafeInteger(data.used)||data.used<0)throw new PlacesError('unavailable','Usage counter is unavailable.')
 return data.used
}

export function reoonCap(env={}){
 const raw=env.REOON_MONTHLY_CAP
 if(raw==null||String(raw).trim()==='')return 300
 const value=Number(raw)
 return Number.isInteger(value)&&value>=0&&value<=10000?value:0
}
