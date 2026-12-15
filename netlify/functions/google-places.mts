import {getStore} from '@netlify/blobs'
import {handlePlacesRequest} from '../../server/places-endpoint.mjs'
declare const Netlify:{env:{get(key:string):string|undefined}}

export default (request:Request)=>handlePlacesRequest(request,key=>Netlify.env.get(key),getStore('google-places-usage'))
export const config={path:'/api/places'}
