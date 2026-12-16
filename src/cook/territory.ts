import {searchTerritory, type TerritoryOrganization, type PlaceRestaurant} from '../places'

// Keep each function request small. Merge in search order, regardless of network timing.
export async function territory(center:PlaceRestaurant['location'],radius:number,types:string[],current:()=>boolean){
 const groups:string[][]=[]
 for(let i=0;i<types.length;i+=5)groups.push(types.slice(i,i+5))
 const warnings:string[]=[],found=new Map<string,TerritoryOrganization>()
 for(let i=0;i<groups.length&&current();i+=2){
   const batch=await Promise.allSettled(groups.slice(i,i+2).map(g=>searchTerritory(center,radius,g)))
   for(const reply of batch){
     if(reply.status==='rejected'){warnings.push(reply.reason?.message||'Search unavailable');continue}
     warnings.push(...(reply.value.warnings||[]))
     for(const row of reply.value.organizations){
       const old=found.get(row.placeId)
       if(!old||old.buyerType==='corporate_office'&&row.buyerType!=='corporate_office')found.set(row.placeId,row)
     }
   }
   if(warnings.some(w=>/quota|limit|cap reached/i.test(w)))break
 }
 if(!found.size&&warnings.length)throw new Error(warnings[0])
 return {organizations:[...found.values()],warnings}
}
