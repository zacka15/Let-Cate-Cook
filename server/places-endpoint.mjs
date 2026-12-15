import {handleGooglePlaces, json} from './google-places-http.mjs'
import {handlePreviewPlaces} from './preview-places.mjs'

// Both local development and Netlify must make the same access decision.
// A missing Team credential must never open the Preview provider path.
export async function handlePlacesRequest(request, get, store) {
 const url=get('VITE_SUPABASE_URL')?.trim()
 const anonKey=get('VITE_SUPABASE_ANON_KEY')?.trim()
 const serviceKey=get('SUPABASE_SERVICE_ROLE_KEY')?.trim()
 const keys=[url,anonKey,serviceKey]
 if(keys.some(Boolean)&&!keys.every(Boolean))return json({error:'Team access is incomplete. Check the server configuration.'},503)
 const env={
  CATE_PLACES_NEARBY_MONTHLY_CAP:get('CATE_PLACES_NEARBY_MONTHLY_CAP'),
  CATE_PLACES_DETAILS_MONTHLY_CAP:get('CATE_PLACES_DETAILS_MONTHLY_CAP'),
  CATE_PLACES_TEXT_MONTHLY_CAP:get('CATE_PLACES_TEXT_MONTHLY_CAP'),
  REOON_MONTHLY_CAP:get('REOON_MONTHLY_CAP'),
 }
 const apiKey=get('GOOGLE_PLACES_API_KEY')||''
 const reoonKey=get('REOON_API_KEY')||''
 if(serviceKey)return handleGooglePlaces(request,{url,anonKey,serviceKey,apiKey,reoonStore:store,reoonKey,env})
 const accessCode=get('BETA_ACCESS_CODE')||''
 return handlePreviewPlaces(request,{apiKey,reoonKey,accessCode,env},{store})
}
