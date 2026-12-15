import {getStore} from '@netlify/blobs'
import {handleGooglePlaces} from '../../server/google-places-http.mjs'
import {handlePreviewPlaces} from '../../server/preview-places.mjs'
declare const Netlify:{env:{get(key:string):string|undefined}}

// Team mode when the database is connected; otherwise preview mode (beta code + Blobs counter).
export default (request:Request)=>{
 const env={
  CATE_PLACES_NEARBY_MONTHLY_CAP:Netlify.env.get('CATE_PLACES_NEARBY_MONTHLY_CAP'),
  CATE_PLACES_DETAILS_MONTHLY_CAP:Netlify.env.get('CATE_PLACES_DETAILS_MONTHLY_CAP'),
  CATE_PLACES_TEXT_MONTHLY_CAP:Netlify.env.get('CATE_PLACES_TEXT_MONTHLY_CAP'),
  REOON_MONTHLY_CAP:Netlify.env.get('REOON_MONTHLY_CAP'),
 }
 const apiKey=Netlify.env.get('GOOGLE_PLACES_API_KEY')||''
 const serviceKey=Netlify.env.get('SUPABASE_SERVICE_ROLE_KEY')||''
 if(serviceKey)return handleGooglePlaces(request,{url:Netlify.env.get('VITE_SUPABASE_URL')||'',anonKey:Netlify.env.get('VITE_SUPABASE_ANON_KEY')||'',serviceKey,apiKey,reoonStore:getStore('google-places-usage'),reoonKey:Netlify.env.get('REOON_API_KEY'),env})
 return handlePreviewPlaces(request,{apiKey,reoonKey:Netlify.env.get('REOON_API_KEY')||'',accessCode:Netlify.env.get('BETA_ACCESS_CODE')||'',env},{store:getStore('google-places-usage')})
}
export const config={path:'/api/places'}
