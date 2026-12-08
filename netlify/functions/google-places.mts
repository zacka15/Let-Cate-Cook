import {handleGooglePlaces} from '../../server/google-places-http.mjs'
declare const Netlify:{env:{get(key:string):string|undefined}}
export default (request:Request)=>handleGooglePlaces(request,{
 url:Netlify.env.get('VITE_SUPABASE_URL')||'',
 anonKey:Netlify.env.get('VITE_SUPABASE_ANON_KEY')||'',
 serviceKey:Netlify.env.get('SUPABASE_SERVICE_ROLE_KEY')||'',
 apiKey:Netlify.env.get('GOOGLE_PLACES_API_KEY')||'',
 env:{
  CATE_PLACES_NEARBY_MONTHLY_CAP:Netlify.env.get('CATE_PLACES_NEARBY_MONTHLY_CAP'),
  CATE_PLACES_DETAILS_MONTHLY_CAP:Netlify.env.get('CATE_PLACES_DETAILS_MONTHLY_CAP'),
 },
})
export const config={path:'/api/places'}
